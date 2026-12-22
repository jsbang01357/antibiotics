import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    // Production only sends /antibiotics* here, so every file must live under it.
    assetsDir: "antibiotics/assets",
    rollupOptions: { input: "antibiotics.html" },
  },
  server: { host: "127.0.0.1", port: 5175, strictPort: true },
  test: { include: ["tests/engine/**/*.test.ts"] },
});
