/** Joins class names. In its own file so server components can call it. */
export const cx = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(" ");

/** The shared page column: bars and content line up on wide screens. */
export const column = "max-w-workspace mx-auto w-full px-4 sm:px-8";

const VARIANT = {
  primary:
    "bg-brand-yellow text-brand-charcoal font-semibold hover:brightness-95",
  secondary: "border border-border bg-surface hover:bg-surface-muted",
  ghost: "hover:bg-surface-muted",
  dark: "border border-white/30 text-white hover:bg-brand-charcoal-soft",
};

export const buttonClass = (variant: Variant = "secondary") =>
  cx(
    "rounded-card inline-flex min-h-10 items-center justify-center gap-2 px-3 py-1.5",
    "disabled:cursor-not-allowed disabled:opacity-50",
    VARIANT[variant],
  );

export type Variant = keyof typeof VARIANT;

/** One look for every text field, select and text area. */
export const inputClass =
  "rounded-card border-border bg-surface focus:border-brand-yellow block min-h-11 w-full border-2 px-3 py-2 transition-colors";
