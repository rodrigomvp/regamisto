import { describe, expect, it } from "vitest";
import {
  calibrate,
  canRow,
  invert,
  kernelProfile,
  makeProfileKernel,
  synthesizeSession,
  type Theta,
} from "./calibrate.js";
import { depositPass, windLoss } from "./deposit.js";
import { sampleProfile } from "./field.js";
import { stillAirRadius } from "./jet.js";
import type { MachineProfile } from "./types.js";
import { collapseToProfile, relativeWindVector } from "./window.js";

const MACHINE: MachineProfile = {
  name: "teste",
  rangeCoeff: 19,
  flow: 0.02,
  sector: (300 * Math.PI) / 180,
  m: 2,
  n: 1,
};
const PRIOR: Theta = { kappa: 2.5, p: 0.5, L0: 0.1, L1: 0.03 };
const U = 60 / 3600; // 60 m/h

describe("kernelProfile (perfil determinístico)", () => {
  it("conserva a água: Σ D·dy = 1000·Q·(1−perda)/u", () => {
    const k = makeProfileKernel(MACHINE, 8, U, { speed: 4, fromDeg: 270 }, 0, 20000);
    const loss = 0.22;
    const prof = kernelProfile(k, { kappa: 2.5, p: 0.5 }, loss);
    const total = prof.depth.reduce((a, d) => a + d, 0) * prof.dy;
    expect(total).toBeCloseTo((1000 * MACHINE.flow * (1 - loss)) / U, 6);
  });

  it("sem vento é simétrico em torno da linha de marcha", () => {
    const k = makeProfileKernel(MACHINE, 8, U, { speed: 0, fromDeg: 0 }, 0);
    const prof = kernelProfile(k, { kappa: 2.5, p: 0.5 }, 0);
    for (const y of [5, 15, 30, 45]) {
      const a = sampleProfile(prof, y);
      const b = sampleProfile(prof, -y);
      expect(Math.abs(a - b) / Math.max(a, b)).toBeLessThan(0.02);
    }
  });

  it("coincide com o motor original (depositPass → collapseToProfile) com vento de través", () => {
    const wind = { speed: 5, fromDeg: 270 };
    const bearing = 0;
    const drift = { kappa: 2.5, p: 0.5 };
    const loss = windLoss(wind.speed, { L0: 0.1, L1: 0.03 });

    const k = makeProfileKernel(MACHINE, 8, U, wind, bearing);
    const fast = kernelProfile(k, drift, loss);

    const R0 = stillAirRadius(8, MACHINE.rangeCoeff);
    const half = R0 + drift.kappa * wind.speed + 5;
    const { grid } = depositPass({
      machine: MACHINE,
      pressureBar: 8,
      drift,
      wind: relativeWindVector(wind.speed, wind.fromDeg, bearing),
      grid: { cellSize: (2 * half) / 200, xMin: -half, xMax: half, yMin: -half, yMax: half },
      particles: 600000,
      dwell: 1,
      loss,
      seed: 3,
    });
    const ref = collapseToProfile(grid, U, 1);

    let num = 0;
    let den = 0;
    for (let y = -60; y <= 75; y += 1) {
      num += Math.abs(sampleProfile(fast, y) - sampleProfile(ref, y));
      den += sampleProfile(ref, y);
    }
    expect(num / den).toBeLessThan(0.04); // < 4% de diferença L1 (ruído do Monte-Carlo incluído)
  });

  it("vento de través desloca a água para sotavento (y > 0 = direita da marcha)", () => {
    // Marcha para Norte, vento DE Oeste (270°) → vai para Este = direita.
    const k = makeProfileKernel(MACHINE, 8, U, { speed: 6, fromDeg: 270 }, 0, 20000);
    const prof = kernelProfile(k, { kappa: 2.5, p: 0.5 }, 0);
    let first = 0;
    let total = 0;
    prof.depth.forEach((d, i) => {
      first += d * (prof.yMin + i * prof.dy);
      total += d;
    });
    expect(first / total).toBeGreaterThan(5); // centro de massa desviado vários metros para a direita
  });
});

