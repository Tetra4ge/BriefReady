import { cx } from "@/components/ui/cx";

/** Eyebrow, heading and the short gold underline used on every section. */
export function SectionTitle({
  eyebrow,
  title,
}: {
  eyebrow: string;
  title: string;
}) {
  return (
    <div className="reveal">
      <p className="text-brand-yellow text-small font-semibold tracking-widest uppercase">
        {eyebrow}
      </p>
      <h2 className="font-heading text-h1 sm:text-display mt-1 font-bold">
        {title}
      </h2>
      <span aria-hidden className="bg-brand-yellow mt-3 block h-1 w-16" />
    </div>
  );
}

/** A soft pool of gold that lets one section run into the next. */
export function Glow({ className }: { className: string }) {
  return <span aria-hidden className={cx("glow", className)} />;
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
