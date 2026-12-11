import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const colour = (name: string) =>
  name.startsWith("#")
    ? name
    : new RegExp(`--color-${name}: (#[0-9a-f]{6})`).exec(css)![1]!;

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const ratio = (a: string, b: string) => {
  const [light, dark] = [luminance(colour(a)), luminance(colour(b))].sort(
    (x, y) => y - x,
  );
  return (light! + 0.05) / (dark! + 0.05);
};

const PAIRS: [string, string][] = [
  ["text-primary", "surface"],
  ["text-primary", "surface-muted"],
  ["text-primary", "brand-yellow-soft"],
  ["text-secondary", "surface"],
  ["text-secondary", "surface-muted"],
  ["text-secondary", "brand-yellow-soft"],
  ["label-confirmed", "label-confirmed-bg"],
  ["label-unclear", "label-unclear-bg"],
  ["label-missing", "label-missing-bg"],
  ["label-assumption", "label-assumption-bg"],
  ["info", "info-bg"],
  ["info", "surface"],
  ["info", "surface-muted"],
  ["text-primary", "brand-yellow"],
  ["brand-yellow", "brand-charcoal"],
  ["brand-gold-ink", "surface"],
  ["brand-gold-ink", "surface-muted"],
  ["#ffffff", "brand-charcoal"],
];

describe("colour contrast (WCAG AA, 4.5:1)", () => {
  it.each(PAIRS)("%s on %s", (text, background) => {
    expect(ratio(text, background)).toBeGreaterThanOrEqual(4.5);
  });
});
