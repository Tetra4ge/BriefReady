"use client";

import { CircleDashed, Copy, Printer } from "lucide-react";
import { config } from "@briefready/config";
import { slot } from "@briefready/core/checklists";
import { briefText, sectionText } from "@briefready/core/export";
import { useAppContext } from "@/components/analyse/store";
import { Button, EditableText, copyText, cx } from "@/components/ui/ui";

export function BriefTab() {
  const { state, view, jumpToSpan, notify } = useAppContext();
  if (!view) return null;
  const { brief, items } = view;

  const copy = async (text: string) => {
    if (await copyText(text)) notify("Brief copied");
  };

  return (
    <div className="space-y-6 print:text-black">
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button
          variant="primary"
          onClick={() => copy(briefText(brief, "plain"))}
        >
          <Copy aria-hidden className="size-4" />
          Copy all
        </Button>
        <Button onClick={() => copy(briefText(brief, "markdown"))}>
          Copy all as Markdown
        </Button>
        {config.app.features["S-07"] && (
          <Button onClick={() => window.print()}>
            <Printer aria-hidden className="size-4" />
            Print or save as PDF
          </Button>
        )}
      </div>

      <div>
        <h2 className="font-heading text-h1 font-semibold break-words">
          {brief.title}
        </h2>
        <p className="hidden print:block">
          {new Date().toLocaleDateString("en-GB", { dateStyle: "long" })}
        </p>
      </div>

      {brief.sections.map((section) => (
        <section key={section.id} className="break-inside-avoid">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-heading text-h2 font-semibold">
              {section.title}
            </h3>
            <Button
              variant="ghost"
              className="print:hidden"
              aria-label={`Copy ${section.title}`}
              onClick={() => copy(sectionText(section, "plain"))}
            >
              <Copy aria-hidden className="size-4" />
            </Button>
          </div>
          <dl className="space-y-2">
            {section.fields.map((field) => {
              const sources = items.filter((i) =>
                field.sourceItemIds.includes(i.id),
              );
              const open = field.status === "to_be_confirmed";
              return (
                <div key={field.id}>
                  <dt className="text-small font-semibold">{field.label}</dt>
                  <dd>
                    <EditableText
                      multiline
                      value={field.value}
                      label={field.label}
                      buttonLabel={`Edit ${field.label}`}
                      onSave={(value) => state.edit(`b:${field.id}`, value)}
                      className={cx(open && "text-text-secondary italic")}
                    />
                    <span className="text-small text-text-secondary flex flex-wrap items-center gap-2 px-1">
                      {open && field.clientWording && (
                        <span>(you wrote “{field.clientWording}”)</span>
                      )}
                      {sources.flatMap((item) =>
                        item.evidence.slice(0, 1).map((e) => (
                          <button
                            key={item.id}
                            type="button"
                            aria-label={`S${e.sentenceId}: show the source`}
                            onClick={() => jumpToSpan(e.span)}
                            className="rounded-chip bg-surface-muted min-h-8 px-2 print:min-h-0 print:bg-transparent print:p-0"
                          >
                            S{e.sentenceId}
                          </button>
                        )),
                      )}
                      {sources.some((i) => i.overridden) && (
                        <span>confirmed by you</span>
                      )}
                      {field.mark && <span>{field.mark}</span>}
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}

      {brief.notCovered.length > 0 && (
        <section>
          <h3 className="font-heading text-h2 font-semibold">
            Not covered until confirmed
          </h3>
          <ul className="mt-1">
            {brief.notCovered.map((id) => (
              <li key={id} className="flex items-center gap-2">
                <CircleDashed
                  aria-hidden
                  className="text-label-missing size-4"
                />
                {slot(id).name}
              </li>
            ))}
          </ul>
        </section>
      )}

      {brief.standardTerms.length > 0 && (
        <section className="border-border border-l-4 pl-4">
          <h3 className="font-heading text-h2 font-semibold">
            Your standard terms
          </h3>
          <ul className="list-disc pl-5">
            {brief.standardTerms.map((term) => (
              <li key={term}>{term}</li>
            ))}
          </ul>
        </section>
      )}

      {brief.assumptions.length > 0 && (
        <section className="border-label-assumption border-l-4 pl-4">
          <h3 className="font-heading text-h2 font-semibold">
            Assumptions to confirm
          </h3>
          <ul className="list-disc pl-5">
            {brief.assumptions.map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-small hidden print:block">
        Prepared with BriefReady. Items marked To be confirmed are not agreed.
      </p>
    </div>
  );
}
