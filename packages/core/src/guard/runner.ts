import { resolveChecklist, slot, slotById } from "@briefready/core/checklists";
import {
  ProjectType,
  type DetectedType,
  type Evidence,
  type GuardReport,
  type Item,
  type ModelItem,
  type ModelOutput,
  type RuleHit,
  type SlotId,
  type TypeHint,
} from "@briefready/contracts";
import { overlaps, type PreparedText } from "@briefready/core/text";
import { unsupportedClaim } from "./claims";
import {
  addVagueTerm,
  downgrade,
  itemId,
  missingItem,
  refOf,
  vagueReason,
} from "./items";
import { locateQuote } from "./quote-matcher";
import { emptyReport, record } from "./report";

export type Guarded = {
  items: Item[];
  projectTypes: DetectedType[];
  activeSlots: SlotId[];
  /** Ids of rule hits accepted as not vague in context. */
  dismissed: string[];
  report: GuardReport;
};

type Context = {
  text: PreparedText;
  hits: RuleHit[];
  dismissed: Set<string>;
  report: GuardReport;
};

/** G1 with its counting. */
function locate(ctx: Context, quote: string, cited: number) {
  ctx.report.quotesChecked++;
  const located = locateQuote(ctx.text, quote, cited);
  if (located.found && !located.evidence.repaired) ctx.report.exact++;
  return located;
}

function guardTypes(
  ctx: Context,
  output: ModelOutput,
  hints: TypeHint[],
): DetectedType[] {
  const types: DetectedType[] = [];
  for (const proposed of output.projectTypes) {
    const type = ProjectType.safeParse(proposed.type);
    if (!type.success) {
      record(
        ctx.report,
        "G7",
        "removed",
        "",
        proposed.type,
        "Unknown decision type",
      );
      continue;
    }
    const located = locate(ctx, proposed.quote, proposed.sentenceId);
    if (!located.found)
      record(ctx.report, "G1", "removed", "", proposed.quote, located.note);
    else if (!types.some((t) => t.type === type.data)) {
      types.push({
        type: type.data,
        evidence: [located.evidence],
        source: "model",
      });
    }
  }
  return types.length
    ? types
    : hints.map(({ type }) => ({ type, evidence: [], source: "rule" }));
}

function acceptedDismissals(ctx: Context, output: ModelOutput) {
  for (const { ruleHitId, reason } of output.dismissedHits) {
    const hit = ctx.hits.find((h) => h.id === ruleHitId);
    // severity-2 hits can never be dismissed
    if (
      !hit?.isVague ||
      hit.severity !== 1 ||
      !reason.trim() ||
      ctx.dismissed.has(hit.id)
    )
      continue;
    ctx.dismissed.add(hit.id);
    const note = `«${hit.text}» judged specific in context: «${reason.trim()}»`;
    record(ctx.report, "G3", "dismissed", hit.slot, hit.text, note);
  }
}

/** Vague signals inside the item's own evidence, for its own decision. */
function vagueSignals(ctx: Context, item: Item, modelTerms: string[]) {
  for (const evidence of item.evidence) {
    for (const hit of ctx.hits) {
      if (
        hit.isVague &&
        hit.slot === item.slot &&
        !ctx.dismissed.has(hit.id) &&
        overlaps(hit.span, evidence.span)
      ) {
        addVagueTerm(item, refOf(hit));
      }
    }
    for (const term of modelTerms) {
      const located = locateQuote(ctx.text, term, evidence.sentenceId);
      if (!located.found || !overlaps(located.evidence.span, evidence.span))
        continue;
      const span = located.evidence.span;
      // a word the rules assign to another decision (or that was dismissed) does not count here
      const elsewhere = ctx.hits.some(
        (h) =>
          overlaps(h.span, span) &&
          (h.slot !== item.slot || ctx.dismissed.has(h.id)),
      );
      if (!elsewhere)
        addVagueTerm(item, { term: located.evidence.quote, span });
    }
  }
}

function sentencesOf(text: PreparedText, evidence: Evidence) {
  return text.sentences
    .filter((s) => overlaps(s, evidence.span))
    .map((s) => s.text)
    .join(" ");
}

