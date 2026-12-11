import type { Item, Readiness, SlotId } from "@briefready/contracts";

/** A slot is Confirmed only if something in it is Confirmed and nothing is Unclear. */
export function slotLabel(
  items: Item[],
  slot: SlotId,
): "confirmed" | "unclear" | "missing" {
  const labels = items.filter((i) => i.slot === slot).map((i) => i.label);
  if (labels.includes("unclear")) return "unclear";
  return labels.includes("confirmed") ? "confirmed" : "missing";
}

export function readiness(items: Item[], activeSlots: SlotId[]): Readiness {
  const labels = activeSlots.map((slot) => slotLabel(items, slot));
  const count = (label: string) => labels.filter((l) => l === label).length;
  const confirmed = count("confirmed");
  return {
    confirmed,
    unclear: count("unclear"),
    missing: count("missing"),
    total: activeSlots.length,
    percent: activeSlots.length
      ? Math.round((confirmed / activeSlots.length) * 100)
      : 0,
  };
}
