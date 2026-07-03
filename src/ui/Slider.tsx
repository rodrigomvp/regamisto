interface SliderProps {
  label: string;
  /** Valor em SI (estado interno). */
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  /** Fator de conversão SI → unidade mostrada (ex.: 3600 para m/s → m/h). */
  displayScale?: number;
  /** Casas decimais no valor mostrado. */
  decimals?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Slider rotulado com leitura de valor. Tudo em SI; só a UI arredonda/converte. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  displayScale = 1,
  decimals = 0,
  disabled = false,
  onChange,
}: SliderProps) {
  const shown = (value * displayScale).toFixed(decimals);
  return (
    <label className={`slider${disabled ? " is-disabled" : ""}`}>
      <span className="slider-head">
        <span className="slider-label">{label}</span>
        <span className="slider-value">
          {shown} {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
