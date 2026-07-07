/**
 * Campo FINITO (evolução do motor, puro e testável).
 *
 * Ao contrário de `field.ts` (faixas infinitas, perfil `z(y)` periódico), aqui
 * o campo é um retângulo real: dispõem-se as faixas dentro dele e simulam-se
 * PASSAGENS DE COMPRIMENTO FINITO (com início e fim). A deposição acumula-se
 * numa grelha 2D que cobre o campo + uma margem (o canhão molha para fora do
 * contorno). Recorta-se ao contorno para as métricas e mede-se o desperdício.
 *
 * Reutiliza a física já validada SEM a alterar: `makeRadialSampler` (radial),
 * `driftVector` (drift), `stillAirRadius` (jet), `windLoss` (deposit) e
 * `relativeWindVector` (window). A deposição é o mesmo método de partículas,
 * agora com o canhão a percorrer uma linha finita em vez de estacionário.
 *
 * Referencial LOCAL do campo: x = transversal às faixas (`t`), ao longo da
 * largura; y = longitudinal (`l`), ao longo das faixas. O vento entra já
 * resolvido relativo ao rumo das faixas (x = ao longo da marcha, y = transversal).
 */

import { createGrid, mulberry32, windLoss } from "./deposit.js";
import { driftVector } from "./drift.js";
import { stillAirRadius } from "./jet.js";
import { makeRadialSampler } from "./radial.js";
import type { DriftParams, Grid, LossParams, MachineProfile } from "./types.js";
import { christiansenCU, distributionUniformity, mean } from "./uniformity.js";
import { relativeWindVector } from "./window.js";

/** Disposição das faixas dentro do campo (metros e graus). */
export interface FieldLayout {
  /** Largura transversal às faixas, m. */
  width: number;
  /** Comprimento ao longo das faixas, m. */
  length: number;
  /** Espaçamento entre faixas `S`, m. */
  spacing: number;
  /** Offset transversal da primeira faixa, m. */
  offset: number;
  /** Rumo das faixas (direção de marcha), graus de bússola. */
  bearingDeg: number;
  /** Comprimento de cada passagem, m (default = `length`). Passagens finitas. */
  passLength?: number;
}

/** Condições de operação. */
export interface FieldConditions {
  pressureBar: number;
  marchSpeed: number;
  wind: { speed: number; fromDeg: number };
}

/** Configuração da máquina/numérica. */
export interface FieldSimConfig {
  machine: MachineProfile;
  drift: DriftParams;
  loss: LossParams;
  /** Partículas por passagem (reduzir durante o arraste). */
  particlesPerPass: number;
  /** Nº de células no maior lado da grelha (resolução). */
  gridN?: number;
  seed?: number;
  /** Margem além do campo, m (default = R0 + deriva máx + folga). */
  margin?: number;
}

/** Opções das métricas de recorte. */
export interface FieldMetricsOptions {
  /** Dose alvo, mm. */
  targetDose: number;
  /** Limiar de cobertura, mm (default = `targetDose / 2`). */
  coverageThreshold?: number;
}

/** Métricas do campo recortado ao contorno. */
export interface FieldMetrics {
  /** CU de Christiansen sobre as células interiores, %. */
  cu: number;
  /** DU low-quarter sobre as células interiores, [0,1]. */
  du: number;
  /** Fração da área do campo com profundidade ≥ limiar, [0,1]. */
  coverage: number;
  /** Água depositada fora do contorno / água aplicada, [0,1]. */
  waste: number;
  /** Aplicação média interior, mm. */
  meanInside: number;
  /** Volume aplicado (antes de perdas), m³. */
  appliedVolume: number;
  /** Volume depositado dentro do contorno, m³. */
  depositedInside: number;
  /** Volume depositado fora do contorno, m³. */
  depositedOutside: number;
  /** Nº de faixas dispostas no campo. */
  faixas: number;
  /** Partículas que caíram fora da grelha (deve ser 0 com margem suficiente). */
  escaped: number;
}

/** Resultado da simulação de campo finito. */
export interface FieldResult {
  /** Grelha 2D de aplicação (mm), campo + margem. `x = t`, `y = l`. */
  grid: Grid;
  /** Retângulo do campo em coords locais (para recorte/desenho). */
  fieldRect: { xMin: number; xMax: number; yMin: number; yMax: number };
  metrics: FieldMetrics;
}

const DEFAULT_GRID_N = 120;
const SECTOR_CENTER = 0; // setor centrado no +x (ao longo da marcha)

/** Posições transversais das faixas dentro de `[0, width]`, a partir de `offset`. */
export function faixaPositions(width: number, spacing: number, offset: number): number[] {
  const positions: number[] = [];
  if (spacing <= 0) return positions;
  for (let t = offset; t <= width + 1e-9; t += spacing) {
    if (t >= -1e-9) positions.push(t);
  }
  return positions;
}

/**
 * Simula o campo finito: dispõe as faixas, corre uma passagem de comprimento
 * finito por faixa (canhão a percorrer a linha, posição uniforme = velocidade
 * constante), acumula na grelha e devolve grelha + métricas recortadas.
 */
