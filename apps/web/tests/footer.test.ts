import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { Footer } from "@/components/shell/shell";

afterEach(() => vi.unstubAllEnvs());

test("a blank version variable falls back to the default version", () => {
  vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "");
  expect(renderToStaticMarkup(createElement(Footer))).toMatch(
    /Version (<!-- -->)?0\.1\.0/,
  );
});
