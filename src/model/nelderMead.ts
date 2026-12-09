/**
 * Nelder-Mead (simplex descendente) com limites por caixa — otimizador sem
 * derivadas, usado na calibração (`calibrate.ts`) sobre os parâmetros não
 * lineares `(κ, p)`. Puro e determinístico.
 *
 * Limites: em vez de recortar os vértices à caixa (o que achata o simplex contra
 * a fronteira e o faz perder uma dimensão), cada coordenada limitada é
 * reparametrizada como `x = lo + (hi − lo)·(sin z + 1)/2` (técnica de
 * `fminsearchbnd`). O simplex vive em `z`, sem restrições; `x` fica sempre
 * dentro da caixa e pode convergir para a fronteira.
 */

export interface NelderMeadOptions {
  /** Passo inicial por coordenada, nas unidades de `x`. */
  step: number[];
  lower?: number[];
  upper?: number[];
  /** Máximo de avaliações da função objetivo (default 400). */
  maxEvals?: number;
  /** Para quando a amplitude de valores no simplex fica abaixo disto (relativo, default 1e-9). */
  fTol?: number;
  /** Para quando o simplex encolhe abaixo disto em todas as coordenadas de `x` (default 1e-7). */
  xTol?: number;
  /** Chamado em cada iteração com o nº de avaliações e o melhor valor. */
  onIteration?: (evals: number, best: number) => void;
}

export interface NelderMeadResult {
  x: number[];
  f: number;
  evals: number;
  converged: boolean;
}

interface Transform {
  toX: (z: number[]) => number[];
  toZ: (x: number[]) => number[];
}

function makeTransform(n: number, lower?: number[], upper?: number[]): Transform {
  const bounded = (i: number) =>
    lower !== undefined && upper !== undefined && Number.isFinite(lower[i]!) && Number.isFinite(upper[i]!);
  return {
    toX: (z) =>
      z.map((zi, i) => {
        if (!bounded(i)) return zi;
        const lo = lower![i]!;
        const hi = upper![i]!;
        return lo + ((hi - lo) * (Math.sin(zi) + 1)) / 2;
      }),
    toZ: (x) =>
      x.map((xi, i) => {
        if (!bounded(i)) return xi;
        const lo = lower![i]!;
        const hi = upper![i]!;
        const t = Math.min(1, Math.max(-1, (2 * (xi - lo)) / (hi - lo) - 1));
        return Math.asin(t);
      }),
  };
}

/**
 * Minimiza `f` a partir de `x0`. Coeficientes clássicos: reflexão 1,
 * expansão 2, contração 0.5, encolhimento 0.5.
 */
export function nelderMead(
  f: (x: number[]) => number,
  x0: number[],
  opts: NelderMeadOptions,
): NelderMeadResult {
  const n = x0.length;
  if (opts.step.length !== n) throw new RangeError("step deve ter a dimensão de x0");
  const maxEvals = opts.maxEvals ?? 400;
  const fTol = opts.fTol ?? 1e-9;
  const xTol = opts.xTol ?? 1e-7;
  const { lower, upper } = opts;
  const tf = makeTransform(n, lower, upper);

  let evals = 0;
  const evalAt = (z: number[]): { z: number[]; x: number[]; f: number } => {
    const x = tf.toX(z);
    evals++;
    return { z, x, f: f(x) };
  };

  // Simplex inicial em z: passo convertido de x para z pela derivada local
  // (dx/dz = (hi−lo)/2·cos z), com um mínimo para não ficar preso na fronteira.
  const z0 = tf.toZ(x0);
  const simplex = [evalAt(z0)];
  for (let i = 0; i < n; i++) {
    const zi = [...z0];
    const bounded = lower !== undefined && upper !== undefined;
    let dz = opts.step[i]!;
    if (bounded) {
      const half = (upper![i]! - lower![i]!) / 2;
      const slope = half * Math.abs(Math.cos(z0[i]!));
      dz = slope > 1e-9 ? Math.min(opts.step[i]! / slope, 0.8) : 0.5;
      if (z0[i]! > 0) dz = -dz; // afasta-se da fronteira mais próxima
    }
    zi[i] = zi[i]! + dz;
    simplex.push(evalAt(zi));
  }

  let converged = false;
  while (evals < maxEvals) {
    simplex.sort((a, b) => a.f - b.f);
    const best = simplex[0]!;
    const worst = simplex[n]!;
    opts.onIteration?.(evals, best.f);

    const fSpread = Math.abs(worst.f - best.f);
    let xSpread = 0;
    for (let k = 1; k <= n; k++) {
      for (let i = 0; i < n; i++) {
        xSpread = Math.max(xSpread, Math.abs(simplex[k]!.x[i]! - best.x[i]!));
      }
    }
    if (fSpread <= fTol * (Math.abs(best.f) + fTol) && xSpread <= Math.sqrt(xTol)) {
      converged = true;
      break;
    }
    if (xSpread <= xTol) {
      converged = true;
      break;
    }

    // Centróide dos n melhores, em z.
    const c = new Array<number>(n).fill(0);
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) c[i]! += simplex[k]!.z[i]! / n;
    const along = (t: number) => c.map((ci, i) => ci + t * (worst.z[i]! - ci));

    const refl = evalAt(along(-1));
    if (refl.f < best.f) {
      const exp = evalAt(along(-2));
      simplex[n] = exp.f < refl.f ? exp : refl;
      continue;
    }
    if (refl.f < simplex[n - 1]!.f) {
      simplex[n] = refl;
      continue;
    }
    const outside = refl.f < worst.f;
    const con = evalAt(along(outside ? -0.5 : 0.5));
    if (con.f < (outside ? refl.f : worst.f)) {
      simplex[n] = con;
      continue;
    }
    for (let k = 1; k <= n; k++) {
      const zk = simplex[k]!.z.map((v, i) => best.z[i]! + 0.5 * (v - best.z[i]!));
      simplex[k] = evalAt(zk);
    }
  }

  simplex.sort((a, b) => a.f - b.f);
  return { x: simplex[0]!.x, f: simplex[0]!.f, evals, converged };
}
