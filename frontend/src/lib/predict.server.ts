import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import {
  evaluateForest,
  MODEL_FILE,
  MODEL_VERSION,
  roundScore,
  toVector,
} from "./model";
import type { PredictionResult } from "./types";
import type { PredictInput } from "./validation";

const API_URL = (process.env["VITE_API_URL"] || "http://127.0.0.1:8000").replace(/\/+$/, "");
const INTERNAL_API_KEY =
  process.env["INTERNAL_API_KEY"] || "local-development-only-inference-key";
const MODEL_PATH = process.env["MODEL_BINARY_PATH"] || path.join("backend", "private", "models", MODEL_FILE);

const resultSchema = z.object({
  ok: z.literal(true),
  submission_id: z.number(),
  score: z.number(),
  model_version: z.string(),
  created_at: z.string(),
});

function isMissingFile(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

export async function predictAndSave(
  accessToken: string,
  input: PredictInput,
): Promise<PredictionResult> {
  let modelFile: Buffer;
  try {
    modelFile = await readFile(path.resolve(process.cwd(), MODEL_PATH));
  } catch (error) {
    if (isMissingFile(error)) {
      return {
        ok: false,
        error: `Prediction model file not found. Configure MODEL_BINARY_PATH (expected ${MODEL_PATH}).`,
      };
    }
    throw error;
  }

  const modelBuffer = new ArrayBuffer(modelFile.byteLength);
  new Uint8Array(modelBuffer).set(modelFile);
  const score = roundScore(evaluateForest(modelBuffer, toVector(input)));
  const response = await fetch(`${API_URL}/predictions`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "X-Internal-Key": INTERNAL_API_KEY,
    },
    body: JSON.stringify({ features: input, score, model_version: MODEL_VERSION }),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(
      response.ok
        ? "The API returned an invalid prediction response."
        : `Prediction request failed (${response.status}).`,
    );
  }
  if (!response.ok) {
    const detail =
      typeof payload === "object" && payload !== null && "detail" in payload
        ? payload.detail
        : undefined;
    throw new Error(
      typeof detail === "string" ? detail : `Prediction request failed (${response.status}).`,
    );
  }
  return resultSchema.parse(payload);
}
