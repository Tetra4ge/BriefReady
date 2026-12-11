import type { MemberRole } from "@briefready/contracts/v2";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export type AuthUser = { userId: string; email: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Verifies Supabase Auth access tokens against the project's public signing keys.
 * The key set is cached and refetched when a token names an unknown key.
 */
export function createVerifier(supabaseUrl: string, keys?: JWTVerifyGetKey) {
  const issuer = `${supabaseUrl.replace(/\/$/, "")}/auth/v1`;
  const keySet =
    keys ?? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  return async (token: string): Promise<AuthUser> => {
    const { payload } = await jwtVerify(token, keySet, {
      issuer,
      audience: "authenticated",
      // asymmetric only: a shared secret could be used to forge tokens
      algorithms: ["ES256", "RS256"],
      requiredClaims: ["exp", "sub"],
    });
    if (payload["role"] !== "authenticated" || !UUID.test(payload.sub!))
      throw new Error("not a user token");
    const email = payload["email"];
    return {
      userId: payload.sub!,
      email: typeof email === "string" && email ? email : null,
    };
  };
}

const RANK: Record<MemberRole, number> = { viewer: 1, editor: 2, owner: 3 };

export const atLeast = (role: MemberRole, needed: MemberRole) =>
  RANK[role] >= RANK[needed];
