import { describe, expect, it } from "vitest";
import { DEFAULT_SCORE_WEIGHTS, score } from "./score.js";

describe("score", () => {
  it("campo ideal (DU=1, cobertura=1, desperdício=0) → 1", () => {
    expect(score({ du: 1, coverage: 1, waste: 0 })).toBeCloseTo(1, 9);
  });

  it("pior caso (DU=0, cobertura=0, desperdício=1) → 0", () => {
    expect(score({ du: 0, coverage: 0, waste: 1 })).toBeCloseTo(0, 9);
  });

  it("cresce com o DU", () => {
    const lo = score({ du: 0.6, coverage: 0.8, waste: 0.1 });
    const hi = score({ du: 0.9, coverage: 0.8, waste: 0.1 });
    expect(hi).toBeGreaterThan(lo);
  });

  it("cresce com a cobertura", () => {
    const lo = score({ du: 0.8, coverage: 0.5, waste: 0.1 });
    const hi = score({ du: 0.8, coverage: 0.9, waste: 0.1 });
    expect(hi).toBeGreaterThan(lo);
  });

  it("decresce com o desperdício", () => {
    const lo = score({ du: 0.8, coverage: 0.8, waste: 0.4 });
    const hi = score({ du: 0.8, coverage: 0.8, waste: 0.1 });
    expect(hi).toBeGreaterThan(lo);
  });

  it("respeita pesos afináveis (só DU conta)", () => {
    const w = { du: 1, coverage: 0, waste: 0 };
    expect(score({ du: 0.7, coverage: 0, waste: 1 }, w)).toBeCloseTo(0.7, 9);
  });

  it("os pesos por omissão somam para normalizar em [0,1]", () => {
    const s = score({ du: 0.5, coverage: 0.5, waste: 0.5 }, DEFAULT_SCORE_WEIGHTS);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(1);
  });
});
