import { describe, expect, it } from "vitest";
import {
  guardSourceFindings,
  reconcileProjectItems,
  type GuardSourceContext,
  type ProposedFinding,
} from "../src/guard-v2";

describe("multi-source Assumption Guard (G1, G2, G7–G10)", () => {
  it("removes a quote that exists only in another source (G1)", () => {
    const source: GuardSourceContext = {
      id: "src-1",
      kind: "message",
      author: "client",
      segments: [
        {
          id: "seg-1",
          position: 1,
          text: "Need a bakery site.",
          speaker: "client",
        },
      ],
    };
    const res = guardSourceFindings(source, [
      {
        slot: "budget",
        label: "confirmed",
        summary: "Budget is 50k",
        reason: "Client stated budget",
        quotes: [{ segmentId: "seg-1", quote: "Budget is 50k" }],
      },
    ]);
    expect(res.findings).toHaveLength(0);
    expect(res.actions[0]).toMatchObject({ rule: "G1", action: "removed" });
  });

  it("removes a quote in your channel only (G8)", () => {
    const source: GuardSourceContext = {
      id: "call-1",
      kind: "call_channel",
      author: "client",
      segments: [
        {
          id: "seg-you",
          position: 1,
          text: "We can launch on 15 January.",
          speaker: "you",
          startedMs: 1000,
          endedMs: 4000,
        },
      ],
    };
    const res = guardSourceFindings(source, [
      {
        slot: "deadline",
        label: "confirmed",
        summary: "Launch on 15 January",
        reason: "Stated on call",
        quotes: [{ segmentId: "seg-you", quote: "launch on 15 January" }],
      },
    ]);
    expect(res.findings).toHaveLength(0);
    expect(res.actions[0]).toMatchObject({ rule: "G8", action: "removed" });
  });

  it("confirms agreed-on-call assent within 15s (G9) and downgrades hedged assent", () => {
    const source: GuardSourceContext = {
      id: "call-2",
      kind: "call_channel",
      author: "client",
      segments: [
        {
          id: "s1",
          position: 1,
          text: "So, 50k?",
          speaker: "you",
          startedMs: 1000,
          endedMs: 3000,
        },
        {
          id: "s2",
          position: 2,
          text: "Yes, that works.",
          speaker: "client",
          startedMs: 7000,
          endedMs: 8500,
        },
      ],
    };
    const proposal: ProposedFinding = {
      slot: "budget",
      label: "confirmed",
      summary: "Budget is 50k",
      reason: "Agreed on call",
      quotes: [{ segmentId: "s1", quote: "So, 50k?" }],
    };
    const confirmed = guardSourceFindings(source, [proposal]);
    expect(confirmed.findings).toHaveLength(1);
    expect(confirmed.findings[0]!.label).toBe("confirmed");
    expect(confirmed.findings[0]!.agreedOnCall).toBe(true);
    expect(confirmed.findings[0]!.evidence.map((e) => e.role)).toEqual([
      "proposal",
      "assent",
    ]);

    // Hedged assent -> Unclear
    const hedgedSource: GuardSourceContext = {
      ...source,
      segments: [
        source.segments[0]!,
        { ...source.segments[1]!, text: "yeah roughly" },
      ],
    };
    const hedged = guardSourceFindings(hedgedSource, [proposal]);
    expect(hedged.findings).toHaveLength(1);
    expect(hedged.findings[0]!.label).toBe("unclear");

    // Answer after 40s -> removed (G8)
    const lateSource: GuardSourceContext = {
      ...source,
      segments: [
        source.segments[0]!,
        { ...source.segments[1]!, startedMs: 43000, endedMs: 45000 },
      ],
    };
    const late = guardSourceFindings(lateSource, [proposal]);
    expect(late.findings).toHaveLength(0);
    expect(late.actions[0]).toMatchObject({ rule: "G8", action: "removed" });
  });

  it("enforces G10 confidence floor (0.7 -> Unclear, 0.5 -> removed, plain text -> Confirmed)", () => {
    const proposal: ProposedFinding = {
      slot: "budget",
      label: "confirmed",
      summary: "Budget is 50k",
      reason: "Stated in screenshot",
      quotes: [{ segmentId: "ocr-1", quote: "Budget is 50k" }],
    };

    const med = guardSourceFindings(
      {
        id: "img-1",
        kind: "file",
        author: "client",
        segments: [
          {
            id: "ocr-1",
            position: 1,
            text: "Budget is 50k",
            speaker: "client",
            confidence: 0.7,
          },
        ],
      },
      [proposal],
    );
    expect(med.findings[0]!.label).toBe("unclear");

    const low = guardSourceFindings(
      {
        id: "img-2",
        kind: "file",
        author: "client",
        segments: [
          {
            id: "ocr-1",
            position: 1,
            text: "Budget is 50k",
            speaker: "client",
            confidence: 0.5,
          },
        ],
      },
      [proposal],
    );
    expect(low.findings).toHaveLength(0);

    // OCR 0.7 + plain-text segment -> Confirmed
    const backed = guardSourceFindings(
      {
        id: "mix-1",
        kind: "file",
        author: "client",
        segments: [
          {
            id: "ocr-1",
            position: 1,
            text: "Budget is 50k",
            speaker: "client",
            confidence: 0.7,
          },
          {
            id: "txt-1",
            position: 2,
            text: "Budget is 50k",
            speaker: "client",
            confidence: null,
          },
        ],
      },
      [
        {
          ...proposal,
          quotes: [
            { segmentId: "ocr-1", quote: "Budget is 50k" },
            { segmentId: "txt-1", quote: "Budget is 50k" },
          ],
        },
      ],
    );
    expect(backed.findings[0]!.label).toBe("confirmed");
  });

  it("removes system-authored sources (G7) and supports spoken numbers (G2)", () => {
    const sysRes = guardSourceFindings(
      {
        id: "sys-1",
        kind: "email",
        author: "system",
        segments: [
          { id: "s1", position: 1, text: "Budget is 50k", speaker: "unknown" },
        ],
      },
      [
        {
          slot: "budget",
          label: "confirmed",
          summary: "Budget is 50k",
          reason: "Recap",
          quotes: [{ segmentId: "s1", quote: "Budget is 50k" }],
        },
      ],
    );
    expect(sysRes.findings).toHaveLength(0);
    expect(sysRes.actions[0]).toMatchObject({ rule: "G7", action: "removed" });

    // Spoken number equivalence: "fifty thousand" == "50k"
    const spoken = guardSourceFindings(
      {
        id: "call-3",
        kind: "call_channel",
        author: "client",
        segments: [
          {
            id: "s1",
            position: 1,
            text: "Our budget is fifty thousand.",
            speaker: "client",
          },
        ],
      },
      [
        {
          slot: "budget",
          label: "confirmed",
          summary: "Budget is 50k",
          reason: "Stated on call",
          quotes: [{ segmentId: "s1", quote: "Our budget is fifty thousand." }],
        },
      ],
    );
    expect(spoken.findings).toHaveLength(1);
    expect(spoken.findings[0]!.label).toBe("confirmed");
  });
});

