import { describe, expect, it } from "vitest";
import { optimizeLayout, scoreLayout, type OptimizeParams } from "./optimize.js";
import type { DriftParams, LossParams, MachineProfile } from "./types.js";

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

function params(wind: { speed: number; fromDeg: number }): OptimizeParams {
  return {
    width: 150,
    length: 220,
    base: { pressureBar: 8, marchSpeed: 60 / 3600, targetDose: 25 },
    designWind: wind,
    ranges: {
      orientation: { min: 0, max: 175, coarseStep: 15, fineStep: 5, refineSpan: 10 },
      spacing: { min: 40, max: 70, coarseStep: 15, fineStep: 5 },
      offset: { min: 0, max: 20, step: 10 },
    },
    config: {
      machine: MACHINE,
      drift: DRIFT,
      loss: LOSS,
      coarseParticles: 5000,
      fineParticles: 20000,
      gridN: 64,
      seed: 1,
      topN: 5,
    },
  };
}

function curveSpread(curve: { score: number }[]): number {
  const s = curve.map((p) => p.score);
  return Math.max(...s) - Math.min(...s);
}

describe("optimizeLayout", () => {
  it("vento 0 → curva de score plana (orientação indiferente)", () => {
    const r = optimizeLayout(params({ speed: 0, fromDeg: 0 }));
    // Sem vento o rumo não afeta a física → a curva é exatamente plana.
    expect(curveSpread(r.curve)).toBeLessThan(1e-9);
  });

  it("vento forte → a curva tem um ótimo nítido", () => {
    const r = optimizeLayout(params({ speed: 9, fromDeg: 90 }));
    const spread = curveSpread(r.curve);
    const max = Math.max(...r.curve.map((p) => p.score));
    expect(spread / max).toBeGreaterThan(0.04); // pico claro (não plano)
  });

  it("a orientação ótima correlaciona com a direção do vento (não é constante)", () => {
    const a = optimizeLayout(params({ speed: 9, fromDeg: 0 }));
    const b = optimizeLayout(params({ speed: 9, fromDeg: 90 }));
    // Rodar o vento 90° roda o ótimo ~90° (correlação 1:1, mod 180).
    let diff = b.best.orientation - a.best.orientation;
    diff = ((diff % 180) + 180) % 180;
    expect(Math.min(diff, 180 - diff)).toBeGreaterThan(60); // claramente diferente
    expect(Math.abs(diff - 90)).toBeLessThan(20); // e ~90° como o vento
  });

  it("o ótimo nunca pontua pior que qualquer ponto varrido nem que o rumo atual", () => {
    const p = params({ speed: 9, fromDeg: 90 });
    const r = optimizeLayout(p);
    // Não há orientação varrida melhor que o ótimo.
    for (const point of r.curve) {
      expect(r.best.score).toBeGreaterThanOrEqual(point.score - 1e-9);
    }
    // O ranking é liderado pelo ótimo.
    expect(r.best.score).toBeGreaterThanOrEqual(r.ranking[0]!.score - 1e-9);
    // E não é pior que o rumo atual (ex.: 0°) no mesmo S/offset.
    const current = scoreLayout(
      p,
      { orientation: 0, spacing: r.best.spacing, offset: r.best.offset },
      p.config.coarseParticles,
    );
    expect(r.best.score).toBeGreaterThanOrEqual(current.score - 1e-9);
  });

  it("devolve ranking e curva com a resolução esperada", () => {
    const r = optimizeLayout(params({ speed: 6, fromDeg: 45 }));
    expect(r.ranking.length).toBeGreaterThan(0);
    expect(r.ranking.length).toBeLessThanOrEqual(5);
    // curva de 0 a 175 em passos de 5 → 36 pontos
    expect(r.curve.length).toBe(36);
    expect(r.curve[0]!.orientation).toBe(0);
    expect(r.curve[r.curve.length - 1]!.orientation).toBe(175);
  });
});
