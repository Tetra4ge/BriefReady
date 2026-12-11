import { config } from "@briefready/config";
import { slot } from "@briefready/core/checklists";
import type {
  Brief,
  ChecklistEntry,
  DetectedType,
  Item,
  SlotId,
} from "@briefready/contracts";
import { splitList } from "@briefready/core/text";
import { slotLabel } from "./readiness";

export const TYPE_NAMES: Record<DetectedType["type"], string> = {
  website: "Website",
  mobile_app: "Mobile app",
  design_branding: "Design",
  software_automation: "Software",
};

/** Rule G6: values come from Confirmed items only. */
export function composeBrief(
  items: Item[],
  activeSlots: SlotId[],
  types: DetectedType[],
  standardTerms: string[],
): Brief {
  const sections = config.app.briefSections.flatMap((section) => {
    const fields = section.slots
      .filter((id) => activeSlots.includes(id))
      .map((id) => {
        const own = items.filter((i) => i.slot === id);
        const confirmed = own.filter((i) => i.label === "confirmed");
        const [wording] = own
          .filter((i) => i.label === "unclear")
          .flatMap((i) => i.evidence.map((e) => e.quote))
          .sort((a, b) => a.length - b.length);
        return {
          id,
          label: slot(id).name,
          value:
            confirmed.map((i) => i.summary).join("; ") || "To be confirmed",
          status: confirmed.length
            ? ("confirmed" as const)
            : ("to_be_confirmed" as const),
          ...(wording && { clientWording: wording }),
          sourceItemIds: confirmed.map((i) => i.id),
        };
      });
    return fields.length
      ? [{ id: section.id, title: section.title, fields }]
      : [];
  });

  const deliverable = items.find(
    (i) => i.slot === "deliverables" && i.label === "confirmed",
  )?.summary;
  const type = types[0] && TYPE_NAMES[types[0].type];
  const subject =
    deliverable && deliverable.length > 60
      ? `${deliverable.slice(0, 59)}…`
      : (deliverable ?? type);

  return {
    title: subject ? `Project brief: ${subject}` : "Project brief",
    sections,
    notCovered: activeSlots.filter((id) => slotLabel(items, id) === "missing"),
    standardTerms,
    assumptions: items
      .filter((i) => i.label === "assumption")
      .map((i) => `${i.slotName}: ${i.summary}`),
  };
}

export function composeChecklist(items: Item[]): ChecklistEntry[] {
  return items.flatMap((item) => {
    if (item.label !== "confirmed" || !slot(item.slot).checklistable) return [];
    const prefix = config.app.checklistPrefixes[item.slot] ?? item.slotName;
    const quote = item.evidence[0]?.quote;
    const parts = quote ? splitList(quote) : [item.summary];
    return parts.map((part, i) => ({
      id: `check-${item.id}-${i}`,
      text: `${prefix}: ${part}`,
      sourceItemId: item.id,
    }));
  });
}
