/**
 * Fase B — otimizador de layout das faixas (puro, testável, sem React).
 *
 * Varre orientação × espaçamento × offset para um VENTO DE PROJETO, corre o
 * campo finito (`field2d.ts`) e pontua com `score.ts` (DU dominante). Reutiliza
 * ambos SEM os alterar.
 *
 * Busca COARSE-TO-FINE para gerir a performance:
 *   1. Passe grosseiro orientação × S × offset (15° em 15°), partículas REDUZIDAS.
 *   2. Refina o S (e o offset) à volta do melhor, na orientação do passe grosseiro.
 *   3. Varre TODA a orientação em passos de `fineStep`° com S/offset fixos: dá a
 *      curva limpa e o ótimo de orientação.
 *   4. Só o VENCEDOR é reavaliado a ALTA fidelidade.
 *
 * Devolve: melhor combinação + métricas, ranking dos N melhores, e a curva de
 * score em função da orientação (para gráfico).
 */

import { simulateFiniteField } from "./field2d.js";
import { DEFAULT_SCORE_WEIGHTS, score, type ScoreWeights } from "./score.js";
import type { DriftParams, LossParams, MachineProfile } from "./types.js";

/** Gama de orientação a varrer (graus). */
export interface OrientationRange {
  min: number;
  max: number;
  coarseStep: number;
  fineStep: number;
  refineSpan: number;
}
/** Gama de espaçamento a varrer (m). */
export interface SpacingRange {
  min: number;
  max: number;
  coarseStep: number;
  fineStep: number;
}
/** Gama de offset a varrer (m). */
export interface OffsetRange {
  min: number;
  max: number;
  step: number;
}
export interface OptimizeRanges {
  orientation: OrientationRange;
  spacing: SpacingRange;
  offset: OffsetRange;
}

/** Máquina + parâmetros numéricos da otimização. */
export interface OptimizeConfig {
  machine: MachineProfile;
  drift: DriftParams;
  loss: LossParams;
  /** Partículas por passagem no varrimento (reduzido). */
  coarseParticles: number;
  /** Partículas por passagem na avaliação final do vencedor (alta fidelidade). */
  fineParticles: number;
  gridN?: number;
  seed?: number;
  weights?: ScoreWeights;
  topN?: number;
}

/** Tudo o que o otimizador precisa. */
export interface OptimizeParams {
  width: number;
  length: number;
  base: { pressureBar: number; marchSpeed: number; targetDose: number };
  designWind: { speed: number; fromDeg: number };
  ranges: OptimizeRanges;
  config: OptimizeConfig;
}

/** Um layout avaliado. */
export interface LayoutCandidate {
  orientation: number;
  spacing: number;
  offset: number;
  score: number;
  du: number;
  coverage: number;
  waste: number;
}

/** Ponto da curva score-vs-orientação. */
export interface OrientationScore {
  orientation: number;
  score: number;
}

/** Resultado da otimização. */
export interface OptimizeResult {
  /** Melhor combinação. `score` é comparável (fidelidade do varrimento); as
   *  métricas DU/cobertura/desperdício são de ALTA fidelidade (para o cartão). */
  best: LayoutCandidate;
  /** Top N combinações (fidelidade do varrimento). */
  ranking: LayoutCandidate[];
  /** Curva de score em função da orientação (melhor sobre S/offset por orientação). */
  curve: OrientationScore[];
  /** Vento de projeto usado. */
  designWind: { speed: number; fromDeg: number };
}

/** Sequência inclusiva em `[min, max]` (sem ultrapassar) em passos de `step`. */
function seq(min: number, max: number, step: number): number[] {
  if (step <= 0 || max < min) return [min];
  const out: number[] = [];
  const n = Math.floor((max - min) / step + 1e-9);
  for (let i = 0; i <= n; i++) out.push(min + i * step);
  return out;
}

/** Offsets válidos para um espaçamento `S` (offset tem de ser `< S`). */
function offsetsFor(range: OffsetRange, spacing: number): number[] {
  const valid = seq(range.min, range.max, range.step).filter((o) => o < spacing);
  return valid.length > 0 ? valid : [0];
}

/** Avalia um layout: corre o campo finito e pontua. Puro. */
export function scoreLayout(
  params: OptimizeParams,
  combo: { orientation: number; spacing: number; offset: number },
  particles: number,
): { score: number; du: number; coverage: number; waste: number } {
  const { config } = params;
  const res = simulateFiniteField(
    {
      width: params.width,
      length: params.length,
      spacing: combo.spacing,
      offset: combo.offset,
      bearingDeg: combo.orientation,
    },
    {
      pressureBar: params.base.pressureBar,
      marchSpeed: params.base.marchSpeed,
      wind: params.designWind,
    },
    {
      machine: config.machine,
      drift: config.drift,
      loss: config.loss,
      particlesPerPass: particles,
      ...(config.gridN !== undefined ? { gridN: config.gridN } : {}),
      ...(config.seed !== undefined ? { seed: config.seed } : {}),
    },
    { targetDose: params.base.targetDose },
  );
  const m = res.metrics;
  const s = score({ du: m.du, coverage: m.coverage, waste: m.waste }, config.weights ?? DEFAULT_SCORE_WEIGHTS);
  return { score: s, du: m.du, coverage: m.coverage, waste: m.waste };
}

