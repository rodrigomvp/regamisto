import { useCallback, useEffect, useRef, useState } from "react";
import type { CalibrationResult } from "../model/index.js";
import type { CalibrationMessage, CalibrationRequest } from "./calibration.worker.js";

/** Corre a calibração num Web Worker, expondo progresso, resultado e erro. */
export function useCalibration() {
  const workerRef = useRef<Worker | null>(null);
  const [progress, setProgress] = useState<number | null>(null); // null = parado
  const [result, setResult] = useState<CalibrationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const worker = new Worker(new URL("./calibration.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<CalibrationMessage>) => {
      const m = e.data;
      if (m.type === "progress") setProgress(m.value);
      else if (m.type === "result") {
        setResult(m.value);
        setProgress(null);
      } else {
        setError(m.message);
        setProgress(null);
      }
    };
    workerRef.current = worker;
    return () => worker.terminate();
  }, []);

  const run = useCallback((req: CalibrationRequest) => {
    setResult(null);
    setError(null);
    setProgress(0);
    workerRef.current?.postMessage(req);
  }, []);

  const clear = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  return { progress, result, error, run, clear, running: progress !== null };
}
