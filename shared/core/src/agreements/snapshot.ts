import type {
  Brief,
  ChecklistEntry,
  DetectedType,
  Item,
  SlotId,
} from "@briefready/contracts";
import { createHash } from "node:crypto";
import { composeBrief, composeChecklist } from "../compose";

/** What a signed or sent brief version stores: self-contained, never a pointer to mutable rows. */
export type BriefSnapshot = {
  brief: Brief;
  checklist: ChecklistEntry[];
  /** The confirmed item versions this brief was built from. */
  items: { itemId: string; itemVersionId: string; slot: string }[];
};

export type SnapshotItem = {
  id: string;
  itemVersionId: string;
  slot: SlotId;
  label: Item["label"];
  summary: string;
  /** The client's own words behind the item. */
  quote: string;
};

/** Only confirmed items go into an agreement (rule G6). */
export function buildSnapshot(input: {
  items: SnapshotItem[];
  activeSlots: SlotId[];
  types: DetectedType[];
  standardTerms: string[];
}): BriefSnapshot {
  const confirmed = input.items.filter((i) => i.label === "confirmed");
  const asItems = confirmed.map(
    (i) =>
      ({
        id: i.id,
        slot: i.slot,
        slotName: i.slot,
        label: i.label,
        originalLabel: i.label,
        summary: i.summary,
        reason: "",
        evidence: [{ quote: i.quote }],
        vagueTerms: [],
        origin: "model",
        overridden: false,
      }) as unknown as Item,
  );
  return {
    brief: composeBrief(
      asItems,
      input.activeSlots,
      input.types,
      input.standardTerms,
    ),
    checklist: composeChecklist(asItems),
    items: confirmed.map((i) => ({
      itemId: i.id,
      itemVersionId: i.itemVersionId,
      slot: i.slot,
    })),
  };
}

const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, v]) => [k, canonical(v)]),
        )
      : value;

/** sha256 of the snapshot with its keys in a fixed order. */
export const snapshotHash = (snapshot: BriefSnapshot) =>
  createHash("sha256")
    .update(JSON.stringify(canonical(snapshot)))
    .digest("hex");
