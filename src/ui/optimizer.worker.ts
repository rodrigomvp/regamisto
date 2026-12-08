/// <reference lib="webworker" />
/**
 * Web Worker do otimizador de layout: corre `optimizeLayout` fora da thread
 * principal (não bloqueia a UI) e envia progresso + resultado por mensagem.
 */
import { optimizeLayout, type OptimizeParams, type OptimizeResult } from "../model/index.js";

type OutMessage =
  | { type: "progress"; value: number }
  | { type: "result"; value: OptimizeResult };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<OptimizeParams>) => {
  const result = optimizeLayout(e.data, (value) => {
    const msg: OutMessage = { type: "progress", value };
    ctx.postMessage(msg);
  });
  const msg: OutMessage = { type: "result", value: result };
  ctx.postMessage(msg);
};
