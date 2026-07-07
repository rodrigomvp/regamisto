import type { FieldMetrics as FieldMetricsData } from "../model/index.js";
import { score } from "../model/index.js";

interface FieldMetricsProps {
  metrics: FieldMetricsData;
}

/** Cor de semáforo (verde / âmbar / vermelho) por limiares. */
function light(value: number, good: number, ok: number): string {
  if (value >= good) return "#16a34a";
  if (value >= ok) return "#d97706";
  return "#dc2626";
}

/** Métricas do campo finito recortado ao contorno. */
export function FieldMetrics({ metrics }: FieldMetricsProps) {
  const s = score({ du: metrics.du, coverage: metrics.coverage, waste: metrics.waste });
  return (
    <div className="metrics">
      <div className="metric big" style={{ borderColor: light(metrics.du, 0.85, 0.7) }}>
        <span className="metric-label">DU do campo</span>
        <span className="metric-value" style={{ color: light(metrics.du, 0.85, 0.7) }}>
          {metrics.du.toFixed(2)}
        </span>
      </div>
      <div className="metric big" style={{ borderColor: light(metrics.coverage, 0.9, 0.75) }}>
        <span className="metric-label">Cobertura</span>
        <span className="metric-value" style={{ color: light(metrics.coverage, 0.9, 0.75) }}>
          {(metrics.coverage * 100).toFixed(0)}
          <small>%</small>
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">CU do campo</span>
        <span className="metric-value sm" style={{ color: light(metrics.cu, 84, 70) }}>
          {metrics.cu.toFixed(1)}
          <small>%</small>
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">Desperdício (fora)</span>
        <span className="metric-value sm" style={{ color: light(1 - metrics.waste, 0.8, 0.65) }}>
          {(metrics.waste * 100).toFixed(0)}
          <small>%</small>
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">Score</span>
        <span className="metric-value sm">{s.toFixed(2)}</span>
      </div>
      <div className="metric">
        <span className="metric-label">Faixas · média</span>
        <span className="metric-value sm">
          {metrics.faixas} · {metrics.meanInside.toFixed(0)}
          <small>mm</small>
        </span>
      </div>
    </div>
  );
}
