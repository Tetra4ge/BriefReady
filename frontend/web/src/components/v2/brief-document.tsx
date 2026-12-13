import type { Brief } from "@briefready/contracts";

export type SignatureBlock = {
  name: string;
  signedAt: string;
  version: number;
  contentHash: string;
};

/** The brief as the client agrees to it. Used by the signing page and the export. */
export function BriefDocument({
  brief,
  signature,
}: {
  brief: Brief;
  signature?: SignatureBlock | null;
}) {
  return (
    <article className="space-y-5">
      <h2 className="font-heading text-h2 font-semibold">{brief.title}</h2>
      {brief.sections.map((section) => (
        <section key={section.id} className="space-y-2">
          <h3 className="font-heading text-lg font-semibold">
            {section.title}
          </h3>
          <dl className="space-y-2">
            {section.fields.map((field) => (
              <div key={field.id}>
                <dt className="text-small text-text-secondary font-medium">
                  {field.label}
                </dt>
                <dd
                  className={
                    field.status === "to_be_confirmed"
                      ? "text-text-secondary italic"
                      : ""
                  }
                >
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {brief.notCovered.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-heading text-lg font-semibold">
            Not covered until confirmed
          </h3>
          <ul className="list-disc pl-5">
            {brief.notCovered.map((slot) => (
              <li key={slot}>{slot.replaceAll("_", " ")}</li>
            ))}
          </ul>
        </section>
      )}
      {brief.assumptions.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-heading text-lg font-semibold">Assumptions</h3>
          <ul className="list-disc pl-5">
            {brief.assumptions.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </section>
      )}
      {brief.standardTerms.length > 0 && (
        <section className="space-y-1">
          <h3 className="font-heading text-lg font-semibold">
            Your standard terms
          </h3>
          <ul className="list-disc pl-5">
            {brief.standardTerms.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </section>
      )}
      {signature && (
        <section
          aria-label="Signature"
          className="border-border space-y-1 border-t pt-4"
        >
          <h3 className="font-heading text-lg font-semibold">Signature</h3>
          <p>
            Signed by <strong>{signature.name}</strong> on{" "}
            {new Date(signature.signedAt).toLocaleString()}.
          </p>
          <p className="text-small text-text-secondary">
            Version {signature.version} · content hash{" "}
            <code className="break-all">{signature.contentHash}</code>
          </p>
          <p className="text-small text-text-secondary">
            A record of agreement for project clarity, not a legally verified
            e-signature.
          </p>
        </section>
      )}
    </article>
  );
}
