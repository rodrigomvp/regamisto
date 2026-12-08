interface WindArrowProps {
  /** Direção meteorológica (de onde sopra), graus. */
  fromDeg: number;
  size?: number;
}

/**
 * Seta do vento: aponta para onde o vento VAI (`de + 180°`), como a deriva no
 * motor. Só apresentação — a conversão física vive em `relativeWindVector`.
 */
export function WindArrow({ fromDeg, size = 14 }: WindArrowProps) {
  return (
    <svg
      className="wind-arrow"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      style={{ transform: `rotate(${fromDeg + 180}deg)` }}
      role="img"
      aria-label={`vento a soprar de ${Math.round(fromDeg)}°`}
    >
      <path d="M8 1.5l4.6 11.2a.5.5 0 0 1-.7.6L8 11.3l-3.9 2a.5.5 0 0 1-.7-.6z" fill="currentColor" />
    </svg>
  );
}
