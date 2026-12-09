import { describe, expect, it } from "vitest";
import { nelderMead } from "./nelderMead.js";

describe("nelderMead", () => {
  it("encontra o mínimo de uma quadrática", () => {
    const f = (x: number[]) => (x[0]! - 3) ** 2 + 2 * (x[1]! + 1) ** 2;
    const r = nelderMead(f, [0, 0], { step: [1, 1] });
    expect(r.converged).toBe(true);
    expect(r.x[0]).toBeCloseTo(3, 3);
    expect(r.x[1]).toBeCloseTo(-1, 3);
  });

  it("resolve a função de Rosenbrock (vale curvo)", () => {
    const f = (x: number[]) => 100 * (x[1]! - x[0]! ** 2) ** 2 + (1 - x[0]!) ** 2;
    const r = nelderMead(f, [-1.2, 1], { step: [0.5, 0.5], maxEvals: 2000, xTol: 1e-9, fTol: 1e-14 });
    expect(r.x[0]).toBeCloseTo(1, 2);
    expect(r.x[1]).toBeCloseTo(1, 2);
  });

  it("respeita os limites: o ótimo fora da caixa fica na fronteira", () => {
    const f = (x: number[]) => (x[0]! - 5) ** 2 + (x[1]! - 0.5) ** 2;
    const r = nelderMead(f, [1, 1], { step: [0.5, 0.5], lower: [0, 0], upper: [2, 2] });
    expect(r.x[0]).toBeCloseTo(2, 4);
    expect(r.x[1]).toBeCloseTo(0.5, 3);
  });

  it("não excede o orçamento de avaliações", () => {
    let calls = 0;
    const f = (x: number[]) => {
      calls++;
      return Math.abs(x[0]!) + Math.abs(x[1]!);
    };
    const r = nelderMead(f, [10, 10], { step: [1, 1], maxEvals: 30 });
    expect(calls).toBe(r.evals);
    expect(r.evals).toBeLessThanOrEqual(33); // pode terminar um encolhimento (n+1 avaliações)
  });
});
