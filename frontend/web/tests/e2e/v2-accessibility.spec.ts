import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
}

test.use({ contextOptions: { reducedMotion: "reduce" } });

test.describe("v2 screens accessibility", () => {
  test.skip(
    !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_API_URL,
    "Requires local v2 platform (npm run platform:up)",
  );

  test("no serious or critical violations on sign-in and workspace screens", async ({
    page,
  }) => {
    await page.goto("/signin");
    expect(await seriousViolations(page), "signin").toEqual([]);

    await page.goto("/app");
    expect(await seriousViolations(page), "dashboard").toEqual([]);

    const firstProject = page
      .getByRole("list", { name: "Projects" })
      .getByRole("button")
      .first();
    if (await firstProject.isVisible()) {
      await firstProject.click();
      for (const tabName of [
        /^Review/,
        /^Questions/,
        /^Brief/,
        /^Checklist/,
        /^Sources/,
        /^Timeline/,
      ]) {
        await page.getByRole("tab", { name: tabName }).click();
        expect(await seriousViolations(page), String(tabName)).toEqual([]);
      }
    }
  });
});
