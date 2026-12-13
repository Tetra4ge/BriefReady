import type {
  CallServerMessage,
  CallTicketRecord,
  RadarTile,
} from "@briefready/contracts/v2";
import type { GuardSegment } from "@briefready/core/guard-v2";
import { createLlmGateway, type GatewayProvider } from "@briefready/llm";
import {
  computeLatencyStats,
  generateTurnPcmFrames,
  loadScriptedCalls,
} from "@briefready/testing/call-replay";
import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  createCallSession,
  type CallPersistence,
} from "../src/call/call-session";
import type {
  SttOpenSessionOptions,
  SttProviderAdapter,
} from "../src/call/stt-adapter";
import { createRealtimeGateway } from "../src/gateway";
import type { TicketStore } from "../src/tickets";

function makeInMemoryRedis() {
  const map = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  return {
    async set(k: string, v: string) {
      map.set(k, v);
      return "OK";
    },
    async getdel(k: string) {
      const v = map.get(k) ?? null;
      map.delete(k);
      return v;
    },
    async get(k: string) {
      return map.get(k) ?? null;
    },
    async del(k: string) {
      return map.delete(k) ? 1 : 0;
    },
    async incr() {
      return 1;
    },
    async zadd() {
      return 1;
    },
    async zrangebyscore() {
      return [];
    },
    async expire() {
      return 1;
    },
    async sadd(k: string, ...m: string[]) {
      const s = sets.get(k) ?? new Set<string>();
      m.forEach((x) => s.add(x));
      sets.set(k, s);
      return m.length;
    },
    async srem(k: string, ...m: string[]) {
      const s = sets.get(k);
      if (!s) return 0;
      m.forEach((x) => s.delete(x));
      return m.length;
    },
    async publish() {
      return 0;
    },
    async subscribe() {},
    async unsubscribe() {},
    on() {},
    off() {},
    async quit() {
      return "OK";
    },
  };
}

