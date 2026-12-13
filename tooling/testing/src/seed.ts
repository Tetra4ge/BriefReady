/**
 * Demo data for local development and the public demo account
 * (data-model-v2.md section 5). Every label comes from the real v1 pipeline,
 * in recorded mode where a real model reply exists and rules-only otherwise.
 */
import { config } from "@briefready/config";
import { recorded } from "@briefready/config/recorded";
import { composeBrief } from "@briefready/core/compose";
import { analyze } from "@briefready/core/pipeline/analyze";
import type { AnalysisResult } from "@briefready/contracts";
import {
  audit,
  briefs,
  clients,
  embeddings,
  emit,
  items,
  portal,
  projects,
  questions,
  sources,
  withInternal,
  type Db,
  type Tx,
} from "@briefready/db";
import { LOCAL_EMBEDDING_MODEL, localEmbed } from "@briefready/core/memory";
import { sql } from "kysely";
import { createHash } from "node:crypto";

export type SeedOptions = { slug: string; ownerId: string; viewerId: string };

const cause = { actor: { kind: "agent" as const, id: "demo-seed" } };
type Scope = { workspaceId: string; projectId: string };

const PROJECTS = [
  { client: 0, title: "Bakery website", examples: ["ex-bakery"] },
  { client: 1, title: "Gym members app", examples: ["ex-gym-app"] },
  {
    client: 2,
    title: "Brand and website",
    examples: ["ex-branding", "ex-architect"],
    signedAfterFirst: true,
  },
  {
    client: 1,
    title: "Ordering and invoices",
    examples: ["ex-restaurant", "ex-invoices", "ex-vague"],
  },
];
const CLIENTS = [
  "Demo: Lakshmi Bakery",
  "Demo: FitZone Gym",
  "Demo: Verdant and Co",
];

const analyse = (exampleId: string) => {
  const example = config.examples.find((e) => e.id === exampleId)!;
  return analyze(
    { text: example.text, exampleId },
    { provider: null, recorded },
  );
};

/** Stores one example as a source, its segments, and what the pipeline found. */
async function ingest(
  tx: Tx,
  scope: Scope,
  result: AnalysisResult,
  daysAgo: number,
) {
  const text = result.originalText;
  const source = await sources.create(tx, cause, scope, {
    kind: "message",
    author: "client",
    channelLabel: "Demo data",
    receivedAt: new Date(Date.now() - daysAgo * 86_400_000),
    plainText: text,
    contentHash: createHash("sha256").update(text).digest("hex"),
  });
  const saved = await sources.saveSegments(
    tx,
    cause,
    scope,
    source.id,
    result.sentences.map((s) => ({
      text: s.text,
      startInSource: s.start,
      endInSource: s.end,
      speaker: "client",
      ruleHits: result.ruleHits
        .filter((h) => h.span.start >= s.start && h.span.end <= s.end)
        .map((h) => ({
          kind: h.kind,
          term: h.text,
          slot: h.slot,
          category: h.category,
          severity: h.severity,
          isVague: h.isVague,
          dateKind: h.dateKind,
          amountKind: h.amountKind,
          start: h.span.start - s.start,
          end: h.span.end - s.start,
        })),
    })),
  );

  const known = await items.list(tx, scope.projectId);
  for (const found of result.items) {
    const evidence = found.evidence.flatMap((e) => {
      const i = result.sentences.findIndex(
        (s) => e.span.start >= s.start && e.span.end <= s.end,
      );
      if (i < 0) return [];
      const from = result.sentences[i]!.start;
      return [
        {
          segmentId: saved[i]!.id,
          start: e.span.start - from,
          end: e.span.end - from,
          quote: e.quote,
          matchMethod: e.repaired
            ? ("normalised" as const)
            : ("exact" as const),
          proposedQuote: e.proposedQuote,
        },
      ];
    });
    const version = {
      label: found.label,
      summary: found.summary.slice(0, 300),
      reason: found.reason.slice(0, 400),
      origin: found.origin,
      evidence,
    };
    const existing = known.find((k) => k.slot === found.slot);
    if (!existing)
      await items.add(tx, cause, scope, { slot: found.slot, ...version });
    else if (existing.current.label === "missing" && evidence.length)
      await items.addVersion(tx, cause, scope, existing, version);
  }
  return source;
}

