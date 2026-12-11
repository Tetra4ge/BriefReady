import { cx } from "./cx";

/** Eyebrow, heading and the short gold underline used on every section. */
export function SectionTitle({
  eyebrow,
  title,
  onDark = false,
}: {
  eyebrow: string;
  title: string;
  onDark?: boolean;
}) {
  return (
    <div>
      <p
        className={cx(
          "text-small font-semibold tracking-widest uppercase",
          onDark ? "text-brand-yellow" : "text-brand-gold-ink",
        )}
      >
        {eyebrow}
      </p>
      <h2
        className={cx(
          "font-heading text-h1 mt-1 font-bold",
          onDark && "text-white",
        )}
      >
        {title}
      </h2>
      <span aria-hidden className="bg-brand-yellow mt-3 block h-1 w-16" />
    </div>
  );
}

/** The outlined square over a dark one, from the cover. */
export function OffsetSquares({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cx("block size-28", className)}>
      <span className="border-brand-yellow absolute size-20 border-2" />
      <span className="bg-brand-charcoal-soft absolute top-5 left-5 size-20" />
    </span>
  );
}
