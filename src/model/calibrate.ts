/**
 * Calibração de `θ = (κ, p, L0, L1)` a partir de ensaios de baldes (catch-cans).
 *
 * Ensaio (ISO 8224-1 para enroladores): uma linha de baldes perpendicular à
 * faixa; a máquina passa por cima e cada balde mede a lâmina `D(y)` à sua
 * distância `y` da linha de marcha (y > 0 = à DIREITA do sentido de marcha, o
 * mesmo referencial de `relativeWindVector`). É exatamente o perfil transversal
 * que o motor produz com `collapseToProfile`.
 *
 * Método (ver DECISIONS.md › Calibração):
 *
 * 1. PERFIL DETERMINÍSTICO. Em vez de partículas aleatórias, usa-se uma rede de
 *    Fibonacci (baixa discrepância) em (raio, ângulo), com o raio pela CDF
 *    inversa da forma `g(r)` (`makeRadialSampler`) e a deriva de `driftVector` —
 *    a física validada é reutilizada, não reescrita. As partículas acumulam-se
 *    só em `y` com pesos lineares (cloud-in-cell). O perfil fica quase sem
 *    ruído e CONTÍNUO em (κ, p), o que o otimizador precisa.
 *
 * 2. PROJEÇÃO DE VARIÁVEIS. A perda só escala o perfil: modelo = (1 − ℓ_s)·S_s(y)
 *    com ℓ_s = L0 + L1·w_s. Para (κ, p) fixos, (L0, L1) resolvem-se em forma
 *    fechada (mínimos quadrados lineares 2×2 com limites). O Nelder-Mead só
 *    procura em 2D sobre (κ, p).
 *
 * 3. PRIORS COMO REGULARIZAÇÃO (MAP). Objetivo:
 *      J(θ) = Σ_s Σ_i ((D_modelo − D_obs)/σ_s)² + Σ_j ((θ_j − μ_j)/τ_j)²
 *    Com poucos ensaios, parâmetros que os dados não fixam ficam perto do prior
 *    (e a incerteza posterior mostra-o), em vez de divergirem.
 *
 * 4. INCERTEZA. Aproximação de Laplace: Cov ≈ (JᵀJ)⁻¹ com J o jacobiano (por
 *    diferenças centrais) dos resíduos normalizados, incluindo as linhas do prior.
 *    Vale o que valer o σ assumido: se o ruído real for maior, sai otimista.
 */

import { depositPass, mulberry32, windLoss } from "./deposit.js";
import { driftVector } from "./drift.js";
import { sampleProfile } from "./field.js";
import { stillAirRadius } from "./jet.js";
import { nelderMead } from "./nelderMead.js";
import { makeRadialSampler } from "./radial.js";
import { collapseToProfile, relativeWindVector } from "./window.js";
import type { DriftParams, LossParams, MachineProfile, TransversalProfile, Vec2, Wind } from "./types.js";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

/** Um balde: posição transversal e lâmina recolhida. */
export interface CatchCan {
  /** Distância à linha de marcha, m (> 0 = à direita do sentido de marcha). */
  y: number;
  /** Lâmina recolhida, mm. */
  depthMm: number;
}

/** Um ensaio de baldes (uma passagem sobre uma linha de baldes). */
export interface CatchCanSession {
  name: string;
  pressureBar: number;
  /** Velocidade de marcha, m/s. */
  marchSpeed: number;
  /** Rumo da faixa (sentido de marcha), graus de bússola. */
  bearingDeg: number;
  /** Vento médio durante o ensaio (direção DE ONDE sopra). */
  wind: Wind;
  cans: CatchCan[];
}

/** Vetor de parâmetros calibráveis. */
export interface Theta {
  kappa: number;
  p: number;
  L0: number;
  L1: number;
}

export const THETA_KEYS = ["kappa", "p", "L0", "L1"] as const;
export type ThetaKey = (typeof THETA_KEYS)[number];

/** Desvio-padrão dos priors (o quanto se confia nos valores de partida). */
export const THETA_PRIOR_SD: Theta = { kappa: 1.0, p: 0.25, L0: 0.05, L1: 0.02 };

/** Limites físicos admissíveis. */
export const THETA_LOWER: Theta = { kappa: 0, p: 0.05, L0: 0, L1: 0 };
export const THETA_UPPER: Theta = { kappa: 8, p: 2, L0: 0.4, L1: 0.1 };

