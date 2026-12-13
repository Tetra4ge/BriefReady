"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/ui";

export type PortalQuestionItem = {
  questionId: string;
  text: string;
  why: string;
  position: number;
  answerText: string | null;
};

const MAX_ANSWER_LENGTH = 2000;

export function PortalForm({
  token,
  freelancerName,
  questions,
}: {
  token: string;
  freelancerName: string;
  questions: PortalQuestionItem[];
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      questions.map((q) => [q.questionId, q.answerText ?? ""]),
    ),
  );
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
  ).replace(/\/$/, "");

  const updateAnswer = (questionId: string, value: string) => {
    setSkipped((prev) => {
      const next = new Set(prev);
      next.delete(questionId);
      return next;
    });
    setAnswers((prev) => ({
      ...prev,
      [questionId]: value.slice(0, MAX_ANSWER_LENGTH),
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = questions
      .filter((q) => !skipped.has(q.questionId))
      .map((q) => ({
        questionId: q.questionId,
        text: (answers[q.questionId] ?? "").trim(),
      }))
      .filter((a) => a.text.length > 0);

    if (payload.length === 0) {
      setError("Please answer at least one question before submitting.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `${apiBase}/v1/portal/${encodeURIComponent(token)}/submit`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ answers: payload }),
        },
      );
      if (!response.ok) {
        setError(`This link has expired. Ask ${freelancerName} for a new one.`);
        return;
      }
      setSubmitted(true);
    } catch {
      setError("Could not send your answers. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  };

  if (submitted) {
    return (
      <section className="rounded-card border-border bg-surface space-y-4 border p-6">
        <h2 className="font-heading text-h2 font-semibold">Thank you</h2>
        <p className="text-small text-text-secondary">
          Your answers have been sent to {freelancerName}. You can add more
          details until this link expires.
        </p>
        <Button onClick={() => setSubmitted(false)}>Add more</Button>
      </section>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {questions.map((question, idx) => {
        const isSkipped = skipped.has(question.questionId);
        const value = answers[question.questionId] ?? "";
        return (
          <fieldset
            key={question.questionId}
            className="rounded-card border-border bg-surface space-y-3 border p-4"
          >
            <legend className="font-heading font-semibold">
              {idx + 1}. {question.text}
            </legend>
            {question.why && (
              <p className="text-small text-text-secondary">{question.why}</p>
            )}

            <textarea
              rows={3}
              maxLength={MAX_ANSWER_LENGTH}
              disabled={isSkipped || busy}
              value={isSkipped ? "" : value}
              onChange={(e) =>
                updateAnswer(question.questionId, e.target.value)
              }
              placeholder={
                isSkipped ? "Skipped for now" : "Write your answer here…"
              }
              aria-label={`Answer for question ${idx + 1}`}
              className="rounded-card border-border bg-surface w-full border p-3 text-sm disabled:opacity-50"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy}
                  onClick={() =>
                    updateAnswer(question.questionId, "not sure yet")
                  }
                >
                  Not sure yet
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    setSkipped((prev) => {
                      const next = new Set(prev);
                      if (next.has(question.questionId)) {
                        next.delete(question.questionId);
                      } else {
                        next.add(question.questionId);
                      }
                      return next;
                    })
                  }
                >
                  {isSkipped ? "Unskip" : "Skip"}
                </Button>
              </div>
              <span className="text-small text-text-secondary">
                {value.length} / {MAX_ANSWER_LENGTH}
              </span>
            </div>
          </fieldset>
        );
      })}

      {error && (
        <p role="alert" className="text-label-missing text-small">
          {error}
        </p>
      )}

      <Button type="submit" variant="primary" disabled={busy}>
        {busy ? "Sending…" : "Submit answers"}
      </Button>
    </form>
  );
}
