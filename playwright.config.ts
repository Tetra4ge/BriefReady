import { defineConfig, devices } from "@playwright/test";

const port = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}`,
    permissions: ["clipboard-read", "clipboard-write"],
    ...devices["Desktop Chrome"],
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${port}`,
        url: `http://localhost:${port}`,
        timeout: 240_000,
        // no key: the real route answers with wording rules only
        env: { GEMINI_API_KEY: "" },
      },
});