export const toDrift = (t: Theta): DriftParams => ({ kappa: t.kappa, p: t.p });
export const toLoss = (t: Theta): LossParams => ({ L0: t.L0, L1: t.L1 });
export const fromParams = (d: DriftParams, l: LossParams): Theta => ({ ...d, ...l });

// ---------------------------------------------------------------------------
// 1. Perfil transversal determinístico
// ---------------------------------------------------------------------------

/** Conjugado da razão de ouro — gera a rede de Fibonacci. */
const GOLDEN = 0.6180339887498949;

/**
 * Núcleo pré-calculado de um ensaio: posições das partículas SEM vento e os
 * raios em ar parado. Muda só com a máquina/pressão/marcha/vento — não com θ —
 * por isso calcula-se uma vez e reaproveita-se em todas as avaliações.
 */
export interface ProfileKernel {
  R0: number;
  /** Raio em ar parado de cada partícula, m. */
  r: Float64Array;
  /** Posição transversal sem vento de cada partícula, m. */
  baseY: Float64Array;
  /** Vento relativo à faixa (x = ao longo, y = transversal), m/s. */
  windRel: Vec2;
  /** Módulo do vento, m/s (entra na perda). */
  windSpeed: number;
  /** 1000·Q/u: lâmina·largura (mm·m) de uma passagem sem perdas. */
  scaleMmM: number;
}

/**
 * Prepara o núcleo de um ensaio. `particles` controla a resolução (o erro de
 * uma rede de baixa discrepância cai ~1/M, não ~1/√M como no Monte-Carlo).
 */
export function makeProfileKernel(
  machine: MachineProfile,
  pressureBar: number,
  marchSpeed: number,
  wind: Wind,
  bearingDeg: number,
  particles = 60000,
): ProfileKernel {
  if (particles <= 0) throw new RangeError("particles deve ser > 0");
  if (marchSpeed <= 0) throw new RangeError("marchSpeed deve ser > 0");
  const R0 = stillAirRadius(pressureBar, machine.rangeCoeff);
  const sampler = makeRadialSampler(R0, machine.m, machine.n);
  const r = new Float64Array(particles);
  const baseY = new Float64Array(particles);
  for (let i = 0; i < particles; i++) {
    const ri = sampler((i + 0.5) / particles);
    const frac = (i * GOLDEN) % 1;
    // Mesmo setor que `evaluateUniformity` (centrado em +x, sectorCenter = 0).
    const theta = (frac - 0.5) * machine.sector;
    r[i] = ri;
    baseY[i] = ri * Math.sin(theta);
  }
  return {
    R0,
    r,
    baseY,
    windRel: relativeWindVector(wind.speed, wind.fromDeg, bearingDeg),
    windSpeed: wind.speed,
    scaleMmM: (1000 * machine.flow) / marchSpeed,
  };
}

/**
 * Perfil transversal `D(y)` (mm) de uma passagem para parâmetros de deriva e
 * uma fração de perda dados. Conserva a água: `Σ D·dy = 1000·Q·(1−perda)/u`.
 *
 * @param dy passo da amostragem em y, m (1 m: os baldes ficam a 2–3 m; com
 *   60 000 partículas o erro máximo face a uma referência fina é < 1%).
 */
export function kernelProfile(
  k: ProfileKernel,
  drift: DriftParams,
  lossFrac: number,
  dy = 1,
): TransversalProfile {
  const M = k.r.length;
  const y = new Float64Array(M);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < M; i++) {
    const yi = k.baseY[i]! + driftVector(k.r[i]!, k.R0, drift, k.windRel).y;
    y[i] = yi;
    if (yi < lo) lo = yi;
    if (yi > hi) hi = yi;
  }
  // Amostras centradas em yMin + j·dy; margem de uma amostra de cada lado.
  const yMin = Math.floor(lo / dy) * dy - dy;
  const n = Math.ceil((hi - yMin) / dy) + 2;
  const w = new Float64Array(n);
  for (let i = 0; i < M; i++) {
    const pos = (y[i]! - yMin) / dy;
    const j = Math.floor(pos);
    const f = pos - j;
    w[j]! += 1 - f;
    w[j + 1]! += f;
  }
  const norm = (k.scaleMmM * (1 - lossFrac)) / (M * dy);
  for (let j = 0; j < n; j++) w[j]! *= norm;
  return { yMin, dy, depth: w };
}

// ---------------------------------------------------------------------------
// 2–3. Ajuste
// ---------------------------------------------------------------------------

interface PreparedSession {
  session: CatchCanSession;
  kernel: ProfileKernel;
  canY: Float64Array;
  obs: Float64Array;
  /** Incerteza de medição assumida por balde, mm. */
  sigma: number;
}

