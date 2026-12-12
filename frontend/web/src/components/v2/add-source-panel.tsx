"use client";

import type { Source } from "@briefready/contracts/v2";
import { useState, type FormEvent } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/ui";

type SourceDto = z.infer<typeof Source>;

export function AddSourcePanel({
  onAddMessage,
  onUploadFile,
  recentSources = [],
  busy = false,
}: {
  onAddMessage: (input: {
    text: string;
    author: "client" | "you";
    channelLabel: string;
  }) => Promise<void> | void;
  onUploadFile?: (input: {
    file: File;
    author: "client" | "you";
    channelLabel: string;
  }) => Promise<void> | void;
  recentSources?: SourceDto[];
  busy?: boolean;
}) {
  const [text, setText] = useState("");
  const [author, setAuthor] = useState<"client" | "you">("client");
  const [channelLabel, setChannelLabel] = useState("WhatsApp");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const submitMessage = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    await onAddMessage({ text: trimmed, author, channelLabel });
    setText("");
  };

  const submitFile = async () => {
    if (!selectedFile || !onUploadFile) return;
    await onUploadFile({ file: selectedFile, author, channelLabel });
    setSelectedFile(null);
  };

  return (
    <section
      aria-label="Add source"
      className="rounded-card border-border bg-surface space-y-4 border p-4"
    >
      <h2 className="font-heading text-h3 font-semibold">Add source</h2>

      <form onSubmit={submitMessage} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-small block space-y-1">
            <span className="font-medium">Author</span>
            <select
              value={author}
              onChange={(e) =>
                setAuthor(e.target.value === "you" ? "you" : "client")
              }
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            >
              <option value="client">Client</option>
              <option value="you">You</option>
            </select>
          </label>
          <label className="text-small block space-y-1">
            <span className="font-medium">Channel</span>
            <input
              type="text"
              value={channelLabel}
              onChange={(e) => setChannelLabel(e.target.value)}
              placeholder="WhatsApp, Email, Call…"
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            />
          </label>
        </div>

        <label className="text-small block space-y-1">
          <span className="font-medium">Paste a message</span>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste a client reply, email, or note…"
            className="rounded-card border-border bg-surface w-full border p-3 text-sm"
          />
        </label>

        <Button
          type="submit"
          variant="primary"
          disabled={busy || text.trim().length === 0}
        >
          Add message
        </Button>
      </form>

      {onUploadFile && (
        <div className="border-border space-y-2 border-t pt-3">
          <label className="text-small block space-y-1">
            <span className="font-medium">
              Upload file (PDF, DOCX, EML, WhatsApp export, image, audio)
            </span>
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="text-small block w-full"
            />
          </label>
          <Button
            disabled={busy || !selectedFile}
            onClick={() => void submitFile()}
          >
            Upload source
          </Button>
        </div>
      )}

      {recentSources.length > 0 && (
        <div className="border-border border-t pt-3">
          <p className="text-small text-text-secondary mb-1 font-medium">
            Recent status
          </p>
          <ul className="space-y-1">
            {recentSources.slice(0, 3).map((src) => (
              <li
                key={src.id}
                className="text-small flex items-center justify-between gap-2"
              >
                <span className="truncate">
                  {src.fileName ?? src.channelLabel ?? src.kind}
                </span>
                <span className="font-medium capitalize">{src.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