export function simulateFiniteField(
  layout: FieldLayout,
  conditions: FieldConditions,
  config: FieldSimConfig,
  options: FieldMetricsOptions,
): FieldResult {
  const { machine } = config;
  const R0 = stillAirRadius(conditions.pressureBar, machine.rangeCoeff);
  const windVec = relativeWindVector(conditions.wind.speed, conditions.wind.fromDeg, layout.bearingDeg);
  const lossFrac = windLoss(conditions.wind.speed, config.loss);
  const maxDrift = config.drift.kappa * conditions.wind.speed;
  const margin = config.margin ?? R0 + maxDrift + 2;
  const gridN = config.gridN ?? DEFAULT_GRID_N;

  // Passagem finita, centrada ao longo do comprimento (pode passar dos topos).
  const passLength = layout.passLength ?? layout.length;
  const passStart = (layout.length - passLength) / 2;
  const passEnd = passStart + passLength;
  const u = Math.max(conditions.marchSpeed, 1e-6);

  // Grelha local: cobre o campo E a passagem, mais a margem (o canhão molha
  // para fora do contorno e pode arrancar/parar para lá dos topos).
  const lLow = Math.min(0, passStart) - margin;
  const lHigh = Math.max(layout.length, passEnd) + margin;
  const spanT = layout.width + 2 * margin;
  const spanL = lHigh - lLow;
  const cellSize = Math.max(spanT, spanL) / gridN;
  const grid = createGrid({
    cellSize,
    xMin: -margin,
    xMax: layout.width + margin,
    yMin: lLow,
    yMax: lHigh,
  });
  const { cols, rows, data, spec } = grid;

  const faixas = faixaPositions(layout.width, layout.spacing, layout.offset);
  const sampler = makeRadialSampler(R0, machine.m, machine.n);
  const rng = mulberry32(config.seed ?? 1);

  // Água por passagem: Q·(duração)·(1−perda), repartida por M partículas.
  const cellArea = cellSize * cellSize;
  const appliedPerPass = machine.flow * (passLength / u); // m³ antes de perdas
  const depositedPerPass = appliedPerPass * (1 - lossFrac);
  const depthPerParticleMm = (depositedPerPass / config.particlesPerPass / cellArea) * 1e3;

  let escaped = 0;
  for (const faixaT of faixas) {
    for (let i = 0; i < config.particlesPerPass; i++) {
      const r = sampler(rng());
      const theta = SECTOR_CENTER + (rng() - 0.5) * machine.sector;
      const d = driftVector(r, R0, config.drift, windVec);
      const along = r * Math.cos(theta) + d.x; // ao longo da marcha (l)
      const trans = r * Math.sin(theta) + d.y; // transversal (t)
      const gunL = passStart + rng() * passLength;
      const worldT = faixaT + trans;
      const worldL = gunL + along;

      const col = Math.floor((worldT - spec.xMin) / cellSize);
      const row = Math.floor((worldL - spec.yMin) / cellSize);
      if (col < 0 || col >= cols || row < 0 || row >= rows) {
        escaped++;
        continue;
      }
      data[row * cols + col]! += depthPerParticleMm;
    }
  }

  const metrics = computeMetrics(grid, layout, {
    appliedVolume: faixas.length * appliedPerPass,
    faixas: faixas.length,
    escaped,
    ...options,
  });

  return {
    grid,
    fieldRect: { xMin: 0, xMax: layout.width, yMin: 0, yMax: layout.length },
    metrics,
  };
}

/** Recorta a grelha ao contorno do campo e calcula as métricas. */
function computeMetrics(
  grid: Grid,
  layout: FieldLayout,
  ctx: {
    appliedVolume: number;
    faixas: number;
    escaped: number;
    targetDose: number;
    coverageThreshold?: number;
  },
): FieldMetrics {
  const { cols, rows, data, spec } = grid;
  const cellSize = spec.cellSize;
  const cellArea = cellSize * cellSize;
  const threshold = ctx.coverageThreshold ?? ctx.targetDose / 2;

  const insideDepths: number[] = [];
  let sumOutsideMm = 0;
  let covered = 0;

  for (let row = 0; row < rows; row++) {
    const l = spec.yMin + (row + 0.5) * cellSize;
    const insideL = l >= 0 && l <= layout.length;
    for (let col = 0; col < cols; col++) {
      const t = spec.xMin + (col + 0.5) * cellSize;
      const depth = data[row * cols + col]!;
      const inside = insideL && t >= 0 && t <= layout.width;
      if (inside) {
        insideDepths.push(depth);
        if (depth >= threshold) covered++;
      } else {
        sumOutsideMm += depth;
      }
    }
  }

  const depositedInside = mean(insideDepths) * insideDepths.length * 1e-3 * cellArea;
  const depositedOutside = sumOutsideMm * 1e-3 * cellArea;

  return {
    cu: christiansenCU(insideDepths),
    du: distributionUniformity(insideDepths),
    coverage: insideDepths.length > 0 ? covered / insideDepths.length : 0,
    waste: ctx.appliedVolume > 0 ? depositedOutside / ctx.appliedVolume : 0,
    meanInside: mean(insideDepths),
    appliedVolume: ctx.appliedVolume,
    depositedInside,
    depositedOutside,
    faixas: ctx.faixas,
    escaped: ctx.escaped,
  };
}