/**
 * Incerteza de medição de um balde: 10% da lâmina média do ensaio, com um
 * mínimo de 0.5 mm (leitura de proveta, evaporação, salpicos).
 */
export function sessionSigma(cans: CatchCan[]): number {
  const m = cans.reduce((a, c) => a + c.depthMm, 0) / Math.max(cans.length, 1);
  return Math.max(0.5, 0.1 * m);
}

function prepare(sessions: CatchCanSession[], machine: MachineProfile, particles: number): PreparedSession[] {
  return sessions.map((s) => ({
    session: s,
    kernel: makeProfileKernel(machine, s.pressureBar, s.marchSpeed, s.wind, s.bearingDeg, particles),
    canY: Float64Array.from(s.cans, (c) => c.y),
    obs: Float64Array.from(s.cans, (c) => c.depthMm),
    sigma: sessionSigma(s.cans),
  }));
}

/** Previsão do modelo nos baldes (perda real, com o teto de `windLoss`). */
function predictAtCans(ps: PreparedSession, t: Theta): Float64Array {
  const loss = windLoss(ps.kernel.windSpeed, toLoss(t));
  const prof = kernelProfile(ps.kernel, toDrift(t), loss);
  return Float64Array.from(ps.canY, (y) => sampleProfile(prof, y));
}

/** Somas suficientes do subproblema linear em (L0, L1). */
interface LossSums {
  a11: number;
  a12: number;
  a22: number;
  g1: number;
  g2: number;
  bb: number;
}

/**
 * Resíduo normalizado: r = b − a1·L0 − a2·L1, com
 * a1 = S/σ, a2 = w·S/σ, b = (S − O)/σ  (S = perfil sem perdas no balde).
 */
function lossSums(prep: PreparedSession[], shapes: Float64Array[]): LossSums {
  const s: LossSums = { a11: 0, a12: 0, a22: 0, g1: 0, g2: 0, bb: 0 };
  prep.forEach((ps, k) => {
    const S = shapes[k]!;
    const w = ps.kernel.windSpeed;
    for (let i = 0; i < S.length; i++) {
      const a1 = S[i]! / ps.sigma;
      const a2 = (w * S[i]!) / ps.sigma;
      const b = (S[i]! - ps.obs[i]!) / ps.sigma;
      s.a11 += a1 * a1;
      s.a12 += a1 * a2;
      s.a22 += a2 * a2;
      s.g1 += a1 * b;
      s.g2 += a2 * b;
      s.bb += b * b;
    }
  });
  return s;
}

/**
 * Minimiza em forma fechada, dentro da caixa de limites,
 *   Σ (b − a1·L0 − a2·L1)² + ((L0−μ0)/τ0)² + ((L1−μ1)/τ1)².
 * É uma quadrática convexa: testa-se o ótimo interior e, se sair da caixa,
 * os ótimos 1D em cada aresta e os cantos.
 */
function solveLoss(s: LossSums, prior: Theta): { L0: number; L1: number; value: number } {
  const p0 = 1 / THETA_PRIOR_SD.L0 ** 2;
  const p1 = 1 / THETA_PRIOR_SD.L1 ** 2;
  const H11 = s.a11 + p0;
  const H22 = s.a22 + p1;
  const H12 = s.a12;
  const c1 = s.g1 + p0 * prior.L0;
  const c2 = s.g2 + p1 * prior.L1;
  const value = (L0: number, L1: number) =>
    s.bb - 2 * (L0 * s.g1 + L1 * s.g2) + L0 * L0 * s.a11 + 2 * L0 * L1 * s.a12 + L1 * L1 * s.a22 +
    p0 * (L0 - prior.L0) ** 2 +
    p1 * (L1 - prior.L1) ** 2;

  const lo = THETA_LOWER;
  const hi = THETA_UPPER;
  const inBox = (L0: number, L1: number) =>
    L0 >= lo.L0 && L0 <= hi.L0 && L1 >= lo.L1 && L1 <= hi.L1;
  const clip = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

  const det = H11 * H22 - H12 * H12;
  const L0i = (c1 * H22 - c2 * H12) / det;
  const L1i = (H11 * c2 - H12 * c1) / det;
  if (inBox(L0i, L1i)) return { L0: L0i, L1: L1i, value: value(L0i, L1i) };

  const cands: [number, number][] = [];
  for (const L0 of [lo.L0, hi.L0]) cands.push([L0, clip((c2 - H12 * L0) / H22, lo.L1, hi.L1)]);
  for (const L1 of [lo.L1, hi.L1]) cands.push([clip((c1 - H12 * L1) / H11, lo.L0, hi.L0), L1]);
  let best = { L0: cands[0]![0], L1: cands[0]![1], value: Infinity };
  for (const [L0, L1] of cands) {
    const v = value(L0, L1);
    if (v < best.value) best = { L0, L1, value: v };
  }
  return best;
}

