/**
 * Parâmetros do modelo em uso (priors ou calibrados) e a sua persistência local.
 * Um θ calibrado vale trabalho de campo: guarda-se no `localStorage` do browser
 * para sobreviver a recarregar a página.
 */
import { THETA_LOWER, THETA_UPPER, type Theta } from "../model/index.js";
import { PRIOR_PARAMS, type ModelParams } from "./pipeline.js";

export interface ActiveParams {
  params: ModelParams;
  source: "prior" | "calibrated";
  /** Descrição da origem (ex.: "3 ensaios, 9 dez 2026"). */
  label: string;
}

export const PRIOR_ACTIVE: ActiveParams = {
  params: PRIOR_PARAMS,
  source: "prior",
  label: "valores a priori",
};

const KEY = "regamisto.calibracao.v1";

export function thetaOf(p: ModelParams): Theta {
  return { ...p.drift, ...p.loss };
}

function isTheta(t: unknown): t is Theta {
  if (typeof t !== "object" || t === null) return false;
  const o = t as Record<string, unknown>;
  return (["kappa", "p", "L0", "L1"] as const).every((k) => {
    const v = o[k];
    return typeof v === "number" && Number.isFinite(v) && v >= THETA_LOWER[k] && v <= THETA_UPPER[k];
  });
}

export function loadActive(): ActiveParams {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return PRIOR_ACTIVE;
    const o = JSON.parse(raw) as { theta?: unknown; label?: unknown };
    if (!isTheta(o.theta) || typeof o.label !== "string") return PRIOR_ACTIVE;
    const t = o.theta;
    return {
      params: { drift: { kappa: t.kappa, p: t.p }, loss: { L0: t.L0, L1: t.L1 } },
      source: "calibrated",
      label: o.label,
    };
  } catch {
    return PRIOR_ACTIVE;
  }
}

export function saveActive(a: ActiveParams): void {
  try {
    if (a.source === "prior") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ theta: thetaOf(a.params), label: a.label }));
  } catch {
    // Armazenamento indisponível (modo privado): a calibração vale só nesta sessão.
  }
}
