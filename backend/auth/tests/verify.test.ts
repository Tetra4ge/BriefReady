import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { atLeast, createVerifier } from "../src";

const url = "http://auth.test";
const user = "7b0c1f6e-1111-4222-8333-444455556666";
let verify: ReturnType<typeof createVerifier>;
let sign: (
  claims?: Record<string, unknown>,
  over?: Partial<{ iss: string; aud: string; exp: string; sub: string }>,
) => Promise<string>;

beforeAll(async () => {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256" };
  verify = createVerifier(url, createLocalJWKSet({ keys: [jwk] }));
  sign = (claims = {}, over = {}) =>
    new SignJWT({ role: "authenticated", email: "a@b.test", ...claims })
      .setProtectedHeader({ alg: "ES256", kid: "k1" })
      .setIssuer(over.iss ?? `${url}/auth/v1`)
      .setAudience(over.aud ?? "authenticated")
      .setSubject(over.sub ?? user)
      .setExpirationTime(over.exp ?? "5m")
      .sign(privateKey);
});

describe("access token verification", () => {
  it("returns the user of a good token", async () => {
    await expect(verify(await sign())).resolves.toEqual({
      userId: user,
      email: "a@b.test",
    });
  });

  it.each([
    ["expired", {}, { exp: "-1m" }],
    ["another issuer", {}, { iss: "http://evil.test/auth/v1" }],
    ["another audience", {}, { aud: "anon" }],
    ["an anonymous key", { role: "anon" }, {}],
    ["a subject that is not a user id", {}, { sub: "root" }],
  ])("rejects %s", async (_name, claims, over) => {
    await expect(verify(await sign(claims, over))).rejects.toThrow();
  });

  it("rejects a token signed by someone else", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const forged = await new SignJWT({ role: "authenticated" })
      .setProtectedHeader({ alg: "ES256", kid: "k1" })
      .setIssuer(`${url}/auth/v1`)
      .setAudience("authenticated")
      .setSubject(user)
      .setExpirationTime("5m")
      .sign(privateKey);
    await expect(verify(forged)).rejects.toThrow();
    await expect(verify("not-a-token")).rejects.toThrow();
  });
});

describe("roles", () => {
  it("are ordered viewer, editor, owner", () => {
    expect(atLeast("owner", "editor")).toBe(true);
    expect(atLeast("editor", "editor")).toBe(true);
    expect(atLeast("viewer", "editor")).toBe(false);
    expect(atLeast("editor", "owner")).toBe(false);
  });
});
