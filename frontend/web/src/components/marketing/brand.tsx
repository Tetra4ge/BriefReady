import type { ReactNode } from "react";
import { cx } from "@/components/ui/cx";

/** Eyebrow, heading and the short gold underline used on every section. */
export function SectionTitle({
  eyebrow,
  title,
  children,
  align = "center",
}: {
  eyebrow: string;
  title: string;
  /** A sentence under the heading. */
  children?: ReactNode;
  align?: "center" | "left";
}) {
  const center = align === "center";
  return (
    <div className={cx("reveal", center && "mx-auto max-w-3xl text-center")}>
      <p className="text-brand-yellow text-small font-semibold tracking-widest uppercase">
        {eyebrow}
      </p>
      <h2 className="font-heading text-h1 sm:text-display mt-2 font-bold">
        {title}
      </h2>
      {children && <p className="mt-3 text-white/70">{children}</p>}
    </div>
  );
}

/** A soft pool of gold that lets one section run into the next. */
export function Glow({ className }: { className: string }) {
  return <span aria-hidden className={cx("glow", className)} />;
}
