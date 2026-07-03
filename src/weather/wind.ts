/**
 * Apresentação do vento meteorológico.
 *
 * A conversão direção → vetor (convenção CLAUDE.md §5: "de onde sopra" →
 * `+180°`) e a classificação para rega vivem agora no motor, em
 * `model/window.ts` (`relativeWindVector`, relativa ao rumo das faixas) e
 * `model/thresholds.ts` (classificação por DU + perda). Aqui fica só o rótulo
 * de bússola usado na UI.
 */

/** Vento meteorológico. */
export interface Wind {
  /** Módulo, m/s. */
  speed: number;
  /** Direção DE ONDE sopra, graus de bússola. */
  fromDeg: number;
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"] as const;

/** Rótulo de bússola (8 pontos) da direção DE ONDE o vento sopra. */
export function compassLabel(fromDeg: number): string {
  const i = Math.round(((fromDeg % 360) + 360) / 45) % 8;
  return COMPASS[i]!;
}
