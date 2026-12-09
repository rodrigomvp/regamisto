/**
 * Leitura de ensaios de baldes em CSV (borda da aplicação: texto → tipos do motor).
 *
 * Formato — um ficheiro por ensaio:
 *
 *   # sessao: Mondego, 10 jul 2026, manhã
 *   # pressao_bar: 8
 *   # velocidade_marcha_m_h: 60
 *   # rumo_faixa_graus: 0
 *   # vento_m_s: 3,2
 *   # vento_de_graus: 290
 *   posicao_m;lamina_mm
 *   -60;0,0
 *   -57;1,4
 *
 * - `posicao_m`: distância à linha de marcha; POSITIVO = à DIREITA de quem segue
 *   no sentido de marcha.
 * - Em vez de `lamina_mm` pode usar-se `volume_ml` com `# diametro_balde_mm: …`
 *   (lâmina = volume / área da boca do balde).
 * - Separador `;`, `,` ou tabulação. Com `;` ou tabulação aceita-se vírgula
 *   decimal (é o que o Excel em português exporta).
 * - Chaves sem distinção de maiúsculas e acentos ("Pressão_bar" = "pressao_bar").
 */

import type { CatchCanSession } from "../model/index.js";

export type ParseResult =
  | { ok: true; session: CatchCanSession; warnings: string[] }
  | { ok: false; errors: string[] };

/** Modelo para descarregar (preenchido com um exemplo curto). */
export const CATCHCAN_TEMPLATE = `# regamisto — ensaio de baldes (uma linha de baldes perpendicular à faixa)
# Uma passagem completa da máquina sobre a linha de baldes, longe do início e do fim da faixa.
# posicao_m: distância à linha de marcha; POSITIVO = à DIREITA de quem segue no sentido de marcha.
# Pode trocar lamina_mm por volume_ml e indicar diametro_balde_mm.
# sessao: Exemplo (substitua pelos seus dados)
# pressao_bar: 8
# velocidade_marcha_m_h: 60
# rumo_faixa_graus: 0
# vento_m_s: 3,2
# vento_de_graus: 290
posicao_m;lamina_mm
-54;0,4
-48;3,1
-42;7,9
-36;12,6
-30;15,0
-24;14,1
-18;12,2
-12;10,9
-6;10,1
0;9,8
6;10,4
12;11,6
18;13,5
24;15,8
30;17,2
36;15,9
42;11,3
48;5,6
54;1,2
60;0,0
`;

