import { fileURLToPath } from "node:url";

/** The absolute path of a file under packages/testing/fixtures. */
export const fixturePath = (path: string) =>
  fileURLToPath(new URL(`../fixtures/${path}`, import.meta.url));