async function describeProject(tx: Tx, scope: Scope, result: AnalysisResult) {
  await tx
    .updateTable("project")
    .set({
      projectTypes: result.projectTypes.map((t) => t.type),
      activeSlots: result.activeSlots,
      readinessPercent: result.readiness.percent,
    })
    .where("id", "=", scope.projectId)
    .execute();
  // tension questions need stored tensions, which the analysis agent will own
  await questions.add(
    tx,
    cause,
    scope,
    result.questions
      .filter((q) => q.slot)
      .map((q) => ({
        slot: q.slot!,
        text: q.text,
        why: q.why,
        textSource: q.textSource,
        score: q.score,
        tier: q.tier,
      })),
  );
}

/** Sends the top questions to the client and records demo replies. */
async function answeredRound(tx: Tx, scope: Scope) {
  const asked = (await questions.list(tx, scope.projectId)).slice(0, 2);
  const link = await portal.createLink(tx, cause, scope, {
    questionIds: asked.map((q) => q.id),
  });
  const replies = [
    "Demo reply: the second week of January.",
    "Demo reply: our front desk manager decides.",
  ];
  const text = asked.map((q, i) => `${q.text}\n${replies[i]}`).join("\n\n");
  const source = await sources.create(tx, cause, scope, {
    kind: "portal_answer",
    author: "client",
    channelLabel: "Demo data",
    receivedAt: new Date(),
    plainText: text,
    contentHash: createHash("sha256").update(text).digest("hex"),
  });
  await sources.saveSegments(
    tx,
    cause,
    scope,
    source.id,
    asked.map((_, i) => {
      const start = text.indexOf(replies[i]!);
      return {
        text: replies[i]!,
        startInSource: start,
        endInSource: start + replies[i]!.length,
        speaker: "client" as const,
      };
    }),
  );
  for (const [i, question] of asked.entries()) {
    await tx
      .insertInto("portalAnswer")
      .values({
        workspaceId: scope.workspaceId,
        portalLinkId: link.id,
        questionId: question.id,
        answerText: replies[i]!,
        sourceId: source.id,
      })
      .execute();
    await tx
      .updateTable("question")
      .set({ status: "answered", answeredBySourceId: source.id })
      .where("id", "=", question.id)
      .execute();
  }
  await tx
    .updateTable("portalLink")
    .set({ openedAt: new Date(), submittedAt: new Date() })
    .where("id", "=", link.id)
    .execute();
  await emit(tx, cause, scope, "portal.submitted", {
    linkId: link.id,
    answerCount: asked.length,
    sourceId: source.id,
  });
}

async function sign(tx: Tx, scope: Scope, result: AnalysisResult) {
  const current = await items.list(tx, scope.projectId);
  const brief = await briefs.createVersion(tx, cause, scope, {
    brief: composeBrief(
      result.items,
      result.activeSlots,
      result.projectTypes,
      [],
    ),
    itemVersionIds: current.map((i) => i.current.id),
  });
  await tx
    .updateTable("briefVersion")
    .set({
      status: "signed",
      signedByName: "Demo Client",
      signedAt: new Date(),
    })
    .where("id", "=", brief.id)
    .execute();
  await tx
    .updateTable("project")
    .set({ status: "signed", signedBriefVersion: brief.number })
    .where("id", "=", scope.projectId)
    .execute();
  await emit(tx, cause, scope, "brief.signed", { version: brief.number });
  return brief.number;
}

