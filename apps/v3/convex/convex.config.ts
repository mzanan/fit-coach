import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    POSTHOG_PROJECT_TOKEN: v.optional(v.string()),
  },
});

export default app;
