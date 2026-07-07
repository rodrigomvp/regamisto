/**
 * Score de um layout de campo — combina uniformidade, cobertura e desperdício
 * num único valor (maior = melhor).
 *
 * Isolado de propósito: a Fase B (otimização de orientação/layout) vai
 * reutilizar exatamente esta função como objetivo a maximizar. Os pesos ficam em
 * constantes afináveis, sem lógica de UI nem de simulação.
 */

/** Métricas que entram no score (todas frações [0,1]). */
export interface ScoreInputs {
  /** DU low-quarter, [0,1] (maior melhor). */
  du: number;
  /** Cobertura, [0,1] (maior melhor). */
  coverage: number;
  /** Desperdício fora do contorno, [0,1] (menor melhor). */
  waste: number;
}

/** Pesos do score (afináveis). */
export interface ScoreWeights {
  du: number;
  coverage: number;
  waste: number;
}

/** Pesos por omissão: uniformidade e cobertura premeiam, desperdício penaliza. */
export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = { du: 0.45, coverage: 0.4, waste: 0.3 };

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/**
 * Score combinado, normalizado para [0,1]:
 *
 *   score = (w_du·DU + w_cov·cobertura + w_waste·(1 − desperdício)) / (w_du + w_cov + w_waste)
 *
 * O desperdício entra como `1 − desperdício` (menos desperdício → mais score).
 * Monótono em cada métrica no sentido esperado.
 */
export function score(m: ScoreInputs, weights: ScoreWeights = DEFAULT_SCORE_WEIGHTS): number {
  const total = weights.du + weights.coverage + weights.waste;
  if (total <= 0) return 0;
  const raw =
    weights.du * clamp01(m.du) +
    weights.coverage * clamp01(m.coverage) +
    weights.waste * (1 - clamp01(m.waste));
  return raw / total;
}
