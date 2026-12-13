import {
  ArrowRight,
  BadgeCheck,
  Check,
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
import { config } from "@briefready/config";
import rules from "@briefready/config/guard-rules.json";
import { Glow, SectionTitle } from "./brand";
import { column as wrap } from "@/components/ui/cx";
import { HeroPreview } from "./hero-preview";
import { Footer, SiteHeader } from "@/components/shell/shell";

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

const VAGUE = [
  "ASAP",
  "modern and clean",
  "something simple",
  "around 25k",
  "before Diwali",
  "nothing too fancy",
  "like the big apps",
];

const panel =
  "rounded-dialog border border-white/10 bg-white/[0.04] shadow-[0_1px_0_rgb(255_255_255/0.04)_inset]";

const FACTS = [
  "Every point comes with the client's own words",
  "Nothing is saved on the free quick analysis",
  "Wording rules still run when the AI is down",
];

export function Landing() {
  return (
    <>
      <SiteHeader cta />
      <main className="canvas bg-brand-charcoal flex-1 overflow-x-clip text-white">
        <section className="relative">
          <Glow className="top-1/4 -left-40 size-[36rem]" />
          <div
            className={`${wrap} relative grid items-center gap-14 py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-24`}
          >
            <div className="rise">
              <p className="border-brand-yellow/40 bg-brand-yellow/10 text-brand-yellow text-small inline-flex items-center gap-2 rounded-full border px-3 py-1 font-semibold">
                <BadgeCheck aria-hidden className="size-4" />
                Client requests, made clear
              </p>
              <h1 className="font-heading mt-6 text-[3.5rem] leading-[1.05] font-bold sm:text-[5rem]">
                Brief<span className="text-brand-yellow">Ready.</span>
              </h1>
              <p className="text-h2 mt-5 max-w-lg text-white/85">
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
                  className={`${cta} hover:bg-white/10 border border-white/30`}
                >
                  See the guard catch a fake quote
                </Link>
              </div>
              <ul className="mt-8 space-y-2 text-white/70">
                {FACTS.map((fact) => (
                  <li key={fact} className="flex items-start gap-2">
                    <Check
                      aria-hidden
                      className="text-brand-yellow mt-1 size-4 shrink-0"
                    />
                    {fact}
                  </li>
                ))}
              </ul>
            </div>
            <div
              data-testid="hero-block"
              className="relative flex justify-center lg:justify-end"
            >
              <span
                aria-hidden
                className="bg-brand-yellow/20 absolute -inset-6 rounded-[2rem] blur-3xl"
              />
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* The vague words a client sends, drifting past as the page scrolls. */}
        <div
          aria-hidden
          className="relative overflow-hidden border-y border-white/10 bg-white/[0.03] py-4"
        >
          <p className="slide font-heading text-h2 whitespace-nowrap text-white/60">
            {[...VAGUE, ...VAGUE, ...VAGUE].map((word, i) => (
              <span key={i} className="mx-4">
                “{word}” <span className="text-brand-yellow ml-6">·</span>
              </span>
            ))}
          </p>
        </div>

        <section className={`${wrap} relative py-24`}>
          <Glow className="-top-24 right-0 size-[32rem]" />
          <SectionTitle
            eyebrow="The problem"
            title="What goes wrong with vague requests"
          />
          <ul className="relative mt-12 grid gap-6 md:grid-cols-3">
            {PROBLEMS.map(([title, words], i) => (
              <li key={title} className={`${panel} reveal lift p-7`}>
                <span
                  aria-hidden
                  className="font-heading text-brand-yellow/60 text-h2 font-bold"
                >
                  {number(i)}
                </span>
                <h3 className="font-heading text-h2 mt-2 font-semibold">
                  {title}
                </h3>
                <p className="mt-2 text-white/70">{words}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${wrap} relative py-24`}>
          <Glow className="top-0 -left-56 size-[34rem]" />
          <SectionTitle
            eyebrow="How it works"
            title="Four steps from message to brief"
          />
          <ol className="relative mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, words], i) => (
              <li key={title} className={`${panel} reveal relative p-7`}>
                <span
                  aria-hidden
                  className="bg-brand-yellow text-brand-charcoal font-heading rounded-card inline-flex size-10 items-center justify-center font-bold"
                >
                  {i + 1}
                </span>
                <h3 className="font-heading text-h2 mt-4 font-semibold">
                  {title}
                </h3>
                <p className="mt-2 text-white/70">{words}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={`${wrap} relative py-24`}>
          <Glow className="top-1/4 -right-40 size-[40rem]" />
          <SectionTitle
            eyebrow="What's inside"
            title="Everything in BriefReady"
          >
            From the first message to the questions you send back.
          </SectionTitle>
          <ul className="relative mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([Icon, title, words]) => (
              <li key={title} className={`${panel} reveal lift group p-6`}>
                <span className="bg-brand-yellow/15 text-brand-yellow rounded-card group-hover:bg-brand-yellow group-hover:text-brand-charcoal inline-flex size-11 items-center justify-center transition-colors">
                  <Icon aria-hidden className="size-5" />
                </span>
                <h3 className="font-heading text-h3 mt-4 font-semibold">
                  {title}
                </h3>
                <p className="mt-1 text-white/70">{words}</p>
              </li>
            ))}
          </ul>
        </section>

        <section
          className={`${wrap} relative grid gap-12 py-24 lg:grid-cols-[1fr_2fr] lg:gap-16`}
        >
          <Glow className="top-1/3 -left-48 size-[32rem]" />
          <div className="relative self-start lg:sticky lg:top-24">
            <SectionTitle
              align="left"
              eyebrow="Plain code, after the AI"
              title="The Assumption Guard"
            >
              The model proposes. Seven rules decide what you are allowed to
              see.
            </SectionTitle>
            <Link
              href="/how-it-works"
              className="text-brand-yellow mt-4 inline-flex min-h-10 items-center gap-1 font-semibold underline"
            >
              How it works in detail
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
          <ol className="relative space-y-4">
            {rules.map(([name, words]) => (
              <li key={name} className={`${panel} reveal lift p-5`}>
                <h3 className="text-brand-yellow flex items-center gap-2 font-semibold">
                  <BadgeCheck aria-hidden className="size-4" />
                  {name}
                </h3>
                <p className="mt-1 text-white/70">{words}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className={`${wrap} relative py-24`}>
          <Glow className="-top-10 right-10 size-[28rem]" />
          <SectionTitle
            eyebrow="Examples"
            title="Try it on a real-looking request"
          >
            These messages were written for BriefReady. Pick one and it opens
            ready to analyse.
          </SectionTitle>
          <ul className="reveal relative mt-10 flex flex-wrap justify-center gap-3">
            {config.examples.map((example) => (
              <li key={example.id}>
                <Link
                  href={`/analyse?example=${example.id}`}
                  className="hover:border-brand-yellow hover:bg-brand-yellow hover:text-brand-charcoal lift inline-flex min-h-12 items-center gap-2 rounded-full border border-white/20 bg-white/[0.04] px-5 transition-colors"
                >
                  {example.label}
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${wrap} relative py-24`}>
          <Glow className="top-0 -left-40 size-[30rem]" />
          <SectionTitle eyebrow="Target users" title="Who it is for" />
          <ul className="relative mt-12 grid gap-6 md:grid-cols-3">
            {USERS.map(([title, words], i) => (
              <li key={title} className={`${panel} reveal lift p-7`}>
                <span
                  aria-hidden
                  className="font-heading text-brand-yellow/60 text-h2 font-bold"
                >
                  {number(i)}
                </span>
                <h3 className="font-heading text-h2 mt-2 font-semibold">
                  {title}
                </h3>
                <p className="mt-2 text-white/70">{words}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${wrap} relative py-24`}>
          <Glow className="top-0 -right-40 size-[30rem]" />
          <SectionTitle eyebrow="Trust" title="Responsible by design" />
          <dl className="relative mt-12 grid gap-6 sm:grid-cols-2">
            {PROMISES.map(([title, words]) => (
              <div key={title} className={`${panel} reveal p-6`}>
                <dt className="font-heading text-h3 text-brand-yellow font-semibold">
                  {title}
                </dt>
                <dd className="mt-1 text-white/70">{words}</dd>
              </div>
            ))}
          </dl>
          <p className="relative mt-6 text-center text-white/70">
            The request text is sent to an AI provider for analysis.{" "}
            <Link href="/trust" className="text-brand-yellow underline">
              See what has been measured
            </Link>
            .
          </p>
        </section>

        <section className={`${wrap} relative pt-8 pb-24`}>
          <div className="on-light bg-brand-yellow text-brand-charcoal rounded-dialog reveal relative flex flex-col items-center gap-6 overflow-hidden p-10 text-center md:p-14">
            <span
              aria-hidden
              className="dot-grid absolute -top-3 right-8 hidden h-28 w-36 opacity-25 md:block"
            />
            <div className="relative">
              <h2 className="font-heading text-h1 sm:text-display font-bold">
                Ask the right questions before you quote
              </h2>
              <p className="mt-2">Paste a message and see what is missing.</p>
            </div>
            <Link
              href="/analyse"
              className={`${cta} bg-brand-charcoal lift relative shrink-0 text-white`}
            >
              Analyse a request
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
