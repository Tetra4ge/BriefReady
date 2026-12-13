import type { CallChannel } from "@briefready/contracts/v2";
import { WebSocket } from "ws";

export type SttTranscriptEvent = {
  channel: CallChannel;
  text: string;
  isFinal: boolean;
  startedMs: number | null;
  endedMs: number | null;
  confidence: number | null;
};

export type SttSession = {
  sendAudio(pcm: Buffer, timestampMs: number): void;
  close(): Promise<void>;
};

export type SttOpenSessionOptions = {
  channel: CallChannel;
  onTranscript: (event: SttTranscriptEvent) => void;
  onError: (err: Error) => void;
  onClose: () => void;
};

export type SttProviderAdapter = {
  readonly name: string;
  readonly model: string;
  openSession(options: SttOpenSessionOptions): Promise<SttSession>;
};

export type SttProviderStatusEvent = {
  provider: string;
  fallbackActive: boolean;
  mode: "primary" | "backup" | "local_recording";
  banner: string | null;
};

/**
 * Primary streaming STT adapter using Deepgram WebSocket API (16 kHz linear16 mono PCM).
 */
export function createDeepgramAdapter(apiKey: string): SttProviderAdapter {
  return {
    name: "deepgram",
    model: "nova-2",
    async openSession(options) {
      const url =
        "wss://api.deepgram.com/v1/listen?encoding=linear16&sample_rate=16000&channels=1&interim_results=true&model=nova-2&punctuate=true";
      const ws = new WebSocket(url, {
        headers: { Authorization: `Token ${apiKey}` },
      });

      let opened = false;
      const pending: Buffer[] = [];

      await new Promise<void>((resolve, reject) => {
        ws.once("open", () => {
          opened = true;
          for (const chunk of pending) {
            ws.send(chunk);
          }
          pending.length = 0;
          resolve();
        });
        ws.once("error", (err) => {
          if (!opened) reject(err);
        });
      });

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString("utf8")) as {
            is_final?: boolean;
            start?: number;
            duration?: number;
            channel?: {
              alternatives?: { transcript?: string; confidence?: number }[];
            };
          };
          const alt = msg.channel?.alternatives?.[0];
          const text = alt?.transcript?.trim() ?? "";
          if (!text) return;
          const startedMs =
            typeof msg.start === "number" ? Math.round(msg.start * 1000) : null;
          const endedMs =
            startedMs !== null && typeof msg.duration === "number"
              ? startedMs + Math.round(msg.duration * 1000)
              : null;
          options.onTranscript({
            channel: options.channel,
            text,
            isFinal: Boolean(msg.is_final),
            startedMs,
            endedMs,
            confidence:
              typeof alt?.confidence === "number" ? alt.confidence : null,
          });
        } catch {
          // ignore malformed keepalive frames
        }
      });

      ws.on("error", (err) => {
        options.onError(err instanceof Error ? err : new Error(String(err)));
      });
      ws.on("close", () => {
        options.onClose();
      });

      return {
        sendAudio(pcm) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(pcm);
          } else if (!opened) {
            pending.push(pcm);
          }
        },
        async close() {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "CloseStream" }));
            ws.close();
          }
        },
      };
    },
  };
}

/**
 * Backup streaming STT adapter using AssemblyAI Real-Time WebSocket API.
 */
export function createAssemblyAiAdapter(apiKey: string): SttProviderAdapter {
  return {
    name: "assemblyai",
    model: "universal-streaming",
    async openSession(options) {
      const url = "wss://api.assemblyai.com/v2/realtime/ws?sample_rate=16000";
      const ws = new WebSocket(url, {
        headers: { Authorization: apiKey },
      });

      let opened = false;
      await new Promise<void>((resolve, reject) => {
        ws.once("open", () => {
          opened = true;
          resolve();
        });
        ws.once("error", (err) => {
          if (!opened) reject(err);
        });
      });

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString("utf8")) as {
            message_type?: string;
            text?: string;
            audio_start?: number;
            audio_end?: number;
            confidence?: number;
          };
          const text = msg.text?.trim() ?? "";
          if (!text) return;
          if (
            msg.message_type !== "PartialTranscript" &&
            msg.message_type !== "FinalTranscript"
          ) {
            return;
          }
          options.onTranscript({
            channel: options.channel,
            text,
            isFinal: msg.message_type === "FinalTranscript",
            startedMs:
              typeof msg.audio_start === "number" ? msg.audio_start : null,
            endedMs: typeof msg.audio_end === "number" ? msg.audio_end : null,
            confidence:
              typeof msg.confidence === "number" ? msg.confidence : null,
          });
        } catch {
          // ignore malformed frames
        }
      });

      ws.on("error", (err) => {
        options.onError(err instanceof Error ? err : new Error(String(err)));
      });
      ws.on("close", () => {
        options.onClose();
      });

      return {
        sendAudio(pcm) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ audio_data: pcm.toString("base64") }));
          }
        },
        async close() {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ terminate_session: true }));
            ws.close();
          }
        },
      };
    },
  };
}

