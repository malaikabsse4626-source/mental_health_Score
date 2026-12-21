import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { predictAndSave } from "./predict.server";
import { predictSchema } from "./validation";

const predictionRequestSchema = z.object({
  accessToken: z.string().min(1),
  input: predictSchema,
});

export const runPrediction = createServerFn({ method: "POST" })
  .validator((data: unknown) => predictionRequestSchema.parse(data))
  .handler(({ data }) => predictAndSave(data.accessToken, data.input));
