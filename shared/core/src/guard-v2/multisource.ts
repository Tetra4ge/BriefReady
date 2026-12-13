import { config } from "@briefready/config";
import { normalise, prepareText } from "@briefready/core/text";
import { unsupportedClaim } from "../guard/claims";
import { locateQuote } from "../guard/quote-matcher";
import { runRules } from "../rules";
import type {
  GuardSegment,
  GuardSourceContext,
  GuardSourceResult,
  GuardSpeaker,
  GuardV2Action,
  ProposedFinding,
  SpeakerVal,
  VerifiedEvidence,
  VerifiedFinding,
} from "./types";

/** System segments are never evidence, so they never reach a stored speaker. */
function evidenceSpeaker(speaker: GuardSpeaker): SpeakerVal {
  return speaker === "system" ? "unknown" : speaker;
}

const AUDIO_KINDS = new Set(["call_channel", "voice_note"]);

function locateInSource(
  segments: GuardSegment[],
  citedSegmentId: string,
  quote: string,
): { segment: GuardSegment; evidence: VerifiedEvidence } | null {
  if (segments.length === 0 || !quote.trim()) return null;
  const citedIdx = Math.max(
    0,
    segments.findIndex((s) => s.id === citedSegmentId),
  );
  // Search order: cited segment first, then nearest segments in the SAME source
  const ordered = [...segments].sort((a, b) => {
    const posA = segments.indexOf(a);
    const posB = segments.indexOf(b);
    return Math.abs(posA - citedIdx) - Math.abs(posB - citedIdx) || posA - posB;
  });

  for (const seg of ordered) {
    // Direct exact match in segment text
    const exactIdx = seg.text.indexOf(quote);
    if (exactIdx >= 0) {
      return {
        segment: seg,
        evidence: {
          segmentId: seg.id,
          quote,
          startInSegment: exactIdx,
          endInSegment: exactIdx + quote.length,
          matchMethod: "exact",
          role: "statement",
          speaker: evidenceSpeaker(seg.speaker),
          confidence: seg.confidence ?? null,
        },
      };
    }

    // Normalised / trimmed match via v1 locateQuote on the single segment
    const prepared = prepareText(seg.text);
    const located = locateQuote(prepared, quote, 1);
    if (located.found) {
      return {
        segment: seg,
        evidence: {
          segmentId: seg.id,
          quote: located.evidence.quote,
          startInSegment: located.evidence.span.start,
          endInSegment: located.evidence.span.end,
          matchMethod: located.evidence.repaired ? "normalised" : "exact",
          role: "statement",
          speaker: evidenceSpeaker(seg.speaker),
          confidence: seg.confidence ?? null,
        },
      };
    }
  }
  return null;
}

function isAssentMatch(text: string): "assent" | "hedged" | "none" {
  const norm = normalise(text).normalised;
  const { assentLexicon, hedgeWords } = config.multisourceGuard;
  const hasHedge = hedgeWords.some((h) => norm.includes(h));
  const hasAssent = assentLexicon.some((a) =>
    new RegExp(
      `(?:^|\\b)${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\b|$)`,
      "i",
    ).test(norm),
  );
  if (hasAssent && hasHedge) return "hedged";
  if (hasAssent) return "assent";
  if (hasHedge) return "hedged";
  return "none";
}

function findAssentSegment(
  segments: GuardSegment[],
  proposalSeg: GuardSegment,
): { segment: GuardSegment; quality: "assent" | "hedged" } | null {
  const propIdx = segments.findIndex((s) => s.id === proposalSeg.id);
  if (propIdx < 0) return null;
  const propEnd = proposalSeg.endedMs ?? null;
  const windowMs = config.multisourceGuard.assentWindowMs;

  for (let i = propIdx + 1; i < segments.length; i++) {
    const seg = segments[i]!;
    if (seg.speaker === "client") {
      if (
        propEnd !== null &&
        seg.startedMs !== null &&
        seg.startedMs !== undefined &&
        seg.startedMs - propEnd > windowMs
      ) {
        return null;
      }
      const match = isAssentMatch(seg.text);
      if (match === "none") return null; // client changed the subject
      return { segment: seg, quality: match };
    }
  }
  return null;
}

function hasVagueHitForSlot(text: string, slot: string): boolean {
  const prepared = prepareText(text);
  const { ruleHits } = runRules(prepared);
  return ruleHits.some((h) => h.isVague && h.slot === slot);
}

/**
 * Multi-source Assumption Guard (guard-multisource-spec.md sections 2–4).
 * Rule order: G7 -> G1 -> G8 -> G9 -> G10 -> G2 -> G3 -> G4.
 */