describe("live call WebSocket replay harness", () => {
  it("streams scripted two-channel PCM through the gateway, verifies radar states, and measures p50/p95 latency", async () => {
    const fixtures = loadScriptedCalls();
    const measuredLatencies: number[] = [];
    const redis = makeInMemoryRedis();

    for (const fixture of fixtures) {
      const persistedSegs: GuardSegment[] = [];
      const channelCallbacks = new Map<string, SttOpenSessionOptions>();

      const sttAdapter: SttProviderAdapter = {
        name: "replay-stt",
        model: "v1",
        async openSession(opts) {
          channelCallbacks.set(opts.channel, opts);
          return {
            sendAudio() {},
            async close() {},
          };
        },
      };

      const provider: GatewayProvider = {
        name: "openai/gpt-oss-20b",
        providerId: "replay",
        async generate() {
          const findings = fixture.proposedFindings
            .map((p) => {
              const turn = fixture.turns[p.turnIndex]!;
              const seg = persistedSegs.find((s) => s.text === turn.text);
              if (!seg) return null;
              return {
                slot: p.slot,
                label: p.label,
                summary: p.summary,
                reason: p.reason,
                quotes: [{ segmentId: seg.id, quote: p.quote }],
              };
            })
            .filter(Boolean);
          return JSON.stringify({ findings });
        },
      };

      const persistence: CallPersistence = {
        async loadProjectContext() {
          return {
            clientName: "Replay Client",
            activeSlots: fixture.activeSlots,
            existingItems: [],
            questions: [],
            isBriefSigned: false,
          };
        },
        async appendSegment(input) {
          const seg: GuardSegment = {
            id: `00000000-0000-4000-8000-${String(persistedSegs.length + 1).padStart(12, "0")}`,
            position: persistedSegs.length + 1,
            text: input.text,
            speaker: input.speaker,
            startedMs: input.startedMs,
            endedMs: input.endedMs,
            confidence: input.confidence,
          };
          persistedSegs.push(seg);
          return seg;
        },
        async persistTransitions({ transitions, existingItems }) {
          const bySlot = new Map(existingItems.map((i) => [i.slot, i]));
          for (const tr of transitions) {
            bySlot.set(tr.slot, {
              id: tr.existingItemId ?? tr.slot,
              slot: tr.slot,
              label: tr.newLabel,
              summary: tr.summary,
              reason: tr.reason,
              evidence: tr.addEvidence,
            });
          }
          return [...bySlot.values()];
        },
        async markQuestionAsked() {},
        async updateCallProvider() {},
        async recordLatencySample(_callId, ms) {
          measuredLatencies.push(ms);
        },
      };

      const gateway = createRealtimeGateway({
        ticketStore: redis as unknown as TicketStore,
        versionStore: redis as never,
        pubClient: redis as never,
        subClient: redis as never,
        checkMembership: async () => true,
        async onCallSocket(ws, ticket) {
          const session = createCallSession(ws, ticket, {
            gateway: createLlmGateway({ primary: provider }),
            persistence,
            primaryStt: sttAdapter,
            backupStt: null,
          });
          ws.on("message", (data) => session.handleMessage(data));
          ws.on("close", () => {
            void session.close();
          });
          await session.start();
        },
      });

      await gateway.listen(0, "127.0.0.1");
      const addr = gateway.server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;

      const ticket = `replay-ticket-${fixture.id}`;
      const ticketRecord: CallTicketRecord = {
        callId: "11111111-1111-4111-8111-111111111111",
        projectId: "22222222-2222-4222-8222-222222222222",
        workspaceId: "33333333-3333-4333-8333-333333333333",
        userId: "44444444-4444-4444-8444-444444444444",
        clientSourceId: "55555555-5555-4555-8555-555555555555",
        youSourceId: "66666666-6666-4666-8666-666666666666",
        issuedAt: new Date().toISOString(),
      };
      await redis.set(
        `rt:call-ticket:${ticket}`,
        JSON.stringify(ticketRecord),
      );

      let latestRadar: RadarTile[] = [];
      const ws = new WebSocket(`ws://127.0.0.1:${port}/call?ticket=${ticket}`);

      await new Promise<void>((resolve, reject) => {
        ws.once("error", reject);
        ws.on("message", (raw) => {
          const msg = JSON.parse(raw.toString("utf8")) as CallServerMessage;
          if (msg.type === "ready") resolve();
          if (msg.type === "radar") latestRadar = msg.tiles;
        });
      });

      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString("utf8")) as CallServerMessage;
        if (msg.type === "radar") latestRadar = msg.tiles;
      });

      // Stream PCM frames + emit final STT transcript per scripted turn
      let seq = 0;
      for (const turn of fixture.turns) {
        const frames = generateTurnPcmFrames(200);
        for (const frame of frames) {
          ws.send(
            JSON.stringify({
              type: "audio",
              channel: turn.channel,
              pcmBase64: frame.toString("base64"),
              seq: seq++,
              timestampMs: turn.startedMs,
            }),
          );
        }
        channelCallbacks.get(turn.channel)?.onTranscript({
          channel: turn.channel,
          text: turn.text,
          isFinal: true,
          startedMs: turn.startedMs,
          endedMs: turn.endedMs,
          confidence: turn.confidence,
        });
        await new Promise((r) => setTimeout(r, 25));
      }

      // Ensure at least 3 client turns or wait for final batch
      if (fixture.turns.filter((t) => t.channel === "client").length < 3) {
        // Trigger final flush turn so batched extractor runs on short calls
        channelCallbacks.get("client")?.onTranscript({
          channel: "client",
          text: "Thanks",
          isFinal: true,
          startedMs: 20000,
          endedMs: 20500,
          confidence: 0.95,
        });
        channelCallbacks.get("client")?.onTranscript({
          channel: "client",
          text: "Okay",
          isFinal: true,
          startedMs: 21000,
          endedMs: 21500,
          confidence: 0.95,
        });
        await new Promise((r) => setTimeout(r, 30));
      }

      for (const [slot, expectedState] of Object.entries(fixture.expectedRadar)) {
        const tile = latestRadar.find((t) => t.slot === slot);
        expect(tile?.state).toBe(expectedState);
      }

      ws.close();
      await gateway.close();
    }

    const stats = computeLatencyStats(measuredLatencies);
    expect(measuredLatencies.length).toBeGreaterThan(0);
    expect(stats.p50Ms).toBeLessThan(2000);
    expect(stats.p95Ms).toBeLessThan(5000);
  });
});
