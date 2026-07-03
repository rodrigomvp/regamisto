import { describe, expect, it } from "vitest";
import { LOSS_YELLOW_MAX } from "./thresholds.js";
import type { DriftParams, LossParams, MachineProfile } from "./types.js";
import {
  bestBlock,
  evaluateHour,
  relativeWindVector,
  type HourEvaluation,
  type ScanConfig,
  type WindowSetup,
} from "./window.js";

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

/** Config determinística para os testes (partículas suficientes p/ pouco ruído). */
const CFG: ScanConfig = {
  machine: MACHINE,
  drift: DRIFT,
  loss: LOSS,
  particles: 20000,
  gridN: 96,
  stripSamples: 160,
  seed: 1,
};

function setup(over: Partial<WindowSetup> = {}): WindowSetup {
  return { pressureBar: 8, spacing: 30, marchSpeed: 60 / 3600, faixaBearingDeg: 0, ...over };
}

describe("relativeWindVector (direção relativa ao rumo das faixas)", () => {
  const S = 6;
  it("vento de frente/cauda fica ao longo da marcha (x)", () => {
    const v = relativeWindVector(S, 180, 0); // sopra de Sul, marcha p/ Norte → vai p/ Norte = +x
    expect(v.x).toBeCloseTo(S, 6);
    expect(v.y).toBeCloseTo(0, 6);
  });
  it("vento de través fica na transversal (y)", () => {
    const v = relativeWindVector(S, 270, 0); // sopra de Oeste → vai p/ Este = transversal
    expect(Math.abs(v.x)).toBeLessThan(1e-6);
    expect(Math.abs(v.y)).toBeCloseTo(S, 6);
  });
  it("o rumo das faixas roda o referencial (o mesmo vento muda de papel)", () => {
    // Vento de Oeste: através com marcha a Norte; de frente com marcha a Este.
    const cross = relativeWindVector(S, 270, 0);
    const along = relativeWindVector(S, 270, 90);
    expect(Math.abs(cross.y)).toBeCloseTo(S, 6); // transversal
    expect(Math.abs(along.x)).toBeCloseTo(S, 6); // ao longo
  });
});

describe("evaluateHour (classificação baseada no modelo)", () => {
  it("campo perfeito (condições calmas) → tudo verde", () => {
    for (const speed of [0, 0.5, 1, 1.5]) {
      const e = evaluateHour(setup(), { speed, fromDeg: 0 }, CFG);
      expect(e.status).toBe("green");
    }
  });

  it("a direção entra: vento de través dá MENOS DU que de frente (mesma velocidade)", () => {
    const s = setup({ pressureBar: 6, spacing: 32 });
    const head = evaluateHour(s, { speed: 5, fromDeg: 180 }, CFG); // ao longo da marcha
    const cross = evaluateHour(s, { speed: 5, fromDeg: 270 }, CFG); // perpendicular
    expect(cross.du).toBeLessThan(head.du - 0.03); // margem clara → a direção pesa
  });

  it("vento de través a velocidade moderada → vermelho pela via do DU", () => {
    const s = setup({ pressureBar: 5, spacing: 38 });
    const cross = evaluateHour(s, { speed: 5, fromDeg: 270 }, CFG);
    // A perda (só do módulo) NÃO chega a vermelho → o vermelho vem mesmo do DU/direção.
    expect(cross.loss).toBeLessThanOrEqual(LOSS_YELLOW_MAX);
    expect(cross.status).toBe("red");
  });
});

/** Avaliação sintética: só interessa status/DU para testar a deteção de bloco. */
function hour(status: HourEvaluation["status"], du: number): HourEvaluation {
  return { status, du, loss: 0.1 };
}

describe("bestBlock (deteção do melhor bloco contíguo)", () => {
  it("escolhe o bloco verde mais longo, sem amarelos desnecessários", () => {
    const evals = [
      hour("red", 0.5),
      hour("green", 0.9),
      hour("green", 0.88),
      hour("green", 0.86),
      hour("yellow", 0.75),
      hour("red", 0.5),
      hour("green", 0.9),
      hour("red", 0.5),
    ];
    const block = bestBlock(evals, 2);
    expect(block).not.toBeNull();
    expect(block!.startIdx).toBe(1);
    expect(block!.endIdx).toBe(4); // exclusivo → horas 1,2,3
    expect(block!.hours).toBe(3);
    expect(block!.yellowCount).toBe(0);
    expect(block!.avgDu).toBeCloseTo((0.9 + 0.88 + 0.86) / 3, 9);
  });

  it("usa amarelo só quando o verde não chega à duração", () => {
    const evals = [hour("green", 0.86), hour("green", 0.86), hour("yellow", 0.75), hour("red", 0.5)];
    const block = bestBlock(evals, 3); // verde só dá 2 → precisa de 1 amarelo
    expect(block!.startIdx).toBe(0);
    expect(block!.endIdx).toBe(3);
    expect(block!.hours).toBe(3);
    expect(block!.yellowCount).toBe(1);
  });

  it("prefere verde curto a amarelo longo (amarelo só se necessário)", () => {
    const evals = [hour("green", 0.9), hour("green", 0.9), hour("yellow", 0.7), hour("yellow", 0.7)];
    const block = bestBlock(evals, 2);
    expect(block!.startIdx).toBe(0);
    expect(block!.endIdx).toBe(2); // os 2 verdes, sem esticar p/ amarelo
    expect(block!.yellowCount).toBe(0);
  });

  it("devolve null se nenhum bloco atinge a duração", () => {
    const evals = [hour("green", 0.9), hour("red", 0.5), hour("green", 0.9), hour("red", 0.5)];
    expect(bestBlock(evals, 2)).toBeNull();
  });
});
