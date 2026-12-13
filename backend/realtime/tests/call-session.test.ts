import type { SlotId } from "@briefready/contracts";
import type {
  CallServerMessage,
  CallTicketRecord,
} from "@briefready/contracts/v2";
import type { GuardSegment } from "@briefready/core/guard-v2";
import { createLlmGateway, type GatewayProvider } from "@briefready/llm";
import { describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  consumeCallTicket,
  createCallSession,
  type CallPersistence,
} from "../src/call/call-session";
import {
  SttBridge,
  type SttOpenSessionOptions,
  type SttProviderAdapter,
} from "../src/call/stt-adapter";
import type { TicketStore } from "../src/tickets";

function makeMemoryTicketStore(): TicketStore {
  const map = new Map<string, string>();
  return {
    async set(k, v) {
      map.set(k, v);
      return "OK";
    },
    async getdel(k) {
      const v = map.get(k) ?? null;
      map.delete(k);
      return v;
    },
    async get(k) {
      return map.get(k) ?? null;
    },
    async del(k) {
      return map.delete(k) ? 1 : 0;
    },
  };
}

function makeFakeWs() {
  const sent: CallServerMessage[] = [];
  const ws = {
    readyState: WebSocket.OPEN,
    send(payload: string) {
      sent.push(JSON.parse(payload) as CallServerMessage);
    },
  } as unknown as WebSocket;
  return { ws, sent };
}

