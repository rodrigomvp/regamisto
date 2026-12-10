/**
 * Eixo vertical dos mapas: conversão entre `y` da grelha (m) e píxeis do canvas
 * (que crescem para baixo). Com `yUp`, `yMax` fica no topo.
 */

/** Posição `y` (m) na altura `py` do canvas. */
export function pixelToY(py: number, height: number, yMin: number, yMax: number, yUp: boolean): number {
  const f = py / height;
  return yMin + (yUp ? 1 - f : f) * (yMax - yMin);
}

/** Altura no canvas (px) de uma posição `y` (m). Inversa de `pixelToY`. */
export function yToPixel(y: number, height: number, yMin: number, yMax: number, yUp: boolean): number {
  const f = (y - yMin) / (yMax - yMin);
  return (yUp ? 1 - f : f) * height;
}