/** Chave normalizada: minúsculas, sem acentos, espaços → "_". */
export function normalizeKey(k: string): string {
  return k
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

/** Número com ponto ou vírgula decimal; NaN se inválido. */
function parseNumber(raw: string, allowComma: boolean): number {
  let t = raw.trim();
  if (t === "") return Number.NaN;
  if (allowComma) t = t.replace(",", ".");
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

const REQUIRED = {
  pressao_bar: "pressão (bar)",
  velocidade_marcha_m_h: "velocidade de marcha (m/h)",
  rumo_faixa_graus: "rumo da faixa (graus)",
  vento_m_s: "velocidade do vento (m/s)",
  vento_de_graus: "direção de onde sopra o vento (graus)",
} as const;

/**
 * Lê um ensaio. Erros com o número da linha, em linguagem de quem preenche a
 * folha, não de quem programou o leitor.
 *
 * @param fallbackName nome a usar se faltar `# sessao:` (ex.: o nome do ficheiro).
 */
export function parseCatchCanCsv(text: string, fallbackName: string): ParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const meta = new Map<string, { value: string; line: number }>();
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);

  let header: string[] | null = null;
  let delim = ",";
  const rows: { cells: string[]; line: number }[] = [];

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    const n = idx + 1;
    if (line === "") return;
    if (line.startsWith("#")) {
      const body = line.slice(1);
      const colon = body.indexOf(":");
      if (colon > 0) meta.set(normalizeKey(body.slice(0, colon)), { value: body.slice(colon + 1).trim(), line: n });
      return;
    }
    if (!header) {
      delim = line.includes(";") ? ";" : line.includes("\t") ? "\t" : ",";
      header = line.split(delim).map(normalizeKey);
      return;
    }
    rows.push({ cells: line.split(delim), line: n });
  });

  // Metadados obrigatórios.
  const num = (key: keyof typeof REQUIRED): number => {
    const m = meta.get(key);
    if (!m) {
      errors.push(`Falta a linha "# ${key}: …" com a ${REQUIRED[key]}.`);
      return Number.NaN;
    }
    const v = parseNumber(m.value, true);
    if (!Number.isFinite(v)) errors.push(`Linha ${m.line}: "${m.value}" não é um número válido para ${REQUIRED[key]}.`);
    return v;
  };
  const pressureBar = num("pressao_bar");
  const marchMh = num("velocidade_marcha_m_h");
  const bearingDeg = num("rumo_faixa_graus");
  const windSpeed = num("vento_m_s");
  const windFrom = num("vento_de_graus");

  if (Number.isFinite(pressureBar) && (pressureBar < 1 || pressureBar > 12))
    errors.push(`A pressão (${pressureBar} bar) está fora do intervalo plausível de 1 a 12 bar.`);
  if (Number.isFinite(marchMh) && (marchMh <= 0 || marchMh > 500))
    errors.push(`A velocidade de marcha (${marchMh} m/h) deve estar entre 0 e 500 m/h.`);
  if (Number.isFinite(windSpeed) && (windSpeed < 0 || windSpeed > 25))
    errors.push(`O vento (${windSpeed} m/s) deve estar entre 0 e 25 m/s.`);
  for (const [v, label] of [
    [bearingDeg, "O rumo da faixa"],
    [windFrom, "A direção do vento"],
  ] as const) {
    if (Number.isFinite(v) && (v < 0 || v > 360)) errors.push(`${label} (${v}°) deve estar entre 0 e 360°.`);
  }

  // Colunas.
  if (!header) {
    errors.push('Não encontrei a linha de cabeçalho (ex.: "posicao_m;lamina_mm").');
    return { ok: false, errors };
  }
  const cols: string[] = header;
  const iPos = cols.indexOf("posicao_m");
  const iDepth = cols.indexOf("lamina_mm");
  const iVol = cols.indexOf("volume_ml");
  if (iPos < 0) errors.push('Falta a coluna "posicao_m".');
  if (iDepth < 0 && iVol < 0) errors.push('Falta a coluna "lamina_mm" (ou "volume_ml" com o diâmetro do balde).');

  let mmPerMl = Number.NaN;
  if (iDepth < 0 && iVol >= 0) {
    const d = meta.get("diametro_balde_mm");
    const dMm = d ? parseNumber(d.value, true) : Number.NaN;
    if (!Number.isFinite(dMm) || dMm <= 0) {
      errors.push('Com a coluna "volume_ml" é preciso indicar "# diametro_balde_mm: …".');
    } else {
      // 1 mL = 1000 mm³; lâmina (mm) = volume (mm³) / área (mm²).
      mmPerMl = 1000 / ((Math.PI * dMm * dMm) / 4);
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  const allowComma = delim !== ",";
  const cans: { y: number; depthMm: number }[] = [];
  for (const { cells, line } of rows) {
    const y = parseNumber(cells[iPos] ?? "", allowComma);
    const rawDepth = iDepth >= 0 ? cells[iDepth] ?? "" : cells[iVol] ?? "";
    const v = parseNumber(rawDepth, allowComma);
    if (!Number.isFinite(y) || !Number.isFinite(v)) {
      errors.push(`Linha ${line}: esperava dois números, encontrei "${cells.join(delim)}".`);
      continue;
    }
    if (v < 0) {
      errors.push(`Linha ${line}: a lâmina não pode ser negativa (${v}).`);
      continue;
    }
    cans.push({ y, depthMm: iDepth >= 0 ? v : v * mmPerMl });
  }
  if (cans.length < 3) errors.push(`São precisos pelo menos 3 baldes; encontrei ${cans.length}.`);
  if (errors.length > 0) return { ok: false, errors };

  cans.sort((a, b) => a.y - b.y);
  for (let i = 1; i < cans.length; i++) {
    if (cans[i]!.y === cans[i - 1]!.y) warnings.push(`Há dois baldes na posição ${cans[i]!.y} m.`);
  }
  if (cans.every((c) => c.y >= 0) || cans.every((c) => c.y <= 0)) {
    warnings.push("Todos os baldes estão do mesmo lado da linha de marcha — o perfil fica incompleto.");
  }

  return {
    ok: true,
    warnings,
    session: {
      name: meta.get("sessao")?.value || fallbackName,
      pressureBar,
      marchSpeed: marchMh / 3600,
      bearingDeg,
      wind: { speed: windSpeed, fromDeg: windFrom },
      cans,
    },
  };
}
