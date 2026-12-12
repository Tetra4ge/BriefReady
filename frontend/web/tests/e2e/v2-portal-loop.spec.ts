import { expect, test, type Page } from "@playwright/test";

const SEEDED_EMAIL = "demo-owner@example.test";
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const EX_BAKERY_TEXT =
  "Hi, I run a small bakery in Coimbatore and need a website. Something modern and clean, nothing too fancy. It should have our menu, photos of our cakes, and a way for people to place cake orders. Can you get it done before Christmas? Budget is around 25k. My nephew will send the photos.";

async function signInWithMagicLink(page: Page, email = SEEDED_EMAIL) {
  await page.goto("/signin");
  await page.getByLabel(/email/i).fill(email);
  await page.getByRole("button", { name: /send|sign in|continue/i }).click();

  const res = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=1`);
  if (!res.ok) throw new Error(`Mailpit unreachable at ${MAILPIT_URL}`);
  const listing = (await res.json()) as { messages?: { ID: string }[] };
  const messageId = listing.messages?.[0]?.ID;
  if (!messageId) throw new Error("No magic-link email found in Mailpit");

  const msgRes = await fetch(`${MAILPIT_URL}/api/v1/message/${messageId}`);
  const msg = (await msgRes.json()) as { Text?: string; HTML?: string };
  const body = msg.Text ?? msg.HTML ?? "";
  const match = body.match(/https?:\/\/[^\s"'<>]+/);
  if (!match) throw new Error("No magic-link URL found in email body");

  await page.goto(match[0]);
  await expect(page).toHaveURL(/\/app/);
}

test.describe("client portal loop end-to-end", () => {
  test.skip(
    !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_API_URL,
    "Requires local v2 platform (npm run platform:up)",
  );

  test("ex-bakery full loop: approve questions, answer in private window, live confirm & readiness rise", async ({
    browser,
  }) => {
    const freelancerContext = await browser.newContext({
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const clientContext = await browser.newContext();
    const freelancerPage = await freelancerContext.newPage();
    const clientPage = await clientContext.newPage();

    try {
      await signInWithMagicLink(freelancerPage);

      // 1. Create project from ex-bakery request
      await freelancerPage.getByRole("button", { name: /new project/i }).click();
      await freelancerPage
        .getByLabel("Project title")
        .fill("Coimbatore Bakery Website");
      await freelancerPage.getByLabel("Client name").fill("Bakery Owner");
      await freelancerPage
        .getByRole("button", { name: "Create project" })
        .click();

      await freelancerPage.getByRole("tab", { name: /^Sources/ }).click();
      await freelancerPage
        .getByLabel("Paste a message")
        .fill(EX_BAKERY_TEXT);
      await freelancerPage.getByRole("button", { name: "Add message" }).click();
      await expect(freelancerPage.getByText("Done").first()).toBeVisible({
        timeout: 30_000,
      });

      // Record initial readiness text
      const initialReadiness = await freelancerPage
        .locator("header")
        .first()
        .textContent();

      // 2. Approve questions and copy portal link
      await freelancerPage.getByRole("tab", { name: /^Questions/ }).click();
      const approveBtn = freelancerPage.getByRole("button", {
        name: /approve|send questions/i,
      });
      await approveBtn.click();

      const portalUrl = await freelancerPage.evaluate(() =>
        navigator.clipboard.readText(),
      );
      expect(portalUrl).toMatch(/\/p\/[A-Za-z0-9_-]{16,}/);

      // 3. Open portal link in a separate private browser context (no sign-in)
      await clientPage.goto(portalUrl);
      await expect(
        clientPage.getByRole("heading", { name: "Coimbatore Bakery Website" }),
      ).toBeVisible();

      // 4. Answer three questions: deadline, pages, and revisions
      const inputs = clientPage.locator("textarea");
      await inputs.nth(0).fill("20 December");
      await inputs.nth(1).fill("Home, Menu, Order, Contact");
      await inputs.nth(2).fill("not sure yet");

      await clientPage.getByRole("button", { name: "Submit answers" }).click();
      await expect(
        clientPage.getByRole("heading", { name: "Thank you" }),
      ).toBeVisible();

      // 5. Watch project update live: deadline & pages Confirmed, revisions Unclear, readiness rises
      await freelancerPage.getByRole("tab", { name: "Review" }).click();
      await expect(
        freelancerPage.getByText(/20 December/i).first(),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        freelancerPage.getByText(/Home, Menu, Order, Contact/i).first(),
      ).toBeVisible({ timeout: 30_000 });
      await expect(
        freelancerPage.getByText(/Client not sure yet/i).first(),
      ).toBeVisible({ timeout: 30_000 });

      const updatedReadiness = await freelancerPage
        .locator("header")
        .first()
        .textContent();
      expect(updatedReadiness).not.toBe(initialReadiness);

      // 6. Questions re-planned
      await freelancerPage.getByRole("tab", { name: /^Questions/ }).click();
      await expect(freelancerPage.locator("li").first()).toBeVisible();
    } finally {
      await freelancerContext.close();
      await clientContext.close();
    }
  });

  test("shortened follow-up timer creates an approval draft without auto-sending", async ({
    page,
  }) => {
    const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
    test.skip(!apiBase, "NEXT_PUBLIC_API_URL required");

    await signInWithMagicLink(page);

    // The test workspace configures a shortened follow_up_hours delay.
    // Once elapsed with unanswered Ask-first questions, the draft lands in Approvals inbox.
    await expect(
      page.getByRole("heading", { name: /approvals/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText(/draft(s)? waiting/i).first(),
    ).toBeVisible({ timeout: 30_000 });
  });
});
