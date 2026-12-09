import { useRef, useState, type DragEvent } from "react";
import { CATCHCAN_TEMPLATE, parseCatchCanCsv } from "../data/catchcanCsv.js";
import {
  canRow,
  synthesizeSession,
  THETA_KEYS,
  type CalibrationResult,
  type CatchCanSession,
  type MachineProfile,
  type Theta,
  type ThetaKey,
} from "../model/index.js";
import { compassLabel } from "../weather/wind.js";
import { thetaOf, type ActiveParams } from "./activeParams.js";
import { PRIOR_PARAMS } from "./pipeline.js";
import { ProfileChart } from "./ProfileChart.js";
import { useCalibration } from "./useCalibration.js";

interface LoadedSession {
  id: number;
  session: CatchCanSession;
  synthetic: boolean;
  warnings: string[];
}

interface CalibrationPanelProps {
  machine: MachineProfile;
  active: ActiveParams;
  onApply: (a: ActiveParams) => void;
  onReset: () => void;
}

/** θ "verdadeiro" dos ensaios de exemplo — diferente dos priors, para o ajuste se ver. */
// Afastado dos priors de propósito, para o exemplo mostrar o ajuste a funcionar.
const EXAMPLE_TRUTH: Theta = { kappa: 4.2, p: 0.8, L0: 0.06, L1: 0.045 };

function exampleSessions(machine: MachineProfile): CatchCanSession[] {
  const cans = canRow(-66, 66, 3);
  const u = 60 / 3600;
  return [
    { name: "Exemplo A — vento fraco", wind: { speed: 1.2, fromDeg: 250 }, bearingDeg: 0, pressureBar: 8 },
    { name: "Exemplo B — través moderado", wind: { speed: 4.1, fromDeg: 275 }, bearingDeg: 0, pressureBar: 8 },
    { name: "Exemplo C — través forte", wind: { speed: 6.8, fromDeg: 15 }, bearingDeg: 90, pressureBar: 7 },
  ].map((s, i) =>
    synthesizeSession({ ...s, marchSpeed: u, canY: cans }, machine, EXAMPLE_TRUTH, { noiseRel: 0.06, seed: 21 + i }),
  );
}

const PARAM_META: Record<ThetaKey, { symbol: string; name: string; fmt: (v: number) => string; unit: string }> = {
  kappa: { symbol: "κ", name: "Deriva na ponta por m/s de vento", fmt: (v) => v.toFixed(2), unit: "m por m/s" },
  p: { symbol: "p", name: "Crescimento da deriva com o raio", fmt: (v) => v.toFixed(2), unit: "" },
  L0: { symbol: "L0", name: "Perda base (evaporação e arrastamento)", fmt: (v) => (v * 100).toFixed(1), unit: "%" },
  L1: { symbol: "L1", name: "Perda adicional por m/s de vento", fmt: (v) => (v * 100).toFixed(2), unit: "% por m/s" },
};

const INFORMED_LABEL = {
  dados: "Fixado pelos dados",
  parcial: "Em parte pelos dados",
  prior: "Sobretudo o valor de partida",
} as const;

/** Frase para um par de parâmetros que os dados não separam. */
function correlationNote(a: ThetaKey, b: ThetaKey, rho: number): string {
  const r = rho.toFixed(2);
  if ((a === "L0" && b === "L1") || (a === "L1" && b === "L0")) {
    return `L0 e L1 confundem-se (ρ = ${r}): os ensaios têm vento parecido, por isso só se mede a perda total. Para os separar, faça ensaios com ventos diferentes.`;
  }
  return `${PARAM_META[a].symbol} e ${PARAM_META[b].symbol} confundem-se (ρ = ${r}): os dados fixam uma combinação dos dois, não cada um.`;
}

function today(): string {
  return new Date().toLocaleDateString("pt-PT", { day: "numeric", month: "short", year: "numeric" });
}

