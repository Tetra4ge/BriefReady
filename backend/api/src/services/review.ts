import {
  AddAssumption,
  DecideApproval,
  DismissQuestion,
  EditQuestion,
  HideItem,
  OverrideItem,
  QuestionSet,
} from "@briefready/contracts/v2";
import {
  agentRuns,
  approvals,
  items,
  questions,
  type Tx,
} from "@briefready/db";
import type { z } from "zod";
import { inProject, inWorkspace, type Request } from "../context";
import { fail, found, stale } from "../errors";

export const listItems = (r: Request) =>
  inProject(r, "viewer", (tx, scope) => items.list(tx, scope.projectId));

export const itemHistory = (r: Request) =>
  inProject(r, "viewer", async (tx, scope) => {
    const item = found(
      await items.get(tx, scope.projectId, r.params["itemId"]!),
    );
    return items.history(tx, item.id);
  });

const revise = (
  r: Request,
  revision: number,
  change: Parameters<typeof items.revise>[5],
) =>
  inProject(r, "editor", async (tx, scope) => {
    const item = found(
      await items.get(tx, scope.projectId, r.params["itemId"]!),
    );
    return (
      (await items.revise(tx, r.cause, scope, item, revision, change)) ??
      stale()
    );
  });

export const overrideItem = (r: Request, body: z.infer<typeof OverrideItem>) =>
  revise(r, body.revision, { label: body.label });

export const hideItem = (r: Request, body: z.infer<typeof HideItem>) =>
  revise(r, body.revision, { hidden: body.hidden });

export const addAssumption = (
  r: Request,
  body: z.infer<typeof AddAssumption>,
) =>
  inProject(r, "editor", (tx, scope) =>
    items.addAssumption(tx, r.cause, scope, body),
  );

export const listQuestions = (r: Request) =>
  inProject(r, "viewer", (tx, scope) => questions.list(tx, scope.projectId));

const changeQuestion = (
  r: Request,
  revision: number,
  values: Parameters<typeof questions.change>[5],
) =>
  inProject(r, "editor", async (tx, scope) => {
    const id = r.params["questionId"]!;
    found(await questions.get(tx, scope.projectId, id));
    return (
      (await questions.change(tx, r.cause, scope, id, revision, values)) ??
      stale()
    );
  });

export const editQuestion = (r: Request, body: z.infer<typeof EditQuestion>) =>
  changeQuestion(r, body.revision, { text: body.text, userEdited: true });

export const dismissQuestion = (
  r: Request,
  body: z.infer<typeof DismissQuestion>,
) => changeQuestion(r, body.revision, { status: "dismissed" });

/** Every id must be a question of this project, in the order given. */
async function chosen(tx: Tx, projectId: string, ids: string[]) {
  const all = new Map(
    (await questions.list(tx, projectId)).map((q) => [q.id, q]),
  );
  return ids.map((id) => found(all.get(id)));
}

export const reorderQuestions = (
  r: Request,
  body: z.infer<typeof QuestionSet>,
) =>
  inProject(r, "editor", async (tx, scope) => {
    await chosen(tx, scope.projectId, body.questionIds);
    return questions.reorder(tx, r.cause, scope, body.questionIds);
  });

export const approveQuestions = (
  r: Request,
  body: z.infer<typeof QuestionSet>,
) =>
  inProject(r, "editor", async (tx, scope) => {
    const set = await chosen(tx, scope.projectId, body.questionIds);
    if (set.some((q) => q.status !== "draft"))
      fail("CONFLICT", "Only draft questions can be approved.");
    return approvals.requestPortalLink(tx, r.cause, scope, set);
  });

export const listApprovals = (r: Request) =>
  inWorkspace(r, "viewer", (tx, ws) => approvals.pending(tx, ws));

export const decideApproval = (
  r: Request,
  body: z.infer<typeof DecideApproval>,
) =>
  inWorkspace(r, "editor", async (tx, ws) => {
    const id = r.params["approvalId"]!;
    found(await approvals.get(tx, ws, id));
    return (
      (await approvals.decide(
        tx,
        r.cause,
        ws,
        id,
        body.decision,
        body.payload,
      )) ?? fail("CONFLICT", "This approval was already decided.")
    );
  });

export const listRuns = (r: Request) =>
  inProject(r, "viewer", (tx, scope) => agentRuns.list(tx, scope.projectId));
