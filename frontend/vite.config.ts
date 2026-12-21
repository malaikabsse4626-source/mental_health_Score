import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import react from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import { MODEL_FILE } from "./src/lib/model";

const FRONTEND_ROOT = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(FRONTEND_ROOT, "..");

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, PROJECT_ROOT, "");
  for (const key of ["INTERNAL_API_KEY", "VITE_API_URL"]) {
    if (!process.env[key] && env[key]) process.env[key] = env[key];
  }
  const modelPath =
    process.env["MODEL_BINARY_PATH"] ||
    env["MODEL_BINARY_PATH"] ||
    path.join("backend", "private", "models", MODEL_FILE);
  process.env["MODEL_BINARY_PATH"] = path.resolve(PROJECT_ROOT, modelPath);

  return {
    root: FRONTEND_ROOT,
    envDir: PROJECT_ROOT,
    plugins: [tanstackStart(), nitro(), react(), tailwindcss()],
    resolve: { tsconfigPaths: true },
    server: { host: "127.0.0.1", port: 5173, strictPort: true },
  };
});
