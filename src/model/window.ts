/**
 * Janelas de rega baseadas no MODELO (puro, testável, sem React).
 *
 * Para cada hora prevista corre o MESMO pipeline de uniformidade que alimenta o
 * CU/DU ao vivo — `deposit` → colapso `D(y)` → `field` → `uniformity` + perda
 * (WDEL) — e classifica as condições (`thresholds.ts`). Depois encontra o melhor
 * bloco contíguo de horas aceitáveis para uma posição de rega.
 *
 * A direção do vento entra RELATIVA ao rumo das faixas, seguindo a convenção do
 * CLAUDE.md §6 (direção "de onde sopra" → vetor para onde vai, `+180°`). Essa
 * conversão vive só aqui, em `relativeWindVector`. Reutiliza a física já validada
 * de `model/` sem a alterar.
 */

import { depositPass, windLoss } from "./deposit.js";
import { combineField } from "./field.js";
import { stillAirRadius } from "./jet.js";
import { classify, type WindowStatus } from "./thresholds.js";
import type {
  DriftParams,
  Grid,
  LossParams,
  MachineProfile,
  TransversalProfile,
  Vec2,
} from "./types.js";
import { christiansenCU, distributionUniformity, mean } from "./uniformity.js";

/** Vento de uma hora. */
export interface HourWind {
  /** Módulo, m/s. */
  speed: number;
  /** Direção DE ONDE sopra, graus de bússola. */
  fromDeg: number;
}

/** Setup que afeta a uniformidade (entradas do utilizador). */
export interface WindowSetup {
  pressureBar: number;
  /** Espaçamento entre faixas `S`, m. */
  spacing: number;
  /** Velocidade de marcha `u`, m/s. */
  marchSpeed: number;
  /** Rumo das faixas (direção de marcha), graus de bússola. */
  faixaBearingDeg: number;
}

/** Configuração da máquina/numérica para a varredura (passada pela borda). */
export interface ScanConfig {
  machine: MachineProfile;
  drift: DriftParams;
  loss: LossParams;
  /** Nº de partículas (reduzido na varredura; alta fidelidade só no heatmap). */
  particles: number;
  gridN?: number;
  stripSamples?: number;
  dwell?: number;
  seed?: number;
}

const DEFAULT_GRID_N = 132;
const DEFAULT_STRIP_SAMPLES = 240;
const DEFAULT_DWELL = 1;
const DEFAULT_SEED = 1;

/**
 * Vetor do vento descendente (downwind) RELATIVO ao rumo das faixas, no
 * referencial da marcha: x = ao longo da marcha, y = transversal (perpendicular).
 *
 * Convenção (CLAUDE.md §6): direção para onde o vento VAI = `fromDeg + 180°`.
 * O ângulo relevante é o do vento menos o rumo das faixas: vento de través
 * (≈ ±90°) dá componente transversal `y` máxima — é o que distorce mais a
 * uniformidade; vento de frente/cauda (≈ 0°/180°) fica ao longo de `x` e quase
 * não afeta `D(y)`.
 */
export function relativeWindVector(speed: number, fromDeg: number, bearingDeg: number): Vec2 {
  const downwind = ((fromDeg + 180) * Math.PI) / 180;
  const bearing = (bearingDeg * Math.PI) / 180;
  const rel = downwind - bearing;
  return { x: speed * Math.cos(rel), y: speed * Math.sin(rel) };
}

/**
 * Colapsa a footprint 2D ao longo do eixo de marcha (x) no perfil transversal
 * `D(y)` em mm (`D = (1/u)·∫ I dx`): marcha mais lenta ⇒ mais água por área.
 */
export function collapseToProfile(
  grid: Grid,
  marchSpeed: number,
  dwell = DEFAULT_DWELL,
): TransversalProfile {
  const { rows, cols, data, spec } = grid;
  const u = Math.max(marchSpeed, 1e-6);
  const scale = spec.cellSize / (u * dwell);
  const depth = new Float64Array(rows);
  for (let r = 0; r < rows; r++) {
    let sum = 0;
    const base = r * cols;
    for (let c = 0; c < cols; c++) sum += data[base + c]!;
    depth[r] = sum * scale;
  }
  return { yMin: spec.yMin + 0.5 * spec.cellSize, dy: spec.cellSize, depth };
}

/** Parâmetros de uma avaliação de uniformidade. */
export interface UniformityParams {
  machine: MachineProfile;
  drift: DriftParams;
  loss: LossParams;
  setup: WindowSetup;
  wind: HourWind;
  particles: number;
  gridN?: number;
  stripSamples?: number;
  dwell?: number;
  seed?: number;
}

/** Resultado de uma avaliação de uniformidade. */
export interface UniformityResult {
  du: number;
  cu: number;
  loss: number;
  meanDepth: number;
  /** Footprint 2D de uma passagem (a UI pode reaproveitá-la para o heatmap). */
  grid: Grid;
}

/**
 * Pipeline de uniformidade autoritativo, partilhado pelo heatmap ao vivo e pela
 * varredura da previsão: deposita uma passagem, colapsa em `D(y)`, sobrepõe as
 * faixas (`field.ts`) e calcula CU/DU (`uniformity.ts`) + perda.
 */
