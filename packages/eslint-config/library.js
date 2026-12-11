import tseslint from "typescript-eslint";
import { boundaries } from "./boundaries.js";

/** The config for a package or a Node app. Boundaries apply to source, not tests. */
export function library(name) {
  return [
    { ignores: ["dist/**", "generated/**"] },
    ...tseslint.configs.recommended,
    { files: ["src/**/*.ts"], rules: boundaries(name) },
  ];
}
