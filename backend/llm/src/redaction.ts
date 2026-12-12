const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE_RE =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4,5}/g;

export type RedactionSession = {
  redact: (text: string) => string;
  restoreText: (text: string) => string;
  restoreValue: <T>(value: T) => T;
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replaces emails, phone numbers, and an optional client display name with
 * consistent placeholders within one call, and restores them in outputs/quotes.
 */
export function createRedactionSession(
  clientName?: string | null,
): RedactionSession {
  const forward = new Map<string, string>();
  const reverse = new Map<string, string>();
  let emailCount = 0;
  let phoneCount = 0;

  const tokenFor = (raw: string, prefix: "EMAIL" | "PHONE"): string => {
    const existing = forward.get(raw);
    if (existing) return existing;
    const idx = prefix === "EMAIL" ? ++emailCount : ++phoneCount;
    const token = `[${prefix}_${idx}]`;
    forward.set(raw, token);
    reverse.set(token, raw);
    return token;
  };

  if (clientName && clientName.trim().length >= 2) {
    const clean = clientName.trim();
    forward.set(clean, "[CLIENT_NAME]");
    reverse.set("[CLIENT_NAME]", clean);
  }

  const clientRe =
    clientName && clientName.trim().length >= 2
      ? new RegExp(escapeRegExp(clientName.trim()), "gi")
      : null;

  const redact = (text: string): string => {
    let out = text.replace(EMAIL_RE, (m) => tokenFor(m, "EMAIL"));
    out = out.replace(PHONE_RE, (m) => {
      const digits = m.replace(/\D/g, "");
      return digits.length >= 7 ? tokenFor(m, "PHONE") : m;
    });
    if (clientRe) {
      out = out.replace(clientRe, (m) => {
        if (!reverse.has("[CLIENT_NAME]")) reverse.set("[CLIENT_NAME]", m);
        return "[CLIENT_NAME]";
      });
    }
    return out;
  };

  const restoreText = (text: string): string => {
    let out = text;
    for (const [token, raw] of reverse.entries()) {
      out = out.split(token).join(raw);
    }
    return out;
  };

  const restoreValue = <T>(value: T): T => {
    if (typeof value === "string") return restoreText(value) as T;
    if (Array.isArray(value)) return value.map(restoreValue) as T;
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, restoreValue(v)]),
      ) as T;
    }
    return value;
  };

  return { redact, restoreText, restoreValue };
}
