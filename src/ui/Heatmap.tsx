import { useEffect, useRef } from "react";
import type { Grid, Vec2 } from "../model/index.js";
import { viridis } from "./colormap.js";

interface GridHeatmapProps {
  grid: Grid;
  /** Escala de cor partilhada (min–max dos dados atuais). */
  colorMin: number;
  colorMax: number;
  /** Se definido, desenha a seta do vento (vista da passagem isolada). */
  windVec?: Vec2;
  /** Se definido, desenha as linhas de centro das faixas a este espaçamento (m). */
  faixaSpacing?: number;
  /** Contorno do campo (coords locais); a margem fora fica esbatida. */
  fieldRect?: { xMin: number; xMax: number; yMin: number; yMax: number };
  width?: number;
  height?: number;
  /** Descrição para leitores de ecrã. */
  label?: string;
}

/**
 * Heatmap genérico de uma grelha 2D de deposição (mm). Eixo horizontal = x
 * (direção de marcha), vertical = y (transversal às faixas). As duas vistas
 * (passagem isolada e campo) usam este mesmo render e a mesma escala de cor.
 */
export function GridHeatmap({
  grid,
  colorMin,
  colorMax,
  windVec,
  faixaSpacing,
  fieldRect,
  width = 360,
  height = 360,
  label = "Mapa de deposição de água",
}: GridHeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { cols, rows, data, spec } = grid;
    const range = colorMax - colorMin || 1;
    const spanX = spec.xMax - spec.xMin;
    const spanY = spec.yMax - spec.yMin;

    const img = ctx.createImageData(width, height);
    const buf = img.data;
    for (let py = 0; py < height; py++) {
      const row = Math.min(rows - 1, Math.floor((py / height) * rows));
      const lLocal = spec.yMin + (py / height) * spanY;
      for (let px = 0; px < width; px++) {
        const col = Math.min(cols - 1, Math.floor((px / width) * cols));
        const t = (data[row * cols + col]! - colorMin) / range;
        let [r, g, b] = viridis(t);
        // Margem fora do campo: esbatida (cinzento translúcido) → mostra desperdício.
        if (fieldRect) {
          const tLocal = spec.xMin + (px / width) * spanX;
          const outside =
            tLocal < fieldRect.xMin ||
            tLocal > fieldRect.xMax ||
            lLocal < fieldRect.yMin ||
            lLocal > fieldRect.yMax;
          if (outside) {
            r = Math.round(r * 0.28 + 60 * 0.72);
            g = Math.round(g * 0.28 + 64 * 0.72);
            b = Math.round(b * 0.28 + 72 * 0.72);
          }
        }
        const idx = (py * width + px) * 4;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Contorno do campo.
    if (fieldRect) {
      const sx = ((fieldRect.xMin - spec.xMin) / spanX) * width;
      const sy = ((fieldRect.yMin - spec.yMin) / spanY) * height;
      const sw = ((fieldRect.xMax - fieldRect.xMin) / spanX) * width;
      const sh = ((fieldRect.yMax - fieldRect.yMin) / spanY) * height;
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx, sy, sw, sh);
    }

    // Linhas de centro das faixas (vista do campo).
    if (faixaSpacing && faixaSpacing > 0) {
      const pxPerCell = height / rows;
      const stepPx = (faixaSpacing / grid.spec.cellSize) * pxPerCell;
      if (stepPx > 4) {
        ctx.strokeStyle = "rgba(255,255,255,0.3)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        for (let py = height / 2; py < height; py += stepPx) {
          line(ctx, py, width);
        }
        for (let py = height / 2 - stepPx; py > 0; py -= stepPx) {
          line(ctx, py, width);
        }
        ctx.setLineDash([]);
      }
    }

    if (windVec) drawWindArrow(ctx, windVec);
  }, [grid, colorMin, colorMax, windVec, faixaSpacing, fieldRect, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="heatmap-canvas"
      role="img"
      aria-label={label}
    />
  );
}

function line(ctx: CanvasRenderingContext2D, py: number, width: number) {
  ctx.beginPath();
  ctx.moveTo(0, py);
  ctx.lineTo(width, py);
  ctx.stroke();
}

/** Desenha uma seta a indicar para onde o vento vai (referencial do mapa). */
function drawWindArrow(ctx: CanvasRenderingContext2D, windVec: Vec2) {
  const speed = Math.hypot(windVec.x, windVec.y);
  const cx = 56;
  const cy = 50;
  ctx.save();
  // Placa escura a 55% (as HIG sugerem ~35% sobre conteúdo claro; o viridis
  // amarelo pede um pouco mais para o texto branco passar 4.5:1).
  ctx.fillStyle = "rgba(10,12,16,0.55)";
  ctx.beginPath();
  ctx.roundRect(8, 8, 96, 72, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  ctx.font = "600 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("Vento", 16, 24);
  if (speed > 1e-3) {
    // Mesmo referencial do mapa: x = marcha (direita do ecrã), y > 0 = à direita
    // da marcha, que o mapa desenha para BAIXO (linha 0 = yMin) → sem trocar o sinal.
    const ux = windVec.x / speed;
    const uy = windVec.y / speed;
    const len = 20;
    const ex = cx + ux * len;
    const ey = cy + uy * len;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - ux * len, cy - uy * len);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    const a = Math.atan2(uy, ux);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 8 * Math.cos(a - 0.4), ey - 8 * Math.sin(a - 0.4));
    ctx.lineTo(ex - 8 * Math.cos(a + 0.4), ey - 8 * Math.sin(a + 0.4));
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillText("Calmo", 38, 56);
  }
  ctx.restore();
}
