import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "edge-runtime",
    include: ["convex/**/*.eval.ts"],
    globalSetup: ["./convex/evals/globalSetup.fixture.ts"],
    reporters: ["default", "./convex/evals/reporter.fixture.ts"],
    fileParallelism: false,
    testTimeout: 3_600_000,
    hookTimeout: 60_000,
    server: { deps: { inline: ["convex-test", "@convex-dev/agent"] } },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
