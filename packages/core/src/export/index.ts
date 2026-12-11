import { slot } from "@briefready/core/checklists";
import type { Brief, BriefSection, Question } from "@briefready/contracts";

export type CopyFormat = "plain" | "markdown" | "whatsapp" | "email";

const WHATSAPP_LIMIT = 1500;
const numbered = (list: Question[], from = 1) =>
  list.map((q, i) => `${from + i}. ${q.text}`).join("\n");

export function questionsText(
  questions: Question[],
  format: CopyFormat,
  includeLater = false,
): string {
  const shown = includeLater
    ? questions
    : questions.filter((q) => q.tier !== "later");
  switch (format) {
    case "plain":
      return numbered(shown);
    case "markdown":
      return `## Questions\n\n${numbered(shown)}`;
    case "whatsapp": {
      const greet = (body: string) =>
        `Hi! Before I share a quote, a few quick questions:\n\n${body}`;
      const full = greet(numbered(shown));
      if (full.length <= WHATSAPP_LIMIT) return full;
      return `${greet(numbered(shown.filter((q) => q.tier !== "later")))}\n\nI'll send a few more questions after these.`;
    }
    case "email": {
      let from = 1;
      const groups = (["ask_first", "next", "later"] as const).flatMap(
        (tier) => {
          const group = shown.filter((q) => q.tier === tier);
          if (!group.length) return [];
          const text = numbered(group, from);
          from += group.length;
          return [text];
        },
      );
      return [
        "Subject: A few questions about your project",
        "Hi,",
        "Before I share a quote, I have a few questions:",
        ...groups,
        "Thanks,\n[Your name]",
      ].join("\n\n");
    }
  }
}

type BriefFormat = Exclude<CopyFormat, "email">;

const heading = (title: string, format: BriefFormat) =>
  format === "plain"
    ? title.toUpperCase()
    : format === "markdown"
      ? `## ${title}`
      : `*${title}*`;

export function sectionText(
  section: BriefSection,
  format: BriefFormat,
): string {
  const lines = section.fields.map((f) => {
    const value =
      f.status === "confirmed"
        ? f.value
        : `${format === "markdown" ? "*To be confirmed*" : "To be confirmed"}${f.clientWording ? ` (you wrote "${f.clientWording}")` : ""}`;
    return format === "markdown"
      ? `- **${f.label}:** ${value}`
      : `${f.label}: ${value}`;
  });
  return `${heading(section.title, format)}\n${lines.join("\n")}`;
}

export function briefText(brief: Brief, format: BriefFormat): string {
  const list = (title: string, entries: string[]) =>
    entries.length
      ? [
          `${heading(title, format)}\n${entries.map((e) => `- ${e}`).join("\n")}`,
        ]
      : [];
  return [
    format === "markdown" ? `# ${brief.title}` : brief.title,
    ...brief.sections.map((s) => sectionText(s, format)),
    ...list(
      "Not covered until confirmed",
      brief.notCovered.map((id) => slot(id).name),
    ),
    ...list("Your standard terms (not from the client)", brief.standardTerms),
    ...list("Assumptions to confirm", brief.assumptions),
  ].join("\n\n");
}
