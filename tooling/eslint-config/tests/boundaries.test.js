import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { boundaries } from "../boundaries.js";

const problems = (name, code) =>
  new Linter().verify(
    code,
    [{ files: ["**/*.js"], rules: boundaries(name) }],
    "src/x.js",
  );

describe("import boundaries", () => {
  it("rejects a package that imports an app", () => {
    expect(problems("contracts", 'import "@briefready/web";')).toHaveLength(1);
  });
  it("rejects reaching into an app by path", () => {
    for (const path of [
      "../../frontend/web/src/x",
      "../../../backend/api/src/app",
      "../../../backend/workers/src",
    ])
      expect(problems("db", `import "${path}";`), path).toHaveLength(1);
    expect(problems("db", 'import "../../shared/config/src";')).toHaveLength(0);
  });
  it("rejects core importing the framework or a forbidden package", () => {
    expect(problems("core", 'import "next/server";')).toHaveLength(1);
    expect(problems("core", 'import "@briefready/llm";')).toHaveLength(1);
  });
  it("allows what the table allows", () => {
    expect(
      problems("core", 'import "@briefready/config/guard-rules.json";'),
    ).toHaveLength(0);
    expect(problems("web", 'import "@briefready/core/text";')).toHaveLength(0);
  });
});