/** Something said after signing that the signed brief did not cover. */
async function changeRequest(
  tx: Tx,
  scope: Scope,
  againstVersion: number,
  laterSourceId: string,
) {
  const later = (await items.list(tx, scope.projectId))
    .flatMap((i) => i.current.evidence.map((e) => ({ slot: i.slot, e })))
    .find(({ e }) => e.sourceId === laterSourceId);
  if (!later) throw new Error("the later example has no evidence to raise");
  const { id } = await tx
    .insertInto("changeRequest")
    .values({
      ...scope,
      againstVersion,
      kind: "addition",
      slot: later.slot,
      evidenceId: later.e.id,
      signedValue: "Not stated in the signed brief",
      impactNote: "Demo data: new information after signature.",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope, "raise", "change_request", id);
  await emit(tx, cause, scope, "changerequest.raised", {
    changeRequestId: id,
    kind: "addition",
    slot: later.slot as AnalysisResult["items"][number]["slot"],
  });
}

/** Marked as demo data in the title; four websites (enough for an estimate) and one logo job (not enough). */
const PAST_PROJECTS: {
  title: string;
  types: ("website" | "design_branding")[];
  scope: string;
  hours: number;
}[] = [
  {
    title: "[Demo] Cafe ordering site",
    types: ["website"],
    scope:
      "Website with online ordering, a menu page, a contact form and payments by UPI and card",
    hours: 52,
  },
  {
    title: "[Demo] Sweet shop website",
    types: ["website"],
    scope:
      "Website with online ordering, a menu page and a contact form, with payments by card",
    hours: 60,
  },
  {
    title: "[Demo] Restaurant booking site",
    types: ["website"],
    scope:
      "Restaurant website with a menu page, online ordering, a contact form and payments by UPI",
    hours: 74,
  },
  {
    title: "[Demo] Deli storefront",
    types: ["website"],
    scope:
      "Deli website with online ordering, a menu page, a contact form and payments by UPI and card",
    hours: 66,
  },
  {
    title: "[Demo] Studio logo pack",
    types: ["design_branding"],
    scope: "Logo with two colour versions and a one page style guide",
    hours: 18,
  },
];

async function pastProjects(tx: Tx, workspaceId: string) {
  for (const p of PAST_PROJECTS) {
    const made = await tx
      .insertInto("pastProject")
      .values({
        workspaceId,
        title: p.title,
        projectTypes: sql`${p.types}::project_type[]` as never,
        scopeSummary: p.scope,
        actualEffortHours: p.hours,
        completedAt: new Date(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const text = `${p.title}\n${p.scope}`;
    await embeddings.upsert(
      tx,
      workspaceId,
      "past_project",
      made.id,
      LOCAL_EMBEDDING_MODEL,
      localEmbed(text),
      createHash("sha256").update(text).digest("hex"),
    );
  }
}

/** Idempotent: a workspace with this slug is left as it is. */
export const seed = (db: Db, options: SeedOptions) =>
  withInternal(db, async (tx) => {
    const existing = await tx
      .selectFrom("workspace")
      .select("id")
      .where("slug", "=", options.slug)
      .executeTakeFirst();
    if (existing) return { workspaceId: existing.id, created: false };

    const { id: workspaceId } = await tx
      .insertInto("workspace")
      .values({ name: "Demo workspace", slug: options.slug })
      .returning("id")
      .executeTakeFirstOrThrow();
    await tx
      .insertInto("member")
      .values([
        { workspaceId, userId: options.ownerId, role: "owner" },
        { workspaceId, userId: options.viewerId, role: "viewer" },
      ])
      .execute();
    await tx.insertInto("workspaceSettings").values({ workspaceId }).execute();

    const clientIds: string[] = [];
    for (const displayName of CLIENTS)
      clientIds.push(
        (await clients.create(tx, cause, workspaceId, { displayName })).id,
      );

    for (const [index, plan] of PROJECTS.entries()) {
      const { id: projectId } = await projects.create(tx, cause, workspaceId, {
        clientId: clientIds[plan.client]!,
        title: plan.title,
      });
      const scope = { workspaceId, projectId };
      let signed = 0;
      for (const [n, exampleId] of plan.examples.entries()) {
        const result = await analyse(exampleId);
        const source = await ingest(tx, scope, result, 10 - n);
        if (n === 0) await describeProject(tx, scope, result);
        if (plan.signedAfterFirst) {
          if (n === 0) signed = await sign(tx, scope, result);
          else await changeRequest(tx, scope, signed, source.id);
        }
      }
      if (index === 1) await answeredRound(tx, scope);
    }
    await pastProjects(tx, workspaceId);
    return { workspaceId, created: true };
  });
