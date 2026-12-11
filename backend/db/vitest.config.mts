import { defineConfig } from "vitest/config";

// Unit tests run anywhere. *.db.test.ts need the local platform: `npm run test:db`.
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], exclude: ["tests/**/*.db.test.ts"] },
});
