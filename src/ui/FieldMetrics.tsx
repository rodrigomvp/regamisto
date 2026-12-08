import type { FieldMetrics as FieldMetricsData } from "../model/index.js";
import { score } from "../model/index.js";
import { MetricCard } from "./MetricCard.js";
import { duLevel, level } from "./status.js";

interface FieldMetricsProps {
  metrics: FieldMetricsData;
}

/** Métricas do campo finito recortado ao contorno. */
export function FieldMetrics({ metrics }: FieldMetricsProps) {
  const s = score({ du: metrics.du, coverage: metrics.coverage, waste: metrics.waste });
  return (
    <>
      <div className="metrics">
        <MetricCard
          prominent
          label="DU do campo"
          value={metrics.du.toFixed(2)}
          level={duLevel(metrics.du)}
          hint="Uniformidade de distribuição (quarto mais seco ÷ média), dentro do contorno"
        />
        <MetricCard
          prominent
          label="Cobertura"
          value={(metrics.coverage * 100).toFixed(0)}
          unit="%"
          level={level(metrics.coverage, 0.9, 0.75)}
          hint="Área do campo que recebe pelo menos metade da dose alvo"
        />
        <MetricCard
          label="CU do campo"
          value={metrics.cu.toFixed(1)}
          unit="%"
          level={level(metrics.cu, 84, 70)}
          hint="Coeficiente de uniformidade de Christiansen"
        />
        <MetricCard
          label="Desperdício"
          value={(metrics.waste * 100).toFixed(0)}
          unit="%"
          level={level(1 - metrics.waste, 0.8, 0.65)}
          hint="Água aplicada que cai fora do contorno do campo"
        />
      </div>
      <p className="metrics-aside">
        Pontuação <b>{s.toFixed(2)}</b> · {metrics.faixas} faixas · média{" "}
        <b>{metrics.meanInside.toFixed(0)} mm</b> dentro do campo
      </p>
    </>
  );
}
