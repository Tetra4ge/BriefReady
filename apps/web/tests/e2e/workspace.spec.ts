import { expect, test, type Page } from "@playwright/test";
import sample from "@briefready/testing/fixtures/sample-results/ex-bakery.json" with { type: "json" };

/** A fixed AI result, so the flow does not depend on a model. */
async function openSample(page: Page) {
  await page.route("**/api/analyze", (route) =>
    route.fulfill({ json: sample }),
  );
  await page.goto("/analyse");
  await page.getByRole("button", { name: "Bakery website" }).click();
  await page.getByRole("button", { name: "Analyse request" }).click();
  await expect(page.getByText("4 of 13 decisions confirmed")).toBeVisible();
}

const card = (page: Page, slot: string) =>
  page.getByRole("article", { name: new RegExp(`^${slot}:`) });

test("input: focus, counter, hint and example chips", async ({ page }) => {
  await page.goto("/analyse");
  const box = page.getByRole("textbox", { name: "Client request" });
  const go = page.getByRole("button", { name: "Analyse request" });
  await expect(box).toBeFocused();
  await expect(go).toBeDisabled();
  await expect(
    page.getByText("Paste at least a sentence or two from the client."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Very vague request" }).click();
  await expect(box).toHaveValue(/Need a website/);
  await expect(page.getByText(/\/ 6,000/)).toBeVisible();
  await expect(go).toBeEnabled();
});

test("without a key the real route answers with wording rules", async ({
  page,
}) => {
  await page.goto("/analyse");
  await page
    .getByRole("textbox", { name: "Client request" })
    .fill("Need a website quickly and cheap. Make it look professional.");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(
    page.getByText("The AI is unavailable right now", { exact: false }),
  ).toBeVisible();
  await expect(card(page, "Deadline")).toBeVisible();
});

test("review: highlights both ways, overrides, assumptions, filters", async ({
  page,
}) => {
  await openSample(page);

  await card(page, "Budget").click();
  await expect(
    page.locator("[data-selected=true]", { hasText: "25k" }).first(),
  ).toBeVisible();
  // the selected words are filled, not just marked
  await expect(
    page.locator("[data-selected=true]", { hasText: "25k" }).first(),
  ).toHaveCSS("background-color", /rgb\(255, 244, 204\)/);
  await page
    .getByRole("button", { name: /^Evidence for Deadline, sentence/ })
    .first()
    .click();
  await expect(card(page, "Deadline")).toHaveAttribute("aria-current", "true");

  await page.getByRole("button", { name: "Actions for Budget" }).click();
  await page.getByRole("menuitem", { name: "Mark as Unclear" }).click();
  await expect(page.getByText("3 of 13 decisions confirmed")).toBeVisible();
  await expect(card(page, "Budget")).toContainText("changed by you");

  await page.getByRole("button", { name: "Add assumption" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Slot").selectOption({ label: "Revision rounds" });
  await dialog.getByLabel("Assumption").fill("2 revision rounds");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(
    page.getByRole("article", { name: "Revision rounds: 2 revision rounds" }),
  ).toContainText("Your assumption");
  await expect(page.getByText("3 of 13 decisions confirmed")).toBeVisible();

  await page.getByRole("radio", { name: /^Missing/ }).click();
  await expect(card(page, "Budget")).toHaveCount(0);
  await expect(card(page, "Approver")).toBeVisible();

  await page.getByRole("button", { name: /^Guard:/ }).click();
  await expect(
    page.getByRole("dialog", { name: "Assumption Guard" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "New request" }).click();
  await expect(
    page.getByText("Start over? Your edits to this brief will be lost."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(
    page.getByRole("textbox", { name: "Client request" }),
  ).toHaveValue("");
});

test("questions: edit, delete with undo, add and copy for WhatsApp", async ({
  page,
}) => {
  await openSample(page);
  await page.getByRole("tab", { name: "Questions" }).click();
  await expect(page.getByRole("heading", { name: "Ask first" })).toBeVisible();

  const rows = page.getByRole("listitem").filter({ hasText: "?" });
  const shown = await rows.count();
  await rows
    .first()
    .getByRole("button", { name: /^Edit question/ })
    .click();
  const edit = page.getByRole("textbox", { name: "Question text" });
  await edit.fill("When must the site be live?");
  await edit.press("Enter");
  await expect(rows.first()).toContainText("When must the site be live?");

  await page.getByRole("button", { name: "Delete question 2" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows).toHaveCount(shown);

  await page
    .getByRole("textbox", { name: "Add question" })
    .fill("Do you already have a logo?");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Do you already have a logo?")).toBeVisible();

  await page.getByRole("button", { name: "More copy formats" }).click();
  await page.getByRole("menuitem", { name: "WhatsApp" }).click();
  await expect(page.getByRole("status")).toContainText(
    "questions copied as WhatsApp text",
  );
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("Hi! Before I share a quote, a few quick questions:");
  expect(text).toContain("When must the site be live?");
});

test("brief and checklist: standard terms persist and edits are marked", async ({
  page,
}) => {
  await page.goto("/analyse");
  await page.getByRole("button", { name: "Your standard terms" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "New term" }).fill("50% advance");
  await dialog.getByRole("button", { name: "Add" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Your standard terms" }).click();
  await expect(
    page.getByRole("dialog").getByRole("textbox").first(),
  ).toHaveValue("50% advance");
  await page.keyboard.press("Escape");

  await openSample(page);
  await page.getByRole("tab", { name: "Brief" }).click();
  await expect(
    page.getByRole("heading", { name: /^Project brief/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Edit Approver:/ }).click();
  const field = page.getByRole("textbox", { name: "Approver" });
  await field.fill("The owner");
  await field.press("Enter");
  await expect(page.getByText("added by you")).toBeVisible();
  await page.getByRole("button", { name: "Copy all", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "The owner",
  );

  await page.getByRole("tab", { name: "Checklist" }).click();
  await expect(page.getByRole("listitem").first()).toContainText(":");
});

test("mobile: one pane at a time and no sideways scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openSample(page);
  await page.getByRole("radio", { name: "Request" }).click();
  await expect(
    page.getByRole("button", { name: /^Evidence for/ }).first(),
  ).toBeVisible();
  await page.getByRole("radio", { name: "Results" }).click();
  await expect(card(page, "Budget")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
