type Origins = { api?: string; supabase?: string; realtime?: string };

/** The origin of a URL, as a websocket origin when asked; nothing for an empty or invalid value. */
function origin(value?: string, socket = false): string[] {
  if (!value) return [];
  try {
    const url = new URL(value);
    const protocol = socket
      ? ({ "https:": "wss:", "http:": "ws:" }[url.protocol] ?? url.protocol)
      : url.protocol;
    return [`${protocol}//${url.host}`];
  } catch {
    return [];
  }
}

/** Browser calls go to the API, Supabase and the realtime gateway, and nowhere else. */
export function securityHeaders(isDev: boolean, origins: Origins = {}) {
  const connect = [
    "'self'",
    ...origin(origins.api),
    ...origin(origins.supabase),
    ...origin(origins.realtime, true),
  ].join(" ");
  const csp = [
    "default-src 'self'",
    `connect-src ${connect}`,
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(self), geolocation=()",
    },
  ];
}
