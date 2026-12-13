import { LOCAL_EMBEDDING_MODEL, localEmbed } from "@briefready/core/memory";
import { embeddings, withInternal, type Db } from "@briefready/db";
import { createHash } from "node:crypto";
import { embedSource } from "./consumers/embedder";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Embeds everything that already exists: segments, confirmed items and past
 * projects. Safe to run again; text that was embedded with this model is skipped.
 */
export async function backfillEmbeddings(db: Db) {
  const done = { sources: 0, items: 0, pastProjects: 0 };
  const list = await withInternal(db, async (tx) => ({
    sources: await tx
      .selectFrom("source")
      .select(["id", "workspaceId", "projectId"])
      .where("status", "=", "ingested")
      .execute(),
    items: await tx
      .selectFrom("item as i")
      .innerJoin("itemVersion as v", "v.id", "i.currentVersionId")
      .select(["i.id", "i.workspaceId", "i.projectId", "v.summary"])
      .where("i.hidden", "=", false)
      .where("v.label", "=", "confirmed")
      .execute(),
    past: await tx
      .selectFrom("pastProject")
      .select(["id", "workspaceId", "title", "scopeSummary"])
      .execute(),
  }));
  for (const s of list.sources) {
    await withInternal(db, (tx) =>
      embedSource(
        tx,
        { workspaceId: s.workspaceId, projectId: s.projectId },
        s.id,
      ),
    );
    done.sources++;
  }
  for (const i of list.items) {
    await withInternal(db, async (tx) => {
      if (
        await embeddings.isCurrent(
          tx,
          "item",
          i.id,
          LOCAL_EMBEDDING_MODEL,
          sha(i.summary),
        )
      )
        return;
      await embeddings.upsert(
        tx,
        i.workspaceId,
        "item",
        i.id,
        LOCAL_EMBEDDING_MODEL,
        localEmbed(i.summary),
        sha(i.summary),
      );
    });
    done.items++;
  }
  for (const p of list.past) {
    const text = `${p.title}\n${p.scopeSummary}`;
    await withInternal(db, async (tx) => {
      if (
        await embeddings.isCurrent(
          tx,
          "past_project",
          p.id,
          LOCAL_EMBEDDING_MODEL,
          sha(text),
        )
      )
        return;
      await embeddings.upsert(
        tx,
        p.workspaceId,
        "past_project",
        p.id,
        LOCAL_EMBEDDING_MODEL,
        localEmbed(text),
        sha(text),
      );
    });
    done.pastProjects++;
  }
  return done;
}
