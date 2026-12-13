import { describe, expect, it } from "vitest";
import { workersDatabaseUrl } from "../src/config";

describe("workersDatabaseUrl", () => {
  it("prefers the internal role when the shared backend file sets both", () => {
    expect(
      workersDatabaseUrl({
        DATABASE_URL: "api",
        INTERNAL_DATABASE_URL: "internal",
      }),
    ).toBe("internal");
  });

  it("falls back to DATABASE_URL, as in a cloud deployment with one URL", () => {
    expect(workersDatabaseUrl({ DATABASE_URL: "only" })).toBe("only");
  });

  it("is undefined when neither is set", () => {
    expect(workersDatabaseUrl({})).toBeUndefined();
  });
});