describe("invert", () => {
  it("inverte uma matriz 3×3 e deteta singularidade", () => {
    const A = [
      [4, 1, 0],
      [1, 3, 1],
      [0, 1, 2],
    ];
    const inv = invert(A)!;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        const v = A[i]!.reduce((acc, a, k) => acc + a * inv[k]![j]!, 0);
        expect(v).toBeCloseTo(i === j ? 1 : 0, 10);
      }
    }
    expect(invert([[1, 2], [2, 4]])).toBeNull();
  });
});

describe("calibrate", () => {
  const TRUTH: Theta = { kappa: 3.4, p: 0.75, L0: 0.07, L1: 0.04 };
  const cans = canRow(-66, 66, 3);
  const specs = [
    { name: "calmo", pressureBar: 8, marchSpeed: U, bearingDeg: 0, wind: { speed: 1, fromDeg: 270 }, canY: cans },
    { name: "través 4", pressureBar: 8, marchSpeed: U, bearingDeg: 0, wind: { speed: 4, fromDeg: 260 }, canY: cans },
    { name: "través 7", pressureBar: 7, marchSpeed: U, bearingDeg: 90, wind: { speed: 7, fromDeg: 10 }, canY: cans },
  ];
  const sessions = specs.map((s, i) => synthesizeSession(s, MACHINE, TRUTH, { noiseRel: 0.05, seed: 11 + i }));

  it("recupera θ verdadeiro a partir de ensaios sintéticos com ruído", () => {
    const r = calibrate(sessions, MACHINE, PRIOR);
    expect(r.theta.kappa).toBeGreaterThan(TRUTH.kappa - 0.4);
    expect(r.theta.kappa).toBeLessThan(TRUTH.kappa + 0.4);
    expect(Math.abs(r.theta.p - TRUTH.p)).toBeLessThan(0.15);
    expect(Math.abs(r.theta.L0 - TRUTH.L0)).toBeLessThan(0.03);
    expect(Math.abs(r.theta.L1 - TRUTH.L1)).toBeLessThan(0.01);
    // O ajuste melhora face aos priors e desce ao nível do ruído injetado
    // (5% de ~15 mm + 0.3 mm ≈ 0.8–1 mm): não pode, nem deve, ir abaixo disso.
    expect(r.rmse).toBeLessThan(0.8 * r.rmsePrior);
    expect(r.rmse).toBeLessThan(1.0);
    expect(r.r2).toBeGreaterThan(0.9);
    // Com três ventos diferentes, κ e L1 ficam informados pelos dados.
    expect(r.params.kappa.informedBy).toBe("dados");
    expect(r.params.L1.informedBy).not.toBe("prior");
    expect(r.sessions).toHaveLength(3);
    expect(r.sessions[0]!.curveFit).toHaveLength(r.sessions[0]!.curveY.length);
  }, 30000);

  it("é honesto quando os dados não informam: sem vento de través, κ fica no prior", () => {
    const head = synthesizeSession(
      { name: "vento de frente", pressureBar: 8, marchSpeed: U, bearingDeg: 0, wind: { speed: 3, fromDeg: 0 }, canY: cans },
      MACHINE,
      TRUTH,
      { seed: 5 },
    );
    const r = calibrate([head], MACHINE, PRIOR);
    // Um só vento: os dados fixam L0 + w·L1, não cada um → correlação forte e negativa.
    const l = r.correlations.find((c) => c.a === "L0" && c.b === "L1");
    expect(l).toBeDefined();
    expect(l!.rho).toBeLessThan(-0.9);
    expect(r.params.L1.informedBy).not.toBe("dados");
    // Vento ao longo da faixa quase não muda D(y) → κ não fica fixado pelos dados.
    expect(r.params.kappa.informedBy).not.toBe("dados");
    expect(Math.abs(r.theta.kappa - PRIOR.kappa)).toBeLessThan(1.0);
  }, 30000);

  it("rejeita entradas inválidas", () => {
    expect(() => calibrate([], MACHINE, PRIOR)).toThrow();
    expect(() =>
      calibrate([{ ...sessions[0]!, cans: sessions[0]!.cans.slice(0, 2) }], MACHINE, PRIOR),
    ).toThrow();
  });
});
