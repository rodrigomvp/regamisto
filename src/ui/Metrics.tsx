import { MetricCard } from "./MetricCard.js";
import { duLevel, level, lossLevel } from "./status.js";

interface MetricsProps {
  cu: number;
  du: number;
  meanDepth: number;
  loss: number;
}

/** Métricas da vista de diagnóstico (faixas infinitas). */
export function Metrics({ cu, du, meanDepth, loss }: MetricsProps) {
  return (
    <div className="metrics">
      <MetricCard
        prominent
        label="DU"
        value={du.toFixed(2)}
        level={duLevel(du)}
        hint="Uniformidade de distribuição do quarto mais seco (low-quarter)"
      />
      <MetricCard
        prominent
        label="CU"
        value={cu.toFixed(1)}
        unit="%"
        level={level(cu, 84, 70)}
        hint="Coeficiente de uniformidade de Christiansen"
      />
      <MetricCard
        label="Aplicação média"
        value={meanDepth.toFixed(1)}
        unit="mm"
        hint="Lâmina média aplicada nas faixas infinitas"
      />
      <MetricCard
        label="Perda por vento"
        value={(loss * 100).toFixed(0)}
        unit="%"
        level={lossLevel(loss)}
        hint="Perda por evaporação e arrastamento (WDEL)"
      />
    </div>
  );
}
