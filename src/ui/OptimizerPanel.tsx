import { useMemo, useState } from "react";
import { designWind, type DesignWindMode, type WindSample } from "../model/index.js";
import { compassLabel } from "../weather/wind.js";
import { GridHeatmap } from "./Heatmap.js";
import { ScoreChart } from "./ScoreChart.js";
import { Segmented } from "./Segmented.js";
import { WindArrow } from "./WindArrow.js";
import { buildOptimizeParams, simulateField, type ModelParams } from "./pipeline.js";
import { useOptimizer } from "./useOptimizer.js";

interface LayoutCombo {
  orientation: number;
  spacing: number;
  offset: number;
}

interface OptimizerPanelProps {
  base: { width: number; length: number; pressureBar: number; marchSpeed: number; targetDose: number };
  currentLayout: LayoutCombo;
  currentWind: WindSample;
  forecast: WindSample[];
  /** Parâmetros de deriva/perdas em uso (priors ou calibrados). */
  params: ModelParams;
  onApply: (combo: LayoutCombo) => void;
}

/** Escala de cor partilhada (min–max) por duas grelhas. */
function sharedRange(a: Float64Array, b: Float64Array): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const arr of [a, b]) {
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i]!;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min)) return { min: 0, max: 1 };
  return { min, max: max > min ? max : min + 1 };
}

/** Fase B: otimizador de layout — vento de projeto, recomendação e comparação. */
export function OptimizerPanel({ base, currentLayout, currentWind, forecast, params, onApply }: OptimizerPanelProps) {
  const [mode, setMode] = useState<DesignWindMode>("current");
  const { progress, result, run, running } = useOptimizer();

  const dWind = useMemo(() => designWind(mode, currentWind, forecast), [mode, currentWind, forecast]);

  const onOptimize = () => run(buildOptimizeParams({ ...base, designWind: dWind, params }));

  // Comparação sob o vento de projeto do resultado (isola o efeito do layout).
  const compare = useMemo(() => {
    if (!result) return null;
    const w = result.designWind;
    const mk = (layout: LayoutCombo) =>
      simulateField({
        wind: w,
        pressureBar: base.pressureBar,
        marchSpeed: base.marchSpeed,
        width: base.width,
        length: base.length,
        targetDose: base.targetDose,
        spacing: layout.spacing,
        bearingDeg: layout.orientation,
        offset: layout.offset,
        particlesPerPass: 20000,
      }, params);
    const cur = mk(currentLayout);
    const rec = mk(result.best);
    const range = sharedRange(cur.grid.data, rec.grid.data);
    const aspect = cur.grid.cols / cur.grid.rows;
    const wpx = aspect >= 1 ? 260 : Math.round(260 * aspect);
    const hpx = aspect >= 1 ? Math.round(260 / aspect) : 260;
    return { cur, rec, range, wpx, hpx };
  }, [result, base, currentLayout, params]);

  const pct = progress !== null ? Math.round(progress * 100) : 0;
  const applied =
    result != null &&
    Math.round(result.best.orientation) === Math.round(currentLayout.orientation) &&
    Math.round(result.best.spacing) === Math.round(currentLayout.spacing) &&
    Math.round(result.best.offset) === Math.round(currentLayout.offset);

  return (
    <section className="card optimizer" aria-labelledby="opt-h">
      <div className="card-head">
        <div>
          <h2 id="opt-h">Otimizar layout</h2>
          <p className="card-sub">
            Procura o rumo, o espaçamento e o offset das faixas com melhor pontuação para o vento de
            projeto.
          </p>
        </div>
      </div>

      <div className="optimizer-controls">
        <div className="design-wind">
          <span className="field-label">Vento de projeto</span>
          <Segmented
            label="Vento de projeto"
            size="small"
            value={mode}
            options={[
              { value: "current", label: "Atual" },
              { value: "forecast", label: "Predominante 24 h" },
            ]}
            onChange={setMode}
          />
          <span className="dwind-value">
            <WindArrow fromDeg={dWind.fromDeg} size={14} />
            {dWind.speed.toFixed(1)} m/s de {compassLabel(dWind.fromDeg)}
          </span>
        </div>

        <div className="optimizer-run">
          <button
            type="button"
            className={result && !running ? "btn" : "btn btn-prominent"}
            onClick={onOptimize}
            disabled={running}
          >
            {running ? `A otimizar… ${pct}%` : result ? "Otimizar de novo" : "Otimizar layout"}
          </button>
          {running && (
            <div
              className="progress"
              role="progressbar"
              aria-label="Progresso da otimização"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <div className="progress-bar" style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      </div>

      {result && compare && (
        <>
          <div className="reco">
            <div className="reco-main">
              <span className="eyebrow">Layout recomendado</span>
              <span className="reco-combo">
                Rumo {Math.round(result.best.orientation)}° · S {Math.round(result.best.spacing)} m · offset{" "}
                {Math.round(result.best.offset)} m
              </span>
              <span className="reco-metrics">
                DU <b>{result.best.du.toFixed(2)}</b> · cobertura{" "}
                <b>{(result.best.coverage * 100).toFixed(0)}%</b> · desperdício{" "}
                <b>{(result.best.waste * 100).toFixed(0)}%</b>
              </span>
            </div>
            <button
              type="button"
              className="btn btn-prominent"
              onClick={() => onApply(result.best)}
              disabled={applied}
            >
              {applied ? "Recomendação aplicada" : "Aplicar recomendação"}
            </button>
          </div>

          <figure className="chart-fig">
            <figcaption>Pontuação por rumo das faixas</figcaption>
            <ScoreChart curve={result.curve} optimum={result.best.orientation} current={currentLayout.orientation} />
          </figure>

          <div className="compare-row">
            <figure className="map-fig">
              <figcaption>
                Atual <small>rumo {Math.round(currentLayout.orientation)}° · DU {compare.cur.metrics.du.toFixed(2)}</small>
              </figcaption>
              <GridHeatmap
                grid={compare.cur.grid}
                colorMin={compare.range.min}
                colorMax={compare.range.max}
                fieldRect={compare.cur.fieldRect}
                yUp
                width={compare.wpx}
                height={compare.hpx}
              />
            </figure>
            <figure className="map-fig">
              <figcaption>
                Recomendado <small>rumo {Math.round(result.best.orientation)}° · DU {compare.rec.metrics.du.toFixed(2)}</small>
              </figcaption>
              <GridHeatmap
                grid={compare.rec.grid}
                colorMin={compare.range.min}
                colorMax={compare.range.max}
                fieldRect={compare.rec.fieldRect}
                yUp
                width={compare.wpx}
                height={compare.hpx}
              />
            </figure>
          </div>
          <p className="axis-note">Nos dois mapas, o sentido de marcha é para cima.</p>
        </>
      )}
    </section>
  );
}
