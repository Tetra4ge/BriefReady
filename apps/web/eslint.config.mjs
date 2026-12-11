import { boundaries } from "@briefready/eslint-config/boundaries";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Text from the client and the model is only ever rendered as text.
  {
    files: ["src/**"],
    rules: { "react/no-danger": "error", ...boundaries("web") },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
