import type { ChecklistEntry } from "@briefready/contracts";
import type { BriefSnapshot } from "./snapshot";

export type FieldDiff = {
  sectionId: string;
  fieldId: string;
  label: string;
  kind: "added" | "removed" | "changed";
  before: string | null;
  after: string | null;
  beforeItemVersionIds: string[];
  afterItemVersionIds: string[];
};

export type SnapshotDiff = {
  fields: FieldDiff[];
  checklist: { added: ChecklistEntry[]; removed: ChecklistEntry[] };
  notCovered: { added: string[]; removed: string[] };
};

function confirmedFields(snapshot: BriefSnapshot) {
  const versionOf = new Map(
    snapshot.items.map((i) => [i.itemId, i.itemVersionId]),
  );
  return new Map(
    snapshot.brief.sections.flatMap((section) =>
      section.fields
        .filter((f) => f.status === "confirmed")
        .map(
          (f) =>
            [
              f.id,
              {
                sectionId: section.id,
                label: f.label,
                value: f.value,
                versions: f.sourceItemIds
                  .map((id) => versionOf.get(id))
                  .filter((v): v is string => Boolean(v)),
              },
            ] as const,
        ),
    ),
  );
}

/** A pure comparison of two snapshots; the UI links each change to its item versions. */
export function diffSnapshots(
  a: BriefSnapshot,
  b: BriefSnapshot,
): SnapshotDiff {
  const before = confirmedFields(a);
  const after = confirmedFields(b);
  const fields: FieldDiff[] = [];
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const x = before.get(id);
    const y = after.get(id);
    if (x && y && x.value === y.value) continue;
    const ref = y ?? x!;
    fields.push({
      sectionId: ref.sectionId,
      fieldId: id,
      label: ref.label,
      kind: !x ? "added" : !y ? "removed" : "changed",
      before: x?.value ?? null,
      after: y?.value ?? null,
      beforeItemVersionIds: x?.versions ?? [],
      afterItemVersionIds: y?.versions ?? [],
    });
  }
  const texts = (s: BriefSnapshot) => new Set(s.checklist.map((c) => c.text));
  const had = texts(a);
  const has = texts(b);
  const gone = new Set(a.brief.notCovered);
  const now = new Set(b.brief.notCovered);
  return {
    fields,
    checklist: {
      added: b.checklist.filter((c) => !had.has(c.text)),
      removed: a.checklist.filter((c) => !has.has(c.text)),
    },
    notCovered: {
      added: b.brief.notCovered.filter((s) => !gone.has(s)),
      removed: a.brief.notCovered.filter((s) => !now.has(s)),
    },
  };
}
