import type { WindowStatus } from "../model/index.js";
import { STATUS_META } from "./status.js";

interface MetricsProps {
  cu: number;
  du: number;
  meanDepth: number;
  loss: number;
  /** Classificação do modelo das condições atuais. */
  status: WindowStatus;
}

/** Cor de semáforo a partir de limiares (verde / âmbar / vermelho). */
function light(value: number, good: number, ok: number): string {
  if (value >= good) return "#16a34a";
  if (value >= ok) return "#d97706";
  return "#dc2626";
}

/** Painel de destaque com CU, DU e leituras de apoio à decisão. */
export function Metrics({ cu, du, meanDepth, loss, status }: MetricsProps) {
  const meta = STATUS_META[status];
  return (
    <div className="metrics">
      <div className="metric big" style={{ borderColor: meta.color }}>
        <span className="metric-label">Condições agora</span>
        <span className="metric-value status" style={{ color: meta.color }}>
          {meta.label}
        </span>
      </div>
      <div className="metric big" style={{ borderColor: light(du, 0.85, 0.7) }}>
        <span className="metric-label">DU (low-quarter)</span>
        <span className="metric-value" style={{ color: light(du, 0.85, 0.7) }}>
          {du.toFixed(2)}
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">CU (Christiansen)</span>
        <span className="metric-value sm" style={{ color: light(cu, 84, 70) }}>
          {cu.toFixed(1)}
          <small>%</small>
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">Aplicação média</span>
        <span className="metric-value sm">
          {meanDepth.toFixed(1)}
          <small>mm</small>
        </span>
      </div>
      <div className="metric">
        <span className="metric-label">Perda (WDEL)</span>
        <span className="metric-value sm">
          {(loss * 100).toFixed(0)}
          <small>%</small>
        </span>
      </div>
    </div>
  );
}
