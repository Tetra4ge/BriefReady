import { randomBytes } from "node:crypto";
import { RealtimeTicketRecord } from "@briefready/contracts/v2";

export const DEFAULT_TICKET_TTL_SECONDS = 60;
const TICKET_KEY_PREFIX = "rt:ticket:";

export type TicketStore = {
  set(
    key: string,
    value: string,
    expiryMode: "EX",
    ttlSeconds: number,
  ): Promise<unknown>;
  getdel?(key: string): Promise<string | null>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<number>;
};

const ticketKey = (ticket: string) => `${TICKET_KEY_PREFIX}${ticket}`;

/**
 * Issues a random, single-use WebSocket authentication ticket stored in Redis.
 * The API calls this for an authenticated user and returns the ticket to the browser.
 */
export async function issueTicket(
  store: TicketStore,
  input: {
    userId: string;
    workspaceId?: string;
    ttlSeconds?: number;
    now?: () => Date;
  },
): Promise<{ ticket: string; expiresInSeconds: number }> {
  const ttlSeconds = input.ttlSeconds ?? DEFAULT_TICKET_TTL_SECONDS;
  const now = input.now ?? (() => new Date());
  const ticket = randomBytes(32).toString("base64url");

  const record: RealtimeTicketRecord = RealtimeTicketRecord.parse({
    userId: input.userId,
    ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
    issuedAt: now().toISOString(),
  });

  await store.set(ticketKey(ticket), JSON.stringify(record), "EX", ttlSeconds);
  return { ticket, expiresInSeconds: ttlSeconds };
}

/**
 * Atomically retrieves and deletes a ticket so it can only ever be used once.
 * Returns null if the ticket is missing, expired, reused, or malformed.
 */
export async function consumeTicket(
  store: TicketStore,
  ticket: string | null | undefined,
): Promise<RealtimeTicketRecord | null> {
  if (!ticket || ticket.length < 16 || ticket.length > 128) return null;

  const key = ticketKey(ticket);
  let raw: string | null;

  if (typeof store.getdel === "function") {
    raw = await store.getdel(key);
  } else {
    raw = await store.get(key);
    if (raw !== null) {
      const deleted = await store.del(key);
      if (deleted === 0) return null;
    }
  }

  if (!raw) return null;

  try {
    const parsed = RealtimeTicketRecord.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
