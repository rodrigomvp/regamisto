import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Controls, type Setup } from "./Controls.js";
import { FieldMetrics } from "./FieldMetrics.js";
import { GridHeatmap } from "./Heatmap.js";
import { Legend } from "./Legend.js";
import { LocationSearch, type GeoLocation } from "./LocationSearch.js";
import { Metrics } from "./Metrics.js";
import { OptimizerPanel } from "./OptimizerPanel.js";
import { WindPanel, type WindOverride } from "./WindPanel.js";
import { WindTimeline } from "./WindTimeline.js";
import { scanForecast } from "./forecastScan.js";
import {
  DEFAULT_MACHINE,
  DRIFT_PRIORS,
  LOSS_PRIORS,
  simulate,
  simulateField,
  type FieldSimInputs,
  type SimInputs,
} from "./pipeline.js";
import { bestBlock, classify, type ScanConfig, type WindowSetup } from "../model/index.js";
import { fetchWind, upcoming, type WindForecast } from "../weather/openMeteo.js";

/** Campo-piloto de milho na região do Mondego (ponto de partida). */
const INITIAL_LOCATION: GeoLocation = { lat: 40.2056, lon: -8.4196, label: "Coimbra, Portugal" };

/** Config da varredura: partículas reduzidas (a classificação não precisa do heatmap). */
const SCAN_CONFIG: ScanConfig = {
  machine: DEFAULT_MACHINE,
  drift: DRIFT_PRIORS,
  loss: LOSS_PRIORS,
  particles: 6000,
  gridN: 72,
  stripSamples: 120,
  seed: 1,
};

// Partículas por passagem: poucas durante o arraste (preview granulado, mas
// imediato), muitas ao assentar (métricas estáveis, ~40 ms diferido).
const FIELD_PARTICLES_DRAG = 3000;
const FIELD_PARTICLES_REFINE = 32000;

type WeatherState =
  | { status: "loading" }
  | { status: "success"; data: WindForecast }
  | { status: "error"; message: string };

type View = "campo" | "diagnostico";

/** Escala de cor (min–max) dos dados de uma grelha. */
function dataRange(data: Float64Array): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < data.length; i++) {
    const v = data[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min)) return { min: 0, max: 1 };
  return { min, max: max > min ? max : min + 1 };
}