/** Diagnóstico de um parâmetro calibrado. */
export interface ParamEstimate {
  prior: number;
  value: number;
  /** Desvio-padrão posterior (aprox. de Laplace). */
  sd: number;
  priorSd: number;
  /**
   * Quanto os dados informaram o parâmetro (pela redução da incerteza):
   * "dados" (sd < 50% do prior), "parcial" (< 85%) ou "prior" (os dados quase
   * não o fixam — o valor é sobretudo o de partida).
   */
  informedBy: "dados" | "parcial" | "prior";
  /** O ótimo ficou encostado a um limite físico. */
  atBound: boolean;
}

/** Ajuste de um ensaio: dados e curvas para o gráfico. */
export interface SessionFit {
  name: string;
  windSpeed: number;
  /** Componente do vento transversal à faixa, m/s (> 0 = sopra para a direita). */
  crossWind: number;
  canY: number[];
  observed: number[];
  predictedPrior: number[];
  predicted: number[];
  rmsePrior: number;
  rmse: number;
  /** Curvas contínuas (mesmo y) para desenhar. */
  curveY: number[];
  curvePrior: number[];
  curveFit: number[];
}

export interface CalibrationResult {
  theta: Theta;
  prior: Theta;
  params: Record<ThetaKey, ParamEstimate>;
  sessions: SessionFit[];
  rmsePrior: number;
  rmse: number;
  /** Coeficiente de determinação sobre todos os baldes (1 = perfeito). */
  r2: number;
  /**
   * Pares de parâmetros fortemente correlacionados na posterior (|ρ| ≥ 0.9):
   * os dados fixam uma combinação deles, não cada um separadamente (ex.: um só
   * vento → L0 e L1 confundem-se).
   */
  correlations: { a: ThetaKey; b: ThetaKey; rho: number }[];
  nCans: number;
  evals: number;
  converged: boolean;
}

export interface CalibrateOptions {
  /** Partículas por ensaio no núcleo (default 60000). */
  particles?: number;
  /** Avaliações máximas do Nelder-Mead (default 200). */
  maxEvals?: number;
  onProgress?: (fraction: number) => void;
}

const rmseOf = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(s / Math.max(a.length, 1));
};

/** Inversa de uma matriz pequena (Gauss-Jordan com pivotagem parcial). */
export function invert(A: number[][]): number[][] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    if (Math.abs(M[piv]![c]!) < 1e-14) return null;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    const d = M[c]![c]!;
    for (let j = 0; j < 2 * n; j++) M[c]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]!;
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) M[r]![j]! -= f * M[c]![j]!;
    }
  }
  return M.map((row) => row.slice(n));
}

/**
 * Calibra θ contra um conjunto de ensaios de baldes.
 *
 * @param prior valores de partida (média dos priors), normalmente os priors do
 *   CLAUDE.md §3 ou uma calibração anterior.
 */
