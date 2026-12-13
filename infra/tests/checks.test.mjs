import { describe, expect, it } from "vitest";
import { findSecrets, undocumented, usedVariables } from "../lib/checks.mjs";

describe("usedVariables", () => {
  it("finds the ways the code reads the environment", () => {
    const text = `process.env.PORT; process.env["HOST"]; env["REDIS_URL"]; need("KAFKA_BROKERS")`;
    expect([...usedVariables(text)].sort()).toEqual([
      "HOST",
      "KAFKA_BROKERS",
      "PORT",
      "REDIS_URL",
    ]);
  });
});

describe("undocumented", () => {
  it("lists variables missing from the examples, ignoring NODE_ENV", () => {
    expect(
      undocumented(new Set(["A", "B", "NODE_ENV"]), new Set(["A"])),
    ).toEqual(["B"]);
  });
});

describe("findSecrets", () => {
  it("catches a real-looking key", () => {
    expect(findSecrets(`GROQ_API_KEY=gsk_${"a1B2".repeat(8)}`)).toEqual([
      "Groq API key",
    ]);
    expect(findSecrets(`-----BEGIN ${"PRIVATE"} KEY-----`)).toEqual([
      "private key block",
    ]);
  });
  it("lets placeholders and ordinary text through", () => {
    expect(findSecrets("sb_secret_test_value_1234567890")).toEqual([]);
    expect(findSecrets("GROQ_API_KEY=")).toEqual([]);
  });
});
