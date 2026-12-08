import { useEffect, useRef, useState } from "react";
import { geocode, type GeoResult } from "../weather/openMeteo.js";

/** Localização escolhida. */
export interface GeoLocation {
  lat: number;
  lon: number;
  label: string;
}

interface LocationSearchProps {
  current: GeoLocation;
  onSelect: (location: GeoLocation) => void;
}

const COORD_RE = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

function resultLabel(r: GeoResult): string {
  return [r.name, r.admin1, r.country].filter(Boolean).join(", ");
}

/** Pesquisa de localidade (geocoding Open-Meteo) ou entrada direta de lat,lon. */
export function LocationSearch({ current, onSelect }: LocationSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Pesquisa com debounce; coordenadas "lat,lon" entram diretamente.
  useEffect(() => {
    const coord = query.match(COORD_RE);
    if (coord) {
      setResults([]);
      setError(null);
      return;
    }
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      setLoading(true);
      setError(null);
      geocode(query, ctrl.signal)
        .then((r) => setResults(r))
        .catch((e: unknown) => {
          if (!(e instanceof DOMException && e.name === "AbortError")) {
            setError("A pesquisa falhou");
          }
        })
        .finally(() => setLoading(false));
    }, 300);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [query]);

  // Fecha a lista ao clicar fora.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setResults([]);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const pick = (location: GeoLocation) => {
    onSelect(location);
    setQuery("");
    setResults([]);
  };

  const submitCoords = () => {
    const coord = query.match(COORD_RE);
    if (!coord) return;
    const lat = Number(coord[1]);
    const lon = Number(coord[2]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      pick({ lat, lon, label: `${lat.toFixed(3)}, ${lon.toFixed(3)}` });
    }
  };

  const showPopover = results.length > 0 || loading || error != null;

  return (
    <div
      className="location"
      ref={boxRef}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setResults([]);
          setQuery("");
        }
      }}
    >
      <span className="location-current" title={`${current.lat.toFixed(3)}, ${current.lon.toFixed(3)}`}>
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M8 .8a5.6 5.6 0 0 0-5.6 5.6c0 4.2 5.6 8.8 5.6 8.8s5.6-4.6 5.6-8.8A5.6 5.6 0 0 0 8 .8zm0 7.7a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2z"
            fill="currentColor"
          />
        </svg>
        {current.label}
      </span>
      <input
        type="search"
        className="location-input"
        placeholder="Procurar localidade ou lat, lon"
        aria-label="Procurar localidade ou coordenadas"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submitCoords();
          if (e.key === "ArrowDown" && results.length > 0) {
            e.preventDefault();
            boxRef.current?.querySelector<HTMLButtonElement>(".location-results button")?.focus();
          }
        }}
      />
      {showPopover && (
        <div className="location-popover glass">
          {loading && <p className="location-hint">A procurar…</p>}
          {error && (
            <p className="location-hint is-error" role="alert">
              {error}. Verifique a ligação ou escreva as coordenadas (lat, lon).
            </p>
          )}
          {results.length > 0 && (
            <ul className="location-results">
              {results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => pick({ lat: r.latitude, lon: r.longitude, label: resultLabel(r) })}
                    onKeyDown={(e) => {
                      const li = e.currentTarget.parentElement;
                      const sib =
                        e.key === "ArrowDown"
                          ? li?.nextElementSibling
                          : e.key === "ArrowUp"
                            ? li?.previousElementSibling
                            : null;
                      if (sib) {
                        e.preventDefault();
                        sib.querySelector("button")?.focus();
                      }
                    }}
                  >
                    {resultLabel(r)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
