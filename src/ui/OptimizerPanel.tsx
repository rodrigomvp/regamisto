import { useMemo, useState } from "react";
import { designWind, type DesignWindMode, type WindSample } from "../model/index.js";
import { compassLabel } from "../weather/wind.js";
import { GridHeatmap } from "./Heatmap.js";
import { ScoreChart } from "./ScoreChart.js";
import { buildOptimizeParams, simulateField } from "./pipeline.js";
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
export function OptimizerPanel({ base, currentLayout, currentWind, forecast, onApply }: OptimizerPanelProps) {
  const [mode, setMode] = useState<DesignWindMode>("current");
  const { progress, result, run, running } = useOptimizer();

  const dWind = useMemo(() => designWind(mode, currentWind, forecast), [mode, currentWind, forecast]);

  const onOptimize = () => run(buildOptimizeParams({ ...base, designWind: dWind }));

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
      });
    const cur = mk(currentLayout);
    const rec = mk(result.best);
    const range = sharedRange(cur.grid.data, rec.grid.data);
    const aspect = cur.grid.cols / cur.grid.rows;
    const wpx = aspect >= 1 ? 260 : Math.round(260 * aspect);
    const hpx = aspect >= 1 ? Math.round(260 / aspect) : 260;
    return { cur, rec, range, wpx, hpx };
  }, [result, base, currentLayout]);

  return (
    <div className="optimizer">
      <div className="optimizer-head">
        <h2>Otimizar layout (Fase B)</h2>
        <div className="design-wind">
          <span>Vento de projeto:</span>
          <button className={mode === "current" ? "active" : ""} onClick={() => setMode("current")}>
            atual
          </button>
          <button className={mode === "forecast" ? "active" : ""} onClick={() => setMode("forecast")}>
            previsão 24h
          </button>
          <span className="dwind-value">
            {dWind.speed.toFixed(1)} m/s {compassLabel(dWind.fromDeg)}
          </span>
        </div>
      </div>

      <div className="optimizer-run">
        <button className="run-btn" onClick={onOptimize} disabled={running}>
          {running ? "a otimizar…" : "Otimizar layout"}
        </button>
        {running && progress !== null && (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </div>

      {result && compare && (
        <>
          <div className="reco-card">
            <div className="reco-main">
              <span className="reco-label">Layout recomendado</span>
              <span className="reco-combo">
                rumo {Math.round(result.best.orientation)}° · S {Math.round(result.best.spacing)} m ·
                offset {Math.round(result.best.offset)} m
              </span>
            </div>
            <div className="reco-metrics">
              <span>DU <b>{result.best.du.toFixed(2)}</b></span>
              <span>cobertura <b>{(result.best.coverage * 100).toFixed(0)}%</b></span>
              <span>desperdício <b>{(result.best.waste * 100).toFixed(0)}%</b></span>
            </div>
            <button className="apply-btn" onClick={() => onApply(result.best)}>
              Aplicar recomendação
            </button>
          </div>

          <ScoreChart curve={result.curve} optimum={result.best.orientation} current={currentLayout.orientation} />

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
                width={compare.wpx}
                height={compare.hpx}
              />
            </figure>
          </div>
        </>
      )}
    </div>
  );
}
