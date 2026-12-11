import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Sign-in against the local platform: `npm run platform:up` first. */
const port = 3100;
const env = Object.fromEntries(
  readFileSync(".env.development.local", "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const at = l.indexOf("=");
      return [l.slice(0, at), l.slice(at + 1)];
    }),
);

export default defineConfig({
  testDir: "tests/e2e-auth",
  use: { baseURL: `http://localhost:${port}`, ...devices["Desktop Chrome"] },
  webServer: [
    {
      command: `npm run build && npm run start -- --port ${port}`,
      url: `http://localhost:${port}`,
      timeout: 240_000,
      env: { ...env, GROQ_API_KEY: "" },
    },
    {
      command: "npm run start --workspace=@briefready/api",
      url: "http://127.0.0.1:4000/health/live",
      reuseExistingServer: true,
    },
  ],
});
