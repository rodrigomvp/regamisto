import { Slider } from "./Slider.js";
import { Switch } from "./Switch.js";
import { WindArrow } from "./WindArrow.js";
import type { CurrentWind } from "../weather/openMeteo.js";
import { compassLabel, type Wind } from "../weather/wind.js";

/** Estado de override manual do vento. */
export interface WindOverride {
  enabled: boolean;
  windSpeed: number;
  windFromDeg: number;
}

interface WindPanelProps {
  /** Vento efetivo (real ou manual) usado na simulação. */
  effective: Wind;
  /** Vento real da API (null se indisponível). */
  real: CurrentWind | null;
  override: WindOverride;
  loading: boolean;
  error: string | null;
  onToggleOverride: (enabled: boolean) => void;
  onOverrideChange: (patch: Partial<WindOverride>) => void;
}

/** Painel do vento: dados reais Open-Meteo + override manual. */
export function WindPanel({
  effective,
  real,
  override,
  loading,
  error,
  onToggleOverride,
  onOverrideChange,
}: WindPanelProps) {
  const source = override.enabled
    ? "Definido manualmente"
    : real
      ? `Open-Meteo, agora · rajadas até ${real.windGust.toFixed(0)} m/s`
      : "Sem dados meteorológicos — defina o vento manualmente";

  return (
    <section className="side-section wind-panel" aria-labelledby="wind-h">
      <h2 id="wind-h">Vento</h2>

      <div className="wind-current">
        <span className="wind-speed">
          {effective.speed.toFixed(1)}
          <small> m/s</small>
        </span>
        <span className="wind-dir">
          <WindArrow fromDeg={effective.fromDeg} size={18} />
          de {compassLabel(effective.fromDeg)} · {Math.round(effective.fromDeg)}°
        </span>
      </div>
      <p className={`side-caption${error ? " is-error" : ""}`} role={error ? "alert" : undefined}>
        {loading ? "A obter o vento atual…" : error ? `${error}. Pode definir o vento manualmente.` : source}
      </p>

      <Switch label="Definir vento manualmente" checked={override.enabled} onChange={onToggleOverride} />

      {override.enabled && (
        <div className="wind-override">
          <Slider
            label="Velocidade"
            value={override.windSpeed}
            min={0}
            max={15}
            step={0.5}
            unit="m/s"
            decimals={1}
            onChange={(windSpeed) => onOverrideChange({ windSpeed })}
          />
          <Slider
            label="Direção (de onde sopra)"
            value={override.windFromDeg}
            min={0}
            max={359}
            step={1}
            unit="°"
            onChange={(windFromDeg) => onOverrideChange({ windFromDeg })}
          />
        </div>
      )}
    </section>
  );
}
