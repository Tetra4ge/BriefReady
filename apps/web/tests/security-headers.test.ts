import { describe, expect, it } from "vitest";
import { securityHeaders } from "@/lib/server/security-headers";

const get = (dev: boolean) =>
  Object.fromEntries(securityHeaders(dev).map((h) => [h.key, h.value]));

describe("security headers", () => {
  it("denies framing, sniffing, loose referrers and device access", () => {
    const h = get(false);
    expect(h["Content-Security-Policy"]).toContain("default-src 'self'");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(h["Content-Security-Policy"]).toContain("font-src 'self'");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });
  it("allows eval only in development", () => {
    expect(get(false)["Content-Security-Policy"]).not.toContain("unsafe-eval");
    expect(get(true)["Content-Security-Policy"]).toContain("unsafe-eval");
  });
});