function evidenceItem(
  ctx: Context,
  proposed: ModelItem,
  id: SlotId,
  evidence: Evidence,
): Item {
  const item: Item = {
    ...missingItem(id, "model"),
    id: itemId(id, evidence.span.start),
    label: proposed.label,
    originalLabel: proposed.label,
    summary: proposed.summary.trim() || evidence.quote,
    reason: proposed.reason.trim() || "Stated in the request",
    evidence: [evidence],
  };
  if (evidence.repaired) {
    const note = "Quote matched after fixing spacing or punctuation";
    record(
      ctx.report,
      "G1",
      "repaired",
      id,
      evidence.proposedQuote ?? "",
      note,
    );
    item.guard = { action: "repaired", rules: ["G1"], note };
  }
  if (item.label === "confirmed") {
    const token = unsupportedClaim(
      item.summary,
      sentencesOf(ctx.text, evidence),
    );
    if (token)
      downgrade(
        ctx.report,
        item,
        "G2",
        `Adds detail the client didn't state: «${token}»`,
      );
  }
  vagueSignals(ctx, item, proposed.vagueTerms);
  const [vague] = item.vagueTerms;
  if (item.label === "confirmed" && vague) {
    downgrade(ctx.report, item, "G3", vagueReason(vague.term));
  }
  return item;
}

/** Items sharing a slot and overlapping evidence become one; the safer label wins. */
function mergeDuplicates(items: Item[]): Item[] {
  const merged: Item[] = [];
  for (const item of items) {
    const twin = merged.find(
      (m) =>
        m.slot === item.slot &&
        (item.evidence.length
          ? m.evidence.some((a) =>
              item.evidence.some((b) => overlaps(a.span, b.span)),
            )
          : !m.evidence.length),
    );
    if (!twin) {
      merged.push(item);
      continue;
    }
    const [keep, drop] =
      item.label === "unclear" && twin.label !== "unclear"
        ? [item, twin]
        : [twin, item];
    for (const e of drop.evidence) {
      if (
        !keep.evidence.some(
          (k) => k.span.start === e.span.start && k.span.end === e.span.end,
        )
      ) {
        keep.evidence.push(e);
      }
    }
    for (const v of drop.vagueTerms) addVagueTerm(keep, v);
    merged[merged.indexOf(twin)] = keep;
  }
  return merged;
}

/** The Assumption Guard: G7, G1, G2, G3 and G4 over what the model proposed. */
export function runGuard(
  text: PreparedText,
  output: ModelOutput,
  hits: RuleHit[],
  hints: TypeHint[],
): Guarded {
  const ctx: Context = {
    text,
    hits,
    dismissed: new Set(),
    report: emptyReport(),
  };
  const projectTypes = guardTypes(ctx, output, hints);
  const active = new Set(resolveChecklist(projectTypes.map((t) => t.type)));
  acceptedDismissals(ctx, output);

  const items: Item[] = [];
  const absent: { proposed: ModelItem; id: SlotId }[] = [];
  for (const proposed of output.items) {
    const known = slotById.get(proposed.slot);
    if (!known) {
      record(
        ctx.report,
        "G7",
        "removed",
        "",
        proposed.summary || proposed.slot,
        "Unknown decision type",
      );
      continue;
    }
    const id = known.id;
    if (
      proposed.label === "missing" ||
      (proposed.label === "unclear" && !proposed.quote.trim())
    ) {
      absent.push({ proposed, id });
      continue;
    }
    if (!proposed.quote.trim()) {
      record(
        ctx.report,
        "G1",
        "removed",
        id,
        proposed.summary,
        "No quote given",
      );
      continue;
    }
    const located = locate(ctx, proposed.quote, proposed.sentenceId);
    if (!located.found) {
      record(ctx.report, "G1", "removed", id, proposed.quote, located.note);
      continue;
    }
    // the client mentioned it, so the decision matters even outside the checklist
    active.add(id);
    items.push(evidenceItem(ctx, proposed, id, located.evidence));
  }

  for (const { proposed, id } of absent) {
    if (!active.has(id)) {
      record(
        ctx.report,
        "G7",
        "removed",
        id,
        proposed.summary,
        "Not a decision in this project type",
      );
    } else if (items.some((i) => i.slot === id && i.evidence.length)) {
      record(
        ctx.report,
        "G4",
        "removed",
        id,
        proposed.summary,
        "Already covered by evidence",
      );
    } else {
      const located = proposed.quote.trim()
        ? locate(ctx, proposed.quote, proposed.sentenceId)
        : undefined;
      if (located?.found) {
        const note = "Client did mention this";
        record(ctx.report, "G4", "repaired", id, proposed.quote, note);
        const item = evidenceItem(
          ctx,
          { ...proposed, label: "unclear", reason: note },
          id,
          located.evidence,
        );
        item.guard = { action: "repaired", rules: ["G4"], note };
        items.push(item);
      } else {
        items.push(missingItem(id, "model"));
      }
    }
  }

  return {
    items: mergeDuplicates(items),
    projectTypes,
    activeSlots: resolveChecklist(
      projectTypes.map((t) => t.type),
      [...active].filter((id) => slot(id).id !== "project_type"),
    ),
    dismissed: [...ctx.dismissed],
    report: ctx.report,
  };
}
