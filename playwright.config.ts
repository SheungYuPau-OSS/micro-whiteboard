import { defineConfig } from "@playwright/test";

const port = 48735;
const url = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  reporter: "list",
  timeout: 30000,
  workers: 2,
  forbidOnly: true,
  retries: 0,
  use: {
    baseURL: url, locale: "zh-CN", browserName: "chromium", reducedMotion: "no-preference",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: "node dist/http.mjs", port, env: { PORT: String(port) }, reuseExistingServer: false, timeout: 12000,
  },
});
