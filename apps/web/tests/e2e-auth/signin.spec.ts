import { expect, test, type APIRequestContext } from "@playwright/test";

const INBOX = "http://127.0.0.1:54324/api/v1";

/** The sign-in link in the newest mail to this address (local mail inbox). */
async function link(request: APIRequestContext, email: string) {
  let found = "";
  await expect
    .poll(async () => {
      const list = await (
        await request.get(`${INBOX}/search?query=to:${email}`)
      ).json();
      if (!list.messages?.length) return "";
      const message = await (
        await request.get(`${INBOX}/message/${list.messages[0].ID}`)
      ).json();
      found = /https?:\/\/[^\s)"<]+\/auth\/v1\/verify[^\s)"<]+/.exec(
        message.Text,
      )![0];
      return found;
    })
    .not.toBe("");
  return found.replaceAll("&amp;", "&");
}

test("signs in with a magic link, gets a workspace, signs out", async ({
  page,
  request,
}) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/signin/);

  const email = `e2e-${Date.now()}@example.test`;
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status")).toContainText("Check your email");

  await page.goto(await link(request, email));
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText("My workspace")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/signin/);
});

test("says so when a sign-in link is no longer good", async ({ page }) => {
  await page.goto("/auth/callback?code=not-a-real-code");
  await expect(page).toHaveURL(/\/signin\?error=link/);
  await expect(page.getByText("That sign-in link did not work")).toBeVisible();
});
