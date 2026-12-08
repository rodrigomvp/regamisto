/**
 * Vento de projeto para a otimização de layout (puro).
 *
 * Duas opções:
 * - `current`: usa o vento atual;
 * - `forecast`: usa o vento predominante das próximas horas — média VETORIAL da
 *   direção (ponderada pela velocidade, para os ventos fortes dominarem o rumo)
 *   e velocidade TÍPICA (média dos módulos).
 *
 * Convenção de direção idêntica ao resto do motor (CLAUDE.md §5): `fromDeg` é a
 * direção DE ONDE o vento sopra (graus de bússola).
 */

/** Amostra de vento (módulo + direção de onde sopra). */
export interface WindSample {
  speed: number;
  fromDeg: number;
}

export type DesignWindMode = "current" | "forecast";

/**
 * Vento predominante de um conjunto de horas: direção da resultante vetorial
 * (ponderada pela velocidade) e velocidade típica (média dos módulos).
 */
export function predominantWind(samples: WindSample[]): WindSample {
  if (samples.length === 0) return { speed: 0, fromDeg: 0 };
  let east = 0;
  let north = 0;
  let sumSpeed = 0;
  for (const s of samples) {
    const rad = (s.fromDeg * Math.PI) / 180;
    east += s.speed * Math.sin(rad);
    north += s.speed * Math.cos(rad);
    sumSpeed += s.speed;
  }
  const meanSpeed = sumSpeed / samples.length;
  const fromDeg = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
  return { speed: meanSpeed, fromDeg };
}

/** Escolhe o vento de projeto conforme o modo. */
export function designWind(
  mode: DesignWindMode,
  current: WindSample,
  forecast: WindSample[],
): WindSample {
  return mode === "forecast" ? predominantWind(forecast) : current;
}
