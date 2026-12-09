import type { SessionFit } from "../model/index.js";

interface ProfileChartProps {
  fit: SessionFit;
}

const W = 520;
const H = 230;
const PAD = { l: 40, r: 12, t: 12, b: 40 };

/** Passo "redondo" para ~`target` divisões de um intervalo. */
function niceStep(span: number, target: number): number {
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag;
}

/**
 * Perfil transversal de um ensaio: baldes medidos (pontos), modelo com os
 * priors (tracejado) e modelo calibrado (contínuo, cor de acento). Distinguem-se
 * por forma e traço, não só por cor.
 */
export function ProfileChart({ fit }: ProfileChartProps) {
  const xs = fit.curveY;
  const x0 = xs[0]!;
  const x1 = xs[xs.length - 1]!;
  const yMax = Math.max(...fit.observed, ...fit.curveFit, ...fit.curvePrior, 1) * 1.08;

  const px = (x: number) => PAD.l + ((x - x0) / (x1 - x0)) * (W - PAD.l - PAD.r);
  const py = (v: number) => PAD.t + (1 - v / yMax) * (H - PAD.t - PAD.b);
  const line = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"}${px(xs[i]!).toFixed(1)},${py(v).toFixed(1)}`).join(" ");

  const xStep = niceStep(x1 - x0, 6);
  const xTicks: number[] = [];
  for (let t = Math.ceil(x0 / xStep) * xStep; t <= x1; t += xStep) xTicks.push(Math.round(t));
  const yStep = niceStep(yMax, 4);
  const yTicks: number[] = [];
  for (let t = 0; t <= yMax; t += yStep) yTicks.push(Number(t.toFixed(6)));
  const baseY = H - PAD.b;

  return (
    <svg
      className="profile-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Ensaio ${fit.name}: ${fit.observed.length} baldes; erro médio ${fit.rmsePrior.toFixed(1)} mm com os priors e ${fit.rmse.toFixed(1)} mm calibrado`}
    >
      {yTicks.map((t) => (
        <g key={`y${t}`}>
          <line className="pc-grid" x1={PAD.l} y1={py(t)} x2={W - PAD.r} y2={py(t)} />
          <text className="pc-tick" x={PAD.l - 6} y={py(t) + 4} textAnchor="end">
            {t}
          </text>
        </g>
      ))}
      {xTicks.map((t) => (
        <text key={`x${t}`} className="pc-tick" x={px(t)} y={baseY + 15} textAnchor="middle">
          {t}
        </text>
      ))}
      {x0 < 0 && x1 > 0 && <line className="pc-lane" x1={px(0)} y1={PAD.t} x2={px(0)} y2={baseY} />}
      <line className="pc-axis" x1={PAD.l} y1={baseY} x2={W - PAD.r} y2={baseY} />
      <text className="pc-axis-label" x={PAD.l} y={H - 4}>
        ← esquerda
      </text>
      <text className="pc-axis-label" x={(PAD.l + W - PAD.r) / 2} y={H - 4} textAnchor="middle">
        posição face à linha de marcha (m)
      </text>
      <text className="pc-axis-label" x={W - PAD.r} y={H - 4} textAnchor="end">
        direita →
      </text>
      <text className="pc-axis-label" x={4} y={PAD.t + 2} dominantBaseline="hanging">
        mm
      </text>

      <path className="pc-prior" d={line(fit.curvePrior)} />
      <path className="pc-fit" d={line(fit.curveFit)} />
      {fit.canY.map((y, i) => (
        <circle key={i} className="pc-obs" cx={px(y)} cy={py(fit.observed[i]!)} r={3.2} />
      ))}
    </svg>
  );
}
