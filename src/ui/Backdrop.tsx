import { useEffect, useRef } from "react";
import type { Grid } from "../model/index.js";
import { viridis } from "./colormap.js";

interface BackdropProps {
  grid: Grid;
  colorMin: number;
  colorMax: number;
}

/**
 * Fundo da janela (camada de conteúdo): o mapa de deposição atual, desenhado à
 * resolução da grelha e muito desfocado por CSS. É o que o vidro da barra e da
 * barra lateral reflete — a água do campo tinge os controlos. Inspirado no
 * "background extension effect" das HIG. Decorativo; escondido com
 * `prefers-reduced-transparency` e contraste aumentado.
 */
export function Backdrop({ grid, colorMin, colorMax }: BackdropProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { cols, rows, data } = grid;
    canvas.width = cols;
    canvas.height = rows;
    const img = ctx.createImageData(cols, rows);
    const range = colorMax - colorMin || 1;
    for (let i = 0; i < cols * rows; i++) {
      const [r, g, b] = viridis((data[i]! - colorMin) / range);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [grid, colorMin, colorMax]);

  return (
    <div className="backdrop" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}
