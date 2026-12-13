import { createLlmGateway } from "@briefready/llm";
import {
  buildFollowUpTemplate,
  hasUnsupportedFollowUpClaim,
  runFollowUpDrafterGraph,
} from "@briefready/agents";
import { describe, expect, it, vi } from "vitest";

const baseInput = {
  clientName: "Ananya",
  projectTitle: "Bakery website",
  portalUrl: "https://briefready.example/p/abc123",
  tone: "friendly" as const,
  openAskFirstQuestions: [
    { id: "q1", text: "Which pages do you need?" },
    { id: "q2", text: "When should the site go live?" },
  ],
};

describe("follow-up drafter graph", () => {
  it("rejects new prices or dates not present in open questions", () => {
    expect(
      hasUnsupportedFollowUpClaim(
        "Please reply by 20 December so we can quote ₹50,000.",
        baseInput,
      ),
    ).not.toBeNull();
  });

  it("falls back to the deterministic template when the LLM adds an unsupported claim", async () => {
    const gateway = createLlmGateway({
      primary: {
        name: "mock-llm",
        generate: vi.fn().mockResolvedValue(
          JSON.stringify({
            subject: "Follow-up",
            message:
              "Hi Ananya, we can launch for ₹25,000.\n1. Which pages do you need?\n2. When should the site go live?",
          }),
        ),
      },
    });

    const draft = await runFollowUpDrafterGraph(baseInput, gateway);
    expect(draft.source).toBe("template");
    expect(draft.message).toBe(buildFollowUpTemplate(baseInput).message);
  });

  it("accepts a clean model draft containing the open Ask-first questions", async () => {
    const gateway = createLlmGateway({
      primary: {
        name: "mock-llm",
        generate: vi.fn().mockResolvedValue(
          JSON.stringify({
            subject: "Quick check-in: Bakery website",
            message:
              "Hi Ananya, friendly reminder on Bakery website:\n1. Which pages do you need?\n2. When should the site go live?\nhttps://briefready.example/p/abc123",
          }),
        ),
      },
    });

    const draft = await runFollowUpDrafterGraph(baseInput, gateway);
    expect(draft.source).toBe("model");
  });
});

describe("clientLoopWorkflow (Temporal time-skipping)", () => {
  it("covers answer-before-timer, approval-gated follow-up, rejection wait, and 2-follow-up stop", async () => {
    let TestWorkflowEnvironment: typeof import("@temporalio/testing").TestWorkflowEnvironment;
    let Worker: typeof import("@temporalio/worker").Worker;
    try {
      ({ TestWorkflowEnvironment } = await import("@temporalio/testing"));
      ({ Worker } = await import("@temporalio/worker"));
    } catch {
      // @temporalio/testing is optional when local environment is not installed
      return;
    }

    const env = await TestWorkflowEnvironment.createTimeSkipping();
    try {
      const sent: string[] = [];
      const stopped = vi.fn().mockResolvedValue(undefined);
      let approvalSeq = 0;

      const worker = await Worker.create({
        connection: env.nativeConnection,
        taskQueue: "client-loop-test",
        workflowsPath: new URL(
          "../src/workflows/client-loop.ts",
          import.meta.url,
        ).pathname,
        activities: {
          hasOpenAskFirstQuestions: async () => true,
          draftAndRequestFollowUp: async () => ({
            approvalId: `appr-${++approvalSeq}`,
          }),
          sendApprovedFollowUp: async ({
            approvalId,
          }: {
            approvalId: string;
          }) => {
            sent.push(approvalId);
          },
          notifyMaxFollowUpsReached: stopped,
        },
      });

      await worker.runUntil(async () => {
        const {
          clientLoopWorkflow,
          portalSubmittedSignal,
          approvalDecidedSignal,
        } = await import("../src/workflows/client-loop");

        // 1. Answer before timer -> no follow-up
        const h1 = await env.client.workflow.start(clientLoopWorkflow, {
          taskQueue: "client-loop-test",
          workflowId: "loop-answered",
          args: [
            {
              workspaceId: "w1",
              projectId: "p1",
              linkId: "l1",
              followUpHours: 48,
            },
          ],
        });
        await h1.signal(portalSubmittedSignal);
        expect(await h1.result()).toEqual({
          followUpsSent: 0,
          outcome: "answered",
        });

        // 2. Reject first draft, approve next two -> max_follow_ups reached
        const h2 = await env.client.workflow.start(clientLoopWorkflow, {
          taskQueue: "client-loop-test",
          workflowId: "loop-max",
          args: [
            {
              workspaceId: "w1",
              projectId: "p2",
              linkId: "l2",
              followUpHours: 24,
            },
          ],
        });
        await env.sleep("25 hours");
        await h2.signal(approvalDecidedSignal, {
          approvalId: "appr-1",
          decision: "rejected",
        });
        await env.sleep("25 hours");
        await h2.signal(approvalDecidedSignal, {
          approvalId: "appr-2",
          decision: "approved",
        });
        await env.sleep("25 hours");
        await h2.signal(approvalDecidedSignal, {
          approvalId: "appr-3",
          decision: "approved",
        });

        expect(await h2.result()).toEqual({
          followUpsSent: 2,
          outcome: "max_follow_ups",
        });
        expect(sent).toEqual(["appr-2", "appr-3"]);
        expect(stopped).toHaveBeenCalledTimes(1);
      });
    } finally {
      await env.teardown();
    }
  }, 120_000); // the first run downloads the time-skipping test server
});
