import { describe, expect, it } from "vitest";
import {
  faixaPositions,
  simulateFiniteField,
  type FieldConditions,
  type FieldLayout,
  type FieldSimConfig,
} from "./field2d.js";
import type { DriftParams, Grid, LossParams, MachineProfile } from "./types.js";

const MACHINE: MachineProfile = {
  name: "test",
  rangeCoeff: 19,
  flow: 0.02,
  sector: (300 * Math.PI) / 180,
  m: 2,
  n: 1,
};
const DRIFT: DriftParams = { kappa: 2.5, p: 0.5 };
const LOSS: LossParams = { L0: 0.1, L1: 0.03 };

const CONFIG: FieldSimConfig = {
  machine: MACHINE,
  drift: DRIFT,
  loss: LOSS,
  particlesPerPass: 9000,
  gridN: 120,
  seed: 1,
};

const calm: FieldConditions = { pressureBar: 8, marchSpeed: 60 / 3600, wind: { speed: 0, fromDeg: 0 } };

/** Profundidade média das células interiores numa faixa longitudinal `[l0,l1]`. */
function meanBand(grid: Grid, width: number, l0: number, l1: number): number {
  const { cols, rows, data, spec } = grid;
  const cell = spec.cellSize;
  let sum = 0;
  let count = 0;
  for (let row = 0; row < rows; row++) {
    const l = spec.yMin + (row + 0.5) * cell;
    if (l < l0 || l > l1) continue;
    for (let col = 0; col < cols; col++) {
      const t = spec.xMin + (col + 0.5) * cell;
      if (t < 0 || t > width) continue;
      sum += data[row * cols + col]!;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

/** Profundidade média numa faixa transversal `[t0,t1]` (todo o comprimento). */
function meanColumnBand(grid: Grid, length: number, t0: number, t1: number): number {
  const { cols, rows, data, spec } = grid;
  const cell = spec.cellSize;
  let sum = 0;
  let count = 0;
  for (let row = 0; row < rows; row++) {
    const l = spec.yMin + (row + 0.5) * cell;
    if (l < 0 || l > length) continue;
    for (let col = 0; col < cols; col++) {
      const t = spec.xMin + (col + 0.5) * cell;
      if (t < t0 || t > t1) continue;
      sum += data[row * cols + col]!;
      count++;
    }
  }
  return count > 0 ? sum / count : 0;
}

describe("faixaPositions", () => {
  it("dispõe as faixas a partir do offset dentro da largura", () => {
    expect(faixaPositions(120, 30, 15)).toEqual([15, 45, 75, 105]);
  });
  it("S que não divide a largura deixa a fronteira a descoberto", () => {
    // última faixa a 75; de 75 a 100 fica sem faixa própria (só a cauda molha)
    expect(faixaPositions(100, 30, 15)).toEqual([15, 45, 75]);
  });
});

describe("simulateFiniteField", () => {
  it("sem vento, faixas bem dentro de um campo grande → CU interior alto", () => {
    // Campo grande: o défice de bordo transversal (faixas de fora sem vizinha)
    // fica numa fração pequena da área → CU/DU interior altos.
    const layout: FieldLayout = {
      width: 600, // 20 faixas de S=30 (offset 15) a ladrilhar
      length: 400,
      spacing: 30,
      offset: 15,
      bearingDeg: 0,
      passLength: 530, // passa para além dos topos → sem efeito de bordo longitudinal
    };
    const bigConfig: FieldSimConfig = { ...CONFIG, particlesPerPass: 35000, gridN: 100 };
    const { metrics } = simulateFiniteField(layout, calm, bigConfig, { targetDose: 25 });
    expect(metrics.escaped).toBe(0);
    expect(metrics.faixas).toBe(20);
    expect(metrics.cu).toBeGreaterThan(85);
    expect(metrics.du).toBeGreaterThan(0.74);
  });

  it("conservação de água: depositado_dentro + desperdício_fora = aplicado·(1−perda)", () => {
    const layout: FieldLayout = { width: 90, length: 200, spacing: 30, offset: 15, bearingDeg: 0 };
    const windy: FieldConditions = {
      pressureBar: 8,
      marchSpeed: 60 / 3600,
      wind: { speed: 6, fromDeg: 270 }, // com vento (deriva) para exercitar a margem
    };
    const { metrics } = simulateFiniteField(layout, windy, CONFIG, { targetDose: 25 });
    expect(metrics.escaped).toBe(0); // nada sai da grelha
    const lossFrac = 0.1 + 0.03 * 6; // windLoss(6)
    const expected = metrics.appliedVolume * (1 - lossFrac);
    expect(metrics.depositedInside + metrics.depositedOutside).toBeCloseTo(expected, 6);
  });

  it("passagem mais curta que o campo → topos sub-aplicados (efeito de bordo)", () => {
    const layout: FieldLayout = {
      width: 90,
      length: 300,
      spacing: 30,
      offset: 15,
      bearingDeg: 0,
      passLength: 160, // passagem centrada, muito mais curta que o campo
    };
    const { grid } = simulateFiniteField(layout, calm, CONFIG, { targetDose: 25 });
    const middle = meanBand(grid, layout.width, 130, 170); // centro do campo
    const topTop = meanBand(grid, layout.width, 0, 40); // topo inferior
    const topBottom = meanBand(grid, layout.width, 260, 300); // topo superior
    expect(topTop).toBeLessThan(middle * 0.5);
    expect(topBottom).toBeLessThan(middle * 0.5);
  });

  it("S que não divide a largura → faixa de fronteira incompleta (menos água)", () => {
    const layout: FieldLayout = {
      width: 100, // faixas a 15,45,75 → strip 75..100 sem faixa própria
      length: 300,
      spacing: 30,
      offset: 15,
      bearingDeg: 0,
      passLength: 360,
    };
    const { metrics, grid } = simulateFiniteField(layout, calm, CONFIG, { targetDose: 25 });
    expect(metrics.faixas).toBe(3);
    const core = meanColumnBand(grid, layout.length, 30, 60); // sobre faixas centrais
    const boundary = meanColumnBand(grid, layout.length, 90, 100); // fronteira sem faixa
    expect(boundary).toBeLessThan(core * 0.75);
    expect(metrics.coverage).toBeLessThan(1); // nem todo o campo atinge o limiar
  });
});
