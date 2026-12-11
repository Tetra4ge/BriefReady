import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { document } from "../scripts/document";

it("the committed OpenAPI file is current (npm run openapi)", async () => {
  const committed = readFileSync(
    new URL("../openapi.json", import.meta.url),
    "utf8",
  );
  expect(JSON.parse(committed)).toEqual(JSON.parse(await document()));
});
