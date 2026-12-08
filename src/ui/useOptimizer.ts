import { useCallback, useEffect, useRef, useState } from "react";
import type { OptimizeParams, OptimizeResult } from "../model/index.js";

type WorkerMessage =
  | { type: "progress"; value: number }
  | { type: "result"; value: OptimizeResult };

/** Corre o otimizador num Web Worker, expondo progresso e resultado. */
export function useOptimizer() {
  const workerRef = useRef<Worker | null>(null);
  const [progress, setProgress] = useState<number | null>(null); // null = parado
  const [result, setResult] = useState<OptimizeResult | null>(null);

  useEffect(() => {
    const worker = new Worker(new URL("./optimizer.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
      if (e.data.type === "progress") setProgress(e.data.value);
      else {
        setResult(e.data.value);
        setProgress(null);
      }
    };
    workerRef.current = worker;
    return () => worker.terminate();
  }, []);

  const run = useCallback((params: OptimizeParams) => {
    setResult(null);
    setProgress(0);
    workerRef.current?.postMessage(params);
  }, []);

  return { progress, result, run, running: progress !== null };
}
