/**
 * Camada de ligação UI ↔ motor: compõe as funções puras de `model/` a partir
 * dos inputs dos sliders e devolve tudo o que a UI precisa de desenhar.
 *
 * Esta camada NÃO altera o motor — apenas o consome. As métricas CU/DU/média e
 * a footprint vêm de `model/window.ts` (`evaluateUniformity`), exatamente o
 * MESMO pipeline que a varredura horária da previsão usa. Aqui só se acrescenta
 * a visualização 2D (footprint isolada + campo sobreposto, mesma escala de cor).
 */

import { evaluateUniformity, relativeWindVector, simulateFiniteField } from "../model/index.js";
import type {
  DriftParams,
  FieldResult,
  Grid,
  LossParams,
  MachineProfile,
  OptimizeParams,
  OptimizeRanges,
  Vec2,
} from "../model/index.js";

/** Perfil de canhão de demonstração (priors; perfis reais iriam para `data/`). */
export const DEFAULT_MACHINE: MachineProfile = {
  name: "Big Gun (prior)",
  rangeCoeff: 19, // R0 = 19·√P  → ≈ 54 m a 8 bar
  flow: 0.02, // Q = 20 L/s ≈ 72 m³/h
  sector: (300 * Math.PI) / 180, // setor de 300°
  m: 2,
  n: 1, // pico no terço exterior
};

/** Priors de calibração (CLAUDE.md §3). */
export const DRIFT_PRIORS: DriftParams = { kappa: 2.5, p: 0.5 };
export const LOSS_PRIORS: LossParams = { L0: 0.1, L1: 0.03 };

/**
 * Parâmetros calibráveis em uso por TODA a app (heatmaps, janelas, otimizador):
 * os priors ou o resultado da ferramenta de calibração.
 */
export interface ModelParams {
  drift: DriftParams;
  loss: LossParams;
}

export const PRIOR_PARAMS: ModelParams = { drift: DRIFT_PRIORS, loss: LOSS_PRIORS };

/** Inputs dos sliders, já em SI (m/s, m, bar, graus de bússola). */
export interface SimInputs {
  /** Módulo do vento `w`, m/s. */
  windSpeed: number;
  /** Direção DE ONDE o vento sopra, graus de bússola. */
  windFromDeg: number;
  /** Espaçamento entre faixas `S`, m. */
  spacing: number;
  /** Pressão de operação `P`, bar. */
  pressureBar: number;
  /** Velocidade de marcha `u`, m/s. */
  marchSpeed: number;
  /** Rumo das faixas (direção de marcha), graus de bússola. */
  faixaBearingDeg: number;
}

const GRID_N = 132; // resolução da grelha de deposição (células por lado)
const PARTICLES = 120000; // partículas por passagem (suave e rápido para "ao vivo")
const STRIP_SAMPLES = 240; // amostras de z(y) num período para CU/DU
const SEED = 1; // determinístico → sem cintilação entre recomputações

/**
 * Sobrepõe a footprint 2D consigo mesma, deslocada de `±k·S` ao longo de `y`,
 * dando o mapa 2D do campo `z(x,y) = Σ_k footprint(x, y − kS)`. É a versão 2D de
 * `z(y) = Σ_k D(y − kS)` (o seu colapso em x coincide com o de `field.ts`).
 */
function overlapAlongY(grid: Grid, spacing: number): Grid {
  const { rows, cols, data, spec } = grid;
  const out = new Float64Array(rows * cols);
  const kMax = Math.ceil((rows * spec.cellSize) / spacing) + 1;
  for (let k = -kMax; k <= kMax; k++) {
    const shiftRows = Math.round((k * spacing) / spec.cellSize);
    for (let rt = 0; rt < rows; rt++) {
      const rs = rt - shiftRows;
      if (rs < 0 || rs >= rows) continue;
      const tBase = rt * cols;
      const sBase = rs * cols;
      for (let c = 0; c < cols; c++) out[tBase + c]! += data[sBase + c]!;
    }
  }
  return { spec, cols, rows, data: out };
}

/** Suavização 3×3 (box blur) só para visualização — atenua o ruído de partículas. */
function smooth(grid: Grid): Grid {
  const { rows, cols, data, spec } = grid;
  const out = new Float64Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= rows) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          if (cc < 0 || cc >= cols) continue;
          sum += data[rr * cols + cc]!;
          count++;
        }
      }
      out[r * cols + c] = sum / count;
    }
  }
  return { spec, cols, rows, data: out };
}

/** Intervalo [min, max] dos valores de várias grelhas (para a escala de cor). */
function dataRange(grids: Grid[]): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const g of grids) {
    for (let i = 0; i < g.data.length; i++) {
      const v = g.data[i]!;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min)) return { min: 0, max: 1 };
  return { min, max: max > min ? max : min + 1 };
}