export function calibrate(
  sessions: CatchCanSession[],
  machine: MachineProfile,
  prior: Theta,
  opts: CalibrateOptions = {},
): CalibrationResult {
  if (sessions.length === 0) throw new RangeError("é preciso pelo menos um ensaio");
  for (const s of sessions) {
    if (s.cans.length < 3) throw new RangeError(`o ensaio "${s.name}" tem menos de 3 baldes`);
  }
  const particles = opts.particles ?? 60000;
  const maxEvals = opts.maxEvals ?? 200;
  const prep = prepare(sessions, machine, particles);
  const report = opts.onProgress ?? (() => {});

  const pk = 1 / THETA_PRIOR_SD.kappa ** 2;
  const pp = 1 / THETA_PRIOR_SD.p ** 2;

  // Perfil sem perdas de cada ensaio nos baldes, para (κ, p).
  const shapesAt = (kappa: number, p: number): Float64Array[] =>
    prep.map((ps) => {
      const prof = kernelProfile(ps.kernel, { kappa, p }, 0);
      return Float64Array.from(ps.canY, (y) => sampleProfile(prof, y));
    });

  // Objetivo reduzido J(κ, p) = min_{L0,L1} J(κ, p, L0, L1).
  const reduced = (x: number[]): number => {
    const [kappa, p] = x as [number, number];
    const inner = solveLoss(lossSums(prep, shapesAt(kappa, p)), prior);
    return inner.value + pk * (kappa - prior.kappa) ** 2 + pp * (p - prior.p) ** 2;
  };

  const nm = nelderMead(reduced, [prior.kappa, prior.p], {
    step: [0.6, 0.15],
    lower: [THETA_LOWER.kappa, THETA_LOWER.p],
    upper: [THETA_UPPER.kappa, THETA_UPPER.p],
    maxEvals,
    xTol: 1e-4,
    fTol: 1e-8,
    onIteration: (evals) => report(Math.min(0.85, (0.85 * evals) / maxEvals)),
  });
  const [kappa, p] = nm.x as [number, number];
  const lossFit = solveLoss(lossSums(prep, shapesAt(kappa, p)), prior);
  const theta: Theta = { kappa, p, L0: lossFit.L0, L1: lossFit.L1 };

  // 4. Incerteza (Laplace): jacobiano dos resíduos normalizados + linhas do prior.
  const residuals = (t: Theta): number[] => {
    const out: number[] = [];
    prep.forEach((ps) => {
      const pred = predictAtCans(ps, t);
      for (let i = 0; i < pred.length; i++) out.push((pred[i]! - ps.obs[i]!) / ps.sigma);
    });
    for (const key of THETA_KEYS) out.push((t[key] - prior[key]) / THETA_PRIOR_SD[key]);
    return out;
  };
  const steps: Theta = { kappa: 0.05, p: 0.02, L0: 0.004, L1: 0.001 };
  const cols: number[][] = THETA_KEYS.map((key, j) => {
    const h = steps[key];
    const up = { ...theta, [key]: theta[key] + h };
    const dn = { ...theta, [key]: theta[key] - h };
    const ru = residuals(up);
    const rd = residuals(dn);
    report(0.85 + (0.15 * (j + 1)) / THETA_KEYS.length);
    return ru.map((v, i) => (v - rd[i]!) / (2 * h));
  });
  const JtJ = THETA_KEYS.map((_, a) =>
    THETA_KEYS.map((__, b) => cols[a]!.reduce((acc, v, i) => acc + v * cols[b]![i]!, 0)),
  );
  const cov = invert(JtJ);

  const params = {} as Record<ThetaKey, ParamEstimate>;
  THETA_KEYS.forEach((key, j) => {
    const sd = cov ? Math.sqrt(Math.max(cov[j]![j]!, 0)) : THETA_PRIOR_SD[key];
    const ratio = sd / THETA_PRIOR_SD[key];
    const span = THETA_UPPER[key] - THETA_LOWER[key];
    params[key] = {
      prior: prior[key],
      value: theta[key],
      sd,
      priorSd: THETA_PRIOR_SD[key],
      informedBy: ratio < 0.5 ? "dados" : ratio < 0.85 ? "parcial" : "prior",
      atBound:
        theta[key] - THETA_LOWER[key] < 1e-3 * span || THETA_UPPER[key] - theta[key] < 1e-3 * span,
    };
  });

  const correlations: CalibrationResult["correlations"] = [];
  if (cov) {
    THETA_KEYS.forEach((a, i) =>
      THETA_KEYS.forEach((b, j) => {
        if (j <= i) return;
        const rho = cov[i]![j]! / Math.sqrt(cov[i]![i]! * cov[j]![j]!);
        if (Number.isFinite(rho) && Math.abs(rho) >= 0.9) correlations.push({ a, b, rho });
      }),
    );
  }

  // Ajuste por ensaio + curvas.
  let ssRes = 0;
  let ssResPrior = 0;
  let nCans = 0;
  const allObs: number[] = [];
  const sessionsOut: SessionFit[] = prep.map((ps) => {
    const pred = predictAtCans(ps, theta);
    const predPrior = predictAtCans(ps, prior);
    for (let i = 0; i < pred.length; i++) {
      ssRes += (pred[i]! - ps.obs[i]!) ** 2;
      ssResPrior += (predPrior[i]! - ps.obs[i]!) ** 2;
      allObs.push(ps.obs[i]!);
    }
    nCans += pred.length;

    const yLo = Math.min(...ps.canY) - 4;
    const yHi = Math.max(...ps.canY) + 4;
    const N = 161;
    const curveY = Array.from({ length: N }, (_, i) => yLo + ((yHi - yLo) * i) / (N - 1));
    const profFit = kernelProfile(ps.kernel, toDrift(theta), windLoss(ps.kernel.windSpeed, toLoss(theta)));
    const profPrior = kernelProfile(ps.kernel, toDrift(prior), windLoss(ps.kernel.windSpeed, toLoss(prior)));
    return {
      name: ps.session.name,
      windSpeed: ps.kernel.windSpeed,
      crossWind: ps.kernel.windRel.y,
      canY: Array.from(ps.canY),
      observed: Array.from(ps.obs),
      predictedPrior: Array.from(predPrior),
      predicted: Array.from(pred),
      rmsePrior: rmseOf(predPrior, ps.obs),
      rmse: rmseOf(pred, ps.obs),
      curveY,
      curvePrior: curveY.map((y) => sampleProfile(profPrior, y)),
      curveFit: curveY.map((y) => sampleProfile(profFit, y)),
    };
  });
  const meanObs = allObs.reduce((a, b) => a + b, 0) / Math.max(allObs.length, 1);
  const ssTot = allObs.reduce((a, v) => a + (v - meanObs) ** 2, 0);
  report(1);

  return {
    theta,
    prior,
    params,
    sessions: sessionsOut,
    rmsePrior: Math.sqrt(ssResPrior / Math.max(nCans, 1)),
    rmse: Math.sqrt(ssRes / Math.max(nCans, 1)),
    r2: ssTot > 0 ? 1 - ssRes / ssTot : 0,
    correlations,
    nCans,
    evals: nm.evals,
    converged: nm.converged,
  };
}

