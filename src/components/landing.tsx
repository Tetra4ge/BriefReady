import {
  ArrowRight,
  BadgeCheck,
  ClipboardList,
  Copy,
  FileText,
  Highlighter,
  ListChecks,
  ListOrdered,
  MoveHorizontal,
  Quote,
  ShieldCheck,
  Tags,
  UserPen,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { config } from "@/config";
import rules from "@/config/guard-rules.json";
import { OffsetSquares, SectionTitle } from "./brand";
import { column as wrap } from "./cx";
import { Footer, SiteHeader } from "./shell";
import { LabelBadge } from "./ui";

const cta =
  "rounded-card inline-flex min-h-12 items-center justify-center gap-2 px-6 font-semibold sm:whitespace-nowrap";

const PROBLEMS = [
  [
    "It looks complete",
    "“Build a modern website quickly” reads like a request but settles almost nothing.",
  ],
  [
    "Gaps get guessed",
    "Pages, budget, deadline and the meaning of done are filled in by whoever builds it.",
  ],
  [
    "It surfaces late",
    "The mismatch appears at delivery, as rework, unpaid time and disputes.",
  ],
];

const STEPS = [
  [
    "Paste",
    "Drop in the client's message, exactly as it arrived by chat or email.",
  ],
  [
    "Read",
    "Wording rules and an AI model propose findings, each with the client's words.",
  ],
  [
    "Verify",
    "The Assumption Guard checks every quote and lowers anything unsupported.",
  ],
  [
    "Send",
    "Copy the ranked questions, and keep a brief that holds only confirmed facts.",
  ],
];

const FEATURES = [
  [
    Tags,
    "Three honest labels",
    "Every point is Confirmed, Unclear or Missing.",
  ],
  [
    Quote,
    "Proof for every point",
    "Click a finding to see the exact words, or click the words to find the finding.",
  ],
  [
    Highlighter,
    "Vague words, dates and amounts",
    "“ASAP”, “before Diwali” and “around 25k” are marked as you wait.",
  ],
  [
    ListChecks,
    "Checklists by project type",
    "Websites, apps, design and automation each have their own decisions.",
  ],
  [
    MoveHorizontal,
    "Contradiction warnings",
    "Simple but full of features, or two different budgets, are called out.",
  ],
  [
    ListOrdered,
    "Ranked client questions",
    "The three that block a quote come first, each with a reason. Edit and reorder them.",
  ],
  [Copy, "Copy anywhere", "Plain text, Markdown, WhatsApp or a ready email."],
  [
    FileText,
    "Confirmed-only brief",
    "Gaps read “To be confirmed”. Print it or save it as PDF.",
  ],
  [
    ClipboardList,
    "Deliverables checklist",
    "A list of what to deliver, built from confirmed facts.",
  ],
  [
    UserPen,
    "Your terms and assumptions",
    "Add your standard terms, assumptions and label changes, always marked as yours.",
  ],
  [
    ShieldCheck,
    "Guard report",
    "See everything the guard repaired, lowered, removed or added.",
  ],
  [
    WifiOff,
    "Works when the AI does not",
    "Wording rules and checklists still run, and the screen says so.",
  ],
] as const;

const USERS = [
  [
    "Freelancers",
    "Requests arrive in chat and prices are fixed. Find the gaps before you quote.",
  ],
  [
    "Small studios",
    "Whoever is free takes the request. Everyone reads the same evidence-linked brief.",
  ],
  [
    "Students and juniors",
    "Learn what a complete brief contains, and ask with confidence.",
  ],
];

const PROMISES = [
  ["Nothing is saved", "Your request and brief live only in the open page."],
  [
    "You stay in charge",
    "Override any label. Your changes never pose as the client's words.",
  ],
  [
    "No quiet guessing",
    "The guard can only lower confidence or remove a finding, never raise it.",
  ],
  [
    "Usable by everyone",
    "Keyboard friendly, readable on a phone, no colour-only meaning.",
  ],
];

const number = (i: number) => String(i + 1).padStart(2, "0");

/** A picture of the result, built from the bakery example. */
function Preview() {
  return (
    <figure className="rounded-dialog bg-surface rise relative w-full max-w-md p-5 shadow-2xl [animation-delay:150ms]">
      <figcaption className="text-small text-text-secondary">
        Illustration: what a result looks like
      </figcaption>
      <blockquote className="mt-3">
        “I need a website. Something{" "}
        <mark className="bg-label-unclear-bg">modern and clean</mark>. Can you
        get it done{" "}
        <mark className="bg-label-unclear-bg">before Christmas</mark>?”
      </blockquote>
      <ul className="mt-4 space-y-2">
        {(
          [
            ["confirmed", "A website", 300],
            ["unclear", "Which date, exactly?", 500],
            ["missing", "Who gives final approval?", 700],
          ] as const
        ).map(([label, text, delay]) => (
          <li
            key={label}
            className="rise border-border flex flex-wrap items-center gap-3 border-t pt-2"
            style={{ animationDelay: `${delay}ms` }}
          >
            <LabelBadge label={label} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function Landing() {
  return (
    <>
      <SiteHeader cta />
      <main className="flex-1 overflow-x-clip">
        <section className="bg-brand-charcoal text-white">
          <div
            className={`${wrap} relative grid items-center gap-12 py-14 lg:grid-cols-2 lg:py-24`}
          >
            <div
              aria-hidden
              data-testid="hero-block"
              className="bg-brand-yellow text-brand-charcoal absolute top-0 right-8 hidden h-64 w-56 lg:block"
            >
              <span className="dot-grid absolute top-8 right-8 h-28 w-36" />
            </div>
            <div className="rise">
              <p className="text-brand-yellow text-small font-semibold tracking-widest uppercase">
                Client requests, made clear
              </p>
              <h1 className="font-heading mt-4 text-[4rem] leading-[1.05] font-bold sm:text-[6rem]">
                Brief <br />
                <span className="text-brand-yellow">Ready.</span>
              </h1>
              <span
                aria-hidden
                className="bg-brand-yellow mt-6 block h-1 w-20"
              />
              <p className="text-h2 mt-6 max-w-md">
                Turn a vague project request into a clear, editable brief,
                without guessing.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Link
                  href="/analyse"
                  className={`${cta} bg-brand-yellow text-brand-charcoal lift`}
                >
                  Analyse a request
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
                <Link
                  href="/analyse?demo=guard"
                  prefetch={false}
                  className={`${cta} hover:bg-brand-charcoal-soft border border-white/30`}
                >
                  See the guard catch a fake quote
                </Link>
              </div>
            </div>
            <div className="text-text-primary relative flex justify-center lg:justify-end lg:pr-10">
              <Preview />
            </div>
          </div>
        </section>

        <section className={`${wrap} reveal py-16`}>
          <SectionTitle
            eyebrow="The problem"
            title="What goes wrong with vague requests"
          />
          <ul className="mt-8 grid gap-6 md:grid-cols-3">
            {PROBLEMS.map(([title, words]) => (
              <li key={title} className="border-brand-yellow border-l-4 pl-4">
                <h3 className="font-heading text-h2 font-semibold">{title}</h3>
                <p className="text-text-secondary mt-2">{words}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-surface">
          <div className={`${wrap} py-16`}>
            <SectionTitle
              eyebrow="How it works"
              title="Four steps from message to brief"
            />
            <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([title, words], i) => (
                <li key={title} className="reveal">
                  <span
                    aria-hidden
                    className="font-heading text-brand-gold-ink text-display font-bold"
                  >
                    {number(i)}
                  </span>
                  <h3 className="font-heading text-h2 font-semibold">
                    {title}
                  </h3>
                  <p className="text-text-secondary mt-1">{words}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={`${wrap} py-16`}>
          <SectionTitle
            eyebrow="What's inside"
            title="Everything in BriefReady"
          />
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([Icon, title, words]) => (
              <li
                key={title}
                className="rounded-card border-border bg-surface lift border p-5"
              >
                <span className="bg-brand-charcoal text-brand-yellow rounded-card inline-flex size-11 items-center justify-center">
                  <Icon aria-hidden className="size-5" />
                </span>
                <h3 className="font-heading text-h3 mt-4 font-semibold">
                  {title}
                </h3>
                <p className="text-text-secondary mt-1">{words}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-brand-charcoal text-white">
          <div className={`${wrap} grid gap-10 py-16 lg:grid-cols-[1fr_2fr]`}>
            <div>
              <SectionTitle
                eyebrow="Plain code, after the AI"
                title="The Assumption Guard"
                onDark
              />
              <p className="mt-4">
                The model proposes. Seven rules decide what you are allowed to
                see.
              </p>
              <Link
                href="/how-it-works"
                className="text-brand-yellow mt-4 inline-flex min-h-10 items-center underline"
              >
                How it works in detail
              </Link>
            </div>
            <ol className="grid gap-4 sm:grid-cols-2">
              {rules.map(([name, words]) => (
                <li
                  key={name}
                  className="bg-brand-charcoal-soft rounded-card reveal p-4"
                >
                  <h3 className="text-brand-yellow flex items-center gap-2 font-semibold">
                    <BadgeCheck aria-hidden className="size-4" />
                    {name}
                  </h3>
                  <p className="text-small mt-1">{words}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={`${wrap} reveal py-16`}>
          <SectionTitle
            eyebrow="Examples"
            title="Try it on a real-looking request"
          />
          <p className="text-text-secondary mt-4">
            These messages were written for BriefReady. Pick one and it opens
            ready to analyse.
          </p>
          <ul className="mt-6 flex flex-wrap gap-3">
            {config.examples.map((example) => (
              <li key={example.id}>
                <Link
                  href={`/analyse?example=${example.id}`}
                  className="rounded-chip border-border bg-surface hover:border-brand-yellow hover:bg-brand-yellow-soft lift inline-flex min-h-11 items-center border px-4"
                >
                  {example.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-surface">
          <div className={`${wrap} reveal py-16`}>
            <SectionTitle eyebrow="Target users" title="Who it is for" />
            <ul className="mt-8 grid gap-6 md:grid-cols-3">
              {USERS.map(([title, words], i) => (
                <li key={title}>
                  <span
                    aria-hidden
                    className="font-heading text-brand-gold-ink text-h2 font-bold"
                  >
                    {number(i)}
                  </span>
                  <h3 className="font-heading text-h2 font-semibold">
                    {title}
                  </h3>
                  <p className="text-text-secondary mt-1">{words}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={`${wrap} reveal py-16`}>
          <SectionTitle eyebrow="Trust" title="Responsible by design" />
          <dl className="mt-8 grid gap-6 sm:grid-cols-2">
            {PROMISES.map(([title, words]) => (
              <div key={title}>
                <dt className="font-heading text-h3 font-semibold">{title}</dt>
                <dd className="text-text-secondary">{words}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6">
            The request text is sent to an AI provider for analysis.{" "}
            <Link href="/trust" className="text-info underline">
              See what has been measured
            </Link>
            .
          </p>
        </section>

        <section className="bg-brand-yellow text-brand-charcoal relative">
          <div
            className={`${wrap} flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between`}
          >
            <div>
              <h2 className="font-heading text-h1 font-bold">
                Ask the right questions before you quote
              </h2>
              <p className="mt-1">Paste a message and see what is missing.</p>
            </div>
            <Link
              href="/analyse"
              className={`${cta} bg-brand-charcoal lift text-white`}
            >
              Analyse a request
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </section>
        <div className="bg-brand-charcoal relative h-28 overflow-hidden">
          <OffsetSquares className="absolute top-4 right-8" />
          <p className={`${wrap} text-brand-yellow pt-10 font-semibold`}>
            Team lsrahul12
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
