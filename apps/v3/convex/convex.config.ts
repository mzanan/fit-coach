import agent from "@convex-dev/agent/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    POSTHOG_PROJECT_TOKEN: v.optional(v.string()),
    INTEGRATIONS_ENC_KEY: v.optional(v.string()),
    INTEGRATIONS_ENC_KEY_OLD: v.optional(v.string()),
    COACH_QUEUE: v.optional(v.string()),
    WORKER_KEY: v.optional(v.string()),
    MCP_KEY: v.optional(v.string()),
  },
});

app.use(agent);

export default app;
