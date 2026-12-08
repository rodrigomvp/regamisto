import type { KeyboardEvent } from "react";

interface SegmentedProps<T extends string> {
  /** Nome acessível do grupo. */
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  size?: "regular" | "small";
}

/**
 * Controlo segmentado: escolha única entre opções relacionadas. Segmentos de
 * largura igual; o selecionado é uma pílula elevada (não colorida), como nas
 * plataformas da Apple. Navegável por teclado (setas) como um radiogroup.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "regular",
}: SegmentedProps<T>) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length]!;
    onChange(next.value);
    const btn = e.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`);
    btn?.focus();
  };

  return (
    <div
      className={`segmented${size === "small" ? " is-small" : ""}`}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            data-value={o.value}
            className={selected ? "is-selected" : undefined}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
