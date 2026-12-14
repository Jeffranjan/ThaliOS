import { expect, test, type Page } from "@playwright/test";

async function loginAdmin(page: Page) {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!email || !password, "Configure a disposable Admin account.");
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("region", { name: "Key metrics" })).toBeVisible();
}

test("POS navigation keeps the workspace mounted and reuses the catalog", async ({
  page,
}) => {
  await loginAdmin(page);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.evaluate((element) =>
    element.setAttribute("data-test-shell", "persistent"),
  );
  const pos = navigation.getByRole("link", { name: "Point of Sale" });
  let requests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/menu/catalog") requests++;
  });
  const firstFetch = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/menu/catalog" && response.ok(),
  );
  await pos.focus();
  await firstFetch;
  await pos.click();
  await expect(
    page.getByRole("button", { name: "All items", exact: true }),
  ).toBeVisible();
  await navigation.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Search orders" }),
  ).toBeVisible();
  await pos.click();
  await expect(
    page.getByRole("button", { name: "All items", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("textbox", { name: "Search orders" }),
  ).toBeVisible();
  await page.goForward();
  await expect(
    page.getByRole("button", { name: "All items", exact: true }),
  ).toBeVisible();
  await expect(navigation).toHaveAttribute("data-test-shell", "persistent");
  expect(requests).toBe(1);
});

test("Dashboard refresh keeps current figures and a new date range waits for its own figures", async ({
  page,
}) => {
  await loginAdmin(page);
  const metrics = page.getByRole("region", { name: "Key metrics" });
  let release = () => {};
  let begin = () => {};
  let intercepted = new Promise<void>((resolve) => {
    begin = resolve;
  });
  let responseGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/api/dashboard",
    async (route) => {
      begin();
      await responseGate;
      await route.continue();
    },
  );
  try {
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await intercepted;
    await expect(metrics).toBeVisible();
    release();
    await expect(
      page.getByRole("button", { name: "Refresh", exact: true }),
    ).toBeEnabled();

    intercepted = new Promise<void>((resolve) => {
      begin = resolve;
    });
    responseGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.getByRole("button", { name: "Yesterday", exact: true }).click();
    await intercepted;
    await expect(metrics).toHaveCount(0);
    await expect(
      page.getByRole("status", { name: "Loading dashboard" }),
    ).toBeVisible();
    release();
    await expect(metrics).toBeVisible();
  } finally {
    release();
  }
});
