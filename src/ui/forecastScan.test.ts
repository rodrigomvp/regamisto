import { describe, expect, it } from "vitest";
import type { ScanConfig, WindowSetup } from "../model/index.js";
import type { HourlyWind } from "../weather/openMeteo.js";
import { scanForecast } from "./forecastScan.js";
import { DEFAULT_MACHINE, DRIFT_PRIORS, LOSS_PRIORS } from "./pipeline.js";

const HOURS: HourlyWind[] = [{ time: "2026-07-10T08:00", windSpeed: 5, windDirection: 90, windGust: 7 }];
const SETUP: WindowSetup = { pressureBar: 8, spacing: 45, marchSpeed: 60 / 3600, faixaBearingDeg: 0 };
const CONFIG: ScanConfig = {
  machine: DEFAULT_MACHINE,
  particles: 6000,
  gridN: 72,
  stripSamples: 120,
  seed: 1,
  drift: DRIFT_PRIORS,
  loss: LOSS_PRIORS,
};

describe("scanForecast (cache)", () => {
  it("reaproveita a avaliação com o mesmo setup, vento e parâmetros", () => {
    const a = scanForecast(HOURS, SETUP, CONFIG)[0];
    expect(scanForecast(HOURS, SETUP, { ...CONFIG })[0]).toBe(a);
  });

  it("reavalia quando a calibração muda as perdas ou a deriva", () => {
    const prior = scanForecast(HOURS, SETUP, CONFIG)[0]!;
    const loss = scanForecast(HOURS, SETUP, { ...CONFIG, loss: { L0: 0.02, L1: 0.01 } })[0]!;
    const drift = scanForecast(HOURS, SETUP, { ...CONFIG, drift: { kappa: 5, p: 1 } })[0]!;
    expect(prior.loss).toBeCloseTo(0.25, 9);
    expect(loss.loss).toBeCloseTo(0.07, 9);
    expect(drift.du).not.toBe(prior.du);
  });
});
