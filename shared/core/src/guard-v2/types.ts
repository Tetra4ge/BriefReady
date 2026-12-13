import type { Label, SlotId } from "@briefready/contracts";
import type {
  EvidenceRole,
  MatchMethod,
  SourceAuthor,
  SourceKind,
  Speaker,
} from "@briefready/contracts/v2";
import type { z } from "zod";

export type SourceAuthorVal = z.infer<typeof SourceAuthor>;
export type SourceKindVal = z.infer<typeof SourceKind>;
export type SpeakerVal = z.infer<typeof Speaker>;
export type MatchMethodVal = z.infer<typeof MatchMethod>;
export type EvidenceRoleVal = z.infer<typeof EvidenceRole>;

/** Portal question text is a "system" segment: it is never stored or cited as evidence. */
export type GuardSpeaker = SpeakerVal | "system";

export type GuardSegment = {
  id: string;
  position: number;
  text: string;
  speaker: GuardSpeaker;
  startedMs?: number | null;
  endedMs?: number | null;
  confidence?: number | null;
};

export type GuardSourceContext = {
  id: string;
  kind: SourceKindVal;
  author: SourceAuthorVal;
  segments: GuardSegment[];
};

export type ProposedSpan = {
  segmentId: string;
  quote: string;
};

export type ProposedFinding = {
  slot: SlotId;
  label: Label;
  summary: string;
  reason: string;
  quotes: ProposedSpan[];
};

export type VerifiedEvidence = {
  segmentId: string;
  quote: string;
  startInSegment: number;
  endInSegment: number;
  matchMethod: MatchMethodVal;
  role: EvidenceRoleVal;
  speaker: SpeakerVal;
  confidence: number | null;
};

export type VerifiedFinding = {
  slot: SlotId;
  label: Exclude<Label, "missing">;
  summary: string;
  reason: string;
  evidence: VerifiedEvidence[];
  agreedOnCall?: boolean;
};

export type GuardV2Action = {
  rule: "G1" | "G2" | "G3" | "G4" | "G7" | "G8" | "G9" | "G10";
  action: "passed" | "repaired" | "downgraded" | "removed";
  slot: SlotId;
  quote: string;
  note: string;
};

export type GuardSourceResult = {
  findings: VerifiedFinding[];
  actions: GuardV2Action[];
  counts: {
    quotesChecked: number;
    exact: number;
    repaired: number;
    downgraded: number;
    removed: number;
  };
};
