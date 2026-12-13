import * as api from "@briefready/contracts/v2";
import { z } from "zod";
import { TEXT_BODY_LIMIT } from "./config";
import type { Request } from "./context";
import * as agreements from "./services/agreements";
import * as calls from "./services/calls";
import * as deadLetters from "./services/dead-letters";
import * as internalExtraction from "./services/internal-extraction";
import * as lifecycle from "./services/lifecycle";
import * as memory from "./services/memory";
import * as projects from "./services/projects";
import * as review from "./services/review";
import * as sources from "./services/sources";
import * as workspaces from "./services/workspaces";

export type Route = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  url: string;
  internal?: boolean;
  query?: z.ZodType;
  body?: z.ZodType;
  response?: z.ZodType;
  status?: 200 | 201 | 204;
  bodyLimit?: number;
  /** An extra limit, counted only after the role check. */
  limit?: "sources" | "uploads";
  handler: (request: Request, body: never) => Promise<unknown>;
};

const W = "/v1/workspaces/:workspaceId";
const P = `${W}/projects/:projectId`;
const list = <T extends z.ZodType>(item: T) => z.array(item);
const Session = z.object({
  userId: z.uuid(),
  email: z.string().nullable(),
  workspaces: list(api.WorkspaceSummary),
});

/** docs/02-technical/api-v2.md */
export const ROUTES: Route[] = [
  {
    method: "POST",
    url: "/v1/session",
    response: Session,
    handler: workspaces.session,
  },
  {
    method: "POST",
    url: "/v1/workspaces",
    body: api.CreateWorkspace,
    response: api.WorkspaceSummary,
    status: 201,
    handler: workspaces.createWorkspace,
  },
  {
    method: "GET",
    url: W,
    response: api.WorkspaceDetail,
    handler: workspaces.getWorkspace,
  },
  {
    method: "PATCH",
    url: `${W}/settings`,
    body: api.UpdateSettings,
    response: api.Settings,
    handler: workspaces.updateSettings,
  },
  {
    method: "POST",
    url: `${W}/invites`,
    body: api.InviteMember,
    response: api.Invite,
    status: 201,
    handler: workspaces.inviteMember,
  },
  {
    method: "PATCH",
    url: `${W}/members/:userId`,
    body: api.ChangeRole,
    response: api.Member,
    handler: workspaces.changeRole,
  },
  {
    method: "DELETE",
    url: `${W}/members/:userId`,
    status: 204,
    handler: workspaces.removeMember,
  },

  {
    method: "GET",
    url: `${W}/clients`,
    response: list(api.Client),
    handler: projects.listClients,
  },
  {
    method: "POST",
    url: `${W}/clients`,
    body: api.CreateClient,
    response: api.Client,
    status: 201,
    handler: projects.createClient,
  },
  {
    method: "PATCH",
    url: `${W}/clients/:clientId`,
    body: api.UpdateClient,
    response: api.Client,
    handler: projects.updateClient,
  },
  {
    method: "DELETE",
    url: `${W}/clients/:clientId`,
    status: 204,
    handler: projects.deleteClient,
  },
  {
    method: "GET",
    url: `${W}/projects`,
    response: list(api.Project),
    handler: projects.listProjects,
  },
  {
    method: "POST",
    url: `${W}/projects`,
    body: api.CreateProject,
    response: api.Project,
    status: 201,
    handler: projects.createProject,
  },
  {
    method: "GET",
    url: P,
    response: api.Project,
    handler: projects.getProject,
  },
  {
    method: "PATCH",
    url: P,
    body: api.UpdateProject,
    response: api.Project,
    handler: projects.updateProject,
  },
  { method: "DELETE", url: P, status: 204, handler: projects.deleteProject },
  {
    method: "POST",
    url: `${P}/status`,
    body: api.ChangeProjectStatus,
    response: api.Project,
    handler: projects.changeStatus,
  },

  {
    method: "GET",
    url: `${P}/sources`,
    response: list(api.Source),
    handler: sources.listSources,
  },
  {
    method: "POST",
    url: `${P}/sources`,
    body: api.AddMessageSource,
    response: api.Source,
    status: 201,
    bodyLimit: TEXT_BODY_LIMIT,
    limit: "sources",
    handler: sources.addMessageSource,
  },
  {
    method: "GET",
    url: `${P}/sources/:sourceId`,
    response: api.SourceDetail,
    handler: sources.getSource,
  },
  {
    method: "POST",
    url: `${P}/sources/:sourceId/retry`,
    response: api.Source,
    handler: sources.retrySource,
  },
  {
    method: "POST",
    url: `${P}/uploads`,
    body: api.RequestUpload,
    response: api.Upload,
    status: 201,
    limit: "uploads",
    handler: sources.requestUpload,
  },
  {
    method: "POST",
    url: `${P}/uploads/confirm`,
    body: api.ConfirmUpload,
    response: api.Source,
    status: 201,
    limit: "sources",
    handler: sources.confirmUpload,
  },
  {
    method: "POST",
    url: `${W}/quick-import`,
    body: api.QuickImport,
    response: api.QuickImportResult,
    status: 201,
    bodyLimit: TEXT_BODY_LIMIT,
    limit: "sources",
    handler: sources.quickImport,
  },

  {
    method: "GET",
    url: `${P}/items`,
    response: list(api.Item),
    handler: review.listItems,
  },
  {
    method: "GET",
    url: `${P}/items/:itemId/history`,
    response: list(api.ItemVersion),
    handler: review.itemHistory,
  },
  {
    method: "POST",
    url: `${P}/items/:itemId/override`,
    body: api.OverrideItem,
    response: api.Item,
    handler: review.overrideItem,
  },
  {
    method: "POST",
    url: `${P}/items/:itemId/hidden`,
    body: api.HideItem,
    response: api.Item,
    handler: review.hideItem,
  },
  {
    method: "POST",
    url: `${P}/assumptions`,
    body: api.AddAssumption,
    response: api.Item,
    status: 201,
    handler: review.addAssumption,
  },
  {
    method: "GET",
    url: `${P}/questions`,
    response: list(api.Question),
    handler: review.listQuestions,
  },
  {
    method: "PATCH",
    url: `${P}/questions/:questionId`,
    body: api.EditQuestion,
    response: api.Question,
    handler: review.editQuestion,
  },
  {
    method: "POST",
    url: `${P}/questions/:questionId/dismiss`,
    body: api.DismissQuestion,
    response: api.Question,
    handler: review.dismissQuestion,
  },
  {
    method: "POST",
    url: `${P}/questions/order`,
    body: api.QuestionSet,
    response: list(api.Question),
    handler: review.reorderQuestions,
  },
  {
    method: "POST",
    url: `${P}/questions/approve`,
    body: api.QuestionSet,
    response: api.Approval,
    status: 201,
    handler: review.approveQuestions,
  },
  {
    method: "GET",
    url: `${W}/approvals`,
    response: list(api.Approval),
    handler: review.listApprovals,
  },
  {
    method: "POST",
    url: `${W}/approvals/:approvalId/decision`,
    body: api.DecideApproval,
    response: api.Approval,
    handler: review.decideApproval,
  },
  {
    method: "GET",
    url: `${P}/calls`,
    response: list(api.Call),
    handler: calls.listCalls,
  },
  {
    method: "POST",
    url: `${P}/calls`,
    body: api.StartCall,
    response: api.CallStarted,
    status: 201,
    handler: calls.startCall,
  },
  {
    method: "GET",
    url: `${P}/calls/:callId`,
    response: api.CallDetail,
    handler: calls.getCall,
  },
  {
    method: "POST",
    url: `${P}/calls/:callId/end`,
    response: api.EndCallResult,
    handler: calls.endCall,
  },
  {
    method: "GET",
    url: `${P}/briefs`,
    response: list(api.BriefVersionSummary),
    handler: agreements.listBriefs,
  },
  {
    method: "GET",
    url: `${P}/briefs/:number`,
    response: api.BriefVersion,
    handler: agreements.getBrief,
  },
  {
    method: "GET",
    url: `${P}/briefs/:number/diff/:other`,
    response: api.BriefDiff,
    handler: agreements.diffBriefs,
  },
  {
    method: "POST",
    url: `${P}/briefs/:number/send`,
    response: api.Approval,
    status: 201,
    handler: agreements.sendBrief,
  },
  {
    method: "GET",
    url: `${P}/change-requests`,
    query: api.ChangeRequestQuery,
    response: list(api.ChangeRequest),
    handler: agreements.listChangeRequests,
  },
  {
    method: "POST",
    url: `${P}/change-requests/:changeId/accept`,
    response: api.ChangeRequest,
    handler: agreements.acceptChangeRequest,
  },
  {
    method: "POST",
    url: `${P}/change-requests/:changeId/reject`,
    response: api.ChangeRequest,
    handler: agreements.rejectChangeRequest,
  },
  {
    method: "POST",
    url: `${P}/change-requests/:changeId/ask`,
    response: api.ChangeRequest,
    handler: agreements.askAboutChangeRequest,
  },
  {
    method: "GET",
    url: `${P}/memory`,
    query: api.MemoryQuery,
    response: list(api.MemoryCard),
    handler: memory.searchProject,
  },
  {
    method: "GET",
    url: `${W}/memory`,
    query: api.MemoryQuery,
    response: list(api.MemoryCard),
    handler: memory.searchWorkspace,
  },
  {
    method: "GET",
    url: `${W}/past-projects`,
    response: list(api.PastProject),
    handler: memory.listPastProjects,
  },
  {
    method: "POST",
    url: `${W}/past-projects`,
    body: api.CreatePastProject,
    response: api.PastProject,
    status: 201,
    handler: memory.createPastProject,
  },
  {
    method: "PATCH",
    url: `${W}/past-projects/:pastProjectId`,
    body: api.UpdatePastProject,
    response: api.PastProject,
    handler: memory.updatePastProject,
  },
  {
    method: "DELETE",
    url: `${W}/past-projects/:pastProjectId`,
    status: 204,
    handler: memory.deletePastProject,
  },
  {
    method: "GET",
    url: `${P}/closing-prefill`,
    response: api.ClosingPrefill,
    handler: memory.closingPrefill,
  },
  {
    method: "GET",
    url: `${P}/estimate`,
    response: api.Estimate,
    handler: memory.getEstimate,
  },
  {
    method: "POST",
    url: `${P}/proposals`,
    body: api.CreateProposal,
    response: api.Approval,
    status: 201,
    handler: memory.createProposal,
  },
  {
    method: "GET",
    url: `${P}/export`,
    handler: lifecycle.exportProject,
  },
  {
    method: "GET",
    url: `${P}/runs`,
    response: list(api.AgentRun),
    handler: review.listRuns,
  },
  {
    method: "GET",
    url: `${W}/dead-letters`,
    query: deadLetters.DeadLetterQuery,
    response: list(api.DeadLetter),
    handler: deadLetters.listDeadLetters,
  },
  {
    method: "POST",
    url: `${W}/dead-letters/:deadLetterId/replay`,
    response: api.DeadLetter,
    handler: deadLetters.replayDeadLetter,
  },
  {
    method: "POST",
    url: `${W}/dead-letters/:deadLetterId/discard`,
    body: api.DiscardDeadLetter,
    response: api.DeadLetter,
    handler: deadLetters.discardDeadLetter,
  },
  {
    method: "POST",
    url: "/v1/internal/sources/:sourceId/begin-extraction",
    internal: true,
    handler: internalExtraction.beginExtraction,
  },
  {
    method: "POST",
    url: "/v1/internal/sources/:sourceId/complete-extraction",
    internal: true,
    body: api.ExtractionComplete,
    handler: internalExtraction.completeExtraction,
  },
  {
    method: "POST",
    url: "/v1/internal/sources/:sourceId/fail-extraction",
    internal: true,
    body: api.ExtractionFail,
    handler: internalExtraction.failExtraction,
  },
];
