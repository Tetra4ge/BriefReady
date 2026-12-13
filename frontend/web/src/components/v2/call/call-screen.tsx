"use client";

import type {
  CallChannel,
  CallServerMessage,
  CoachSuggestion,
  RadarTile,
} from "@briefready/contracts/v2";
import { slotById } from "@briefready/core/checklists";
import type { SlotId } from "@briefready/contracts";
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  MicOff,
  MonitorSpeaker,
  PhoneOff,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { buttonClass, cx } from "@/components/ui/ui";

type CaptionEntry = {
  id: string;
  channel: CallChannel;
  speaker: "you" | "client" | "unknown";
  text: string;
  isFinal: boolean;
  startedMs: number | null;
};

const MAX_RECONNECT_BUFFER_FRAMES = 100; // 10 seconds at 100 ms/frame
const STT_ESTIMATED_USD_PER_MIN = 0.0043;

function formatMs(ms: number | null): string {
  if (ms === null || ms < 0) return "00:00";
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

export function CallScreen({
  callId,
  callTicket,
  wsBaseUrl,
  projectTitle,
  onEndCall,
  onUploadFallbackAudio,
}: {
  callId: string;
  callTicket: string;
  wsBaseUrl: string;
  projectTitle: string;
  onEndCall: () => Promise<void>;
  onUploadFallbackAudio?: (blob: Blob) => Promise<void>;
}) {
  const [youMuted, setYouMuted] = useState(false);
  const [clientMuted, setClientMuted] = useState(false);
  const [youLevel, setYouLevel] = useState(0);
  const [clientLevel, setClientLevel] = useState(0);
  const [tabSupported, setTabSupported] = useState(true);
  const [micOnlyMode, setMicOnlyMode] = useState(false);

  const [captions, setCaptions] = useState<CaptionEntry[]>([]);
  const [interimByChannel, setInterimByChannel] = useState<
    Record<CallChannel, string>
  >({ you: "", client: "" });
  const [radarTiles, setRadarTiles] = useState<RadarTile[]>([]);
  const [suggestion, setSuggestion] = useState<CoachSuggestion | null>(null);
  const [catchingUp, setCatchingUp] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string>("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [ending, setEnding] = useState(false);
  const [localRecordingActive, setLocalRecordingActive] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectBufferRef = useRef<string[]>([]);
  const seqRef = useRef(0);
  const startMsRef = useRef(0); // set when the call screen mounts
  const prevConfirmedRef = useRef<Set<string>>(new Set());
  const localChunksRef = useRef<Blob[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const cleanupCaptureRef = useRef<(() => void) | null>(null);

  const sendFrame = useCallback((payload: string) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    } else {
      const buf = reconnectBufferRef.current;
      buf.push(payload);
      if (buf.length > MAX_RECONNECT_BUFFER_FRAMES) {
        buf.shift();
      }
    }
  }, []);

  useEffect(() => {
    startMsRef.current = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startMsRef.current) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const cleanBase = wsBaseUrl.replace(/\/$/, "");
    const ws = new WebSocket(
      `${cleanBase}/call?ticket=${encodeURIComponent(callTicket)}`,
    );
    wsRef.current = ws;

    ws.onopen = () => {
      const buffered = reconnectBufferRef.current.splice(0);
      for (const frame of buffered) {
        ws.send(frame);
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as CallServerMessage;
        switch (msg.type) {
          case "caption": {
            if (!msg.isFinal) {
              setInterimByChannel((prev) => ({
                ...prev,
                [msg.channel]: msg.text,
              }));
            } else {
              setInterimByChannel((prev) => ({ ...prev, [msg.channel]: "" }));
              setCaptions((prev) => [
                ...prev.slice(-150),
                {
                  id: msg.segmentId ?? `${msg.channel}-${Date.now()}`,
                  channel: msg.channel,
                  speaker: msg.speaker,
                  text: msg.text,
                  isFinal: true,
                  startedMs: msg.startedMs,
                },
              ]);
            }
            break;
          }
          case "radar": {
            setRadarTiles(msg.tiles);
            setCatchingUp(msg.catchingUp);
            for (const tile of msg.tiles) {
              if (
                (tile.state === "confirmed" ||
                  tile.state === "agreed_on_call") &&
                !prevConfirmedRef.current.has(tile.slot)
              ) {
                prevConfirmedRef.current.add(tile.slot);
                const label =
                  slotById.get(tile.slot as SlotId)?.name ?? tile.slot;
                setAnnouncement(`${label} confirmed: ${tile.summary}`);
              }
            }
            break;
          }
          case "coach": {
            setSuggestion(msg.suggestion);
            break;
          }
          case "question_asked": {
            setSuggestion((prev) =>
              prev && prev.questionId === msg.questionId
                ? { ...prev, asked: true }
                : prev,
            );
            setAnnouncement("Suggested question asked.");
            break;
          }
          case "catching_up": {
            setCatchingUp(msg.active);
            break;
          }
          case "provider_status": {
            if (msg.banner) setBanner(msg.banner);
            if (msg.mode === "local_recording") {
              setLocalRecordingActive(true);
            }
            break;
          }
          case "error": {
            setBanner(msg.message);
            break;
          }
        }
      } catch {
        // ignore invalid frames
      }
    };

    return () => {
      ws.close();
    };
  }, [callTicket, wsBaseUrl]);

  useEffect(() => {
    let cancelled = false;
    const streams: MediaStream[] = [];
    const contexts: AudioContext[] = [];

    async function setupChannel(
      channel: CallChannel,
      stream: MediaStream,
      speakerUnknown: boolean,
    ) {
      const ctx = new AudioContext();
      contexts.push(ctx);
      await ctx.audioWorklet.addModule("/pcm-worklet.js");
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, "pcm-16k-processor");
      node.port.onmessage = (
        e: MessageEvent<{ pcm: ArrayBuffer; rms: number }>,
      ) => {
        if (cancelled) return;
        const level = Math.min(100, Math.round(e.data.rms * 300));
        if (channel === "you") setYouLevel(level);
        else setClientLevel(level);

        sendFrame(
          JSON.stringify({
            type: "audio",
            channel,
            pcmBase64: arrayBufferToBase64(e.data.pcm),
            seq: seqRef.current++,
            timestampMs: Date.now() - startMsRef.current,
            speakerUnknown,
          }),
        );
      };
      source.connect(node);
    }

    async function startCapture() {
      const hasMedia =
        typeof navigator !== "undefined" && navigator.mediaDevices;
      if (!hasMedia) {
        setTabSupported(false);
        setBanner("Browser audio capture is unavailable in this environment.");
        return;
      }

      let micStream: MediaStream | null = null;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streams.push(micStream);
      } catch {
        setBanner("Microphone permission denied.");
        return;
      }

      let tabStream: MediaStream | null = null;
      const canTabCapture =
        typeof navigator.mediaDevices.getDisplayMedia === "function";
      if (!canTabCapture) {
        setTabSupported(false);
        setMicOnlyMode(true);
        setBanner(
          "Tab audio sharing is not supported in this browser. Running in microphone-only mode (speaker unverified).",
        );
      } else {
        try {
          tabStream = await navigator.mediaDevices.getDisplayMedia({
            audio: true,
            video: true,
          });
          if (tabStream.getAudioTracks().length === 0) {
            setMicOnlyMode(true);
            setBanner(
              "Shared tab has no audio track. Running in microphone-only mode.",
            );
          } else {
            streams.push(tabStream);
          }
        } catch {
          setMicOnlyMode(true);
          setBanner(
            "Meeting tab audio was not shared. Running in microphone-only mode (speaker unverified).",
          );
        }
      }

      if (cancelled) return;

      await setupChannel("you", micStream, micOnlyMode);
      if (tabStream && tabStream.getAudioTracks().length > 0) {
        await setupChannel("client", tabStream, false);
      }

      // Prepare fallback local MediaRecorder if live STT fails
      if (typeof MediaRecorder !== "undefined") {
        try {
          const recorder = new MediaRecorder(micStream);
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) localChunksRef.current.push(ev.data);
          };
          recorder.start(1000);
          recorderRef.current = recorder;
        } catch {
          // ignore if unsupported
        }
      }
    }

    void startCapture();

    cleanupCaptureRef.current = () => {
      cancelled = true;
      for (const s of streams) {
        for (const t of s.getTracks()) t.stop();
      }
      for (const c of contexts) {
        void c.close().catch(() => {});
      }
    };

    return () => {
      cleanupCaptureRef.current?.();
    };
  }, [micOnlyMode, sendFrame]);

  const toggleMute = (channel: CallChannel) => {
    const next = channel === "you" ? !youMuted : !clientMuted;
    if (channel === "you") setYouMuted(next);
    else setClientMuted(next);
    sendFrame(JSON.stringify({ type: "mute", channel, muted: next }));
  };

  const handleEndCall = async () => {
    setEnding(true);
    try {
      sendFrame(JSON.stringify({ type: "end" }));
      recorderRef.current?.stop();
      cleanupCaptureRef.current?.();
      if (
        localRecordingActive &&
        onUploadFallbackAudio &&
        localChunksRef.current.length > 0
      ) {
        const blob = new Blob(localChunksRef.current, { type: "audio/webm" });
        await onUploadFallbackAudio(blob);
      }
      await onEndCall();
    } finally {
      setEnding(false);
    }
  };

  const estCostUsd = ((elapsedSec / 60) * STT_ESTIMATED_USD_PER_MIN).toFixed(4);

  return (
    <div className="space-y-4" data-testid="call-screen">
      <div className="sr-only" aria-live="polite" role="status">
        {announcement}
      </div>

      <header className="rounded-dialog border-border bg-surface flex flex-wrap items-center justify-between gap-3 border p-5 shadow-sm">
        <div>
          <p className="text-small text-text-secondary">
            Live discovery call · {callId.slice(0, 8)}
          </p>
          <h1 className="font-heading text-h2 font-semibold">{projectTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {catchingUp && (
            <span className="rounded-chip bg-label-unclear-bg text-label-unclear text-small px-2.5 py-1 font-medium">
              Catching up…
            </span>
          )}
          <span className="text-small text-text-secondary font-mono">
            {formatMs(elapsedSec * 1000)} · ~${estCostUsd} est. STT
          </span>
          <button
            type="button"
            disabled={ending}
            onClick={handleEndCall}
            className="inline-flex items-center gap-1.5 rounded-card bg-label-missing min-h-10 px-4 py-2 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-50"
          >
            <PhoneOff aria-hidden className="size-4" />
            {ending ? "Ending..." : "End call"}
          </button>
        </div>
      </header>

      {banner && (
        <div
          role="alert"
          className="rounded-card bg-label-unclear-bg text-label-unclear flex items-center gap-2 px-4 py-3 text-sm"
        >
          <AlertTriangle aria-hidden className="size-4 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Audio channels & meters */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-dialog border-border bg-surface flex items-center justify-between gap-3 border p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Mic aria-hidden className="size-4" />
            <span className="text-sm font-medium">You (Mic)</span>
          </div>
          <div className="flex flex-1 items-center gap-2">
            <div className="bg-surface-muted h-2 flex-1 overflow-hidden rounded-full">
              <div
                className="bg-brand-yellow h-full transition-all"
                style={{ width: `${youMuted ? 0 : youLevel}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => toggleMute("you")}
              aria-label={youMuted ? "Unmute microphone" : "Mute microphone"}
              className={buttonClass("secondary")}
            >
              {youMuted ? (
                <MicOff aria-hidden className="size-4" />
              ) : (
                <Mic aria-hidden className="size-4" />
              )}
              {youMuted ? "Muted" : "Mute"}
            </button>
          </div>
        </div>

        <div className="rounded-dialog border-border bg-surface flex items-center justify-between gap-3 border p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <MonitorSpeaker aria-hidden className="size-4" />
            <span className="text-sm font-medium">
              Client (Meeting tab
              {!tabSupported || micOnlyMode ? " unavailable" : ""})
            </span>
          </div>
          <div className="flex flex-1 items-center gap-2">
            <div className="bg-surface-muted h-2 flex-1 overflow-hidden rounded-full">
              <div
                className="bg-label-confirmed h-full transition-all"
                style={{ width: `${clientMuted ? 0 : clientLevel}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => toggleMute("client")}
              aria-label={clientMuted ? "Unmute client tab" : "Mute client tab"}
              className={buttonClass("secondary")}
            >
              {clientMuted ? (
                <VolumeX aria-hidden className="size-4" />
              ) : (
                <Volume2 aria-hidden className="size-4" />
              )}
              {clientMuted ? "Muted" : "Mute"}
            </button>
          </div>
        </div>
      </div>

      {/* Main grid: Coach + Decision Radar + Captions */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Coach card */}
          <section
            aria-label="Live coach suggestion"
            className="rounded-dialog border-brand-yellow bg-brand-yellow-soft border p-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-small flex items-center gap-1.5 font-semibold uppercase tracking-wide">
                <Sparkles aria-hidden className="size-4" />
                Ask next
              </span>
              {suggestion?.asked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-label-confirmed-bg text-label-confirmed px-2.5 py-0.5 text-xs font-medium">
                  <CheckCircle2 aria-hidden className="size-3.5" />
                  Asked on call
                </span>
              )}
            </div>
            {suggestion ? (
              <div className="mt-2">
                <p className="text-base font-semibold">
                  {suggestion.spokenPrompt}
                </p>
                <p className="text-small text-text-secondary mt-1">
                  {suggestion.why}
                </p>
              </div>
            ) : (
              <p className="text-small text-text-secondary mt-2">
                No urgent open questions right now.
              </p>
            )}
          </section>

          {/* Decision Radar */}
          <section aria-label="Decision radar" className="space-y-2">
            <h2 className="font-heading text-sm font-semibold uppercase tracking-wide">
              Decision radar
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {radarTiles.map((tile) => {
                const slotName =
                  slotById.get(tile.slot as SlotId)?.name ?? tile.slot;
                const badgeClass =
                  tile.state === "agreed_on_call"
                    ? "border-violet-300 bg-violet-50 text-violet-950"
                    : tile.state === "confirmed"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : tile.state === "unclear"
                        ? "border-amber-300 bg-amber-50 text-amber-950"
                        : "border-border bg-surface text-text-secondary";
                const stateLabel =
                  tile.state === "agreed_on_call"
                    ? "Agreed on call"
                    : tile.state === "confirmed"
                      ? "Confirmed"
                      : tile.state === "unclear"
                        ? "Unclear"
                        : "Missing";
                return (
                  <article
                    key={tile.slot}
                    className={cx("rounded-card border p-3", badgeClass)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{slotName}</span>
                      <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-medium">
                        {stateLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium">{tile.summary}</p>
                    {tile.quote && (
                      <p className="mt-1 text-xs opacity-80">
                        &ldquo;{tile.quote}&rdquo;{" "}
                        {tile.timestampMs !== null &&
                          `· ${formatMs(tile.timestampMs)}`}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </div>

        {/* Two caption lanes */}
        <section
          aria-label="Live captions"
          className="rounded-dialog border-border bg-surface flex flex-col border p-5 shadow-sm"
        >
          <h2 className="font-heading text-sm font-semibold uppercase tracking-wide">
            Live captions
          </h2>
          <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto max-h-[28rem]">
            {captions.length === 0 &&
              !interimByChannel.you &&
              !interimByChannel.client && (
                <p className="text-small text-text-secondary">
                  Waiting for speech…
                </p>
              )}
            {captions.map((c) => (
              <div
                key={c.id}
                className={cx(
                  "rounded-lg p-2.5 text-sm",
                  c.channel === "you"
                    ? "bg-surface-muted border-border border"
                    : "bg-brand-yellow-soft/60 border border-amber-200",
                )}
              >
                <div className="flex items-center justify-between text-xs font-semibold opacity-75">
                  <span>{c.channel === "you" ? "You" : "Client"}</span>
                  <span>{formatMs(c.startedMs)}</span>
                </div>
                <p className="mt-0.5">{c.text}</p>
              </div>
            ))}
            {interimByChannel.you && (
              <p className="text-small text-text-secondary italic">
                You: {interimByChannel.you}…
              </p>
            )}
            {interimByChannel.client && (
              <p className="text-small text-text-secondary italic">
                Client: {interimByChannel.client}…
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
