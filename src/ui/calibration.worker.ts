/// <reference lib="webworker" />
/**
 * Web Worker da calibração: corre `calibrate` fora da thread principal e envia
 * progresso + resultado (ou erro) por mensagem.
 */
import {
  calibrate,
  type CalibrationResult,
  type CatchCanSession,
  type MachineProfile,
  type Theta,
} from "../model/index.js";

export interface CalibrationRequest {
  sessions: CatchCanSession[];
  machine: MachineProfile;
  prior: Theta;
}

export type CalibrationMessage =
  | { type: "progress"; value: number }
  | { type: "result"; value: CalibrationResult }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<CalibrationRequest>) => {
  const post = (m: CalibrationMessage) => ctx.postMessage(m);
  try {
    const { sessions, machine, prior } = e.data;
    let last = -1;
    const result = calibrate(sessions, machine, prior, {
      onProgress: (v) => {
        // Limita a cadência das mensagens (centésimas).
        const q = Math.round(v * 100);
        if (q !== last) {
          last = q;
          post({ type: "progress", value: v });
        }
      },
    });
    post({ type: "result", value: result });
  } catch (err) {
    post({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
