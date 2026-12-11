import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import sample from "@briefready/testing/fixtures/sample-results/ex-bakery.json" with { type: "json" };

async function serious(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
}

test.use({ contextOptions: { reducedMotion: "reduce" } });

test("no serious accessibility problem on the home page and workspace", async ({
  page,
}) => {
  await page.goto("/analyse");
  expect(await serious(page)).toEqual([]);

  await page.route("**/api/analyze", (route) =>
    route.fulfill({ json: sample }),
  );
  await page.getByRole("button", { name: "Bakery website" }).click();
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByRole("status")).toContainText("Analysis complete");
  for (const tab of ["Review", "Questions", "Brief", "Checklist"]) {
    await page.getByRole("tab", { name: tab }).click();
    expect(await serious(page), tab).toEqual([]);
  }
  await page.getByRole("button", { name: /^Guard:/ }).click();
  expect(await serious(page), "guard dialog").toEqual([]);
});

test("the main path works from the keyboard alone", async ({ page }) => {
  await page.route("**/api/analyze", (route) =>
    route.fulfill({ json: sample }),
  );
  await page.goto("/analyse");
  await page.keyboard.type("We need a website for our bakery soon.");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(page.getByRole("status")).toContainText("Analysis complete");

  await page.getByRole("tab", { name: "Review" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Questions" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");

  const first = page.locator("[data-card]").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("[data-card]").nth(1)).toBeFocused();
  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
});