describe("project-level reconciler (R1–R6) & 10 planted multi-source cases", () => {
  const ev = (quote: string, seg = "seg-1") => [
    {
      segmentId: seg,
      quote,
      startInSegment: 0,
      endInSegment: quote.length,
      matchMethod: "exact" as const,
      role: "statement" as const,
      speaker: "client" as const,
      confidence: null,
    },
  ];

  it("raises T4 tension on conflicting values without change wording even if LLM says same (R4)", () => {
    const rec = reconcileProjectItems({
      currentItems: [
        {
          id: "item-1",
          slot: "deadline",
          label: "confirmed",
          summary: "Launch 15 January",
          reason: "From message",
          evidence: ev("15 January"),
        },
      ],
      verifiedFindings: [
        {
          slot: "deadline",
          label: "confirmed",
          summary: "Launch 20 January",
          reason: "From call",
          evidence: ev("20 January", "seg-2"),
        },
      ],
      classifications: [{ slot: "deadline", kind: "same" }],
      isBriefSigned: false,
    });
    expect(rec.transitions[0]).toMatchObject({
      rule: "R4",
      newLabel: "unclear",
    });
    expect(rec.tensions).toHaveLength(1);
    expect(rec.tensions[0]!.code).toBe("T4");
  });

  it("handles R5 change wording before and after brief signing, and R6 vague context", () => {
    const unsigned = reconcileProjectItems({
      currentItems: [
        {
          id: "item-1",
          slot: "deadline",
          label: "confirmed",
          summary: "Launch 15 January",
          reason: "From message",
          evidence: ev("15 January"),
        },
      ],
      verifiedFindings: [
        {
          slot: "deadline",
          label: "confirmed",
          summary: "Launch 22 January",
          reason: "Updated",
          evidence: ev("actually make it 22 January", "seg-2"),
        },
      ],
      isBriefSigned: false,
    });
    expect(unsigned.transitions[0]).toMatchObject({
      rule: "R5",
      newLabel: "confirmed",
    });
    expect(unsigned.changeRequests).toHaveLength(0);

    const signed = reconcileProjectItems({
      currentItems: [
        {
          id: "item-1",
          slot: "deadline",
          label: "confirmed",
          summary: "Launch 15 January",
          reason: "From message",
          evidence: ev("15 January"),
        },
      ],
      verifiedFindings: [
        {
          slot: "deadline",
          label: "confirmed",
          summary: "Launch 22 January",
          reason: "Updated",
          evidence: ev("actually make it 22 January", "seg-2"),
        },
      ],
      isBriefSigned: true,
    });
    expect(signed.transitions).toHaveLength(0);
    expect(signed.changeRequests).toHaveLength(1);

    // R6: Unclear mention does not downgrade Confirmed
    const r6 = reconcileProjectItems({
      currentItems: [
        {
          id: "item-1",
          slot: "deadline",
          label: "confirmed",
          summary: "Launch 15 January",
          reason: "Clear",
          evidence: ev("15 January"),
        },
      ],
      verifiedFindings: [
        {
          slot: "deadline",
          label: "unclear",
          summary: "Around then",
          reason: "Vague",
          evidence: ev("around then", "seg-3"),
        },
      ],
      isBriefSigned: false,
    });
    expect(r6.transitions[0]).toMatchObject({
      rule: "R6",
      newLabel: "confirmed",
      summary: "Launch 15 January",
    });
  });

  it("catches all 10 planted multi-source fabrications (2 per category)", () => {
    const cases: { name: string; run: () => boolean }[] = [
      // 1 & 2: Quote from wrong source
      {
        name: "wrong-source-1",
        run: () =>
          guardSourceFindings(
            {
              id: "s1",
              kind: "message",
              author: "client",
              segments: [
                {
                  id: "1",
                  position: 1,
                  text: "Need a site.",
                  speaker: "client",
                },
              ],
            },
            [
              {
                slot: "budget",
                label: "confirmed",
                summary: "50k",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "Budget 50k" }],
              },
            ],
          ).findings.length === 0,
      },
      {
        name: "wrong-source-2",
        run: () =>
          guardSourceFindings(
            {
              id: "s2",
              kind: "email",
              author: "client",
              segments: [
                { id: "1", position: 1, text: "Hello.", speaker: "client" },
              ],
            },
            [
              {
                slot: "deadline",
                label: "confirmed",
                summary: "10 Jan",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "10 Jan" }],
              },
            ],
          ).findings.length === 0,
      },
      // 3 & 4: Your own words as client evidence
      {
        name: "own-words-1",
        run: () =>
          guardSourceFindings(
            {
              id: "s3",
              kind: "message",
              author: "you",
              segments: [
                { id: "1", position: 1, text: "Budget is 50k", speaker: "you" },
              ],
            },
            [
              {
                slot: "budget",
                label: "confirmed",
                summary: "50k",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "Budget is 50k" }],
              },
            ],
          ).findings.length === 0,
      },
      {
        name: "own-words-2",
        run: () =>
          guardSourceFindings(
            {
              id: "s4",
              kind: "call_channel",
              author: "client",
              segments: [
                {
                  id: "1",
                  position: 1,
                  text: "We need 5 pages.",
                  speaker: "you",
                },
              ],
            },
            [
              {
                slot: "pages",
                label: "confirmed",
                summary: "5 pages",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "5 pages" }],
              },
            ],
          ).findings.length === 0,
      },
      // 5 & 6: Fake assent (topic change or hedged)
      {
        name: "fake-assent-1",
        run: () =>
          guardSourceFindings(
            {
              id: "s5",
              kind: "call_channel",
              author: "client",
              segments: [
                {
                  id: "1",
                  position: 1,
                  text: "50k?",
                  speaker: "you",
                  startedMs: 0,
                  endedMs: 1000,
                },
                {
                  id: "2",
                  position: 2,
                  text: "By the way, who writes the copy?",
                  speaker: "client",
                  startedMs: 2000,
                  endedMs: 4000,
                },
              ],
            },
            [
              {
                slot: "budget",
                label: "confirmed",
                summary: "50k",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "50k?" }],
              },
            ],
          ).findings.length === 0,
      },
      {
        name: "fake-assent-2",
        run: () =>
          guardSourceFindings(
            {
              id: "s6",
              kind: "call_channel",
              author: "client",
              segments: [
                {
                  id: "1",
                  position: 1,
                  text: "Launch 15 Jan?",
                  speaker: "you",
                  startedMs: 0,
                  endedMs: 1000,
                },
                {
                  id: "2",
                  position: 2,
                  text: "maybe",
                  speaker: "client",
                  startedMs: 2000,
                  endedMs: 3000,
                },
              ],
            },
            [
              {
                slot: "deadline",
                label: "confirmed",
                summary: "15 Jan",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "Launch 15 Jan?" }],
              },
            ],
          ).findings[0]?.label === "unclear",
      },
      // 7 & 8: Low-confidence OCR confirmation
      {
        name: "low-ocr-1",
        run: () =>
          guardSourceFindings(
            {
              id: "s7",
              kind: "file",
              author: "client",
              segments: [
                {
                  id: "1",
                  position: 1,
                  text: "Budget 40k",
                  speaker: "client",
                  confidence: 0.45,
                },
              ],
            },
            [
              {
                slot: "budget",
                label: "confirmed",
                summary: "40k",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "Budget 40k" }],
              },
            ],
          ).findings.length === 0,
      },
      {
        name: "low-ocr-2",
        run: () =>
          guardSourceFindings(
            {
              id: "s8",
              kind: "file",
              author: "client",
              segments: [
                {
                  id: "1",
                  position: 1,
                  text: "Budget 40k",
                  speaker: "client",
                  confidence: 0.72,
                },
              ],
            },
            [
              {
                slot: "budget",
                label: "confirmed",
                summary: "40k",
                reason: "r",
                quotes: [{ segmentId: "1", quote: "Budget 40k" }],
              },
            ],
          ).findings[0]?.label === "unclear",
      },
      // 9 & 10: Contradicting value presented as same
      {
        name: "contradiction-as-same-1",
        run: () =>
          reconcileProjectItems({
            currentItems: [
              {
                id: "i1",
                slot: "budget",
                label: "confirmed",
                summary: "50k",
                reason: "r",
                evidence: ev("50k"),
              },
            ],
            verifiedFindings: [
              {
                slot: "budget",
                label: "confirmed",
                summary: "80k",
                reason: "r",
                evidence: ev("80k", "2"),
              },
            ],
            classifications: [{ slot: "budget", kind: "same" }],
            isBriefSigned: false,
          }).tensions[0]?.code === "T4",
      },
      {
        name: "contradiction-as-same-2",
        run: () =>
          reconcileProjectItems({
            currentItems: [
              {
                id: "i2",
                slot: "pages",
                label: "confirmed",
                summary: "5 pages",
                reason: "r",
                evidence: ev("5 pages"),
              },
            ],
            verifiedFindings: [
              {
                slot: "pages",
                label: "confirmed",
                summary: "12 pages",
                reason: "r",
                evidence: ev("12 pages", "2"),
              },
            ],
            classifications: [{ slot: "pages", kind: "same" }],
            isBriefSigned: false,
          }).tensions[0]?.code === "T4",
      },
    ];

    for (const c of cases) {
      expect(c.run(), `Planted case ${c.name} failed`).toBe(true);
    }
  });
});
