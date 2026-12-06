import { defineConfig } from "@playwright/test";

const host = "127.0.0.1";
const port = 3101;
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: "./tests",
  outputDir: ".next/playwright-results",
  use: { baseURL, browserName: "chromium" },
  webServer: {
    command: `npm run dev -- --hostname ${host} --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
