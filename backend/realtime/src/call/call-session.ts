import {
  createInitialLiveCoachState,
  runLiveCoachStep,
  type LiveCallQuestion,
  type LiveCoachState,
} from "@briefready/agents";
import type { SlotId } from "@briefready/contracts";
import {
  CallClientMessage,
  CallTicketRecord,
  type CallChannel,
  type CallServerMessage,
  type Speaker,
} from "@briefready/contracts/v2";
import type {
  ExistingProjectItem,
  GuardSegment,
  ReconciledItemTransition,
} from "@briefready/core/guard-v2";
import type { createLlmGateway } from "@briefready/llm";
import { WebSocket } from "ws";
import type { TicketStore } from "../tickets";
import {
  SttBridge,
  type SttProviderAdapter,
  type SttTranscriptEvent,
} from "./stt-adapter";

const CALL_TICKET_PREFIX = "rt:call-ticket:";
const CALL_LATENCY_PREFIX = "rt:call-latency:";

export type LatencyStore = {
  rpush?(key: string, ...values: string[]): Promise<number>;
  expire?(key: string, seconds: number): Promise<number>;
};

export async function consumeCallTicket(
  store: TicketStore,
  ticket: string | null | undefined,
): Promise<CallTicketRecord | null> {
  if (!ticket || ticket.length < 16 || ticket.length > 128) return null;
  const key = `${CALL_TICKET_PREFIX}${ticket}`;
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
    const parsed = CallTicketRecord.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export type CallPersistence = {
  loadProjectContext(projectId: string): Promise<{
    clientName: string | null;
    activeSlots: SlotId[];
    existingItems: ExistingProjectItem[];
    questions: LiveCallQuestion[];
    isBriefSigned: boolean;
  }>;
  appendSegment(input: {
    workspaceId: string;
    projectId: string;
    callId: string;
    sourceId: string;
    text: string;
    speaker: Speaker;
    startedMs: number | null;
    endedMs: number | null;
    confidence: number | null;
  }): Promise<GuardSegment>;
  persistTransitions(input: {
    workspaceId: string;
    projectId: string;
    transitions: ReconciledItemTransition[];
    existingItems: ExistingProjectItem[];
  }): Promise<ExistingProjectItem[]>;
  markQuestionAsked(input: {
    workspaceId: string;
    projectId: string;
    questionId: string;
  }): Promise<void>;
  updateCallProvider(
    callId: string,
    provider: string,
    model: string | null,
  ): Promise<void>;
  recordLatencySample(callId: string, latencyMs: number): Promise<void>;
};

export type CallSessionDeps = {
  gateway: ReturnType<typeof createLlmGateway>;
  persistence: CallPersistence;
  primaryStt: SttProviderAdapter | null;
  backupStt: SttProviderAdapter | null;
  now?: () => number;
};

function sendCallMessage(ws: WebSocket, msg: CallServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

export function createCallSession(
  ws: WebSocket,
  ticket: CallTicketRecord,
  deps: CallSessionDeps,
) {
  const now = deps.now ?? (() => Date.now());
  const muted: Record<CallChannel, boolean> = { you: false, client: false };
  const speakerUnknownByChannel: Record<CallChannel, boolean> = {
    you: false,
    client: false,
  };
  const lastAudioReceivedAt: Record<CallChannel, number> = {
    you: now(),
    client: now(),
  };

  let coachState: LiveCoachState = createInitialLiveCoachState(now());
  const allSegments: GuardSegment[] = [];
  let ctxCache: Awaited<
    ReturnType<CallPersistence["loadProjectContext"]>
  > | null = null;
  let chain: Promise<void> = Promise.resolve();
  let pendingFinalCount = 0;

  const bridge = new SttBridge({
    primary: deps.primaryStt,
    backup: deps.backupStt,
    onTranscript(ev) {
      if (!ev.isFinal) {
        const speaker: Speaker = speakerUnknownByChannel[ev.channel]
          ? "unknown"
          : ev.channel;
        sendCallMessage(ws, {
          type: "caption",
          channel: ev.channel,
          speaker,
          text: ev.text,
          isFinal: false,
          startedMs: ev.startedMs,
          endedMs: ev.endedMs,
          confidence: ev.confidence,
        });
        return;
      }

      pendingFinalCount++;
      if (pendingFinalCount > 2) {
        sendCallMessage(ws, { type: "catching_up", active: true });
      }
      chain = chain
        .then(() => processFinalTranscript(ev))
        .catch(() => {})
        .finally(() => {
          pendingFinalCount = Math.max(0, pendingFinalCount - 1);
          if (pendingFinalCount === 0) {
            sendCallMessage(ws, { type: "catching_up", active: false });
          }
        });
    },
    onStatusChange(status) {
      sendCallMessage(ws, {
        type: "provider_status",
        provider: status.provider,
        fallbackActive: status.fallbackActive,
        mode: status.mode,
        banner: status.banner,
      });
      void deps.persistence
        .updateCallProvider(ticket.callId, status.provider, null)
        .catch(() => {});
    },
  });

  async function ensureContext() {
    if (!ctxCache) {
      ctxCache = await deps.persistence.loadProjectContext(ticket.projectId);
    }
    return ctxCache;
  }

  async function processFinalTranscript(
    ev: SttTranscriptEvent,
  ): Promise<void> {
    const ctx = await ensureContext();
    const speaker: Speaker = speakerUnknownByChannel[ev.channel]
      ? "unknown"
      : ev.channel;
    const sourceId =
      ev.channel === "client" ? ticket.clientSourceId : ticket.youSourceId;

    const saved = await deps.persistence.appendSegment({
      workspaceId: ticket.workspaceId,
      projectId: ticket.projectId,
      callId: ticket.callId,
      sourceId,
      text: ev.text,
      speaker,
      startedMs: ev.startedMs,
      endedMs: ev.endedMs,
      confidence: ev.confidence,
    });
    allSegments.push(saved);

    sendCallMessage(ws, {
      type: "caption",
      channel: ev.channel,
      speaker,
      text: saved.text,
      isFinal: true,
      segmentId: saved.id,
      startedMs: saved.startedMs ?? null,
      endedMs: saved.endedMs ?? null,
      confidence: saved.confidence ?? null,
    });

    const coachOut = await runLiveCoachStep(
      {
        callId: ticket.callId,
        projectId: ticket.projectId,
        clientName: ctx.clientName,
        allSegments,
        latestSegment: saved,
        existingItems: ctx.existingItems,
        activeSlots: ctx.activeSlots,
        questions: ctx.questions,
        isBriefSigned: ctx.isBriefSigned,
        state: coachState,
        nowMs: now(),
      },
      deps.gateway,
    );
    coachState = coachOut.nextState;

    if (coachOut.transitions.length > 0) {
      ctx.existingItems = await deps.persistence.persistTransitions({
        workspaceId: ticket.workspaceId,
        projectId: ticket.projectId,
        transitions: coachOut.transitions,
        existingItems: ctx.existingItems,
      });
    }

    if (coachOut.askedQuestionId) {
      const askedId = coachOut.askedQuestionId;
      ctx.questions = ctx.questions.map((q) =>
        q.id === askedId ? { ...q, status: "asked_on_call" } : q,
      );
      await deps.persistence.markQuestionAsked({
        workspaceId: ticket.workspaceId,
        projectId: ticket.projectId,
        questionId: askedId,
      });
      sendCallMessage(ws, { type: "question_asked", questionId: askedId });
    }

    const latencyMs = Math.max(0, now() - lastAudioReceivedAt[ev.channel]);
    if (coachOut.extracted || coachOut.transitions.length > 0) {
      await deps.persistence
        .recordLatencySample(ticket.callId, latencyMs)
        .catch(() => {});
    }

    sendCallMessage(ws, {
      type: "radar",
      tiles: coachOut.radarTiles,
      catchingUp: coachOut.catchingUp,
      latencyMs,
    });
    sendCallMessage(ws, {
      type: "coach",
      suggestion: coachOut.suggestion,
    });
  }

  async function start(): Promise<void> {
    await bridge.start();
    const ctx = await ensureContext();
    sendCallMessage(ws, {
      type: "ready",
      callId: ticket.callId,
      provider: bridge.currentProviderName,
    });
    const initialStep = await runLiveCoachStep(
      {
        callId: ticket.callId,
        projectId: ticket.projectId,
        clientName: ctx.clientName,
        allSegments: [],
        latestSegment: {
          id: "init",
          position: 0,
          text: "",
          speaker: "you",
          startedMs: 0,
          endedMs: 0,
          confidence: 1,
        },
        existingItems: ctx.existingItems,
        activeSlots: ctx.activeSlots,
        questions: ctx.questions,
        isBriefSigned: ctx.isBriefSigned,
        state: coachState,
        nowMs: now(),
      },
      deps.gateway,
    );
    coachState = initialStep.nextState;
    sendCallMessage(ws, {
      type: "radar",
      tiles: initialStep.radarTiles,
      catchingUp: false,
      latencyMs: null,
    });
    sendCallMessage(ws, {
      type: "coach",
      suggestion: initialStep.suggestion,
    });
  }

  function handleMessage(raw: Buffer | ArrayBuffer | Buffer[]): void {
    let parsedJson: unknown;
    try {
      const text = Buffer.isBuffer(raw)
        ? raw.toString("utf8")
        : Array.isArray(raw)
          ? Buffer.concat(raw).toString("utf8")
          : Buffer.from(raw).toString("utf8");
      parsedJson = JSON.parse(text);
    } catch {
      sendCallMessage(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Message must be valid JSON.",
      });
      return;
    }

    const parsed = CallClientMessage.safeParse(parsedJson);
    if (!parsed.success) {
      sendCallMessage(ws, {
        type: "error",
        code: "INVALID_MESSAGE",
        message: "Unsupported or invalid call message.",
      });
      return;
    }

    const msg = parsed.data;
    switch (msg.type) {
      case "ping": {
        sendCallMessage(ws, { type: "pong" });
        return;
      }
      case "mute": {
        muted[msg.channel] = msg.muted;
        return;
      }
      case "audio": {
        if (muted[msg.channel]) return;
        if (msg.speakerUnknown !== undefined) {
          speakerUnknownByChannel[msg.channel] = msg.speakerUnknown;
        }
        lastAudioReceivedAt[msg.channel] = now();
        const pcm = Buffer.from(msg.pcmBase64, "base64");
        bridge.sendAudio(msg.channel, pcm, msg.timestampMs);
        return;
      }
      case "end": {
        void close();
        return;
      }
    }
  }

  async function close(): Promise<void> {
    await bridge.close();
    await chain;
  }

  return {
    start,
    handleMessage,
    close,
    bridge,
    processFinalTranscript,
  };
}

export const callLatencyKey = (callId: string) =>
  `${CALL_LATENCY_PREFIX}${callId}`;
