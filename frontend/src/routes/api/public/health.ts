import { createFileRoute } from "@tanstack/react-router";

import { MODEL_VERSION } from "@/lib/model";

// Liveness check for uptime monitors. Public on purpose: no private data, no database access.
export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: () => Response.json({ status: "ok", model_version: MODEL_VERSION }),
    },
  },
});
