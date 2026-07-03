import type { WindowStatus } from "../model/index.js";

/** Rótulo + cor do semáforo de rega (classificação do modelo), partilhados na UI. */
export const STATUS_META: Record<WindowStatus, { label: string; color: string }> = {
  green: { label: "Bom", color: "#16a34a" },
  yellow: { label: "Marginal", color: "#d97706" },
  red: { label: "Não regar", color: "#dc2626" },
};
