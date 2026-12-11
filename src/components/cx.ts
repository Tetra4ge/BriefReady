/** Joins class names. In its own file so server components can call it. */
export const cx = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(" ");

/** The shared page column: bars and content line up on wide screens. */
export const column = "max-w-workspace mx-auto w-full px-4 sm:px-8";