export function App() {
  const [location, setLocation] = useState<GeoLocation>(INITIAL_LOCATION);
  const [weather, setWeather] = useState<WeatherState>({ status: "loading" });
  const [view, setView] = useState<View>("campo");
  const [override, setOverride] = useState<WindOverride>({
    enabled: false,
    windSpeed: 3,
    windFromDeg: 270,
  });
  const [setup, setSetup] = useState<Setup>({
    spacing: 30,
    pressureBar: 8,
    marchSpeed: 60 / 3600,
    faixaBearingDeg: 0,
    positionHours: 4,
    fieldWidth: 200,
    fieldLength: 300,
    faixaOffset: 15,
    targetDose: 25,
  });

  // Busca o vento real sempre que a localização muda.
  useEffect(() => {
    const ctrl = new AbortController();
    setWeather({ status: "loading" });
    fetchWind(location.lat, location.lon, ctrl.signal)
      .then((data) => setWeather({ status: "success", data }))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setWeather({ status: "error", message: "Sem ligação à Open-Meteo" });
      });
    return () => ctrl.abort();
  }, [location.lat, location.lon]);

  const real = weather.status === "success" ? weather.data.current : null;
  const effWind =
    !override.enabled && real
      ? { speed: real.windSpeed, fromDeg: real.windDirection }
      : { speed: override.windSpeed, fromDeg: override.windFromDeg };

  // Ao ligar o override, parte do vento real atual (se existir).
  const onToggleOverride = (enabled: boolean) => {
    setOverride((prev) =>
      enabled && real
        ? { enabled, windSpeed: Math.round(real.windSpeed * 2) / 2, windFromDeg: Math.round(real.windDirection) }
        : { ...prev, enabled },
    );
  };

  const inputs = useMemo<SimInputs>(
    () => ({
      windSpeed: effWind.speed,
      windFromDeg: effWind.fromDeg,
      spacing: setup.spacing,
      pressureBar: setup.pressureBar,
      marchSpeed: setup.marchSpeed,
      faixaBearingDeg: setup.faixaBearingDeg,
    }),
    [effWind.speed, effWind.fromDeg, setup.spacing, setup.pressureBar, setup.marchSpeed, setup.faixaBearingDeg],
  );

  const result = useMemo(() => simulate(inputs), [inputs]);
  const currentStatus = classify(result.du, result.loss);

  // Campo finito — pesado. Difere-se e usa-se menos partículas enquanto "pendente".
  const fieldInputs = useMemo<Omit<FieldSimInputs, "particlesPerPass">>(
    () => ({
      wind: { speed: effWind.speed, fromDeg: effWind.fromDeg },
      pressureBar: setup.pressureBar,
      marchSpeed: setup.marchSpeed,
      spacing: setup.spacing,
      bearingDeg: setup.faixaBearingDeg,
      offset: setup.faixaOffset,
      width: setup.fieldWidth,
      length: setup.fieldLength,
      targetDose: setup.targetDose,
    }),
    [
      effWind.speed,
      effWind.fromDeg,
      setup.pressureBar,
      setup.marchSpeed,
      setup.spacing,
      setup.faixaBearingDeg,
      setup.faixaOffset,
      setup.fieldWidth,
      setup.fieldLength,
      setup.targetDose,
    ],
  );
  const deferredField = useDeferredValue(fieldInputs);
  const fieldPending = deferredField !== fieldInputs;
  const field = useMemo(
    () =>
      simulateField({
        ...deferredField,
        particlesPerPass: fieldPending ? FIELD_PARTICLES_DRAG : FIELD_PARTICLES_REFINE,
      }),
    [deferredField, fieldPending],
  );
  const fieldColor = useMemo(() => dataRange(field.grid.data), [field]);
  const fieldAspect = field.grid.cols / field.grid.rows;
  const fieldW = fieldAspect >= 1 ? 460 : Math.round(460 * fieldAspect);
  const fieldH = fieldAspect >= 1 ? Math.round(460 / fieldAspect) : 460;

  // Varredura horária (modelo) — diferida para não bloquear o heatmap ao mexer.
  const hours = useMemo(
    () => (weather.status === "success" ? upcoming(weather.data, 24) : []),
    [weather],
  );
  const deferredSetup = useDeferredValue(setup);
  const evals = useMemo(() => {
    if (hours.length === 0) return [];
    const windowSetup: WindowSetup = {
      pressureBar: deferredSetup.pressureBar,
      spacing: deferredSetup.spacing,
      marchSpeed: deferredSetup.marchSpeed,
      faixaBearingDeg: deferredSetup.faixaBearingDeg,
    };
    return scanForecast(hours, windowSetup, SCAN_CONFIG);
  }, [
    hours,
    deferredSetup.pressureBar,
    deferredSetup.spacing,
    deferredSetup.marchSpeed,
    deferredSetup.faixaBearingDeg,
  ]);
  const block = useMemo(() => bestBlock(evals, deferredSetup.positionHours), [evals, deferredSetup.positionHours]);

  const forecastSamples = useMemo(
    () => hours.map((h) => ({ speed: h.windSpeed, fromDeg: h.windDirection })),
    [hours],
  );
  const applyLayout = (c: { orientation: number; spacing: number; offset: number }) =>
    setSetup((prev) => ({ ...prev, faixaBearingDeg: c.orientation, spacing: c.spacing, faixaOffset: c.offset }));

  return (
    <div className="app">
      <header className="app-header">
        <h1>Footprint de rega por canhão</h1>
        <p className="sub">
          {DEFAULT_MACHINE.name} · vento real via Open-Meteo · campo finito + janelas do modelo
        </p>
      </header>

      <div className="layout">
        <aside className="panel">
          <LocationSearch current={location} onSelect={setLocation} />
          <WindPanel
            effective={effWind}
            status={currentStatus}
            real={real}
            override={override}
            loading={weather.status === "loading"}
            error={weather.status === "error" ? weather.message : null}
            onToggleOverride={onToggleOverride}
            onOverrideChange={(patch) => setOverride((prev) => ({ ...prev, ...patch }))}
          />
          <Controls setup={setup} onChange={(patch) => setSetup((prev) => ({ ...prev, ...patch }))} />
        </aside>

        <main className="panel main-panel">
          <div className="view-toggle">
            <button className={view === "campo" ? "active" : ""} onClick={() => setView("campo")}>
              Campo
            </button>
            <button
              className={view === "diagnostico" ? "active" : ""}
              onClick={() => setView("diagnostico")}
            >
              Diagnóstico
            </button>
            {view === "campo" && fieldPending && <span className="refining">a refinar…</span>}
          </div>

          {view === "campo" ? (
            <>
              <FieldMetrics metrics={field.metrics} />
              <div className="map-row">
                <figure className="map-fig">
                  <figcaption>
                    Campo {Math.round(setup.fieldWidth)}×{Math.round(setup.fieldLength)} m ·{" "}
                    {field.metrics.faixas} faixas (S = {Math.round(setup.spacing)} m)
                    <small>margem a cinzento = fora do contorno (desperdício)</small>
                  </figcaption>
                  <GridHeatmap
                    grid={field.grid}
                    colorMin={fieldColor.min}
                    colorMax={fieldColor.max}
                    fieldRect={field.fieldRect}
                    width={fieldW}
                    height={fieldH}
                  />
                </figure>
                <Legend />
              </div>
              <p className="axis-note">
                horizontal = transversal às faixas · vertical = ao longo das faixas · contorno branco
                = limite do campo
              </p>
              <OptimizerPanel
                base={{
                  width: setup.fieldWidth,
                  length: setup.fieldLength,
                  pressureBar: setup.pressureBar,
                  marchSpeed: setup.marchSpeed,
                  targetDose: setup.targetDose,
                }}
                currentLayout={{
                  orientation: setup.faixaBearingDeg,
                  spacing: setup.spacing,
                  offset: setup.faixaOffset,
                }}
                currentWind={effWind}
                forecast={forecastSamples}
                onApply={applyLayout}
              />
            </>
          ) : (
            <>
              <Metrics
                cu={result.cu}
                du={result.du}
                meanDepth={result.meanDepth}
                loss={result.loss}
                status={currentStatus}
              />
              <div className="map-row">
                <figure className="map-fig">
                  <figcaption>
                    Uma passagem isolada
                    <small>diagnóstico da distorção pelo vento</small>
                  </figcaption>
                  <GridHeatmap
                    grid={result.passGrid}
                    colorMin={result.colorMin}
                    colorMax={result.colorMax}
                    windVec={result.windVec}
                  />
                </figure>
                <figure className="map-fig">
                  <figcaption>
                    Faixas infinitas (S = {Math.round(setup.spacing)} m)
                    <small>sobreposição periódica das passagens</small>
                  </figcaption>
                  <GridHeatmap
                    grid={result.fieldGrid}
                    colorMin={result.colorMin}
                    colorMax={result.colorMax}
                    faixaSpacing={setup.spacing}
                  />
                </figure>
                <Legend />
              </div>
              <p className="axis-note">
                horizontal = x (marcha) · vertical = y (transversal) · mesma escala de cor nas duas
                vistas
              </p>
            </>
          )}

          <WindTimeline hours={hours} evals={evals} block={block} />
        </main>
      </div>
    </div>
  );
}
