import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// contrast is judged on the finished screen, not halfway through an entrance
test.use({ contextOptions: { reducedMotion: "reduce" } });

test("guard demo: four planted mistakes, clearly labelled", async ({
  page,
}) => {
  await page.goto("/analyse");
  await page
    .getByRole("button", { name: "See the guard catch a fake quote" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Assumption Guard" });
  await expect(dialog).toBeVisible();
  const plants = dialog.getByRole("region", { name: "Planted mistakes" });
  await expect(plants.getByRole("listitem")).toHaveCount(4);
  await expect(plants.getByText("Caught")).toHaveCount(4);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByText("Demo: this uses a hand-written sample reply", {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Try your own request" }).click();
  await expect(
    page.getByRole("textbox", { name: "Client request" }),
  ).toHaveValue("");
});

for (const [link, heading] of [
  ["Trust", "Trust"],
  ["How it works", "How it works"],
]) {
  test(`${link} page loads from the header and passes checks`, async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .getByRole("banner")
      .getByRole("link", { name: link!, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.filter((v) =>
        ["serious", "critical"].includes(v.impact ?? ""),
      ),
    ).toEqual([]);
    await page.setViewportSize({ width: 360, height: 740 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
}

test("Trust page says what was not measured", async ({ page }) => {
  await page.goto("/trust");
  await expect(page.getByText("Not measured yet").first()).toBeVisible();
});
