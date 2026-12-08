import type { WindowStatus } from "../model/index.js";
import { STATUS_META } from "./status.js";

interface StatusGlyphProps {
  status: WindowStatus;
  size?: number;
}

/**
 * Ícone de estado com forma distinta por classe (círculo com visto, triângulo
 * com exclamação, octógono com cruz) — a cor nunca é o único portador da
 * informação. Decorativo: o texto ao lado dá o significado ao leitor de ecrã.
 */
export function StatusGlyph({ status, size = 14 }: StatusGlyphProps) {
  const color = STATUS_META[status].color;
  return (
    <svg
      className="status-glyph"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      {status === "green" && (
        <>
          <circle cx="8" cy="8" r="7.5" fill={color} />
          <path d="M4.6 8.3l2.2 2.2 4.6-4.8" fill="none" stroke="var(--on-status)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {status === "yellow" && (
        <>
          <path d="M8 0.9l7.3 13.2a.9.9 0 0 1-.8 1.3H1.5a.9.9 0 0 1-.8-1.3z" fill={color} />
          <path d="M8 5.4v4.4" stroke="var(--on-status)" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="8" cy="12.4" r="1" fill="var(--on-status)" />
        </>
      )}
      {status === "red" && (
        <>
          <path d="M5 .5h6L15.5 5v6L11 15.5H5L.5 11V5z" fill={color} />
          <path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" stroke="var(--on-status)" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