// ---------------------------------------------------------------------------
// Ensaios sintéticos (testes e demonstração)
// ---------------------------------------------------------------------------

/** Condições de um ensaio a sintetizar. */
export interface SyntheticSpec {
  name: string;
  pressureBar: number;
  marchSpeed: number;
  bearingDeg: number;
  wind: Wind;
  /** Posições dos baldes, m. */
  canY: number[];
}

/**
 * Gera um ensaio de baldes "medido" a partir de um θ verdadeiro conhecido.
 *
 * Usa de propósito o motor ORIGINAL de Monte-Carlo (`depositPass` →
 * `collapseToProfile`), e não o núcleo determinístico da calibração: gerar e
 * ajustar com a mesma discretização seria um "crime inverso" e tornaria o teste
 * de recuperação de θ falsamente fácil. Acrescenta ruído de medição gaussiano
 * (`noiseRel`·D + 0.3 mm) e arredonda a 0.1 mm, como uma leitura de proveta.
 */
export function synthesizeSession(
  spec: SyntheticSpec,
  machine: MachineProfile,
  truth: Theta,
  opts: { noiseRel?: number; seed?: number; particles?: number } = {},
): CatchCanSession {
  const noiseRel = opts.noiseRel ?? 0.05;
  const seed = opts.seed ?? 7;
  const R0 = stillAirRadius(spec.pressureBar, machine.rangeCoeff);
  const half = R0 + truth.kappa * spec.wind.speed + 5;
  const gridN = 240;
  const { grid } = depositPass({
    machine,
    pressureBar: spec.pressureBar,
    drift: toDrift(truth),
    wind: relativeWindVector(spec.wind.speed, spec.wind.fromDeg, spec.bearingDeg),
    grid: { cellSize: (2 * half) / gridN, xMin: -half, xMax: half, yMin: -half, yMax: half },
    particles: opts.particles ?? 400000,
    dwell: 1,
    loss: windLoss(spec.wind.speed, toLoss(truth)),
    seed: seed + 1000,
  });
  const profile = collapseToProfile(grid, spec.marchSpeed, 1);
  const rng = mulberry32(seed);
  const gauss = (): number => {
    const u = Math.max(rng(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  };
  return {
    name: spec.name,
    pressureBar: spec.pressureBar,
    marchSpeed: spec.marchSpeed,
    bearingDeg: spec.bearingDeg,
    wind: spec.wind,
    cans: spec.canY.map((y) => {
      const d = sampleProfile(profile, y);
      const noisy = d + gauss() * (noiseRel * d + 0.3);
      return { y, depthMm: Math.max(0, Math.round(noisy * 10) / 10) };
    }),
  };
}

/** Linha de baldes de `from` a `to` m com passo `step` m. */
export function canRow(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let y = from; y <= to + 1e-9; y += step) out.push(Math.round(y * 100) / 100);
  return out;
}
