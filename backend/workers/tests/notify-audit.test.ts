import { describe, expect, it, vi } from "vitest";
import { createNotifyActivity } from "../src/activities/notify";

describe("notification approval audit guarantee", () => {
  it("records an audit entry tied to an approved approval for every send", async () => {
    const approvals = new Map<string, "pending" | "approved" | "rejected">([
      ["appr-approved", "approved"],
      ["appr-pending", "pending"],
      ["appr-rejected", "rejected"],
    ]);
    const auditLog: Array<{
      approvalId?: string;
      template: string;
      to: string;
    }> = [];

    const send = vi.fn().mockResolvedValue({ messageId: "msg-1" });
    const notify = createNotifyActivity(
      { name: "mock-mail", send },
      async (entry) => {
        if (
          !entry.approvalId ||
          approvals.get(entry.approvalId) !== "approved"
        ) {
          throw new Error("Attempted to send notification without approval");
        }
        auditLog.push({
          approvalId: entry.approvalId,
          template: entry.template,
          to: entry.to,
        });
      },
    );

    const res = await notify({
      workspaceId: "ws-1",
      projectId: "proj-1",
      approvalId: "appr-approved",
      template: "portal_link",
      to: "client@example.test",
      message: "Please answer these questions.",
      actionUrl: "https://briefready.example/p/token",
    });

    expect(res).toEqual({
      sent: true,
      mode: "email",
      provider: "mock-mail",
      messageId: "msg-1",
    });
    expect(auditLog).toHaveLength(1);
    expect(auditLog[0]?.approvalId).toBe("appr-approved");

    // Every audit entry references an approved approval
    for (const entry of auditLog) {
      expect(approvals.get(entry.approvalId ?? "")).toBe("approved");
    }

    // Attempting to send for a pending or rejected approval fails the audit gate
    await expect(
      notify({
        workspaceId: "ws-1",
        projectId: "proj-1",
        approvalId: "appr-pending",
        template: "follow_up",
        to: "client@example.test",
        message: "Unapproved follow-up",
      }),
    ).rejects.toThrow(/without approval/);

    await expect(
      notify({
        workspaceId: "ws-1",
        projectId: "proj-1",
        approvalId: "appr-rejected",
        template: "follow_up",
        to: "client@example.test",
        message: "Rejected follow-up",
      }),
    ).rejects.toThrow(/without approval/);
  });

  it("returns copy_only mode without sending when no email provider is configured", async () => {
    const recordAudit = vi.fn();
    const notify = createNotifyActivity(null, recordAudit);

    const res = await notify({
      workspaceId: "ws-1",
      template: "portal_link",
      to: "client@example.test",
      message: "Hi, please share your answers.",
    });

    expect(res.sent).toBe(false);
    expect(res.mode).toBe("copy_only");
    expect(recordAudit).not.toHaveBeenCalled();
  });
});
