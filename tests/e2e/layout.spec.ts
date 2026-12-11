import { expect, test, type Locator } from "@playwright/test";

test.use({
  viewport: { width: 1710, height: 952 },
  contextOptions: { reducedMotion: "reduce" },
});

const left = async (el: Locator) => Math.round((await el.boundingBox())!.x);
const right = async (el: Locator) => {
  const box = (await el.boundingBox())!;
  return Math.round(box.x + box.width);
};

test("header, hero and footer share one column on a wide screen", async ({
  page,
}) => {
  await page.goto("/");
  const logo = page.getByRole("banner").getByRole("link").first();
  const column = await left(page.getByRole("heading", { level: 1 }));
  expect(await left(logo)).toBe(column);
  expect(
    await left(page.getByRole("contentinfo").locator("span").first()),
  ).toBe(column);

  const columnRight = 1710 - column;
  expect(await right(page.getByRole("banner").getByRole("link").last())).toBe(
    columnRight,
  );
  // the gold block belongs to the column, not to the window corner
  expect(await right(page.getByTestId("hero-block"))).toBe(columnRight);
});

test("workspace bars line up with the panes on a wide screen", async ({
  page,
}) => {
  await page.goto("/analyse?demo=guard");
  await page.getByRole("button", { name: "Done" }).click();
  const column = await left(
    page.getByRole("heading", { level: 2, name: "Client request" }),
  );
  expect(await left(page.getByRole("banner").getByRole("link").first())).toBe(
    column,
  );
  expect(
    await left(page.getByRole("button", { name: /decisions confirmed/ })),
  ).toBe(column);
  expect(await left(page.getByTestId("banner-icon").first())).toBe(column);
});

test("hero buttons keep their labels on one line on a small laptop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  for (const name of [
    "Analyse a request",
    "See the guard catch a fake quote",
  ]) {
    const button = page.getByRole("main").getByRole("link", { name }).first();
    const lines = await button.evaluate((el) => {
      const range = document.createRange();
      range.selectNode(el.firstChild!);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
        .size;
    });
    expect(lines, name).toBe(1);
  }
});
