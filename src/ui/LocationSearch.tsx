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
            setError("Pesquisa falhou");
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

  return (
    <div className="location" ref={boxRef}>
      <h2>Localização</h2>
      <div className="location-current">{current.label}</div>
      <input
        type="text"
        className="location-input"
        placeholder="Localidade ou lat, lon"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submitCoords();
        }}
      />
      {loading && <div className="location-hint">a procurar…</div>}
      {error && <div className="location-hint error">{error}</div>}
      {results.length > 0 && (
        <ul className="location-results">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() =>
                  pick({ lat: r.latitude, lon: r.longitude, label: resultLabel(r) })
                }
              >
                {resultLabel(r)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
