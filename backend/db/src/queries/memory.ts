import { sql } from "kysely";
import type { Tx } from "../client";

const literal = (vector: number[]) => JSON.stringify(vector);

/** Segment ids closest to the vector, best first. Project-scoped when a project is given. */
export async function vectorSegments(
  tx: Tx,
  workspaceId: string,
  model: string,
  vector: number[],
  limit: number,
  projectId?: string,
) {
  const rows = await tx
    .selectFrom("embedding as e")
    .innerJoin("segment as g", "g.id", "e.entityId")
    .innerJoin("source as s", "s.id", "g.sourceId")
    .select([
      "g.id",
      sql<number>`e.vector operator(extensions.<=>) ${literal(vector)}::extensions.vector`.as(
        "distance",
      ),
    ])
    .where("e.workspaceId", "=", workspaceId)
    .where("e.entityKind", "=", "segment")
    .where("e.model", "=", model)
    .$if(Boolean(projectId), (q) => q.where("s.projectId", "=", projectId!))
    .orderBy("distance")
    .limit(limit)
    .execute();
  return rows.map((r) => ({ id: r.id, similarity: 1 - Number(r.distance) }));
}

/** Segment ids that contain the words, best first (full-text, then plain substring). */
export async function keywordSegments(
  tx: Tx,
  workspaceId: string,
  query: string,
  limit: number,
  projectId?: string,
) {
  const rows = await tx
    .selectFrom("segment as g")
    .innerJoin("source as s", "s.id", "g.sourceId")
    .select([
      "g.id",
      sql<number>`ts_rank(to_tsvector('english', g.text), websearch_to_tsquery('english', ${query}))`.as(
        "rank",
      ),
    ])
    .where("g.workspaceId", "=", workspaceId)
    .where(
      sql<boolean>`(to_tsvector('english', g.text) @@ websearch_to_tsquery('english', ${query})
        or g.text ilike ${"%" + query.replace(/[%_\\]/g, "\\$&") + "%"})`,
    )
    .$if(Boolean(projectId), (q) => q.where("s.projectId", "=", projectId!))
    .orderBy("rank", "desc")
    .limit(limit)
    .execute();
  return rows.map((r) => r.id);
}

/** The cards shown for found segments: the client's own words, with where and when. */
export async function segmentCards(tx: Tx, workspaceId: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await tx
    .selectFrom("segment as g")
    .innerJoin("source as s", "s.id", "g.sourceId")
    .innerJoin("project as p", "p.id", "s.projectId")
    .select([
      "g.id as segmentId",
      "g.text",
      "g.speaker",
      "g.position",
      "s.id as sourceId",
      "s.channelLabel",
      "s.receivedAt",
      "p.id as projectId",
      "p.title as projectTitle",
    ])
    .where("g.workspaceId", "=", workspaceId)
    .where("g.id", "in", ids)
    .execute();
  const supports = await tx
    .selectFrom("evidence as e")
    .innerJoin("item as i", "i.currentVersionId", "e.itemVersionId")
    .select(["e.segmentId", "i.id as itemId", "i.slot"])
    .where("e.segmentId", "in", ids)
    .execute();
  const byId = new Map(rows.map((r) => [r.segmentId, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    return r
      ? [
          {
            ...r,
            supports: supports
              .filter((s) => s.segmentId === id)
              .map((s) => ({ itemId: s.itemId, slot: s.slot })),
          },
        ]
      : [];
  });
}

/** Past projects nearest the vector, with their hours (null when not recorded). */
export async function similarPastProjects(
  tx: Tx,
  workspaceId: string,
  model: string,
  vector: number[],
  types: string[],
  limit: number,
) {
  const rows = await tx
    .selectFrom("embedding as e")
    .innerJoin("pastProject as p", "p.id", "e.entityId")
    .select([
      "p.id",
      "p.title",
      "p.scopeSummary",
      sql<string | null>`p.actual_effort_hours::text`.as("hours"),
      sql<number>`e.vector operator(extensions.<=>) ${literal(vector)}::extensions.vector`.as(
        "distance",
      ),
    ])
    .where("e.workspaceId", "=", workspaceId)
    .where("e.entityKind", "=", "past_project")
    .where("e.model", "=", model)
    .$if(types.length > 0, (q) =>
      q.where(sql<boolean>`p.project_types::text[] && ${types}::text[]`),
    )
    .orderBy("distance")
    .limit(limit)
    .execute();
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    scopeSummary: r.scopeSummary,
    similarity: 1 - Number(r.distance),
    hours: r.hours === null ? null : Number(r.hours),
  }));
}

/** Segments of other sources in the project, with their stored vectors, for repeat detection. */
export async function projectSegmentVectors(
  tx: Tx,
  projectId: string,
  model: string,
  exceptSourceId: string,
) {
  const rows = await tx
    .selectFrom("embedding as e")
    .innerJoin("segment as g", "g.id", "e.entityId")
    .innerJoin("source as s", "s.id", "g.sourceId")
    .select(["s.id as sourceId", sql<string>`e.vector::text`.as("vector")])
    .where("s.projectId", "=", projectId)
    .where("s.id", "!=", exceptSourceId)
    .where("e.entityKind", "=", "segment")
    .where("e.model", "=", model)
    .execute();
  const bySource = new Map<string, number[][]>();
  for (const r of rows) {
    const list = bySource.get(r.sourceId) ?? [];
    list.push(JSON.parse(r.vector) as number[]);
    bySource.set(r.sourceId, list);
  }
  return [...bySource].map(([sourceId, vectors]) => ({ sourceId, vectors }));
}

export const markRepeat = (tx: Tx, sourceId: string, repeatOf: string | null) =>
  tx
    .updateTable("source")
    .set({ repeatOf })
    .where("id", "=", sourceId)
    .execute();
