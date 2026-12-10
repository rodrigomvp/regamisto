import { describe, expect, it } from "vitest";
import { pixelToY, yToPixel } from "./mapAxis.js";
import { simulateField } from "./pipeline.js";

describe("eixo vertical dos mapas", () => {
  it("yUp põe yMax no topo; sem yUp, yMin", () => {
    expect(pixelToY(0, 100, -20, 80, true)).toBe(80);
    expect(pixelToY(0, 100, -20, 80, false)).toBe(-20);
  });

  it("yToPixel é a inversa de pixelToY", () => {
    for (const yUp of [true, false]) {
      expect(yToPixel(pixelToY(37, 100, -20, 80, yUp), 100, -20, 80, yUp)).toBeCloseTo(37, 9);
    }
  });

  // Rumo 0° = norte em cima: a água tem de ir para onde o vento sopra, como num mapa.
  const centroid = (fromDeg: number, speed: number) => {
    const { grid } = simulateField({
      wind: { speed, fromDeg },
      pressureBar: 8,
      marchSpeed: 60 / 3600,
      spacing: 40,
      bearingDeg: 0,
      offset: 20,
      width: 200,
      length: 300,
      targetDose: 25,
      particlesPerPass: 8000,
    });
    const { rows, cols, data, spec } = grid;
    let sum = 0;
    let x = 0;
    let py = 0;
    for (let r = 0; r < rows; r++) {
      const y = spec.yMin + (r + 0.5) * spec.cellSize;
      for (let c = 0; c < cols; c++) {
        const d = data[r * cols + c]!;
        sum += d;
        x += d * (spec.xMin + (c + 0.5) * spec.cellSize);
        py += d * yToPixel(y, 1000, -200, 500, true); // janela fixa, comparável entre ventos
      }
    }
    return { x: x / sum, py: py / sum };
  };

  it("campo com rumo 0°: vento de sul empurra para cima, de oeste para a direita", () => {
    const calm = centroid(0, 0);
    expect(centroid(180, 6).py).toBeLessThan(calm.py - 5);
    expect(centroid(0, 6).py).toBeGreaterThan(calm.py + 5);
    expect(centroid(270, 6).x).toBeGreaterThan(calm.x + 5);
    expect(centroid(90, 6).x).toBeLessThan(calm.x - 5);
  });
});