describe("call session & STT bridge", () => {
  it("consumes call tickets at most once", async () => {
    const store = makeMemoryTicketStore();
    const ticket = "call-ticket-1234567890abcdef";
    const record: CallTicketRecord = {
      callId: "11111111-1111-4111-8111-111111111111",
      projectId: "22222222-2222-4222-8222-222222222222",
      workspaceId: "33333333-3333-4333-8333-333333333333",
      userId: "44444444-4444-4444-8444-444444444444",
      clientSourceId: "55555555-5555-4555-8555-555555555555",
      youSourceId: "66666666-6666-4666-8666-666666666666",
      issuedAt: new Date().toISOString(),
    };
    await store.set(
      `rt:call-ticket:${ticket}`,
      JSON.stringify(record),
      "EX",
      60,
    );

    const first = await consumeCallTicket(store, ticket);
    const second = await consumeCallTicket(store, ticket);
    expect(first?.callId).toBe(record.callId);
    expect(second).toBeNull();
  });

  it("fails over from primary STT to backup STT and then local_recording", async () => {
    const statuses: string[] = [];
    const primaryHandlers = new Map<string, SttOpenSessionOptions>();
    const backupHandlers = new Map<string, SttOpenSessionOptions>();

    const primary: SttProviderAdapter = {
      name: "deepgram",
      model: "nova-2",
      async openSession(opts) {
        primaryHandlers.set(opts.channel, opts);
        return {
          sendAudio() {},
          async close() {},
        };
      },
    };
    const backup: SttProviderAdapter = {
      name: "assemblyai",
      model: "universal",
      async openSession(opts) {
        backupHandlers.set(opts.channel, opts);
        return {
          sendAudio() {},
          async close() {},
        };
      },
    };

    const bridge = new SttBridge({
      primary,
      backup,
      onTranscript() {},
      onStatusChange(status) {
        statuses.push(`${status.mode}:${status.provider}`);
      },
    });

    await bridge.start();
    expect(bridge.currentProviderName).toBe("deepgram");

    // Primary drops
    primaryHandlers.get("client")?.onError(new Error("socket dropped"));
    await new Promise((r) => setTimeout(r, 10));
    expect(bridge.currentProviderName).toBe("assemblyai");
    expect(statuses).toContain("backup:assemblyai");

    // Backup drops too -> local recording
    backupHandlers.get("you")?.onError(new Error("backup dropped"));
    await new Promise((r) => setTimeout(r, 10));
    expect(bridge.currentProviderName).toBe("local_recording");
    expect(statuses).toContain("local_recording:local_recording");
  });

  it("applies back-pressure to interim captions while preserving final transcripts", async () => {
    const received: string[] = [];
    let optsRef: SttOpenSessionOptions | null = null;

    const primary: SttProviderAdapter = {
      name: "mock",
      model: "v1",
      async openSession(opts) {
        if (opts.channel === "client") optsRef = opts;
        return { sendAudio() {}, async close() {} };
      },
    };

    const bridge = new SttBridge({
      primary,
      backup: null,
      maxInterimPerSecond: 2,
      onTranscript(ev) {
        received.push(`${ev.isFinal ? "F" : "I"}:${ev.text}`);
      },
      onStatusChange() {},
    });
    await bridge.start();

    for (let i = 0; i < 5; i++) {
      optsRef!.onTranscript({
        channel: "client",
        text: `interim-${i}`,
        isFinal: false,
        startedMs: i * 100,
        endedMs: i * 100 + 50,
        confidence: 0.8,
      });
    }
    optsRef!.onTranscript({
      channel: "client",
      text: "final-1",
      isFinal: true,
      startedMs: 500,
      endedMs: 900,
      confidence: 0.95,
    });

    expect(received).toEqual(["I:interim-0", "I:interim-1", "F:final-1"]);
  });

  it("streams segments through LiveCoachGraph and emits radar + coach + question_asked", async () => {
    const { ws, sent } = makeFakeWs();
    const sessionHandlers = new Map<string, SttOpenSessionOptions>();
    const persistedSegs: GuardSegment[] = [];
    const askedIds: string[] = [];
    const latencySamples: number[] = [];

    const primaryStt: SttProviderAdapter = {
      name: "mock-stt",
      model: "v1",
      async openSession(opts) {
        sessionHandlers.set(opts.channel, opts);
        return { sendAudio() {}, async close() {} };
      },
    };

    const provider: GatewayProvider = {
      name: "openai/gpt-oss-20b",
      providerId: "test",
      async generate(prompt) {
        if (prompt.system.includes("Rephrase")) {
          return JSON.stringify({
            spokenPrompt: "Who approves the final design?",
          });
        }
        const clientSeg = persistedSegs.find((s) => s.speaker === "client");
        return JSON.stringify({
          findings: clientSeg
            ? [
                {
                  slot: "deadline",
                  label: "confirmed",
                  summary: "20 December",
                  reason: "Client stated launch date",
                  quotes: [{ segmentId: clientSeg.id, quote: "20 December" }],
                },
              ]
            : [],
        });
      },
    };

    const persistence: CallPersistence = {
      async loadProjectContext() {
        return {
          clientName: "Acme",
          activeSlots: ["deadline", "approver"] as SlotId[],
          existingItems: [],
          questions: [
            {
              id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              slot: "approver",
              text: "Who will approve the final design?",
              why: "Missing approver",
              tier: "ask_first",
              status: "draft",
              position: 0,
              score: 90,
            },
          ],
          isBriefSigned: false,
        };
      },
      async appendSegment(input) {
        const seg: GuardSegment = {
          id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(persistedSegs.length + 1).padStart(12, "0")}`,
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
      async persistTransitions({ existingItems }) {
        return existingItems;
      },
      async markQuestionAsked({ questionId }) {
        askedIds.push(questionId);
      },
      async updateCallProvider() {},
      async recordLatencySample(_callId, ms) {
        latencySamples.push(ms);
      },
    };

    const session = createCallSession(
      ws,
      {
        callId: "11111111-1111-4111-8111-111111111111",
        projectId: "22222222-2222-4222-8222-222222222222",
        workspaceId: "33333333-3333-4333-8333-333333333333",
        userId: "44444444-4444-4444-8444-444444444444",
        clientSourceId: "55555555-5555-4555-8555-555555555555",
        youSourceId: "66666666-6666-4666-8666-666666666666",
        issuedAt: new Date().toISOString(),
      },
      {
        gateway: createLlmGateway({ primary: provider }),
        persistence,
        primaryStt,
        backupStt: null,
      },
    );

    await session.start();
    expect(sent.some((m) => m.type === "ready")).toBe(true);
    expect(sent.some((m) => m.type === "coach")).toBe(true);

    // Freelancer asks the suggested question -> marks asked_on_call
    await session.processFinalTranscript({
      channel: "you",
      text: "Who will approve the final design?",
      isFinal: true,
      startedMs: 1000,
      endedMs: 3000,
      confidence: 0.95,
    });
    expect(askedIds).toContain("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(sent.some((m) => m.type === "question_asked")).toBe(true);

    await session.close();
  });
});
