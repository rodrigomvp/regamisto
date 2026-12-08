import { describe, expect, it } from "vitest";
import { designWind, predominantWind, type WindSample } from "./designWind.js";

describe("predominantWind", () => {
  it("mesma direção → devolve essa direção e a velocidade média", () => {
    const w = predominantWind([
      { speed: 4, fromDeg: 90 },
      { speed: 6, fromDeg: 90 },
      { speed: 8, fromDeg: 90 },
    ]);
    expect(w.fromDeg).toBeCloseTo(90, 4);
    expect(w.speed).toBeCloseTo(6, 9);
  });

  it("os ventos mais fortes dominam o rumo (média vetorial ponderada)", () => {
    const w = predominantWind([
      { speed: 10, fromDeg: 90 },
      { speed: 1, fromDeg: 0 },
    ]);
    expect(w.fromDeg).toBeGreaterThan(75); // puxado para ~90
    expect(w.speed).toBeCloseTo(5.5, 9); // média dos módulos
  });

  it("direções opostas cancelam-se na resultante (velocidade típica mantém-se)", () => {
    const w = predominantWind([
      { speed: 5, fromDeg: 0 },
      { speed: 5, fromDeg: 180 },
    ]);
    expect(w.speed).toBeCloseTo(5, 9);
  });

  it("vetor vazio → calmo", () => {
    expect(predominantWind([])).toEqual({ speed: 0, fromDeg: 0 });
  });
});

describe("designWind", () => {
  const current: WindSample = { speed: 3, fromDeg: 270 };
  const forecast: WindSample[] = [
    { speed: 8, fromDeg: 90 },
    { speed: 8, fromDeg: 90 },
  ];
  it("modo current → vento atual", () => {
    expect(designWind("current", current, forecast)).toEqual(current);
  });
  it("modo forecast → vento predominante da previsão", () => {
    const w = designWind("forecast", current, forecast);
    expect(w.fromDeg).toBeCloseTo(90, 4);
    expect(w.speed).toBeCloseTo(8, 9);
  });
});
