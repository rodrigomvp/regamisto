import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { loadActive, PRIOR_ACTIVE, saveActive, type ActiveParams } from "./activeParams.js";
import { Backdrop } from "./Backdrop.js";
import { CalibrationPanel } from "./CalibrationPanel.js";
import { Controls, type Setup } from "./Controls.js";
import { FieldMetrics } from "./FieldMetrics.js";
import { GridHeatmap } from "./Heatmap.js";
import { Legend } from "./Legend.js";
import { LocationSearch, type GeoLocation } from "./LocationSearch.js";
import { Metrics } from "./Metrics.js";
import { OptimizerPanel } from "./OptimizerPanel.js";
import { Segmented } from "./Segmented.js";
import { WindPanel, type WindOverride } from "./WindPanel.js";
import { WindTimeline } from "./WindTimeline.js";
import { scanForecast } from "./forecastScan.js";
import {
  DEFAULT_MACHINE,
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
const SCAN_BASE: Omit<ScanConfig, "drift" | "loss"> = {
  machine: DEFAULT_MACHINE,
  particles: 6000,
  gridN: 72,
  stripSamples: 120,
  seed: 1,
};

// Partículas por passagem: poucas durante o arraste (preview granulado, mas
// imediato), muitas ao assentar (métricas estáveis, ~40 ms diferido).
const FIELD_PARTICLES_DRAG = 3000;
const FIELD_PARTICLES_REFINE = 32000;
/** Lado maior do heatmap do campo, px (mostrado ao tamanho nativo — sem esticar). */
const FIELD_PX = 640;

const VIEW_OPTIONS = [
  { value: "campo", label: "Campo" },
  { value: "diagnostico", label: "Diagnóstico" },
  { value: "calibracao", label: "Calibração" },
] as const;

type WeatherState =
  | { status: "loading" }
  | { status: "success"; data: WindForecast }
  | { status: "error"; message: string };

type View = "campo" | "diagnostico" | "calibracao";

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
  // Parâmetros calibráveis em uso por toda a app (priors ou calibrados, persistidos).
  const [active, setActive] = useState<ActiveParams>(loadActive);
  useEffect(() => saveActive(active), [active]);
  const params = active.params;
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

  const result = useMemo(() => simulate(inputs, params), [inputs, params]);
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
      simulateField(
        {
          ...deferredField,
          particlesPerPass: fieldPending ? FIELD_PARTICLES_DRAG : FIELD_PARTICLES_REFINE,
        },
        params,
      ),
    [deferredField, fieldPending, params],
  );
  const fieldColor = useMemo(() => dataRange(field.grid.data), [field]);
  const fieldAspect = field.grid.cols / field.grid.rows;
  const fieldW = fieldAspect >= 1 ? FIELD_PX : Math.round(FIELD_PX * fieldAspect);
  const fieldH = fieldAspect >= 1 ? Math.round(FIELD_PX / fieldAspect) : FIELD_PX;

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
    return scanForecast(hours, windowSetup, { ...SCAN_BASE, drift: params.drift, loss: params.loss });
  }, [
    hours,
    params,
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
    <>
      <Backdrop grid={field.grid} colorMin={fieldColor.min} colorMax={fieldColor.max} />
      <div className="app">
        <header className="toolbar glass">
          <div className="toolbar-brand">
            <svg className="brand-mark" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2.2c-3.6 4.6-6.6 8.3-6.6 12a6.6 6.6 0 0 0 13.2 0c0-3.7-3-7.4-6.6-12z" fill="currentColor" />
              <path d="M8.9 15.1a3.2 3.2 0 0 0 3.1 3" fill="none" stroke="var(--on-accent)" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <div>
              <h1>regamisto</h1>
              <span className="toolbar-sub">Apoio à decisão de rega por canhão</span>
            </div>
          </div>
          <Segmented label="Vista" value={view} options={VIEW_OPTIONS} onChange={setView} />
          <LocationSearch current={location} onSelect={setLocation} />
        </header>

        <div className="layout">
          <aside className="sidebar glass" aria-label="Vento e configuração">
            <WindPanel
              effective={effWind}
              real={real}
              override={override}
              loading={weather.status === "loading"}
              error={weather.status === "error" ? weather.message : null}
              onToggleOverride={onToggleOverride}
              onOverrideChange={(patch) => setOverride((prev) => ({ ...prev, ...patch }))}
            />
            <Controls
              setup={setup}
              machineName={DEFAULT_MACHINE.name}
              paramsLabel={active.source === "prior" ? "deriva e perdas a priori" : `deriva e perdas calibradas (${active.label})`}
              onChange={(patch) => setSetup((prev) => ({ ...prev, ...patch }))}
            />
          </aside>

          <main className="content">
            <WindTimeline
              hours={hours}
              evals={evals}
              block={block}
              now={currentStatus}
              positionHours={deferredSetup.positionHours}
              loading={weather.status === "loading"}
            />

          {view === "campo" ? (
            <>
              <section className="card" aria-labelledby="field-card-h">
                <div className="card-head">
                  <div>
                    <h2 id="field-card-h">
                      Campo {Math.round(setup.fieldWidth)} × {Math.round(setup.fieldLength)} m
                    </h2>
                    <p className="card-sub">
                      {field.metrics.faixas} faixas a {Math.round(setup.spacing)} m · rumo{" "}
                      {Math.round(setup.faixaBearingDeg)}° · métricas dentro do contorno
                    </p>
                  </div>
                  <span className="refining" aria-live="polite">
                    {fieldPending ? "A refinar…" : ""}
                  </span>
                </div>
                <FieldMetrics metrics={field.metrics} />
                <div className="map-row">
                  <figure className="map-fig">
                    <GridHeatmap
                      grid={field.grid}
                      colorMin={fieldColor.min}
                      colorMax={fieldColor.max}
                      fieldRect={field.fieldRect}
                      yUp
                      width={fieldW}
                      height={fieldH}
                      label={`Mapa de deposição do campo ${Math.round(setup.fieldWidth)} por ${Math.round(setup.fieldLength)} m; a margem esbatida é água que cai fora do campo`}
                    />
                  </figure>
                  <Legend />
                </div>
                <p className="axis-note">
                  Sentido de marcha para cima (rumo {Math.round(setup.faixaBearingDeg)}°
                  {Math.round(setup.faixaBearingDeg) === 0 ? ", norte em cima" : ""}) · contorno branco:
                  limite do campo · margem esbatida: água desperdiçada fora do campo
                </p>
              </section>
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
                params={params}
                onApply={applyLayout}
              />
            </>
          ) : view === "diagnostico" ? (
            <section className="card" aria-labelledby="diag-card-h">
              <div className="card-head">
                <div>
                  <h2 id="diag-card-h">Diagnóstico da distorção pelo vento</h2>
                  <p className="card-sub">
                    Faixas infinitas a {Math.round(setup.spacing)} m, sem efeitos de bordo · mesma escala
                    de cor nos dois mapas
                  </p>
                </div>
              </div>
              <Metrics cu={result.cu} du={result.du} meanDepth={result.meanDepth} loss={result.loss} />
              <div className="map-row">
                <figure className="map-fig">
                  <figcaption>
                    Uma passagem isolada
                    <small>Forma do molhado deformada pelo vento</small>
                  </figcaption>
                  <GridHeatmap
                    grid={result.passGrid}
                    colorMin={result.colorMin}
                    colorMax={result.colorMax}
                    windVec={result.windVec}
                    label="Mapa de deposição de uma passagem isolada, com a seta do vento"
                  />
                </figure>
                <figure className="map-fig">
                  <figcaption>
                    Faixas sobrepostas
                    <small>Soma periódica das passagens (S = {Math.round(setup.spacing)} m)</small>
                  </figcaption>
                  <GridHeatmap
                    grid={result.fieldGrid}
                    colorMin={result.colorMin}
                    colorMax={result.colorMax}
                    faixaSpacing={setup.spacing}
                    label="Mapa de deposição das faixas sobrepostas, com as linhas de centro tracejadas"
                  />
                </figure>
                <Legend />
              </div>
              <p className="axis-note">
                Horizontal: x, direção de marcha · vertical: y, transversal às faixas
              </p>
            </section>
          ) : (
            <CalibrationPanel
              machine={DEFAULT_MACHINE}
              active={active}
              onApply={setActive}
              onReset={() => setActive(PRIOR_ACTIVE)}
            />
          )}
          </main>
        </div>
      </div>
    </>
  );
}
