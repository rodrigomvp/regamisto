import { describe, expect, it } from "vitest";
import { CATCHCAN_TEMPLATE, normalizeKey, parseCatchCanCsv } from "./catchcanCsv.js";

describe("parseCatchCanCsv", () => {
  it("lê o modelo distribuído (separador ; e vírgula decimal)", () => {
    const r = parseCatchCanCsv(CATCHCAN_TEMPLATE, "ficheiro.csv");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.session.name).toBe("Exemplo (substitua pelos seus dados)");
    expect(r.session.pressureBar).toBe(8);
    expect(r.session.marchSpeed).toBeCloseTo(60 / 3600, 10);
    expect(r.session.wind).toEqual({ speed: 3.2, fromDeg: 290 });
    expect(r.session.cans).toHaveLength(20);
    expect(r.session.cans[0]).toEqual({ y: -54, depthMm: 0.4 });
    expect(r.warnings).toEqual([]);
  });

  it("aceita vírgula como separador com ponto decimal, e chaves com acentos/maiúsculas", () => {
    const csv = [
      "# Pressão_bar: 7.5",
      "# Velocidade marcha m/h: 50".replace("m/h", "m_h"),
      "# rumo_faixa_graus: 90",
      "# vento_m_s: 0",
      "# vento_de_graus: 0",
      "Posicao_m,Lamina_mm",
      "-10,5.5",
      "0,6",
      "10,5.25",
    ].join("\n");
    const r = parseCatchCanCsv(csv, "x");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.session.name).toBe("x");
    expect(r.session.pressureBar).toBe(7.5);
    expect(r.session.cans.map((c) => c.depthMm)).toEqual([5.5, 6, 5.25]);
  });

  it("converte volume (mL) em lâmina com o diâmetro do balde", () => {
    const csv = [
      "# pressao_bar: 8",
      "# velocidade_marcha_m_h: 60",
      "# rumo_faixa_graus: 0",
      "# vento_m_s: 2",
      "# vento_de_graus: 270",
      "# diametro_balde_mm: 100",
      "posicao_m;volume_ml",
      "-5;78,54",
      "0;0",
      "5;157,08",
    ].join("\n");
    const r = parseCatchCanCsv(csv, "x");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Boca de 100 mm → área 7854 mm²; 78.54 mL = 78540 mm³ → 10 mm.
    expect(r.session.cans[0]!.depthMm).toBeCloseTo(10, 3);
    expect(r.session.cans[2]!.depthMm).toBeCloseTo(20, 3);
  });

  it("reporta metadados em falta e linhas inválidas com o número da linha", () => {
    const csv = ["# pressao_bar: 8", "posicao_m;lamina_mm", "-5;3", "abc;4", "5;-1", "10;2"].join("\n");
    const r = parseCatchCanCsv(csv, "x");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.some((e) => e.includes("velocidade_marcha_m_h"))).toBe(true);
    expect(r.errors.some((e) => e.includes("vento_de_graus"))).toBe(true);
  });

  it("valida as linhas de dados depois dos metadados", () => {
    const head = [
      "# pressao_bar: 8",
      "# velocidade_marcha_m_h: 60",
      "# rumo_faixa_graus: 0",
      "# vento_m_s: 2",
      "# vento_de_graus: 270",
      "posicao_m;lamina_mm",
    ];
    const r = parseCatchCanCsv([...head, "-5;3", "abc;4", "5;-1", "10;2"].join("\n"), "x");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toContain('Linha 8: esperava dois números, encontrei "abc;4".');
    expect(r.errors.some((e) => e.startsWith("Linha 9:"))).toBe(true);
  });

  it("avisa quando os baldes estão todos de um só lado", () => {
    const csv = [
      "# pressao_bar: 8",
      "# velocidade_marcha_m_h: 60",
      "# rumo_faixa_graus: 0",
      "# vento_m_s: 2",
      "# vento_de_graus: 270",
      "posicao_m;lamina_mm",
      "5;3",
      "10;4",
      "15;5",
    ].join("\n");
    const r = parseCatchCanCsv(csv, "x");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings.length).toBe(1);
  });

  it("rejeita valores fora do plausível", () => {
    const csv = [
      "# pressao_bar: 80",
      "# velocidade_marcha_m_h: 60",
      "# rumo_faixa_graus: 0",
      "# vento_m_s: 2",
      "# vento_de_graus: 400",
      "posicao_m;lamina_mm",
      "-5;3",
      "0;4",
      "5;5",
    ].join("\n");
    const r = parseCatchCanCsv(csv, "x");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toHaveLength(2);
  });

  it("normaliza chaves", () => {
    expect(normalizeKey(" Direção do Vento ")).toBe("direcao_do_vento");
  });
});
