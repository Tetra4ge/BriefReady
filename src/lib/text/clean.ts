// Control characters other than tab and line breaks, plus invisible spacers.
// The joiners U+200C and U+200D stay: Indian scripts and emoji need them.
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​⁠﻿]/g;

/** Applied before anything else, so every later position refers to the cleaned text. */
export const cleanInput = (text: string) => text.replace(INVISIBLE, "");

/** True when more than 30% of the letters are outside the Latin script. */
export function mostlyNonLatin(text: string) {
  const letters = text.match(/\p{L}/gu) ?? [];
  const other = letters.filter((l) => !/\p{Script=Latin}/u.test(l));
  return other.length > letters.length * 0.3;
}
