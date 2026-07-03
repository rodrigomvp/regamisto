import { Slider } from "./Slider.js";
import { STATUS_META } from "./status.js";
import type { WindowStatus } from "../model/index.js";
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
  /** Estado das condições atuais segundo o modelo (DU + perda). */
  status: WindowStatus;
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
  status,
  real,
  override,
  loading,
  error,
  onToggleOverride,
  onOverrideChange,
}: WindPanelProps) {
  const meta = STATUS_META[status];
  const source = override.enabled ? "manual" : real ? "Open-Meteo (atual)" : "sem dados — manual";

  return (
    <div className="wind-panel">
      <div className="wind-head">
        <h2>Vento</h2>
        <span className="status-badge" style={{ background: meta.color }}>
          {meta.label}
        </span>
      </div>

      {loading && <div className="location-hint">a carregar vento…</div>}
      {error && <div className="location-hint error">{error}</div>}

      <div className="wind-current">
        <span className="wind-speed">
          {effective.speed.toFixed(1)}
          <small> m/s</small>
        </span>
        <span className="wind-dir">
          {compassLabel(effective.fromDeg)} · {Math.round(effective.fromDeg)}°
          <span
            className="wind-arrow"
            style={{ transform: `rotate(${effective.fromDeg + 180}deg)` }}
            title="direção para onde o vento vai"
          >
            ↑
          </span>
        </span>
      </div>
      <div className="wind-source">
        {source}
        {!override.enabled && real ? ` · rajada ${real.windGust.toFixed(0)} m/s` : ""}
      </div>

      <label className="override-toggle">
        <input
          type="checkbox"
          checked={override.enabled}
          onChange={(e) => onToggleOverride(e.target.checked)}
        />
        Override manual
      </label>

      {override.enabled && (
        <>
          <Slider
            label="Velocidade do vento"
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
        </>
      )}
    </div>
  );
}
