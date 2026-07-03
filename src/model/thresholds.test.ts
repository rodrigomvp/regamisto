import { describe, expect, it } from "vitest";
import {
  DU_GREEN_MIN,
  DU_YELLOW_MIN,
  LOSS_GREEN_MAX,
  LOSS_YELLOW_MAX,
  classify,
  isAcceptable,
} from "./thresholds.js";

describe("classify", () => {
  it("campo perfeito → verde", () => {
    expect(classify(1, 0)).toBe("green");
    expect(classify(0.95, 0.1)).toBe("green");
  });

  it("verde exige os dois bons (DU ≥ 0.85 E perda ≤ 0.15)", () => {
    expect(classify(DU_GREEN_MIN, LOSS_GREEN_MAX)).toBe("green"); // fronteira inclusiva
    expect(classify(0.84, 0.1)).toBe("yellow"); // DU insuficiente
    expect(classify(0.95, 0.16)).toBe("yellow"); // perda demais para verde
  });

  it("amarelo na faixa intermédia", () => {
    expect(classify(DU_YELLOW_MIN, 0.1)).toBe("yellow"); // DU = 0.70
    expect(classify(0.9, LOSS_YELLOW_MAX)).toBe("yellow"); // perda = 0.25
  });

  it("vermelho domina (DU < 0.70 OU perda > 0.25)", () => {
    expect(classify(0.69, 0.1)).toBe("red");
    expect(classify(0.95, 0.26)).toBe("red");
    expect(classify(0.5, 0.05)).toBe("red");
  });

  it("isAcceptable: verde/amarelo sim, vermelho não", () => {
    expect(isAcceptable("green")).toBe(true);
    expect(isAcceptable("yellow")).toBe(true);
    expect(isAcceptable("red")).toBe(false);
  });
});