/** Tudo o que a UI desenha a partir de um conjunto de inputs. */
export interface SimResult {
  /** Footprint 2D de uma passagem isolada (mm), suavizada para display. */
  passGrid: Grid;
  /** Mapa 2D do campo (faixas sobrepostas a `S`), mesma unidade e escala. */
  fieldGrid: Grid;
  /** Escala de cor partilhada pelas duas vistas (min–max dos dados atuais). */
  colorMin: number;
  colorMax: number;
  /** Vetor do vento descendente (downwind), m/s. */
  windVec: Vec2;
  /** CU de Christiansen, %. */
  cu: number;
  /** DU low-quarter, fração [0,1]. */
  du: number;
  /** Aplicação média no campo, mm. */
  meanDepth: number;
  /** Perda por vento (WDEL) aplicada, fração [0,0.4]. */
  loss: number;
}

/** Corre toda a cadeia do motor para os inputs dados. */
export function simulate(
  inputs: SimInputs,
  params: ModelParams = PRIOR_PARAMS,
  machine = DEFAULT_MACHINE,
): SimResult {
  // Pipeline autoritativo (o MESMO da varredura horária): deposit → D(y) →
  // field → uniformity + perda. Devolve também a footprint 2D para o heatmap.
  const evalResult = evaluateUniformity({
    machine,
    drift: params.drift,
    loss: params.loss,
    setup: {
      pressureBar: inputs.pressureBar,
      spacing: inputs.spacing,
      marchSpeed: inputs.marchSpeed,
      faixaBearingDeg: inputs.faixaBearingDeg,
    },
    wind: { speed: inputs.windSpeed, fromDeg: inputs.windFromDeg },
    particles: PARTICLES,
    gridN: GRID_N,
    stripSamples: STRIP_SAMPLES,
    seed: SEED,
  });

  const windVec = relativeWindVector(inputs.windSpeed, inputs.windFromDeg, inputs.faixaBearingDeg);

  // Vistas: footprint isolada e campo sobreposto, na mesma unidade e escala.
  const passGrid = smooth(evalResult.grid);
  const fieldGrid = smooth(overlapAlongY(evalResult.grid, inputs.spacing));
  const { min, max } = dataRange([passGrid, fieldGrid]);

  return {
    passGrid,
    fieldGrid,
    colorMin: min,
    colorMax: max,
    windVec,
    cu: evalResult.cu,
    du: evalResult.du,
    meanDepth: evalResult.meanDepth,
    loss: evalResult.loss,
  };
}

/** Resolução da grelha do campo finito (células no maior lado). */
export const FIELD_GRID_N = 100;

/** Inputs para a simulação de campo finito (SI + graus). */
export interface FieldSimInputs {
  wind: { speed: number; fromDeg: number };
  pressureBar: number;
  marchSpeed: number;
  spacing: number;
  bearingDeg: number;
  offset: number;
  width: number;
  length: number;
  targetDose: number;
  /** Partículas por passagem (reduzir durante o arraste, refinar ao soltar). */
  particlesPerPass: number;
}

/** Gamas varridas pelo otimizador de layout (Fase B). */
export const OPTIMIZE_RANGES: OptimizeRanges = {
  orientation: { min: 0, max: 175, coarseStep: 15, fineStep: 5, refineSpan: 10 },
  spacing: { min: 40, max: 70, coarseStep: 15, fineStep: 5 },
  offset: { min: 0, max: 20, step: 10 },
};

/** Constrói os parâmetros do otimizador a partir do campo/base + vento de projeto. */
export function buildOptimizeParams(o: {
  width: number;
  length: number;
  pressureBar: number;
  marchSpeed: number;
  targetDose: number;
  designWind: { speed: number; fromDeg: number };
  params?: ModelParams;
}): OptimizeParams {
  const params = o.params ?? PRIOR_PARAMS;
  return {
    width: o.width,
    length: o.length,
    base: { pressureBar: o.pressureBar, marchSpeed: o.marchSpeed, targetDose: o.targetDose },
    designWind: o.designWind,
    ranges: OPTIMIZE_RANGES,
    config: {
      machine: DEFAULT_MACHINE,
      drift: params.drift,
      loss: params.loss,
      coarseParticles: 4000,
      fineParticles: 20000,
      gridN: FIELD_GRID_N,
      seed: SEED,
      topN: 5,
    },
  };
}

/** Simula o campo finito com o setup atual (Fase A: layout vem dos inputs). */
export function simulateField(
  i: FieldSimInputs,
  params: ModelParams = PRIOR_PARAMS,
  machine = DEFAULT_MACHINE,
): FieldResult {
  return simulateFiniteField(
    {
      width: i.width,
      length: i.length,
      spacing: i.spacing,
      offset: i.offset,
      bearingDeg: i.bearingDeg,
    },
    { pressureBar: i.pressureBar, marchSpeed: i.marchSpeed, wind: i.wind },
    {
      machine,
      drift: params.drift,
      loss: params.loss,
      particlesPerPass: i.particlesPerPass,
      gridN: FIELD_GRID_N,
      seed: SEED,
    },
    { targetDose: i.targetDose },
  );
}
