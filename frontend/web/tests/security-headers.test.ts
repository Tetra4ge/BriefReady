import { describe, expect, it } from "vitest";
import { securityHeaders } from "@/server/security-headers";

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
      "camera=(), microphone=(self), geolocation=()",
    );
  });
  it("lets the page call only the API, Supabase and the realtime gateway", () => {
    const csp = securityHeaders(false, {
      api: "https://api.example.com",
      supabase: "https://abc.supabase.co",
      realtime: "wss://rt.example.com",
    }).find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain(
      "connect-src 'self' https://api.example.com https://abc.supabase.co wss://rt.example.com",
    );
  });
  it("turns an http realtime address into a websocket address", () => {
    const csp = securityHeaders(false, {
      realtime: "http://localhost:4100",
    }).find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain("ws://localhost:4100");
  });
  it("allows eval only in development", () => {
    expect(get(false)["Content-Security-Policy"]).not.toContain("unsafe-eval");
    expect(get(true)["Content-Security-Policy"]).toContain("unsafe-eval");
  });
});
