import { config } from "@briefready/config";
import type { ProjectType, Slot, SlotId } from "@briefready/contracts";

export const slotById = new Map<string, Slot>(
  config.slots.map((s) => [s.id, s]),
);
export const slot = (id: SlotId) => slotById.get(id)!;

/** Universal slots plus those of every type and any extra slot the client mentioned, in dependency order. */
export function resolveChecklist(
  types: ProjectType[],
  extra: SlotId[] = [],
): SlotId[] {
  const ids = types.length ? ["universal", ...types] : ["universal"];
  const slots = new Set<SlotId>(
    config.checklists.filter((c) => ids.includes(c.id)).flatMap((c) => c.slots),
  );
  if (!types.length) slots.add("project_type");
  for (const id of extra) slots.add(id);
  return [...slots].sort((a, b) => slot(a).order - slot(b).order);
}