export function guardSourceFindings(
  source: GuardSourceContext,
  proposals: ProposedFinding[],
): GuardSourceResult {
  const actions: GuardV2Action[] = [];
  const findings: VerifiedFinding[] = [];
  const counts = {
    quotesChecked: 0,
    exact: 0,
    repaired: 0,
    downgraded: 0,
    removed: 0,
  };

  const recordAction = (entry: GuardV2Action) => {
    actions.push(entry);
    if (entry.action === "repaired") counts.repaired++;
    if (entry.action === "downgraded") counts.downgraded++;
    if (entry.action === "removed") counts.removed++;
  };

  for (const prop of proposals) {
    // G4: Missing / assumption items from model are ignored here
    if (prop.label === "missing" || prop.label === "assumption") {
      recordAction({
        rule: "G4",
        action: "removed",
        slot: prop.slot,
        quote: "",
        note: "Missing is computed by code",
      });
      continue;
    }

    // G7: Forbidden source author (system)
    if (source.author === "system") {
      recordAction({
        rule: "G7",
        action: "removed",
        slot: prop.slot,
        quote: prop.quotes[0]?.quote ?? "",
        note: "Not the client's words",
      });
      continue;
    }

    // G1: Locate up to 3 quotes in the SAME source only
    const locatedItems: {
      segment: GuardSegment;
      evidence: VerifiedEvidence;
    }[] = [];
    let g1Failed = false;
    for (const q of prop.quotes.slice(0, 3)) {
      counts.quotesChecked++;
      const found = locateInSource(source.segments, q.segmentId, q.quote);
      if (!found) {
        g1Failed = true;
        recordAction({
          rule: "G1",
          action: "removed",
          slot: prop.slot,
          quote: q.quote,
          note: "Quote not found in the cited source",
        });
        break;
      }
      if (found.evidence.matchMethod === "exact") {
        counts.exact++;
      } else {
        recordAction({
          rule: "G1",
          action: "repaired",
          slot: prop.slot,
          quote: found.evidence.quote,
          note: "Repaired formatting to exact segment text",
        });
      }
      locatedItems.push(found);
    }
    if (g1Failed || locatedItems.length === 0) continue;

    // G7: Reject any finding resting on a `system` segment (e.g., portal question line).
    if (locatedItems.some((l) => l.segment.speaker === "system")) {
      recordAction({
        rule: "G7",
        action: "removed",
        slot: prop.slot,
        quote:
          locatedItems.find((l) => l.segment.speaker === "system")?.evidence
            .quote ?? locatedItems[0]!.evidence.quote,
        note: "Not the client's words",
      });
      continue;
    }

    let label: "confirmed" | "unclear" = prop.label;
    let reason = prop.reason;
    let agreedOnCall = false;
    const isAudio = AUDIO_KINDS.has(source.kind);

    // Portal "not sure yet" answers must remain Unclear.
    if (
      source.kind === "portal_answer" &&
      label === "confirmed" &&
      locatedItems.some((l) => /\bnot\s+sure\s+yet\b/i.test(l.evidence.quote))
    ) {
      label = "unclear";
      reason = "Client not sure yet";
      recordAction({
        rule: "G3",
        action: "downgraded",
        slot: prop.slot,
        quote: locatedItems[0]!.evidence.quote,
        note: reason,
      });
    }

    // G7 (non-audio `you` message) & G8/G9 (speaker check & assent on call)
    const hasYouOnly =
      locatedItems.every((l) => l.segment.speaker === "you") ||
      (source.author === "you" && !isAudio);

    if (hasYouOnly) {
      if (isAudio && locatedItems.length === 1) {
        const proposalSeg = locatedItems[0]!.segment;
        const proposalEv = locatedItems[0]!.evidence;
        const claimErr = unsupportedClaim(prop.summary, proposalSeg.text);
        const proposalVague = hasVagueHitForSlot(proposalEv.quote, prop.slot);
        const assent =
          !claimErr && !proposalVague
            ? findAssentSegment(source.segments, proposalSeg)
            : null;

        if (assent && assent.quality === "assent") {
          // G9 confirmed: proposal + assent
          proposalEv.role = "proposal";
          locatedItems.push({
            segment: assent.segment,
            evidence: {
              segmentId: assent.segment.id,
              quote: assent.segment.text,
              startInSegment: 0,
              endInSegment: assent.segment.text.length,
              matchMethod: "exact",
              role: "assent",
              speaker: evidenceSpeaker(assent.segment.speaker),
              confidence: assent.segment.confidence ?? null,
            },
          });
          label = "confirmed";
          reason = "Agreed on call";
          agreedOnCall = true;
        } else if (assent && assent.quality === "hedged") {
          // G9 hedged -> Unclear
          label = "unclear";
          reason = "Client did not clearly agree";
          recordAction({
            rule: "G9",
            action: "downgraded",
            slot: prop.slot,
            quote: assent.segment.text,
            note: "Client did not clearly agree",
          });
        } else {
          // G8 removes proposal
          recordAction({
            rule: "G8",
            action: "removed",
            slot: prop.slot,
            quote: proposalEv.quote,
            note: "Said by you, not the client",
          });
          continue;
        }
      } else {
        recordAction({
          rule: isAudio ? "G8" : "G7",
          action: "removed",
          slot: prop.slot,
          quote: locatedItems[0]!.evidence.quote,
          note: isAudio
            ? "Said by you, not the client"
            : "Not the client's words",
        });
        continue;
      }
    } else if (
      isAudio &&
      label === "confirmed" &&
      locatedItems.every((l) => l.segment.speaker === "unknown")
    ) {
      label = "unclear";
      reason = "Speaker not identified";
      recordAction({
        rule: "G8",
        action: "downgraded",
        slot: prop.slot,
        quote: locatedItems[0]!.evidence.quote,
        note: "Speaker not identified",
      });
    }

    // G10: Confidence floor (only when resting on low-confidence segments without a high/plain-text supporter)
    const { high, low } = config.multisourceGuard.confidence;
    const hasSolidSupport = locatedItems.some(
      (l) => l.segment.confidence == null || l.segment.confidence >= high,
    );
    if (!hasSolidSupport) {
      const maxConf = Math.max(
        ...locatedItems.map((l) => l.segment.confidence ?? 0),
      );
      if (maxConf < low) {
        recordAction({
          rule: "G10",
          action: "removed",
          slot: prop.slot,
          quote: locatedItems[0]!.evidence.quote,
          note: "Text too uncertain to use",
        });
        continue;
      }
      if (maxConf < high && label === "confirmed") {
        label = "unclear";
        reason = "Low-confidence text: please check";
        recordAction({
          rule: "G10",
          action: "downgraded",
          slot: prop.slot,
          quote: locatedItems[0]!.evidence.quote,
          note: "Low-confidence text: please check",
        });
      }
    }

    // G2: Claim support against combined normalised text of cited segments
    // G9 (portal): if an unsupported token only appears in the preceding system question,
    // treat it as assent to the freelancer's wording rather than a Confirmed client fact.
    const combinedSupport = locatedItems.map((l) => l.segment.text).join(" ");
    const unsupported = unsupportedClaim(prop.summary, combinedSupport);
    if (unsupported && label === "confirmed") {
      const firstSegIdx = source.segments.findIndex(
        (s) => s.id === locatedItems[0]!.segment.id,
      );
      const prevQuestion =
        source.kind === "portal_answer" && firstSegIdx > 0
          ? source.segments
              .slice(0, firstSegIdx)
              .reverse()
              .find((s) => s.speaker === "system")
          : undefined;
      const inQuestionOnly =
        prevQuestion !== undefined &&
        !unsupportedClaim(
          prop.summary,
          `${combinedSupport} ${prevQuestion.text}`,
        );

      if (inQuestionOnly) {
        label = "unclear";
        reason = "Client agreed to your wording; confirm the details";
        recordAction({
          rule: "G9",
          action: "downgraded",
          slot: prop.slot,
          quote: locatedItems[0]!.evidence.quote,
          note: reason,
        });
      } else {
        label = "unclear";
        reason = `Adds detail the client didn't state (${unsupported})`;
        recordAction({
          rule: "G2",
          action: "downgraded",
          slot: prop.slot,
          quote: locatedItems[0]!.evidence.quote,
          note: reason,
        });
      }
    }

    // G3: Vague terms / ambiguous dates
    if (
      label === "confirmed" &&
      locatedItems.some((l) => hasVagueHitForSlot(l.evidence.quote, prop.slot))
    ) {
      label = "unclear";
      reason = "Quote contains vague wording";
      recordAction({
        rule: "G3",
        action: "downgraded",
        slot: prop.slot,
        quote: locatedItems[0]!.evidence.quote,
        note: reason,
      });
    }

    findings.push({
      slot: prop.slot,
      label,
      summary: prop.summary,
      reason,
      evidence: locatedItems.map((l) => l.evidence),
      ...(agreedOnCall ? { agreedOnCall: true } : {}),
    });
  }

  return { findings, actions, counts };
}
