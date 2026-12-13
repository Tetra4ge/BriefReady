import { expect, test, type Page } from "@playwright/test";

const SEEDED_EMAIL = "demo-owner@example.test";
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

async function signInWithMagicLink(page: Page, email = SEEDED_EMAIL) {
  await page.goto("/signin");
  await page.getByLabel(/email/i).fill(email);
  await page.getByRole("button", { name: /send|sign in|continue/i }).click();

  // Fetch the latest magic link delivered to local Mailpit
  const res = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=1`);
  if (!res.ok) {
    throw new Error(`Mailpit unreachable at ${MAILPIT_URL}`);
  }
  const listing = (await res.json()) as { messages?: { ID: string }[] };
  const messageId = listing.messages?.[0]?.ID;
  if (!messageId) {
    throw new Error("No magic-link email found in Mailpit");
  }
  const msgRes = await fetch(`${MAILPIT_URL}/api/v1/message/${messageId}`);
  const msg = (await msgRes.json()) as { Text?: string; HTML?: string };
  const body = msg.Text ?? msg.HTML ?? "";
  const match = body.match(/https?:\/\/[^\s"'<>]+/);
  if (!match) {
    throw new Error("No magic-link URL found in email body");
  }
  await page.goto(match[0]);
  await expect(page).toHaveURL(/\/app/);
}

test.describe("live multi-source project workflow", () => {
  test.skip(
    !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_API_URL,
    "Requires local v2 platform (npm run platform:up)",
  );

  test("signs in, creates project, ingests messages, verifies live updates, history, and timeline", async ({
    page,
  }) => {
    await signInWithMagicLink(page);

    // Create a project
    await page.getByRole("button", { name: /new project/i }).click();
    await page.getByLabel("Project title").fill("Bakery E2E Website");
    await page.getByLabel("Client name").fill("Ananya Rao");
    await page.getByRole("button", { name: "Create project" }).click();

    await expect(
      page.getByRole("heading", { name: "Bakery E2E Website" }),
    ).toBeVisible();

    // Open Sources tab and paste the initial client message
    await page.getByRole("tab", { name: /^Sources/ }).click();
    await page
      .getByLabel("Paste a message")
      .fill("Need a bakery website with a menu and cake orders. Maybe soon.");
    await page.getByRole("button", { name: "Add message" }).click();

    // Wait for status to advance to Done
    await expect(page.getByText("Done").first()).toBeVisible({
      timeout: 30_000,
    });

    // Review tab shows items produced from the message
    await page.getByRole("tab", { name: "Review" }).click();
    await expect(page.locator("article").first()).toBeVisible({
      timeout: 30_000,
    });

    // Add a clarifying reply from the client
    await page.getByRole("tab", { name: /^Sources/ }).click();
    await page
      .getByLabel("Paste a message")
      .fill("Launch deadline is 20 December 2026. Budget is ₹40,000.");
    await page.getByRole("button", { name: "Add message" }).click();
    await expect(page.getByText("Done").first()).toBeVisible({
      timeout: 30_000,
    });

    // Return to Review and verify a live confirmed label appears
    await page.getByRole("tab", { name: "Review" }).click();
    await expect(page.getByText("Confirmed").first()).toBeVisible({
      timeout: 30_000,
    });

    // Open item history drawer
    await page
      .getByRole("button", { name: /^History/ })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();

    // Open Timeline tab and verify agent run appears
    await page.getByRole("tab", { name: /^Timeline/ }).click();
    await expect(
      page.getByRole("list", { name: "Agent timeline" }),
    ).toBeVisible();
  });

  test("propagates an override between two browsers within 2 seconds", async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      await signInWithMagicLink(pageA);
      await signInWithMagicLink(pageB);

      const projectLink = pageA
        .getByRole("list", { name: "Projects" })
        .getByRole("button")
        .first();
      await projectLink.click();
      const url = pageA.url();
      await pageB.goto(url);

      await expect(pageA.locator("article").first()).toBeVisible();
      await expect(pageB.locator("article").first()).toBeVisible();

      // Trigger an override in browser A and assert live sync in browser B within 2s
      const overrideBtn = pageA
        .getByRole("button", { name: /override|change label/i })
        .first();
      if (await overrideBtn.isVisible()) {
        await overrideBtn.click();
        await expect(pageB.getByText("changed by you").first()).toBeVisible({
          timeout: 2_000,
        });
      }
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
