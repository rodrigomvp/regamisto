import type { OrientationScore } from "../model/index.js";

interface ScoreChartProps {
  curve: OrientationScore[];
  /** Orientação ótima (destacada com a cor de acento = recomendação). */
  optimum: number;
  /** Rumo atual das faixas (tracejado neutro). */
  current: number;
}

const W = 560;
const H = 170;
const PAD = { l: 44, r: 12, t: 30, b: 24 };

/**
 * Gráfico SVG de pontuação em função da orientação. Cores por classes CSS
 * (tokens do tema); ótimo e rumo atual distinguem-se também pelo traço
 * (contínuo vs tracejado) e por rótulo de texto.
 */
export function ScoreChart({ curve, optimum, current }: ScoreChartProps) {
  if (curve.length < 2) return null;
  const oMin = curve[0]!.orientation;
  const oMax = curve[curve.length - 1]!.orientation;
  const scores = curve.map((p) => p.score);
  const sMin = Math.min(...scores);
  const sMax = Math.max(...scores);
  const sRange = sMax - sMin || 1;
  // Curvas quase planas (ruído Monte-Carlo) precisam de mais casas para se lerem.
  const dec = sRange < 0.05 ? 3 : 2;

  const px = (o: number) => PAD.l + ((o - oMin) / (oMax - oMin)) * (W - PAD.l - PAD.r);
  const py = (s: number) => PAD.t + (1 - (s - sMin) / sRange) * (H - PAD.t - PAD.b);

  const path = curve
    .map((p, i) => `${i === 0 ? "M" : "L"}${px(p.orientation).toFixed(1)},${py(p.score).toFixed(1)}`)
    .join(" ");
  const baseY = H - PAD.b;
  const area = `${path} L${px(oMax).toFixed(1)},${baseY} L${px(oMin).toFixed(1)},${baseY} Z`;
  const ticks = [oMin, Math.round((oMin + oMax) / 2), oMax];
  const curX = px(Math.min(oMax, Math.max(oMin, current)));
  const optX = px(optimum);
  // Evita sobrepor os dois rótulos quando os rumos estão próximos.
  const near = Math.abs(curX - optX) < 70;

  return (
    <svg
      className="score-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Pontuação por rumo: ótimo em ${Math.round(optimum)}°, rumo atual ${Math.round(current)}°, pontuação entre ${sMin.toFixed(dec)} e ${sMax.toFixed(dec)}`}
    >
      <line className="sc-grid" x1={PAD.l} y1={PAD.t} x2={W - PAD.r} y2={PAD.t} />
      <line className="sc-axis" x1={PAD.l} y1={baseY} x2={W - PAD.r} y2={baseY} />
      <text className="sc-tick" x={PAD.l - 6} y={PAD.t + 4} textAnchor="end">
        {sMax.toFixed(dec)}
      </text>
      <text className="sc-tick" x={PAD.l - 6} y={baseY} textAnchor="end">
        {sMin.toFixed(dec)}
      </text>
      {ticks.map((t) => (
        <text key={t} className="sc-tick" x={px(t)} y={H - 6} textAnchor="middle">
          {t}°
        </text>
      ))}

      <path className="sc-area" d={area} />
      <path className="sc-line" d={path} />

      <line className="sc-current" x1={curX} y1={PAD.t} x2={curX} y2={baseY} />
      <text className="sc-label" x={curX} y={PAD.t - 12} textAnchor={near ? (curX < optX ? "end" : "start") : "middle"}>
        atual {Math.round(current)}°
      </text>

      <line className="sc-optimum" x1={optX} y1={PAD.t} x2={optX} y2={baseY} />
      <circle className="sc-optimum-dot" cx={optX} cy={py(sMax)} r={4.5} />
      <text
        className="sc-label is-accent"
        x={optX}
        y={PAD.t - 12}
        textAnchor={near ? (optX <= curX ? "end" : "start") : "middle"}
      >
        ótimo {Math.round(optimum)}°
      </text>
    </svg>
  );
}
