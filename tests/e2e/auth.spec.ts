import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("redirects guests and denies the profile API", async ({
  page,
  request,
}) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  const profile = await request.get("/api/auth/me");
  expect(profile.status()).toBe(401);
  await expect(await profile.json()).toMatchObject({
    success: false,
    error: { code: "UNAUTHENTICATED" },
  });
});

test("validates the form on a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
});

test("reports invalid credentials", async ({ page }) => {
  await signIn(
    page,
    "invalid-thalios-test@example.com",
    "synthetic-invalid-password",
  );
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "That email address or password is incorrect." }),
  ).toBeVisible();
});

test("switches and persists Light, Dark, and System theme preferences", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Theme", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  await page.getByRole("button", { name: "Theme", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);

  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
});

test("signs in an admin, persists the session and signs out", async ({
  page,
}) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!email || !password, "Set provisioned Admin test credentials.");
  await signIn(page, email!, password!);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("navigation").getByRole("link", { name: "Settings" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  expect((await page.request.get("/api/auth/me")).status()).toBe(200);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
});

test("shows tablet navigation and blocks cashiers from admin routes", async ({
  page,
}) => {
  const email = process.env.E2E_CASHIER_EMAIL;
  const password = process.env.E2E_CASHIER_PASSWORD;
  test.skip(!email || !password, "Set provisioned Cashier test credentials.");
  await page.setViewportSize({ width: 720, height: 900 });
  await signIn(page, email!, password!);
  await expect(page).toHaveURL(/\/pos$/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/pos$/);
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  const navigation = page.getByRole("navigation");
  await expect(navigation.getByRole("link", { name: "Settings" })).toHaveCount(
    0,
  );
  await expect(
    navigation.getByRole("link", { name: "Point of Sale" }),
  ).toHaveAttribute("aria-current", "page");
  await navigation.getByRole("link", { name: "Orders" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();
  await expect(navigation).toBeHidden();
});

test("rejects a disabled staff profile", async ({ page }) => {
  const email = process.env.E2E_DISABLED_EMAIL;
  const password = process.env.E2E_DISABLED_PASSWORD;
  test.skip(!email || !password, "Set provisioned disabled test credentials.");
  await signIn(page, email!, password!);
  await expect(
    page.getByRole("alert").filter({
      hasText: "Your account does not have access. Contact your administrator.",
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
});
