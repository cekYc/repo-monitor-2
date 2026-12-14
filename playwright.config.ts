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
    env: {
      NEXTAUTH_URL: baseURL,
      GITHUB_APP_CLIENT_ID: "test-client",
      GITHUB_APP_CLIENT_SECRET: "test-secret",
      GITHUB_APP_ID: "83",
      GITHUB_APP_SLUG: "repo-monitor-test",
      APP_SESSION_KEY: "test-only-local-playwright-session-key",
      GITHUB_CLIENT_ID: "",
      GITHUB_CLIENT_SECRET: "",
    },
    command: "npm run start -- --hostname 127.0.0.1 --port 3438",
    url: baseURL + "/watch",
    reuseExistingServer: false,
  },
});
