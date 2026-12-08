import type { OrientationScore } from "../model/index.js";

interface ScoreChartProps {
  curve: OrientationScore[];
  /** Orientação ótima (destacada a verde). */
  optimum: number;
  /** Rumo atual das faixas (destacado a azul). */
  current: number;
}

const W = 460;
const H = 150;
const PAD = { l: 34, r: 10, t: 10, b: 22 };

/** Gráfico SVG de score em função da orientação, com ótimo e rumo atual. */
export function ScoreChart({ curve, optimum, current }: ScoreChartProps) {
  if (curve.length < 2) return null;
  const oMin = curve[0]!.orientation;
  const oMax = curve[curve.length - 1]!.orientation;
  const scores = curve.map((p) => p.score);
  const sMin = Math.min(...scores);
  const sMax = Math.max(...scores);
  const sRange = sMax - sMin || 1;

  const px = (o: number) => PAD.l + ((o - oMin) / (oMax - oMin)) * (W - PAD.l - PAD.r);
  const py = (s: number) => PAD.t + (1 - (s - sMin) / sRange) * (H - PAD.t - PAD.b);

  const path = curve.map((p, i) => `${i === 0 ? "M" : "L"}${px(p.orientation).toFixed(1)},${py(p.score).toFixed(1)}`).join(" ");
  const baseY = H - PAD.b;

  return (
    <svg className="score-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Score vs orientação">
      {/* eixos */}
      <line x1={PAD.l} y1={baseY} x2={W - PAD.r} y2={baseY} stroke="#334155" />
      <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={baseY} stroke="#334155" />
      {/* rumo atual */}
      <line x1={px(current)} y1={PAD.t} x2={px(current)} y2={baseY} stroke="#38bdf8" strokeWidth={1.5} strokeDasharray="4 3" />
      {/* orientação ótima */}
      <line x1={px(optimum)} y1={PAD.t} x2={px(optimum)} y2={baseY} stroke="#16a34a" strokeWidth={1.5} />
      {/* curva */}
      <path d={path} fill="none" stroke="#e2e8f0" strokeWidth={1.8} />
      <circle cx={px(optimum)} cy={py(sMax)} r={3.5} fill="#16a34a" />
      {/* rótulos */}
      <text x={PAD.l} y={H - 6} fill="#94a3b8" fontSize="10">{oMin}°</text>
      <text x={W - PAD.r} y={H - 6} fill="#94a3b8" fontSize="10" textAnchor="end">{oMax}°</text>
      <text x={px(optimum)} y={PAD.t + 8} fill="#16a34a" fontSize="10" textAnchor="middle">ótimo {Math.round(optimum)}°</text>
    </svg>
  );
}
