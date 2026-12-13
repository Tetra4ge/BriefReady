"use client";

import type { MemoryCard } from "@briefready/contracts/v2";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/ui";
import type { AgreementsRequest } from "./agreements-tab";

type Card = z.infer<typeof MemoryCard>;

/** Ask your project: the client's own words, never a written answer. */
export function MemoryTab({
  basePath,
  request,
  onOpenSource,
}: {
  basePath: string;
  request: AgreementsRequest;
  onOpenSource: (sourceId: string, segmentId: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const results = useQuery({
    queryKey: ["memory", basePath, query],
    queryFn: () =>
      request<Card[]>(`${basePath}/memory?q=${encodeURIComponent(query)}`),
    enabled: query.length > 0,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setQuery(draft.trim());
  };
  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="flex gap-2" role="search">
        <label className="sr-only" htmlFor="memory-q">
          Search everything the client said
        </label>
        <input
          id="memory-q"
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search what the client said, for example “payment”"
          className="border-border w-full rounded border px-3 py-2"
        />
        <Button type="submit" variant="primary" disabled={!draft.trim()}>
          Search
        </Button>
      </form>
      <p className="text-small text-text-secondary">
        Results are quotes, with where and when they were said. Nothing is
        summarised or rewritten.
      </p>
      {results.isLoading && <p role="status">Searching…</p>}
      {results.data?.length === 0 && (
        <p className="text-small text-text-secondary">
          Nothing the client said matches &ldquo;{query}&rdquo;.
        </p>
      )}
      <ul className="space-y-2" aria-label="Search results">
        {results.data?.map((card) => (
          <li
            key={card.segmentId}
            className="rounded-card border-border bg-surface space-y-1 border p-3"
          >
            <p className="text-small text-text-secondary">
              {card.speaker === "client" ? "Client" : card.speaker} ·{" "}
              {card.channelLabel} · {new Date(card.receivedAt).toLocaleString()}
            </p>
            <blockquote>&ldquo;{card.text}&rdquo;</blockquote>
            {card.supports.length > 0 && (
              <p className="text-small text-text-secondary">
                Supports:{" "}
                {card.supports
                  .map((s) => s.slot.replaceAll("_", " "))
                  .join(", ")}
              </p>
            )}
            <Button onClick={() => onOpenSource(card.sourceId, card.segmentId)}>
              Open in the source
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
