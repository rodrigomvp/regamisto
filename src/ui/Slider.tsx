import type { CSSProperties } from "react";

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

/**
 * Slider rotulado com leitura de valor. Tudo em SI; só a UI arredonda/converte.
 * O trilho preenche até ao polegar (`--fill`); o polegar ganha aspeto de vidro
 * só enquanto é arrastado (a exceção das HIG para controlos transitórios).
 */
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
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const style = { "--fill": `${Math.min(100, Math.max(0, fill))}%` } as CSSProperties;
  return (
    <label className={`slider${disabled ? " is-disabled" : ""}`}>
      <span className="slider-head">
        <span className="slider-label">{label}</span>
        <span className="slider-value">
          {shown}
          <small> {unit}</small>
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={style}
        aria-valuetext={`${shown} ${unit}`}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
