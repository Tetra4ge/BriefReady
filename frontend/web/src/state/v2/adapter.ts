import type {
  AnalysisResult,
  Item as V1Item,
  Label,
  Question as V1Question,
  Readiness,
  SlotId,
} from "@briefready/contracts";
import type {
  Item as V2Item,
  Project as V2Project,
  Question as V2Question,
} from "@briefready/contracts/v2";
import { slotById } from "@briefready/core/checklists";
import { composeBrief, composeChecklist } from "@briefready/core/compose";
import type { z } from "zod";

export type V2ItemDto = z.infer<typeof V2Item>;
export type V2QuestionDto = z.infer<typeof V2Question>;
export type V2ProjectDto = z.infer<typeof V2Project>;

export type AdaptedEvidence = {
  segmentId: string;
  sourceId: string;
  quote: string;
  start: number;
  end: number;
  matchMethod: string;
};

/** Adapts a v2 API item DTO into the v1 Item shape used by existing UI components. */
export function adaptV2ItemToV1(item: V2ItemDto): V1Item {
  const slotId = item.slot as SlotId;
  const slotDef = slotById.get(slotId);
  return {
    id: item.id,
    slot: slotId,
    slotName: slotDef?.name ?? item.slot,
    label: item.current.label,
    originalLabel: item.current.label,
    summary: item.current.summary,
    reason: item.current.reason,
    evidence: item.current.evidence.map((ev) => ({
      source: "request" as const,
      quote: ev.quote,
      span: { start: ev.start, end: ev.end },
      sentenceId: 1,
      repaired: ev.matchMethod !== "exact",
    })),
    vagueTerms: [],
    origin: item.current.origin as V1Item["origin"],
    guard: {
      action: item.current.overridden ? "repaired" : "passed",
      rules: [],
      note: item.current.overridden ? "Changed by you" : "",
    },
    overridden: item.current.overridden,
  };
}

/** Adapts a v2 API question DTO into the v1 Question shape. */
export function adaptV2QuestionToV1(question: V2QuestionDto): V1Question {
  const tier =
    question.tier === "ask_first" ||
    question.tier === "next" ||
    question.tier === "later"
      ? question.tier
      : "next";
  return {
    id: question.id,
    text: question.text,
    ...(question.slot ? { slot: question.slot as SlotId } : {}),
    itemIds: [],
    ...(question.tensionId ? { tensionId: question.tensionId } : {}),
    score: Math.max(0, 100 - question.position),
    tier,
    why: question.why,
    textSource: question.userEdited ? "template" : "model",
  };
}

/** Computes readiness counts from visible v2 items (assumptions excluded). */
export function computeV2Readiness(
  items: V2ItemDto[],
  activeSlots: string[],
): Readiness {
  const visible = items.filter((item) => !item.hidden && !item.isAssumption);
  const bySlot = new Map<string, Label[]>();
  for (const item of visible) {
    const list = bySlot.get(item.slot) ?? [];
    list.push(item.current.label);
    bySlot.set(item.slot, list);
  }

  let confirmed = 0;
  let unclear = 0;
  let missing = 0;

  for (const slot of activeSlots) {
    const labels = bySlot.get(slot) ?? [];
    if (labels.includes("unclear")) unclear++;
    else if (labels.includes("confirmed")) confirmed++;
    else missing++;
  }

  const total = activeSlots.length;
  return {
    confirmed,
    unclear,
    missing,
    total,
    percent: total > 0 ? Math.round((confirmed / total) * 100) : 0,
  };
}

/** Formats screen-reader & toast summary messages for completed analysis runs. */
export function summarizeRunChange(
  itemChanges: number,
  confirmedCount = 0,
  sourceLabel = "the client's reply",
): { announcement: string; toast: string } {
  const announcement =
    itemChanges === 1
      ? "Analysis complete: 1 item changed"
      : `Analysis complete: ${itemChanges} items changed`;

  const toast =
    confirmedCount > 0
      ? `${confirmedCount} ${confirmedCount === 1 ? "item" : "items"} confirmed from ${sourceLabel}`
      : announcement;

  return { announcement, toast };
}

/** Shapes v2 API data for reuse with v1 Review, Questions, Brief, and Checklist tabs. */
/** Shapes v2 API data for reuse with v1 Review, Questions, Brief, and Checklist tabs. */
export function adaptV2ProjectView(input: {
  project: V2ProjectDto;
  items: V2ItemDto[];
  questions: V2QuestionDto[];
}) {
  const visibleItems = input.items.filter((item) => !item.hidden);
  return {
    items: visibleItems.map(adaptV2ItemToV1),
    questions: [...input.questions]
      .sort((a, b) => a.position - b.position)
      .map(adaptV2QuestionToV1),
    readiness: computeV2Readiness(input.items, input.project.activeSlots),
    evidenceByItemId: new Map<string, AdaptedEvidence[]>(
      visibleItems.map((item) => [
        item.id,
        item.current.evidence.map((ev) => ({
          segmentId: ev.segmentId,
          sourceId: ev.sourceId,
          quote: ev.quote,
          start: ev.start,
          end: ev.end,
          matchMethod: ev.matchMethod,
        })),
      ]),
    ),
  };
}

/**
 * Builds a complete v1 AnalysisResult from v2 API DTOs so the existing v1
 * ReviewTab, QuestionsTab, BriefTab, and ChecklistTab can be reused unchanged.
 */
export function adaptV2ToAnalysisResult(input: {
  project: V2ProjectDto;
  items: V2ItemDto[];
  questions: V2QuestionDto[];
  standardTerms?: string[];
}): AnalysisResult {
  const adapted = adaptV2ProjectView(input);
  const activeSlots = input.project.activeSlots as SlotId[];
  const projectTypes = input.project.projectTypes.map((type) => ({
    type,
    evidence: [],
    source: "model" as const,
  }));
  const standardTerms = input.standardTerms ?? [];
  const assumptions = input.items
    .filter((item) => !item.hidden && item.isAssumption)
    .map((item) => ({
      slot: item.slot as SlotId,
      text: item.current.summary,
    }));

  const brief = composeBrief({
    items: adapted.items,
    activeSlots,
    projectTypes,
    standardTerms,
    assumptions,
  });
  const checklist = composeChecklist(adapted.items);

  return {
    requestId: input.project.id,
    originalText: "",
    sentences: [],
    projectTypes,
    activeSlots,
    items: adapted.items,
    ruleHits: [],
    tensions: [],
    questions: adapted.questions,
    brief,
    checklist,
    readiness: adapted.readiness,
    guardReport: {
      quotesChecked: 0,
      exact: 0,
      repaired: 0,
      downgraded: 0,
      removed: 0,
      addedMissing: 0,
      addedFromRules: 0,
      dismissedHits: 0,
      entries: [],
    },
    standardTerms,
    warnings: [],
    meta: {
      mode: "full",
      model: "",
      promptVersion: "v2",
      appVersion: "2.0.0",
      timings: {
        rules: 0,
        llm: 0,
        parse: 0,
        guard: 0,
        gaps: 0,
        questions: 0,
        compose: 0,
        total: 0,
      },
      retried: false,
    },
  };
}
