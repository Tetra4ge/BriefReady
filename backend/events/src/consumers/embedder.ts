import type { EventPayload } from "@briefready/contracts/v2";
import {
  LOCAL_EMBEDDING_MODEL,
  localEmbed,
  repeatOf,
} from "@briefready/core/memory";
import { embeddings, memory, sources, type Tx } from "@briefready/db";
import { createHash } from "node:crypto";
import type { EventHandler } from "../consumer";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/** A stable uuid for a piece of an entity (one section of a brief). */
const partId = (parent: string, part: string) => {
  const h = sha(`${parent}:${part}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

type Kind = "segment" | "item" | "brief";

/** Embeds one text unless this exact text was already embedded with this model. */
async function embed(
  tx: Tx,
  workspaceId: string,
  projectId: string,
  kind: Kind,
  entityId: string,
  text: string,
): Promise<number[]> {
  const vector = localEmbed(text);
  const hash = sha(text);
  if (
    await embeddings.isCurrent(tx, kind, entityId, LOCAL_EMBEDDING_MODEL, hash)
  )
    return vector;
  await embeddings.upsert(
    tx,
    workspaceId,
    kind,
    entityId,
    LOCAL_EMBEDDING_MODEL,
    vector,
    hash,
    projectId,
  );
  return vector;
}

export async function embedSource(
  tx: Tx,
  scope: { workspaceId: string; projectId: string },
  sourceId: string,
) {
  const detail = await sources.detail(tx, scope.projectId, sourceId);
  if (!detail) return;
  const vectors: number[][] = [];
  for (const segment of detail.segments)
    vectors.push(
      await embed(
        tx,
        scope.workspaceId,
        scope.projectId,
        "segment",
        segment.id,
        segment.text,
      ),
    );
  const others = await memory.projectSegmentVectors(
    tx,
    scope.projectId,
    LOCAL_EMBEDDING_MODEL,
    sourceId,
  );
  await memory.markRepeat(tx, sourceId, repeatOf(vectors, others));
}

export const embedderHandler: EventHandler = async (
  tx,
  { envelope, eventType, payload },
) => {
  const workspaceId = envelope.workspace_id;
  const projectId = envelope.project_id;
  if (!projectId) return;
  if (eventType === "source.ingested") {
    const p = payload as EventPayload<"source.ingested">;
    await embedSource(tx, { workspaceId, projectId }, p.sourceId);
  } else if (eventType === "items.changed") {
    const p = payload as EventPayload<"items.changed">;
    for (const change of p.items) {
      const item = await tx
        .selectFrom("item as i")
        .innerJoin("itemVersion as v", "v.id", "i.currentVersionId")
        .select(["i.id", "i.hidden", "v.label", "v.summary"])
        .where("i.id", "=", change.itemId)
        .executeTakeFirst();
      if (item && !item.hidden && item.label === "confirmed")
        await embed(tx, workspaceId, projectId, "item", item.id, item.summary);
    }
  } else if (eventType === "brief.signed") {
    const p = payload as EventPayload<"brief.signed">;
    const row = await tx
      .selectFrom("briefVersion")
      .select(["id", "snapshot"])
      .where("projectId", "=", projectId)
      .where("number", "=", p.version)
      .executeTakeFirst();
    if (!row) return;
    const snapshot = (
      typeof row.snapshot === "string" ? JSON.parse(row.snapshot) : row.snapshot
    ) as {
      brief?: {
        sections?: {
          id: string;
          title: string;
          fields: { label: string; value: string }[];
        }[];
      };
    };
    for (const section of snapshot.brief?.sections ?? [])
      await embed(
        tx,
        workspaceId,
        projectId,
        "brief",
        partId(row.id, section.id),
        `${section.title}\n${section.fields.map((f) => `${f.label}: ${f.value}`).join("\n")}`,
      );
  }
};
