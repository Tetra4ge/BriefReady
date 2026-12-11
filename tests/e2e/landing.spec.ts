import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("landing page presents the product and its features", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /Brief\s*Ready/ }),
  ).toBeVisible();
  for (const heading of [
    "What goes wrong with vague requests",
    "Four steps from message to brief",
    "Everything in BriefReady",
    "The Assumption Guard",
    "Try it on a real-looking request",
    "Who it is for",
    "Responsible by design",
  ])
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();

  // every feature of the product is named
  for (const feature of [
    "Three honest labels",
    "Proof for every point",
    "Vague words, dates and amounts",
    "Checklists by project type",
    "Contradiction warnings",
    "Ranked client questions",
    "Copy anywhere",
    "Confirmed-only brief",
    "Deliverables checklist",
    "Your terms and assumptions",
    "Guard report",
    "Works when the AI does not",
  ])
    await expect(page.getByRole("heading", { name: feature })).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations
      .filter((v) => ["serious", "critical"].includes(v.impact ?? ""))
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
  ).toEqual([]);
});

test("landing page fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await expect(
    page.getByRole("link", { name: "Analyse a request" }).first(),
  ).toBeInViewport();
});

test("landing links open the tool ready to use", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Analyse a request" }).first().click();
  await expect(
    page.getByRole("textbox", { name: "Client request" }),
  ).toBeFocused();

  await page.goto("/");
  await page.getByRole("link", { name: "Gym app" }).click();
  await expect(
    page.getByRole("textbox", { name: "Client request" }),
  ).toHaveValue(/app for our gym members/);

  await page.goto("/");
  await page
    .getByRole("link", { name: "See the guard catch a fake quote" })
    .first()
    .click();
  await expect(
    page.getByRole("dialog", { name: "Assumption Guard" }),
  ).toBeVisible();
});

test("the analyse button is visible without scrolling on a laptop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/analyse?example=ex-bakery");
  await expect(
    page.getByRole("button", { name: "Analyse request" }),
  ).toBeInViewport({ ratio: 1 });
});

test("the landing page is one continuous canvas", async ({ page }) => {
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main).toHaveCSS("background-color", "rgb(38, 38, 38)");
  for (const section of await main.locator("section").all())
    await expect(section).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("the hero preview links words and findings", async ({ page }) => {
  await page.goto("/");
  const preview = page.getByRole("figure");
  const word = (name: string) =>
    preview.getByRole("button", { name, exact: true });
  const finding = (name: RegExp) => preview.getByRole("button", { name });

  await word("modern and clean").click();
  await expect(finding(/Which sites/)).toHaveAttribute("aria-pressed", "true");

  await finding(/Which date/).click();
  await expect(word("before Christmas")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(word("modern and clean")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test.describe("with motion allowed", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("nothing on the landing page loops by itself", async ({ page }) => {
    await page.goto("/");
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations === Infinity)
            .length,
      ),
    ).toBe(0);
  });
});
