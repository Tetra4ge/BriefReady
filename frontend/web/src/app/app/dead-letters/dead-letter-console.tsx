"use client";

import { useCallback, useEffect, useState } from "react";
import { buttonClass } from "@/components/ui/cx";

type DeadLetterRow = {
  id: string;
  workspaceId: string;
  projectId: string | null;
  eventId: string;
  eventType: string;
  topic: string;
  consumerGroup: string;
  partitionKey: string;
  envelope: Record<string, unknown>;
  errorCode: string;
  errorMessage: string | null;
  attempts: number;
  firstFailedAt: string;
  status: "open" | "replayed" | "discarded";
  resolutionReason: string | null;
  resolvedAt: string | null;
};

export function DeadLetterConsole({
  apiUrl,
  token,
  workspaces,
}: {
  apiUrl: string;
  token: string;
  workspaces: { id: string; name: string; role: string }[];
}) {
  const [workspaceId, setWorkspaceId] = useState(workspaces[0]?.id ?? "");
  const [topic, setTopic] = useState("");
  const [eventType, setEventType] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [status, setStatus] = useState("open");
  const [rows, setRows] = useState<DeadLetterRow[]>([]);
  const [selected, setSelected] = useState<DeadLetterRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const fetchRows = useCallback(async () => {
    if (!workspaceId) return [] as DeadLetterRow[];
    const params = new URLSearchParams();
    if (topic) params.set("topic", topic);
    if (eventType) params.set("eventType", eventType);
    if (errorCode) params.set("errorCode", errorCode);
    if (status) params.set("status", status);
    const qs = params.toString();
    const res = await fetch(
      `${apiUrl}/v1/workspaces/${workspaceId}/dead-letters${qs ? `?${qs}` : ""}`,
      {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
      },
    );
    if (!res.ok) {
      throw new Error(`Failed to load dead letters (${res.status}).`);
    }
    return (await res.json()) as DeadLetterRow[];
  }, [apiUrl, errorCode, eventType, status, token, topic, workspaceId]);

  const load = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      setRows(await fetchRows());
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [fetchRows]);

  useEffect(() => {
    let cancelled = false;
    fetchRows()
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setMessage(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchRows]);

  async function replay(id: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(
        `${apiUrl}/v1/workspaces/${workspaceId}/dead-letters/${id}/replay`,
        {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) {
        setMessage(`Replay failed (${res.status}).`);
        return;
      }
      setMessage("Event republished to original topic.");
      setSelected(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function discard(id: string) {
    if (!reason.trim()) {
      setMessage("Enter a discard reason first.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(
        `${apiUrl}/v1/workspaces/${workspaceId}/dead-letters/${id}/discard`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ reason: reason.trim() }),
        },
      );
      if (!res.ok) {
        setMessage(`Discard failed (${res.status}).`);
        return;
      }
      setReason("");
      setMessage("Dead letter discarded.");
      setSelected(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-5">
        <label className="flex flex-col gap-1 text-sm">
          <span>Workspace</span>
          <select
            value={workspaceId}
            onChange={(e) => setWorkspaceId(e.target.value)}
            className="rounded border px-2 py-1.5"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Topic</span>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="br.sources"
            className="rounded border px-2 py-1.5"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Event type</span>
          <input
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            placeholder="source.created"
            className="rounded border px-2 py-1.5"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Error code</span>
          <input
            value={errorCode}
            onChange={(e) => setErrorCode(e.target.value)}
            placeholder="INVALID_EVENT"
            className="rounded border px-2 py-1.5"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded border px-2 py-1.5"
          >
            <option value="open">Open</option>
            <option value="replayed">Replayed</option>
            <option value="discarded">Discarded</option>
            <option value="">All</option>
          </select>
        </label>
      </div>

      {message && (
        <p
          role="status"
          className="rounded border bg-stone-50 px-3 py-2 text-sm"
        >
          {message}
        </p>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-stone-600">
          {busy ? "Loading..." : "No dead letters match the current filters."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded border">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-stone-50">
              <tr>
                <th className="px-3 py-2">Topic</th>
                <th className="px-3 py-2">Event</th>
                <th className="px-3 py-2">Error</th>
                <th className="px-3 py-2">Attempts</th>
                <th className="px-3 py-2">First failed</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-mono text-xs">{r.topic}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.eventType}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.errorCode}</td>
                  <td className="px-3 py-2">{r.attempts}</td>
                  <td className="px-3 py-2 text-xs">
                    {new Date(r.firstFailedAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-2">{r.status}</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setSelected(r)}
                      className="underline"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="space-y-3 rounded border p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">
              {selected.eventType} · {selected.errorCode}
            </h3>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-sm underline"
            >
              Close
            </button>
          </div>
          {selected.errorMessage && (
            <p className="text-sm text-red-700">{selected.errorMessage}</p>
          )}
          <pre className="max-h-64 overflow-auto rounded bg-stone-950 p-3 text-xs text-stone-100">
            {JSON.stringify(selected.envelope, null, 2)}
          </pre>
          {selected.status === "open" && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void replay(selected.id)}
                className={buttonClass()}
              >
                Replay event
              </button>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for discarding"
                className="rounded border px-2 py-1.5 text-sm"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void discard(selected.id)}
                className={buttonClass()}
              >
                Discard
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
