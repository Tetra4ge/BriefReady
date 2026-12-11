import { z } from "zod";

export const Label = z.enum(["confirmed", "unclear", "missing", "assumption"]);
export const Origin = z.enum(["model", "rule", "checklist", "user"]);
export const GuardAction = z.enum([
  "passed",
  "repaired",
  "downgraded",
  "removed",
  "added",
  "dismissed",
]);
export const GuardRule = z.enum(["G1", "G2", "G3", "G4", "G5", "G6", "G7"]);
export const EvidenceSource = z.enum(["request", "reply"]);
export const RuleHitKind = z.enum(["vague_term", "date", "amount"]);
export const DateKind = z.enum([
  "explicit",
  "relative",
  "partial",
  "ambiguous_numeric",
  "festival",
]);
export const AmountKind = z.enum(["explicit", "range", "vague"]);
export const ProjectType = z.enum([
  "website",
  "mobile_app",
  "design_branding",
  "software_automation",
]);
export const QuestionTier = z.enum(["ask_first", "next", "later"]);
export const Mode = z.enum(["full", "rules-only", "demo", "recorded"]);
export const DegradedReason = z.enum([
  "provider_timeout",
  "provider_unavailable",
  "provider_rate_limited",
  "provider_blocked",
  "invalid_model_output",
  "forced",
]);
export const ApiErrorCode = z.enum([
  "EMPTY_INPUT",
  "TOO_SHORT",
  "TOO_LONG",
  "INVALID_BODY",
  "RATE_LIMITED",
  "INTERNAL",
]);
export const LexiconCategory = z.enum([
  "style",
  "time",
  "budget",
  "scope",
  "quality",
]);
/** Order is the dependency order of the slot registry. */
export const SlotId = z.enum([
  "project_type",
  "deliverables",
  "goal",
  "features",
  "pages",
  "platforms",
  "formats_sizes",
  "concepts_count",
  "users_roles",
  "accounts_auth",
  "backend_data",
  "integrations_data",
  "style",
  "deadline",
  "budget",
  "content_owner",
  "approver",
  "acceptance",
  "revisions",
  "domain_hosting",
  "environment_hosting",
  "store_publishing",
  "usage_rights_source_files",
  "maintenance",
]);

export type Label = z.infer<typeof Label>;
export type Origin = z.infer<typeof Origin>;
export type GuardAction = z.infer<typeof GuardAction>;
export type GuardRule = z.infer<typeof GuardRule>;
export type EvidenceSource = z.infer<typeof EvidenceSource>;
export type RuleHitKind = z.infer<typeof RuleHitKind>;
export type DateKind = z.infer<typeof DateKind>;
export type AmountKind = z.infer<typeof AmountKind>;
export type ProjectType = z.infer<typeof ProjectType>;
export type QuestionTier = z.infer<typeof QuestionTier>;
export type Mode = z.infer<typeof Mode>;
export type DegradedReason = z.infer<typeof DegradedReason>;
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;
export type LexiconCategory = z.infer<typeof LexiconCategory>;
export type SlotId = z.infer<typeof SlotId>;
