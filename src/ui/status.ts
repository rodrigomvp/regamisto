import {
  DU_GREEN_MIN,
  DU_YELLOW_MIN,
  LOSS_GREEN_MAX,
  LOSS_YELLOW_MAX,
  type WindowStatus,
} from "../model/index.js";

/**
 * Rótulo + cor do semáforo de rega (classificação do modelo), partilhados na UI.
 * A cor é uma variável CSS (adapta-se ao modo claro/escuro e ao contraste
 * aumentado); a forma do ícone (`StatusGlyph`) repete a informação para quem
 * não distingue as cores.
 */
export const STATUS_META: Record<WindowStatus, { label: string; color: string }> = {
  green: { label: "Bom", color: "var(--status-good)" },
  yellow: { label: "Marginal", color: "var(--status-warn)" },
  red: { label: "Não regar", color: "var(--status-bad)" },
};

/** Nível de uma métrica face aos seus limiares (bom / aceitável / fraco). */
export type Level = "good" | "ok" | "bad";

export const LEVEL_META: Record<Level, { label: string; status: WindowStatus }> = {
  good: { label: "Bom", status: "green" },
  ok: { label: "Aceitável", status: "yellow" },
  bad: { label: "Fraco", status: "red" },
};

/** Classifica um valor por limiares (maior é melhor). */
export function level(value: number, good: number, ok: number): Level {
  if (value >= good) return "good";
  if (value >= ok) return "ok";
  return "bad";
}

/** Nível do DU com os limiares do modelo (`model/thresholds`). */
export const duLevel = (du: number): Level => level(du, DU_GREEN_MIN, DU_YELLOW_MIN);

/** Nível da perda (menor é melhor) com os limiares do modelo. */
export const lossLevel = (loss: number): Level =>
  loss <= LOSS_GREEN_MAX ? "good" : loss <= LOSS_YELLOW_MAX ? "ok" : "bad";
