/**
 * Cliente da API Open-Meteo (sem chave, grátis).
 *
 * - Geocoding: pesquisa de localidade → lat/lon.
 * - Forecast: vento atual + horário (m/s, direção DE ONDE sopra).
 *
 * Pede explicitamente `wind_speed_unit=ms` para receber SI; a direção já vem na
 * convenção meteorológica usada em `wind.ts`. Open-Meteo suporta CORS no browser.
 */

const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

/** Resultado de geocoding. */
export interface GeoResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
}

/** Estado instantâneo do vento. */
export interface CurrentWind {
  /** ISO local (timezone do local). */
  time: string;
  windSpeed: number;
  windDirection: number;
  windGust: number;
}

/** Vento numa hora prevista. */
export interface HourlyWind {
  time: string;
  windSpeed: number;
  windDirection: number;
  windGust: number;
}

/** Previsão de vento devolvida ao resto da app. */
export interface WindForecast {
  current: CurrentWind;
  hourly: HourlyWind[];
  timezone: string;
}

interface RawGeocode {
  results?: GeoResult[];
}

interface RawForecast {
  timezone: string;
  current: {
    time: string;
    wind_speed_10m: number;
    wind_direction_10m: number;
    wind_gusts_10m: number;
  };
  hourly: {
    time: string[];
    wind_speed_10m: number[];
    wind_direction_10m: number[];
    wind_gusts_10m: number[];
  };
}

/** Pesquisa localidades por nome. Devolve [] para consultas demasiado curtas. */
export async function geocode(query: string, signal?: AbortSignal): Promise<GeoResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(q)}&count=6&language=pt&format=json`;
  const res = await fetch(url, signal ? { signal } : undefined);
  if (!res.ok) throw new Error(`Geocoding falhou (${res.status})`);
  const data = (await res.json()) as RawGeocode;
  return data.results ?? [];
}

/** Obtém o vento atual e horário (próximas ~48 h) para uma coordenada. */
export async function fetchWind(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WindForecast> {
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    current: "wind_speed_10m,wind_direction_10m,wind_gusts_10m",
    hourly: "wind_speed_10m,wind_direction_10m,wind_gusts_10m",
    wind_speed_unit: "ms",
    timezone: "auto",
    forecast_days: "2",
  });
  const res = await fetch(`${FORECAST_URL}?${params.toString()}`, signal ? { signal } : undefined);
  if (!res.ok) throw new Error(`Open-Meteo falhou (${res.status})`);
  const raw = (await res.json()) as RawForecast;

  const hourly: HourlyWind[] = raw.hourly.time.map((time, i) => ({
    time,
    windSpeed: raw.hourly.wind_speed_10m[i] ?? 0,
    windDirection: raw.hourly.wind_direction_10m[i] ?? 0,
    windGust: raw.hourly.wind_gusts_10m[i] ?? 0,
  }));

  return {
    timezone: raw.timezone,
    current: {
      time: raw.current.time,
      windSpeed: raw.current.wind_speed_10m,
      windDirection: raw.current.wind_direction_10m,
      windGust: raw.current.wind_gusts_10m,
    },
    hourly,
  };
}

/** Próximas `hours` horas a partir da hora atual da previsão. */
export function upcoming(forecast: WindForecast, hours = 24): HourlyWind[] {
  const nowHour = `${forecast.current.time.slice(0, 13)}:00`;
  let start = forecast.hourly.findIndex((h) => h.time >= nowHour);
  if (start < 0) start = 0;
  return forecast.hourly.slice(start, start + hours);
}
