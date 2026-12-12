import {
  condition,
  defineSignal,
  proxyActivities,
  setHandler,
  workflowInfo,
} from "@temporalio/workflow";

export const MAX_FOLLOW_UPS = 2;

export const portalSubmittedSignal = defineSignal("portalSubmitted");
export const stopClientLoopSignal = defineSignal("stopClientLoop");
export const approvalDecidedSignal = defineSignal<
  [{ approvalId: string; decision: "approved" | "rejected" }]
>("approvalDecided");

export type ClientLoopInput = {
  workspaceId: string;
  projectId: string;
  linkId: string;
  followUpHours: number;
};

export type ClientLoopActivities = {
  hasOpenAskFirstQuestions(projectId: string): Promise<boolean>;
  draftAndRequestFollowUp(input: {
    workspaceId: string;
    projectId: string;
    linkId: string;
    workflowId: string;
    attempt: number;
  }): Promise<{ approvalId: string }>;
  sendApprovedFollowUp(input: {
    workspaceId: string;
    projectId: string;
    approvalId: string;
  }): Promise<void>;
  notifyMaxFollowUpsReached(input: {
    workspaceId: string;
    projectId: string;
    linkId: string;
  }): Promise<void>;
};

const activities = proxyActivities<ClientLoopActivities>({
  startToCloseTimeout: "2 minutes",
  retry: { maximumAttempts: 3, initialInterval: "2 seconds" },
});

/**
 * Durable client portal follow-up loop:
 * - Waits up to `followUpHours` for a `portalSubmitted` signal.
 * - On timeout with open Ask-first questions, drafts a follow-up and creates an approval.
 * - Sends only when approved; if rejected, waits again without sending.
 * - Sends at most 2 follow-ups, then stops and notifies the freelancer.
 */
export async function clientLoopWorkflow(
  input: ClientLoopInput,
): Promise<{ followUpsSent: number; outcome: "answered" | "stopped" | "max_follow_ups" | "no_open_questions" }> {
  let answered = false;
  let stopped = false;
  const decisions = new Map<string, "approved" | "rejected">();

  setHandler(portalSubmittedSignal, () => {
    answered = true;
  });
  setHandler(stopClientLoopSignal, () => {
    stopped = true;
  });
  setHandler(approvalDecidedSignal, ({ approvalId, decision }) => {
    decisions.set(approvalId, decision);
  });

  const followUpMs = Math.max(1000, input.followUpHours * 60 * 60 * 1000);
  let followUpsSent = 0;

  while (followUpsSent < MAX_FOLLOW_UPS) {
    const interrupted = await condition(
      () => answered || stopped,
      followUpMs,
    );
    if (interrupted) {
      return {
        followUpsSent,
        outcome: answered ? "answered" : "stopped",
      };
    }

    const hasOpen = await activities.hasOpenAskFirstQuestions(input.projectId);
    if (!hasOpen) {
      return { followUpsSent, outcome: "no_open_questions" };
    }

    const { approvalId } = await activities.draftAndRequestFollowUp({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      linkId: input.linkId,
      workflowId: workflowInfo().workflowId,
      attempt: followUpsSent + 1,
    });

    await condition(
      () => answered || stopped || decisions.has(approvalId),
    );
    if (answered || stopped) {
      return {
        followUpsSent,
        outcome: answered ? "answered" : "stopped",
      };
    }

    const decision = decisions.get(approvalId);
    if (decision === "approved") {
      await activities.sendApprovedFollowUp({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        approvalId,
      });
      followUpsSent++;
    }
    // If rejected, do not send — loop waits again for the next interval.
  }

  await activities.notifyMaxFollowUpsReached({
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    linkId: input.linkId,
  });

  return { followUpsSent, outcome: "max_follow_ups" };
}
