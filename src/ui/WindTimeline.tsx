import type { HourEvaluation, RecommendedBlock, WindowStatus } from "../model/index.js";
import type { HourlyWind } from "../weather/openMeteo.js";
import { compassLabel } from "../weather/wind.js";
import { STATUS_META } from "./status.js";
import { StatusGlyph } from "./StatusGlyph.js";
import { WindArrow } from "./WindArrow.js";

interface WindTimelineProps {
  hours: HourlyWind[];
  /** Classificação do modelo por hora (alinhada com `hours`). */
  evals: HourEvaluation[];
  /** Bloco recomendado (null se nenhum atinge a duração da posição). */
  block: RecommendedBlock | null;
  /** Classificação das condições efetivas agora (vento real ou manual). */
  now: WindowStatus;
  /** Duração pedida para uma posição de rega, h. */
  positionHours: number;
  /** A previsão ainda está a carregar. */
  loading: boolean;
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

/** "hoje" / "amanhã" / "daqui a N dias". */
function dayWord(offset: number): string {
  if (offset <= 0) return "hoje";
  if (offset === 1) return "amanhã";
  return `daqui a ${offset} dias`;
}

/** Hora de fim exclusiva (pode cair uma hora depois da última da lista). */
function endLabel(hours: HourlyWind[], endIdx: number): string {
  if (endIdx < hours.length) return hourLabel(hours[endIdx]!.time);
  const last = Number(hours[hours.length - 1]!.time.slice(11, 13));
  return `${String((last + 1) % 24).padStart(2, "0")}h`;
}

/** Frase do bloco recomendado: "amanhã, 10h–22h". */
function blockWhen(hours: HourlyWind[], block: RecommendedBlock): string {
  const d0 = dayOffset(hours, block.startIdx);
  const d1 = dayOffset(hours, block.endIdx - 1);
  const start = hourLabel(hours[block.startIdx]!.time);
  const end = endLabel(hours, block.endIdx);
  return d0 === d1 ? `${dayWord(d0)}, ${start}–${end}` : `${dayWord(d0)} ${start} – ${dayWord(d1)} ${end}`;
}

/** Bloco de decisão: condições agora + melhor janela + linha temporal das 24 h. */
export function WindTimeline({ hours, evals, block, now, positionHours, loading }: WindTimelineProps) {
  const nowMeta = STATUS_META[now];

  return (
    <section className="decision" aria-labelledby="decision-h">
      <div className="decision-head">
        <div className="decision-now">
          <span className="eyebrow" id="decision-h">
            Regar agora?
          </span>
          <span className="decision-verdict">
            <StatusGlyph status={now} size={22} />
            {nowMeta.label}
          </span>
        </div>
        <div className="decision-window">
          <span className="eyebrow">Melhor janela para uma posição de {positionHours} h</span>
          {loading ? (
            <span className="decision-when is-muted">A obter a previsão…</span>
          ) : hours.length === 0 ? (
            <span className="decision-when is-muted">Sem previsão disponível</span>
          ) : block ? (
            <>
              <span className="decision-when">{blockWhen(hours, block)}</span>
              <span className="decision-detail">
                {block.hours} h seguidas · DU médio {block.avgDu.toFixed(2)} · perda{" "}
                {(block.avgLoss * 100).toFixed(0)}%
              </span>
            </>
          ) : (
            <>
              <span className="decision-when is-muted">Nenhuma nas próximas 24 h</span>
              <span className="decision-detail">
                Experimente uma posição mais curta ou outro rumo das faixas.
              </span>
            </>
          )}
        </div>
      </div>

      {hours.length > 0 && (
        <>
          <ol className="timeline-track" aria-label="Previsão hora a hora">
            {hours.map((h, i) => {
              const status: WindowStatus = evals[i]?.status ?? "red";
              const meta = STATUS_META[status];
              const inBlock = block != null && i >= block.startIdx && i < block.endIdx;
              const du = evals[i]?.du;
              const first = block != null && i === block.startIdx;
              const last = block != null && i === block.endIdx - 1;
              const desc = `${hourLabel(h.time)}, ${h.windSpeed.toFixed(1)} m/s de ${compassLabel(
                h.windDirection,
              )}, DU ${du != null ? du.toFixed(2) : "—"}, ${meta.label}${inBlock ? ", na janela recomendada" : ""}`;
              return (
                <li
                  key={h.time}
                  className={`timeline-cell is-${status}${inBlock ? " in-block" : ""}${first ? " block-start" : ""}${last ? " block-end" : ""}`}
                  title={desc}
                  aria-label={desc}
                >
                  <span className="cell-hour">{hourLabel(h.time)}</span>
                  <WindArrow fromDeg={h.windDirection} size={13} />
                  <span className="cell-speed">{h.windSpeed.toFixed(1)}</span>
                  <StatusGlyph status={status} size={12} />
                </li>
              );
            })}
          </ol>
          <div className="timeline-legend" aria-hidden="true">
            {(["green", "yellow", "red"] as const).map((s) => (
              <span key={s}>
                <StatusGlyph status={s} size={12} /> {STATUS_META[s].label}
              </span>
            ))}
            <span className="legend-block">Janela recomendada</span>
            <span className="legend-note">vento em m/s · classificação pelo modelo (DU + perda)</span>
          </div>
        </>
      )}
    </section>
  );
}