/** Progresso reportado como fração [0,1]. */
export type ProgressFn = (fraction: number) => void;

/**
 * Corre a otimização coarse-to-fine. Se `onProgress` for dado, é chamado ao
 * longo do varrimento (para barra de progresso; ideal correr num Web Worker).
 */
export function optimizeLayout(params: OptimizeParams, onProgress?: ProgressFn): OptimizeResult {
  const { ranges, config } = params;
  const coarseP = config.coarseParticles;
  const topN = config.topN ?? 5;

  const orientCoarse = seq(ranges.orientation.min, ranges.orientation.max, ranges.orientation.coarseStep);
  const spacingCoarse = seq(ranges.spacing.min, ranges.spacing.max, ranges.spacing.coarseStep);

  const all: LayoutCandidate[] = [];

  // --- 1. Passe grosseiro conjunto: orientação × S × offset (partículas reduzidas).
  for (let oi = 0; oi < orientCoarse.length; oi++) {
    const o = orientCoarse[oi]!;
    for (const s of spacingCoarse) {
      for (const off of offsetsFor(ranges.offset, s)) {
        const r = scoreLayout(params, { orientation: o, spacing: s, offset: off }, coarseP);
        all.push({ orientation: o, spacing: s, offset: off, ...r });
      }
    }
    onProgress?.((0.5 * (oi + 1)) / orientCoarse.length);
  }
  const coarseBest = all.reduce((a, b) => (b.score > a.score ? b : a));

  // --- 2. Refina o espaçamento à volta do melhor (na orientação grosseira ótima).
  const sLo = Math.max(ranges.spacing.min, coarseBest.spacing - ranges.spacing.coarseStep);
  const sHi = Math.min(ranges.spacing.max, coarseBest.spacing + ranges.spacing.coarseStep);
  const spacingFine = seq(sLo, sHi, ranges.spacing.fineStep);
  let layoutBest = coarseBest;
  for (const s of spacingFine) {
    for (const off of offsetsFor(ranges.offset, s)) {
      const r = scoreLayout(params, { orientation: coarseBest.orientation, spacing: s, offset: off }, coarseP);
      const cand: LayoutCandidate = { orientation: coarseBest.orientation, spacing: s, offset: off, ...r };
      all.push(cand);
      if (cand.score > layoutBest.score) layoutBest = cand;
    }
  }
  onProgress?.(0.65);

  // --- 3. Curva score-vs-orientação com S/offset FIXOS no melhor (isola a
  //        orientação → curva limpa). O ótimo de orientação sai daqui.
  const bestS = layoutBest.spacing;
  const bestOff = layoutBest.offset;
  const orientFine = seq(ranges.orientation.min, ranges.orientation.max, ranges.orientation.fineStep);
  const curve: OrientationScore[] = [];
  let winner = layoutBest;
  for (let oi = 0; oi < orientFine.length; oi++) {
    const o = orientFine[oi]!;
    const r = scoreLayout(params, { orientation: o, spacing: bestS, offset: bestOff }, coarseP);
    const cand: LayoutCandidate = { orientation: o, spacing: bestS, offset: bestOff, ...r };
    all.push(cand);
    curve.push({ orientation: o, score: r.score });
    if (cand.score > winner.score) winner = cand;
    onProgress?.(0.65 + (0.3 * (oi + 1)) / orientFine.length);
  }

  // --- 4. Só o vencedor é reavaliado a ALTA fidelidade (métricas do cartão).
  const hi = scoreLayout(
    params,
    { orientation: winner.orientation, spacing: winner.spacing, offset: winner.offset },
    config.fineParticles,
  );
  onProgress?.(1);

  const best: LayoutCandidate = {
    orientation: winner.orientation,
    spacing: winner.spacing,
    offset: winner.offset,
    score: winner.score, // comparável com curve/ranking (mesma fidelidade)
    du: hi.du,
    coverage: hi.coverage,
    waste: hi.waste,
  };

  return { best, ranking: topRanking(all, topN), curve, designWind: params.designWind };
}

/** Top N por score, sem duplicados de (orientação, S, offset). */
function topRanking(all: LayoutCandidate[], n: number): LayoutCandidate[] {
  const sorted = [...all].sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const out: LayoutCandidate[] = [];
  for (const c of sorted) {
    const key = `${c.orientation}|${c.spacing}|${c.offset}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
    if (out.length >= n) break;
  }
  return out;
}
