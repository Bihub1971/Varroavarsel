import { defineConfig } from "vitest/config";

// Read-only checks against the linked cloud project (see tests/production).
export default defineConfig({
  test: {
    include: ["tests/production/**/*.prod.ts"],
    testTimeout: 60000,
    fileParallelism: false,
  },
});
