import type { HourEvaluation, RecommendedBlock, WindowStatus } from "../model/index.js";
import type { HourlyWind } from "../weather/openMeteo.js";
import { compassLabel } from "../weather/wind.js";
import { STATUS_META } from "./status.js";

interface WindTimelineProps {
  hours: HourlyWind[];
  /** Classificação do modelo por hora (alinhada com `hours`). */
  evals: HourEvaluation[];
  /** Bloco recomendado (null se nenhum atinge a duração da posição). */
  block: RecommendedBlock | null;
}

/** Etiqueta de hora "22h" a partir do ISO local. */
function hourLabel(iso: string): string {
  return `${iso.slice(11, 13)}h`;
}

/** Diferença em dias de calendário entre a hora `idx` e a primeira da lista. */
function dayOffset(hours: HourlyWind[], idx: number): number {
  const d0 = new Date(hours[0]!.time);
  const di = new Date(hours[Math.min(idx, hours.length - 1)]!.time);
  const a = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate());
  const b = new Date(di.getFullYear(), di.getMonth(), di.getDate());
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Etiqueta de hora com marca de dia seguinte: "14h(+1)". */
function labelAt(hours: HourlyWind[], idx: number): string {
  const clamped = Math.min(idx, hours.length - 1);
  const off = dayOffset(hours, idx);
  return `${hourLabel(hours[clamped]!.time)}${off > 0 ? `(+${off})` : ""}`;
}

/** Texto do bloco recomendado (baseado no modelo). */
function blockSummary(hours: HourlyWind[], block: RecommendedBlock | null): string {
  if (!block) return "Sem bloco aceitável para a duração pedida";
  const start = labelAt(hours, block.startIdx);
  const end = labelAt(hours, block.endIdx); // exclusivo
  const du = block.avgDu.toFixed(2);
  const loss = (block.avgLoss * 100).toFixed(0);
  return `Melhor janela: ${start}–${end} (${block.hours} h) · DU ${du} · perda ${loss}%`;
}

/** Linha temporal das próximas 24 h, colorida pela classificação do modelo. */
export function WindTimeline({ hours, evals, block }: WindTimelineProps) {
  if (hours.length === 0) return null;

  return (
    <div className="timeline">
      <div className="timeline-head">
        <h2>Próximas 24 h</h2>
        <span className="timeline-window">{blockSummary(hours, block)}</span>
      </div>
      <div className="timeline-track">
        {hours.map((h, i) => {
          const status: WindowStatus = evals[i]?.status ?? "red";
          const meta = STATUS_META[status];
          const inBlock = block != null && i >= block.startIdx && i < block.endIdx;
          const du = evals[i]?.du;
          return (
            <div
              key={h.time}
              className={`timeline-cell${inBlock ? " in-block" : ""}`}
              title={`${hourLabel(h.time)} · ${h.windSpeed.toFixed(1)} m/s ${compassLabel(
                h.windDirection,
              )} · DU ${du != null ? du.toFixed(2) : "—"} · ${meta.label}`}
            >
              <span className="cell-hour">{hourLabel(h.time)}</span>
              <span
                className="cell-arrow"
                style={{ transform: `rotate(${h.windDirection + 180}deg)` }}
              >
                ↑
              </span>
              <span className="cell-speed">{h.windSpeed.toFixed(1)}</span>
              <span className="cell-dot" style={{ background: meta.color }} />
            </div>
          );
        })}
      </div>
      <div className="timeline-legend">
        {(["green", "yellow", "red"] as const).map((s) => (
          <span key={s}>
            <i style={{ background: STATUS_META[s].color }} /> {STATUS_META[s].label}
          </span>
        ))}
        <span className="legend-note">classificação pelo modelo (DU + perda)</span>
      </div>
    </div>
  );
}
