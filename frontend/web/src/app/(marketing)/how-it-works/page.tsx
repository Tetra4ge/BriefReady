import type { Metadata } from "next";
import Image from "next/image";
import { Page, Section } from "@/components/marketing/page";
import rules from "@briefready/config/guard-rules.json";

export const metadata: Metadata = { title: "How it works · BriefReady" };

const STEPS = [
  ["Wording rules", "Plain code finds vague words, dates and amounts."],
  ["AI proposal", "An AI model proposes findings, each with a quote."],
  [
    "Assumption Guard",
    "Plain code checks every quote and claim, and can only keep, repair, lower or remove them.",
  ],
  [
    "Questions and brief",
    "Gaps become ranked questions. Only Confirmed points reach the brief.",
  ],
];

export default function HowItWorks() {
  return (
    <Page title="How it works">
      <Section title="Four steps">
        <ol className="list-decimal space-y-1 pl-5">
          {STEPS.map(([name, words]) => (
            <li key={name}>
              <strong>{name}.</strong> {words}
            </li>
          ))}
        </ol>
        <Image
          src="/architecture.svg"
          alt="The request goes through the wording rules, then the AI, then the guard, and ends as questions, a brief and a checklist."
          width={720}
          height={100}
          unoptimized
          className="h-auto w-full"
        />
      </Section>
      <Section title="What the labels mean">
        <dl className="space-y-2">
          <div>
            <dt className="font-semibold">Confirmed</dt>
            <dd>The client clearly stated it and you can act on it.</dd>
          </div>
          <div>
            <dt className="font-semibold">Unclear</dt>
            <dd>The client mentioned it, but it still needs a decision.</dd>
          </div>
          <div>
            <dt className="font-semibold">Missing</dt>
            <dd>The client did not mention it.</dd>
          </div>
          <div>
            <dt className="font-semibold">Your assumption</dt>
            <dd>
              Something you added. It is never shown as the client&apos;s.
            </dd>
          </div>
        </dl>
      </Section>
      <Section title="What the guard does">
        <ul className="list-disc pl-5">
          {rules.map(([name, words]) => (
            <li key={name}>
              <strong>{name}.</strong> {words}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="What is stored">
        <p>
          BriefReady does not save your request or your brief. The request text
          is sent to the AI provider for analysis. Your standard terms are kept
          only in your browser.
        </p>
      </Section>
      <Section title="When the AI is unavailable">
        <p>
          The wording rules and checklists still run, and the screen says so.
          Nothing is marked Confirmed from rules alone. For the built-in
          examples a recorded AI answer is shown when one is available, also
          labelled.
        </p>
      </Section>
    </Page>
  );
}
