import { CallTicketRecord, StartCall } from "@briefready/contracts/v2";
import { calls } from "@briefready/db";
import type { z } from "zod";
import { inProject, type Request } from "../context";
import { fail, found } from "../errors";

export const listCalls = (r: Request) =>
  inProject(r, "viewer", (tx, scope) => calls.list(tx, scope.projectId));

export const getCall = (r: Request) =>
  inProject(r, "viewer", async (tx, scope) =>
    found(await calls.detail(tx, scope.projectId, r.params["callId"]!)),
  );

export async function startCall(r: Request, body: z.infer<typeof StartCall>) {
  const consentDate = new Date(body.consentConfirmedAt);
  if (Number.isNaN(consentDate.getTime())) {
    fail("VALIDATION_FAILED", "Consent timestamp is invalid.");
  }

  const { scope, call } = await inProject(r, "editor", async (tx, s) => {
    const created = await calls.startNewCall(tx, r.cause, s, {
      consentConfirmedAt: consentDate,
      sttProvider: body.sttProvider,
      sttModel: body.sttModel,
    });
    return { scope: s, call: created };
  });

  const issueTicket = r.issueCallTicket;
  if (!issueTicket) {
    fail("INTERNAL", "Call ticket service is not configured.");
  }

  const record = CallTicketRecord.parse({
    callId: call.id,
    projectId: scope.projectId,
    workspaceId: scope.workspaceId,
    userId: r.user.userId,
    clientSourceId: call.clientSourceId,
    youSourceId: call.youSourceId,
    sttProvider: call.sttProvider,
    sttModel: call.sttModel,
    issuedAt: new Date().toISOString(),
  });

  const issued = await issueTicket(record);
  return {
    call,
    callTicket: issued.ticket,
    expiresInSeconds: issued.expiresInSeconds,
  };
}

export const endCall = (r: Request) =>
  inProject(r, "editor", async (tx, scope) => {
    const callId = r.params["callId"]!;
    const existing = found(await calls.get(tx, scope.projectId, callId));
    const ended = await calls.end(tx, r.cause, scope, callId);
    const updated = await calls.get(tx, scope.projectId, callId);
    return {
      call: updated ?? existing,
      ended,
    };
  });
