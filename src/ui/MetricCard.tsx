import { LEVEL_META, type Level } from "./status.js";
import { StatusGlyph } from "./StatusGlyph.js";

interface MetricCardProps {
  label: string;
  /** Valor já formatado para o ecrã. */
  value: string;
  unit?: string;
  /** Nível face aos limiares; omitido em métricas sem juízo (ex.: lâmina média). */
  level?: Level;
  /** Explicação curta (aparece como dica e para leitores de ecrã). */
  hint?: string;
  prominent?: boolean;
}

/**
 * Cartão de métrica (camada de conteúdo — superfície opaca, sem vidro). O valor
 * fica sempre na cor de texto principal, legível; o juízo vai num rótulo com
 * forma + texto, nunca só na cor.
 */
export function MetricCard({ label, value, unit, level, hint, prominent = false }: MetricCardProps) {
  const meta = level ? LEVEL_META[level] : null;
  return (
    <div className={`metric${prominent ? " is-prominent" : ""}`} title={hint}>
      <span className="metric-label">{label}</span>
      <span className="metric-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {meta && (
        <span className="metric-level">
          <StatusGlyph status={meta.status} size={12} />
          {meta.label}
        </span>
      )}
    </div>
  );
}
