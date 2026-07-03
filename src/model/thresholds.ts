/**
 * Limiares de classificação das condições de rega — um só sítio para afinar.
 *
 * A classificação é baseada no MODELO (DU previsto + perda WDEL), não na
 * velocidade bruta do vento.
 */

/** Estado de aptidão para rega segundo o modelo. */
export type WindowStatus = "green" | "yellow" | "red";

/** DU mínimo para VERDE. */
export const DU_GREEN_MIN = 0.85;
/** DU mínimo para AMARELO (abaixo disto é VERMELHO). */
export const DU_YELLOW_MIN = 0.7;
/** Perda máxima (fração) para VERDE. */
export const LOSS_GREEN_MAX = 0.15;
/** Perda máxima (fração) para AMARELO (acima disto é VERMELHO). */
export const LOSS_YELLOW_MAX = 0.25;

/**
 * Classifica as condições a partir do DU previsto e da perda (fração):
 *
 * - VERDE:    DU ≥ 0.85  E  perda ≤ 0.15
 * - AMARELO:  DU ∈ [0.70, 0.85)  OU  perda ∈ (0.15, 0.25]
 * - VERMELHO: DU < 0.70  OU  perda > 0.25
 *
 * O vermelho domina (qualquer condição vermelha → vermelho); o verde exige os
 * dois bons; o resto é amarelo.
 */
export function classify(du: number, loss: number): WindowStatus {
  if (du < DU_YELLOW_MIN || loss > LOSS_YELLOW_MAX) return "red";
  if (du >= DU_GREEN_MIN && loss <= LOSS_GREEN_MAX) return "green";
  return "yellow";
}

/** Verdadeiro se a hora é aceitável para regar (verde ou amarelo). */
export function isAcceptable(status: WindowStatus): boolean {
  return status !== "red";
}
