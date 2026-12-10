/**
 * Varredura da previsão: classifica cada hora pelo modelo, com cache por hora
 * para não repetir avaliações caras entre renders.
 *
 * Performance: usa partículas reduzidas (a classificação não precisa da
 * fidelidade do heatmap) e memoiza por (setup + vento arredondado + parâmetros de
 * deriva/perdas em uso, que mudam ao aplicar uma calibração). A chamada
 * fica barata o suficiente para correr num `useMemo`/`useDeferredValue` sem
 * bloquear a UI.
 */

import { evaluateHour, type HourEvaluation, type ScanConfig, type WindowSetup } from "../model/index.js";
import type { HourlyWind } from "../weather/openMeteo.js";

const cache = new Map<string, HourEvaluation>();

function key(setup: WindowSetup, speed: number, fromDeg: number, config: ScanConfig): string {
  const p = setup.pressureBar.toFixed(1);
  const s = Math.round(setup.spacing);
  const u = Math.round(setup.marchSpeed * 3600);
  const b = Math.round(setup.faixaBearingDeg);
  const w = speed.toFixed(1);
  const d = Math.round(fromDeg);
  const { drift, loss } = config;
  return `${p}|${s}|${u}|${b}|${w}|${d}|${drift.kappa}|${drift.p}|${loss.L0}|${loss.L1}`;
}

/** Avalia (com cache) o estado de cada hora da previsão. */
export function scanForecast(
  hours: HourlyWind[],
  setup: WindowSetup,
  config: ScanConfig,
): HourEvaluation[] {
  return hours.map((h) => {
    const k = key(setup, h.windSpeed, h.windDirection, config);
    let evaluation = cache.get(k);
    if (!evaluation) {
      evaluation = evaluateHour(
        setup,
        { speed: h.windSpeed, fromDeg: h.windDirection },
        config,
      );
      cache.set(k, evaluation);
    }
    return evaluation;
  });
}