/** Ferramenta de calibração: importar ensaios de baldes, ajustar θ, comparar e aplicar. */
export function CalibrationPanel({ machine, active, onApply, onReset }: CalibrationPanelProps) {
  const [loaded, setLoaded] = useState<LoadedSession[]>([]);
  const [fileErrors, setFileErrors] = useState<{ file: string; errors: string[] }[]>([]);
  const [dragging, setDragging] = useState(false);
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const { progress, result, error, run, clear, running } = useCalibration();

  const addSessions = (items: Omit<LoadedSession, "id">[]) => {
    clear();
    setLoaded((prev) => [...prev, ...items.map((it) => ({ ...it, id: nextId.current++ }))]);
  };

  const readFiles = async (files: FileList | File[]) => {
    const ok: Omit<LoadedSession, "id">[] = [];
    const bad: { file: string; errors: string[] }[] = [];
    for (const f of Array.from(files)) {
      const r = parseCatchCanCsv(await f.text(), f.name.replace(/\.(csv|txt)$/i, ""));
      if (r.ok) ok.push({ session: r.session, synthetic: false, warnings: r.warnings });
      else bad.push({ file: f.name, errors: r.errors });
    }
    setFileErrors(bad);
    if (ok.length) addSessions(ok);
  };

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) void readFiles(e.dataTransfer.files);
  };

  const loadExample = () => {
    setFileErrors([]);
    addSessions(exampleSessions(machine).map((session) => ({ session, synthetic: true, warnings: [] })));
  };

  const remove = (id: number) => {
    clear();
    setLoaded((prev) => prev.filter((s) => s.id !== id));
  };

  const downloadTemplate = () => {
    const blob = new Blob([CATCHCAN_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ensaio-baldes-modelo.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const onCalibrate = () =>
    run({ sessions: loaded.map((l) => l.session), machine, prior: thetaOf(PRIOR_PARAMS) });

  const anySynthetic = loaded.some((l) => l.synthetic);
  const resultTheta = result?.theta;
  const applied =
    resultTheta != null &&
    active.source === "calibrated" &&
    THETA_KEYS.every((k) => Math.abs(thetaOf(active.params)[k] - resultTheta[k]) < 1e-9);

  const apply = (r: CalibrationResult) =>
    onApply({
      params: { drift: { kappa: r.theta.kappa, p: r.theta.p }, loss: { L0: r.theta.L0, L1: r.theta.L1 } },
      source: "calibrated",
      label: `${r.sessions.length} ${r.sessions.length === 1 ? "ensaio" : "ensaios"}${anySynthetic ? " (sintéticos)" : ""}, ${today()}`,
    });

  const pct = progress !== null ? Math.round(progress * 100) : 0;

  return (
    <section className="card calibration" aria-labelledby="cal-h">
      <div className="card-head">
        <div>
          <h2 id="cal-h">Calibração do modelo</h2>
          <p className="card-sub">
            Ajusta a deriva pelo vento (κ, p) e as perdas (L0, L1) a ensaios de baldes reais, para que o
            modelo preveja o que o seu canhão faz no seu campo.
          </p>
        </div>
      </div>

      <div className="cal-status">
        <span className="eyebrow">Parâmetros em uso na app</span>
        <span className="cal-status-value">
          {active.source === "prior" ? "Valores a priori" : `Calibrados — ${active.label}`}
        </span>
        <span className="cal-status-theta">
          κ {active.params.drift.kappa.toFixed(2)} · p {active.params.drift.p.toFixed(2)} · L0{" "}
          {(active.params.loss.L0 * 100).toFixed(1)}% · L1 {(active.params.loss.L1 * 100).toFixed(2)}% por m/s
        </span>
        {active.source === "calibrated" && (
          <button type="button" className="btn btn-small" onClick={onReset}>
            Repor valores a priori
          </button>
        )}
      </div>

      <div
        className={`dropzone${dragging ? " is-dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <div className="dropzone-actions">
          <button type="button" className="btn" onClick={() => inputRef.current?.click()}>
            Importar ensaios (CSV)
          </button>
          <button type="button" className="btn" onClick={loadExample}>
            Usar ensaios de exemplo
          </button>
          <button type="button" className="btn btn-plain" onClick={downloadTemplate}>
            Descarregar modelo CSV
          </button>
        </div>
        <p className="dropzone-hint">
          Ou arraste os ficheiros para aqui. Um ficheiro por ensaio: uma linha de baldes perpendicular à
          faixa, com a pressão, a marcha, o rumo e o vento durante a passagem.
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.txt,text/csv"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void readFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {fileErrors.map((fe) => (
        <div key={fe.file} className="notice is-error" role="alert">
          <b>Não consegui ler «{fe.file}».</b>
          <ul>
            {fe.errors.slice(0, 6).map((e) => (
              <li key={e}>{e}</li>
            ))}
            {fe.errors.length > 6 && <li>… e mais {fe.errors.length - 6} problemas.</li>}
          </ul>
        </div>
      ))}

      {loaded.length > 0 && (
        <ul className="session-list" aria-label="Ensaios carregados">
          {loaded.map(({ id, session: s, synthetic, warnings }) => (
            <li key={id} className="session-row">
              <div className="session-main">
                <span className="session-name">
                  {s.name}
                  {synthetic && <span className="tag">Sintético</span>}
                </span>
                <span className="session-meta">
                  Vento {s.wind.speed.toFixed(1)} m/s de {compassLabel(s.wind.fromDeg)} · rumo{" "}
                  {Math.round(s.bearingDeg)}° · {s.pressureBar} bar · {Math.round(s.marchSpeed * 3600)} m/h ·{" "}
                  {s.cans.length} baldes
                </span>
                {warnings.map((w) => (
                  <span key={w} className="session-warning">
                    {w}
                  </span>
                ))}
              </div>
              <button
                type="button"
                className="btn btn-small btn-plain"
                onClick={() => remove(id)}
                aria-label={`Remover o ensaio ${s.name}`}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}

      {anySynthetic && (
        <p className="notice">
          Os ensaios de exemplo foram gerados pelo próprio modelo, com parâmetros conhecidos (κ{" "}
          {PARAM_META.kappa.fmt(EXAMPLE_TRUTH.kappa)}, p {PARAM_META.p.fmt(EXAMPLE_TRUTH.p)}, L0{" "}
          {PARAM_META.L0.fmt(EXAMPLE_TRUTH.L0)}%, L1 {PARAM_META.L1.fmt(EXAMPLE_TRUTH.L1)}% por m/s) e ruído de medição. Servem para ver a ferramenta a recuperá-los;
          não substituem medições reais.
        </p>
      )}

      <div className="cal-run">
        <button
          type="button"
          className={result ? "btn" : "btn btn-prominent"}
          onClick={onCalibrate}
          disabled={running || loaded.length === 0}
        >
          {running ? `A calibrar… ${pct}%` : result ? "Calibrar de novo" : "Calibrar"}
        </button>
        {running && (
          <div
            className="progress"
            role="progressbar"
            aria-label="Progresso da calibração"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div className="progress-bar" style={{ width: `${pct}%` }} />
          </div>
        )}
        {loaded.length === 0 && <span className="field-label">Carregue pelo menos um ensaio.</span>}
        <span className="cal-machine-note">
          Os ensaios têm de ser feitos com o canhão definido na app ({machine.name}: caudal{" "}
          {Math.round(machine.flow * 3600)} m³/h, alcance {machine.rangeCoeff}·√P m, setor{" "}
          {Math.round((machine.sector * 180) / Math.PI)}°). Com outra máquina, a diferença fica escondida
          nos parâmetros.
        </span>
      </div>

      {error && (
        <p className="notice is-error" role="alert">
          A calibração falhou: {error}
        </p>
      )}

      {result && (
        <div className="cal-result">
          <div className="cal-summary">
            <div className="metric">
              <span className="metric-label">Erro médio nos baldes</span>
              <span className="metric-value">
                {result.rmse.toFixed(1)}
                <small>mm</small>
              </span>
              <span className="metric-level">era {result.rmsePrior.toFixed(1)} mm com os valores a priori</span>
            </div>
            <div className="metric">
              <span className="metric-label">Variância explicada (R²)</span>
              <span className="metric-value">{result.r2.toFixed(2)}</span>
              <span className="metric-level">
                {result.nCans} baldes em {result.sessions.length}{" "}
                {result.sessions.length === 1 ? "ensaio" : "ensaios"}
              </span>
            </div>
          </div>

          <table className="param-table">
            <caption className="sr-only">Parâmetros calibrados</caption>
            <thead>
              <tr>
                <th scope="col">Parâmetro</th>
                <th scope="col" className="num">
                  A priori
                </th>
                <th scope="col" className="num">
                  Calibrado
                </th>
                <th scope="col">Origem do valor</th>
              </tr>
            </thead>
            <tbody>
              {THETA_KEYS.map((k) => {
                const e = result.params[k];
                const m = PARAM_META[k];
                return (
                  <tr key={k}>
                    <th scope="row">
                      <span className="param-symbol">{m.symbol}</span>
                      <span className="param-name">{m.name}</span>
                    </th>
                    <td className="num">
                      {m.fmt(e.prior)}
                      {m.unit && <small> {m.unit}</small>}
                    </td>
                    <td className="num">
                      <b>{m.fmt(e.value)}</b> <span className="pm">± {m.fmt(e.sd)}</span>
                      {m.unit && <small> {m.unit}</small>}
                    </td>
                    <td>
                      <span className={`informed is-${e.informedBy}`}>{INFORMED_LABEL[e.informedBy]}</span>
                      {e.atBound && <span className="session-warning">no limite admissível</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="table-note">± é um desvio-padrão (aproximação de Laplace à volta do ótimo).</p>

          {result.correlations.map((c) => (
            <p key={`${c.a}${c.b}`} className="notice">
              {correlationNote(c.a, c.b, c.rho)}
            </p>
          ))}
          {result.params.kappa.informedBy !== "dados" &&
            result.sessions.every((s) => Math.abs(s.crossWind) < 2) && (
              <p className="notice">
                Nenhum ensaio teve vento de través com força (≥ 2 m/s), e é esse vento que mostra a deriva:
                κ e p ficam perto dos valores de partida.
              </p>
            )}

          <div className="chart-legend" aria-hidden="true">
            <span className="lg-obs">Baldes medidos</span>
            <span className="lg-prior">Modelo a priori</span>
            <span className="lg-fit">Modelo calibrado</span>
          </div>
          <div className="profile-grid">
            {result.sessions.map((s, i) => (
              <figure key={i} className="profile-fig">
                <figcaption>
                  {s.name}
                  <small>
                    Vento {s.windSpeed.toFixed(1)} m/s ({Math.abs(s.crossWind).toFixed(1)} m/s de través
                    {Math.abs(s.crossWind) >= 0.1 ? (s.crossWind > 0 ? ", para a direita" : ", para a esquerda") : ""}
                    ) · erro {s.rmsePrior.toFixed(1)} → {s.rmse.toFixed(1)} mm
                  </small>
                </figcaption>
                <ProfileChart fit={s} />
              </figure>
            ))}
          </div>

          <div className="cal-apply">
            <p>
              Ao usar os parâmetros calibrados, o mapa do campo, as janelas de rega e o otimizador passam a
              usá-los. Ficam guardados neste browser.
            </p>
            <button type="button" className="btn btn-prominent" onClick={() => apply(result)} disabled={applied}>
              {applied ? "Parâmetros calibrados em uso" : "Usar parâmetros calibrados"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