export function evaluateUniformity(p: UniformityParams): UniformityResult {
  const dwell = p.dwell ?? DEFAULT_DWELL;
  const gridN = p.gridN ?? DEFAULT_GRID_N;
  const windVec = relativeWindVector(p.wind.speed, p.wind.fromDeg, p.setup.faixaBearingDeg);
  const lossFrac = windLoss(p.wind.speed, p.loss);
  const R0 = stillAirRadius(p.setup.pressureBar, p.machine.rangeCoeff);
  const half = R0 + p.drift.kappa * p.wind.speed + 5;
  const cellSize = (2 * half) / gridN;

  const { grid } = depositPass({
    machine: p.machine,
    pressureBar: p.setup.pressureBar,
    drift: p.drift,
    wind: windVec,
    grid: { cellSize, xMin: -half, xMax: half, yMin: -half, yMax: half },
    particles: p.particles,
    dwell,
    loss: lossFrac,
    sectorCenter: 0,
    seed: p.seed ?? DEFAULT_SEED,
  });

  const profile = collapseToProfile(grid, p.setup.marchSpeed, dwell);
  const strip = combineField(profile, p.setup.spacing, p.stripSamples ?? DEFAULT_STRIP_SAMPLES);
  return {
    du: distributionUniformity(strip.z),
    cu: christiansenCU(strip.z),
    loss: lossFrac,
    meanDepth: mean(strip.z),
    grid,
  };
}

/** Avaliação classificada de uma hora. */
export interface HourEvaluation {
  du: number;
  loss: number;
  status: WindowStatus;
}

/** Avalia e classifica uma hora da previsão (varredura, partículas reduzidas). */
export function evaluateHour(
  setup: WindowSetup,
  wind: HourWind,
  config: ScanConfig,
): HourEvaluation {
  const r = evaluateUniformity({
    machine: config.machine,
    drift: config.drift,
    loss: config.loss,
    setup,
    wind,
    particles: config.particles,
    ...(config.gridN !== undefined ? { gridN: config.gridN } : {}),
    ...(config.stripSamples !== undefined ? { stripSamples: config.stripSamples } : {}),
    ...(config.dwell !== undefined ? { dwell: config.dwell } : {}),
    ...(config.seed !== undefined ? { seed: config.seed } : {}),
  });
  return { du: r.du, loss: r.loss, status: classify(r.du, r.loss) };
}

/** Bloco contíguo recomendado para uma posição de rega. */
export interface RecommendedBlock {
  /** Índice da 1.ª hora (inclusivo). */
  startIdx: number;
  /** Índice a seguir à última hora (exclusivo). */
  endIdx: number;
  /** Duração em horas (`endIdx − startIdx`). */
  hours: number;
  /** DU médio do bloco. */
  avgDu: number;
  /** Perda média do bloco (fração). */
  avgLoss: number;
  /** Nº de horas amarelas incluídas. */
  yellowCount: number;
}

/**
 * Critério de comparação entre blocos candidatos (todos com duração suficiente
 * e sem horas vermelhas):
 *
 *   1) menos horas amarelas  (verde conta sempre, amarelo só se necessário);
 *   2) maior duração         (o mais longo);
 *   3) melhor DU médio;
 *   4) mais cedo.
 *
 * Assim um bloco só estende para amarelo quando o verde não chega à duração
 * mínima, e entre blocos igualmente "verdes" escolhe o mais longo.
 */
function isBetter(a: RecommendedBlock, b: RecommendedBlock | null): boolean {
  if (!b) return true;
  if (a.yellowCount !== b.yellowCount) return a.yellowCount < b.yellowCount;
  if (a.hours !== b.hours) return a.hours > b.hours;
  if (Math.abs(a.avgDu - b.avgDu) > 1e-9) return a.avgDu > b.avgDu;
  return a.startIdx < b.startIdx;
}

/**
 * Encontra o melhor BLOCO contíguo de horas aceitáveis (sem vermelho) com
 * duração ≥ à duração de uma posição de rega (`positionHours`, em horas).
 *
 * Devolve `null` se nenhum bloco aceitável atinge a duração mínima.
 */
export function bestBlock(
  evals: HourEvaluation[],
  positionHours: number,
): RecommendedBlock | null {
  const minLen = Math.max(1, Math.ceil(positionHours));
  const n = evals.length;
  let best: RecommendedBlock | null = null;

  for (let i = 0; i < n; i++) {
    if (evals[i]!.status === "red") continue;
    let sumDu = 0;
    let sumLoss = 0;
    let yellow = 0;
    for (let j = i; j < n && evals[j]!.status !== "red"; j++) {
      sumDu += evals[j]!.du;
      sumLoss += evals[j]!.loss;
      if (evals[j]!.status === "yellow") yellow++;
      const len = j - i + 1;
      if (len >= minLen) {
        const cand: RecommendedBlock = {
          startIdx: i,
          endIdx: j + 1,
          hours: len,
          avgDu: sumDu / len,
          avgLoss: sumLoss / len,
          yellowCount: yellow,
        };
        if (isBetter(cand, best)) best = cand;
      }
    }
  }
  return best;
}