/**
 * Dual-channel STT bridge with primary -> backup failover, local-recording fallback,
 * and interim caption back-pressure (never drops final audio frames).
 */
export class SttBridge {
  private sessions = new Map<CallChannel, SttSession>();
  private activeAdapter: SttProviderAdapter | null;
  private usingBackup = false;
  private closed = false;
  private interimWindowCount = 0;
  private interimWindowStartMs = Date.now();
  private readonly maxInterimPerSecond: number;

  constructor(
    private readonly options: {
      primary: SttProviderAdapter | null;
      backup: SttProviderAdapter | null;
      maxInterimPerSecond?: number;
      onTranscript: (event: SttTranscriptEvent) => void;
      onStatusChange: (status: SttProviderStatusEvent) => void;
    },
  ) {
    this.activeAdapter = options.primary ?? options.backup;
    this.usingBackup = !options.primary && Boolean(options.backup);
    this.maxInterimPerSecond = options.maxInterimPerSecond ?? 20;
  }

  get currentProviderName(): string {
    return this.activeAdapter?.name ?? "local_recording";
  }

  async start(): Promise<void> {
    if (!this.activeAdapter) {
      this.options.onStatusChange({
        provider: "local_recording",
        fallbackActive: true,
        mode: "local_recording",
        banner:
          "Live transcription unavailable; recording locally for post-call transcription.",
      });
      return;
    }

    await Promise.all([this.openChannel("you"), this.openChannel("client")]);
  }

  private async openChannel(channel: CallChannel): Promise<void> {
    if (this.closed || !this.activeAdapter) return;
    try {
      const session = await this.activeAdapter.openSession({
        channel,
        onTranscript: (ev) => this.handleTranscript(ev),
        onError: () => {
          void this.failover();
        },
        onClose: () => {
          if (!this.closed) {
            void this.failover();
          }
        },
      });
      this.sessions.set(channel, session);
    } catch {
      await this.failover();
    }
  }

  private handleTranscript(event: SttTranscriptEvent): void {
    if (!event.isFinal) {
      const now = Date.now();
      if (now - this.interimWindowStartMs >= 1000) {
        this.interimWindowStartMs = now;
        this.interimWindowCount = 0;
      }
      // Back-pressure: drop excess interim captions, never final transcripts
      if (this.interimWindowCount >= this.maxInterimPerSecond) {
        return;
      }
      this.interimWindowCount++;
    }
    this.options.onTranscript(event);
  }

  private failoverPromise: Promise<void> | null = null;

  async failover(): Promise<void> {
    if (this.closed) return;
    if (this.failoverPromise) return this.failoverPromise;

    this.failoverPromise = (async () => {
      for (const s of this.sessions.values()) {
        await s.close().catch(() => {});
      }
      this.sessions.clear();

      if (!this.usingBackup && this.options.backup) {
        this.usingBackup = true;
        this.activeAdapter = this.options.backup;
        this.options.onStatusChange({
          provider: this.activeAdapter.name,
          fallbackActive: true,
          mode: "backup",
          banner: `Primary STT dropped; switched to backup (${this.activeAdapter.name}).`,
        });
        await Promise.all([
          this.openChannel("you"),
          this.openChannel("client"),
        ]);
        return;
      }

      this.activeAdapter = null;
      this.options.onStatusChange({
        provider: "local_recording",
        fallbackActive: true,
        mode: "local_recording",
        banner:
          "Live STT unavailable; recording locally for post-call batch transcription.",
      });
    })();

    try {
      await this.failoverPromise;
    } finally {
      this.failoverPromise = null;
    }
  }

  sendAudio(channel: CallChannel, pcm: Buffer, timestampMs: number): void {
    if (this.closed) return;
    const session = this.sessions.get(channel);
    session?.sendAudio(pcm, timestampMs);
  }

  async close(): Promise<void> {
    this.closed = true;
    await Promise.all(
      [...this.sessions.values()].map((s) => s.close().catch(() => {})),
    );
    this.sessions.clear();
  }
}
