import { defineConfig } from "@playwright/test";

export default defineConfig({
  fullyParallel: true,
  workers: 3,
  testDir: "tests/e2e",
  use: { baseURL: "http://127.0.0.1:8789", headless: true, channel: "chrome" },
  // Test the built files on the same server that production uses.
  webServer: {
    command: "npm run preview",
    url: "http://127.0.0.1:8789/antibiotics",
    reuseExistingServer: true,
  },
  reporter: "list",
});
