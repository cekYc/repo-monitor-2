import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3438";

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL,
    serviceWorkers: "block",
    channel: process.env.PLAYWRIGHT_CHANNEL,
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3438",
    url: baseURL + "/watch",
    reuseExistingServer: false,
  },
});
