export type EmailTemplateKind =
  | "portal_link"
  | "recap"
  | "follow_up"
  | "client_answered"
  | "member_invite"
  | "brief_send"
  | "brief_signed";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export interface EmailProvider {
  readonly name: string;
  send(email: OutgoingEmail): Promise<{ messageId?: string }>;
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function renderEmailTemplate(
  kind: EmailTemplateKind,
  input: {
    subject?: string;
    message: string;
    actionLabel?: string;
    actionUrl?: string;
  },
): { subject: string; text: string; html: string } {
  const defaultSubjects: Record<EmailTemplateKind, string> = {
    portal_link: "A few questions about your project",
    recap: "Project brief recap",
    follow_up: "Quick follow-up on your project",
    client_answered: "Client answered your questions",
    member_invite: "You have been invited to BriefReady",
    brief_send: "Please review and sign your project brief",
    brief_signed: "Your client signed the brief",
  };

  const subject = input.subject ?? defaultSubjects[kind];
  const textParts = [input.message];
  if (input.actionUrl) {
    textParts.push(
      "",
      `${input.actionLabel ?? "Open link"}: ${input.actionUrl}`,
    );
  }
  const text = textParts.join("\n");

  const bodyHtml = escapeHtml(input.message).replaceAll("\n", "<br />");
  const actionHtml = input.actionUrl
    ? `<p style="margin-top:20px"><a href="${escapeHtml(input.actionUrl)}" style="background:#F5B700;color:#2B2B2B;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600">${escapeHtml(input.actionLabel ?? "Open link")}</a></p>`
    : "";

  const html = `<!doctype html>
<html lang="en">
  <body style="font-family:Inter,system-ui,sans-serif;color:#1F1F1F;background:#F6F6F4;padding:24px">
    <main style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E3E3DF;border-radius:10px;padding:24px">
      <p style="font-size:15px;line-height:1.6;margin:0">${bodyHtml}</p>
      ${actionHtml}
    </main>
  </body>
</html>`;

  return { subject, text, html };
}

/** Transactional email adapter using Resend HTTP API. */
export function createResendEmailProvider(
  apiKey: string,
  from: string,
): EmailProvider {
  return {
    name: "resend",
    async send(email) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [email.to],
          subject: email.subject,
          text: email.text,
          html: email.html,
        }),
      });
      if (!response.ok) {
        throw new Error(`Resend failed with status ${response.status}`);
      }
      const data = (await response.json()) as { id?: string };
      return { messageId: data.id };
    },
  };
}

/** Local mail-catcher adapter (Mailpit API). */
export function createMailpitEmailProvider(
  baseUrl = "http://127.0.0.1:54324",
  from = "BriefReady <no-reply@briefready.local>",
): EmailProvider {
  const endpoint = baseUrl.replace(/\/$/, "");
  return {
    name: "mailpit",
    async send(email) {
      const response = await fetch(`${endpoint}/api/v1/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          From: { Email: from },
          To: [{ Email: email.to }],
          Subject: email.subject,
          Text: email.text,
          HTML: email.html,
        }),
      });
      if (!response.ok) {
        throw new Error(`Mailpit failed with status ${response.status}`);
      }
      return {};
    },
  };
}

export type NotifyInput = {
  workspaceId: string;
  projectId?: string;
  approvalId?: string;
  template: EmailTemplateKind;
  to: string;
  subject?: string;
  message: string;
  actionLabel?: string;
  actionUrl?: string;
};

export type NotifyResult =
  | { sent: true; mode: "email"; provider: string; messageId?: string }
  | { sent: false; mode: "copy_only"; subject: string; text: string };

/**
 * Sends an approved email via the configured provider and records every send in the audit log.
 * If no provider is configured, returns `copy_only` mode so the UI displays Copy buttons.
 */
export function createNotifyActivity(
  provider: EmailProvider | null,
  recordAudit?: (entry: {
    workspaceId: string;
    projectId?: string;
    approvalId?: string;
    template: EmailTemplateKind;
    to: string;
    provider: string;
  }) => Promise<void>,
) {
  return async function sendNotification(
    input: NotifyInput,
  ): Promise<NotifyResult> {
    const rendered = renderEmailTemplate(input.template, input);

    if (!provider) {
      return {
        sent: false,
        mode: "copy_only",
        subject: rendered.subject,
        text: rendered.text,
      };
    }

    const res = await provider.send({
      to: input.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });

    await recordAudit?.({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      approvalId: input.approvalId,
      template: input.template,
      to: input.to,
      provider: provider.name,
    });

    return {
      sent: true,
      mode: "email",
      provider: provider.name,
      messageId: res.messageId,
    };
  };
}
