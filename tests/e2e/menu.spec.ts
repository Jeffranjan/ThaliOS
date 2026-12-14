import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { createServerClient } from "@supabase/ssr";

const allowWrites = process.env.E2E_MENU_WRITE === "1";
const prefix = "Menu E2E " + Date.now();
const categories = "/api/menu/categories";
const items = "/api/menu/items";
const catalog = "/api/menu/catalog";

async function login(page: Page, role: "ADMIN" | "CASHIER") {
  const email = process.env["E2E_" + role + "_EMAIL"];
  const password = process.env["E2E_" + role + "_PASSWORD"];
  test.skip(!email || !password, "Set dedicated staff test credentials.");
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(role === "ADMIN" ? /\/dashboard$/ : /\/pos$/);
}

async function created(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(path, { data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data.id as string;
}

async function fetchItem(request: APIRequestContext, id: string) {
  const response = await request.get(items + "/" + id);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json())
    .data as import("../../lib/menu/model").ItemDetails;
}

const fixed = {
  name: prefix + " Naan",
  description: null,
  dietaryType: "VEG",
  pricingType: "FIXED",
  pricePaise: 5000,
  isAvailable: true,
  sortOrder: 0,
  taxRateBps: null,
  taxInclusive: null,
  variants: [],
};

test("guests cannot read or change menu data", async ({ request }) => {
  expect((await request.get(catalog)).status()).toBe(401);
  expect(
    (await request.post(categories, { data: { name: "blocked" } })).status(),
  ).toBe(401);
});

test("cashiers can read the catalog but cannot manage menu data", async ({
  page,
}) => {
  await login(page, "CASHIER");
  expect((await page.request.get(catalog)).status()).toBe(200);
  expect((await page.request.get(items)).status()).toBe(403);
  expect(
    (
      await page.request.post(categories, { data: { name: "blocked" } })
    ).status(),
  ).toBe(403);
  const dummy = "00000000-0000-4000-8000-000000000099";
  for (const path of [
    items + "/" + dummy,
    items + "/" + dummy + "/archive",
    categories + "/" + dummy + "/restore",
  ]) {
    expect((await page.request.patch(path, { data: {} })).status()).toBe(403);
  }
  await page.goto("/menu");
  await expect(page).toHaveURL(/\/pos$/);
});

test("an Auth session for a disabled user cannot read the catalog", async ({
  context,
  baseURL,
}) => {
  const email = process.env.E2E_DISABLED_EMAIL;
  const password = process.env.E2E_DISABLED_PASSWORD;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  test.skip(
    !email || !password || !url || !key || !baseURL,
    "Set disabled staff and Supabase test credentials.",
  );
  const client = createServerClient(url!, key!, {
    cookies: {
      getAll: () => [],
      setAll: async (cookies) => {
        await context.addCookies(
          cookies.map(({ name, value }) => ({ name, value, url: baseURL! })),
        );
      },
    },
  });
  const { error } = await client.auth.signInWithPassword({
    email: email!,
    password: password!,
  });
  expect(error?.code).toBeUndefined();
  const response = await context.request.get(catalog);
  expect(response.status(), await response.text()).toBe(403);
});

test("admin menu API preserves records, rolls back variants and filters the catalog", async ({
  page,
}) => {
  test.skip(
    !allowWrites,
    "Use E2E_MENU_WRITE=1 only on a disposable test database.",
  );
  test.setTimeout(120_000);
  await login(page, "ADMIN");
  const req = page.request;
  const crossOrigin = await req.patch(
    items + "/00000000-0000-4000-8000-000000000099/archive",
    {
      headers: { Origin: "https://outside.example.test" },
    },
  );
  expect(crossOrigin.status()).toBe(403);
  expect((await crossOrigin.json()).error.code).toBe("CROSS_ORIGIN_REQUEST");
  const categoryName = prefix + " Starters";
  const categoryId = await created(req, categories, {
    name: categoryName,
    description: null,
    sortOrder: 0,
  });
  expect(
    (
      await req.post(categories, {
        data: {
          name: " " + categoryName.toUpperCase() + " ",
          description: null,
          sortOrder: 0,
        },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await req.post(items, {
        data: { ...fixed, categoryId: "00000000-0000-4000-8000-000000000099" },
      })
    ).status(),
  ).toBe(404);

  const fixedId = await created(req, items, {
    ...fixed,
    categoryId,
    taxRateBps: 0,
    taxInclusive: false,
  });
  const existingFixed = await fetchItem(req, fixedId);
  const variable = {
    ...fixed,
    categoryId,
    name: prefix + " Dal",
    pricingType: "VARIANT",
    pricePaise: null,
    variants: [
      { name: "Half", pricePaise: 18_000, sortOrder: 0, isAvailable: true },
      { name: "Full", pricePaise: 32_000, sortOrder: 1, isAvailable: false },
    ],
  };
  const itemId = await created(req, items, variable);
  const previous = await fetchItem(req, itemId);

  const duplicate = await req.patch(items + "/" + itemId, {
    data: {
      ...variable,
      revision: previous.updatedAt,
      code: existingFixed.code.toLowerCase(),
      variants: variable.variants.map((variant, i) => ({
        ...variant,
        pricePaise: 100,
        id: previous.variants[i].id,
      })),
    },
  });
  expect(duplicate.status(), await duplicate.text()).toBe(409);
  expect(
    (await fetchItem(req, itemId)).variants.map((v) => [v.id, v.pricePaise]),
  ).toEqual(previous.variants.map((v) => [v.id, v.pricePaise]));

  expect(
    (
      await req.patch(items + "/" + itemId, {
        data: { ...fixed, categoryId, revision: previous.updatedAt },
      })
    ).status(),
  ).toBe(409);
  const suppressed = variable.variants.map((variant, i) => ({
    ...variant,
    isAvailable: false,
    id: previous.variants[i].id,
  }));
  expect(
    (
      await req.patch(items + "/" + itemId, {
        data: {
          ...variable,
          revision: previous.updatedAt,
          variants: suppressed,
        },
      })
    ).ok(),
  ).toBe(true);
  const getCatalog = async () => {
    const response = await req.get(catalog);
    expect(response.status(), await response.text()).toBe(200);
    return (await response.json())
      .data as import("../../lib/menu/model").MenuCatalog;
  };
  expect(
    (await getCatalog()).categories
      .find((row) => row.id === categoryId)
      ?.items.map((item) => item.id),
  ).toEqual([fixedId]);
  const suppressedItem = await fetchItem(req, itemId);
  const renamed = variable.variants.map((variant, i) => ({
    ...variant,
    name: variable.variants[1 - i].name,
    id: previous.variants[i].id,
    pricePaise: i === 0 ? 18_050 : variant.pricePaise,
  }));
  expect(
    (
      await req.patch(items + "/" + itemId, {
        data: {
          ...variable,
          revision: suppressedItem.updatedAt,
          variants: renamed,
        },
      })
    ).ok(),
  ).toBe(true);
  const activeCatalog = (await getCatalog()).categories.find(
    (row) => row.id === categoryId,
  )?.items;
  const catalogItem = activeCatalog?.find((item) => item.id === itemId);
  expect(catalogItem).toMatchObject({
    pricePaise: null,
    variants: [
      { id: previous.variants[0].id, name: "Full", pricePaise: 18_050 },
    ],
  });
  expect(activeCatalog?.find((item) => item.id === fixedId)?.tax).toEqual({
    rateBps: 0,
    inclusive: false,
  });
  const filtered = await req.get(
    items +
      "?search=" +
      encodeURIComponent(prefix) +
      "&categoryId=" +
      categoryId +
      "&pageSize=1",
  );
  expect((await filtered.json()).data).toMatchObject({
    total: 2,
    page: 1,
    pageSize: 1,
  });
  expect(
    (
      await req.patch(items + "/" + itemId + "/availability", {
        data: { isAvailable: false },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (await getCatalog()).categories
      .find((row) => row.id === categoryId)
      ?.items.map((item) => item.id),
  ).toEqual([fixedId]);
  expect(
    (
      await req.patch(items + "/" + itemId + "/availability", {
        data: { isAvailable: true },
      })
    ).ok(),
  ).toBe(true);

  expect(
    (
      await req.patch(categories + "/" + categoryId + "/archive", { data: {} })
    ).status(),
  ).toBe(409);
  expect((await req.patch(items + "/" + fixedId + "/archive")).ok()).toBe(true);
  expect(
    (
      await req.patch(categories + "/" + categoryId + "/archive", {
        data: { confirmActiveItems: true },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (await req.post(items, { data: { ...fixed, categoryId } })).status(),
  ).toBe(409);
  expect(
    (await getCatalog()).categories.some((row) => row.id === categoryId),
  ).toBe(false);
  expect(
    (await req.patch(categories + "/" + categoryId + "/restore")).ok(),
  ).toBe(true);
  expect((await fetchItem(req, fixedId)).archivedAt).toBeTruthy();
  expect(
    (await getCatalog()).categories
      .find((row) => row.id === categoryId)
      ?.items.map((item) => item.id),
  ).toEqual([itemId]);
  expect((await req.patch(items + "/" + fixedId + "/restore")).ok()).toBe(true);
  expect((await fetchItem(req, fixedId)).archivedAt).toBeNull();
});

test("admin creates and filters menu items on a narrow screen", async ({
  page,
}) => {
  test.skip(
    !allowWrites,
    "Use E2E_MENU_WRITE=1 only on a disposable test database.",
  );
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 720, height: 900 });
  await login(page, "ADMIN");
  let releaseItems = () => {};
  const waitForItems = new Promise<void>((resolve) => {
    releaseItems = resolve;
  });
  await page.route(/\/api\/menu\/items\?/, async (route) => {
    await waitForItems;
    await route.continue();
  });
  try {
    await page.goto("/menu");
    await expect(
      page.getByRole("heading", { name: "Menu Management" }),
    ).toBeVisible();
    await expect(
      page.getByRole("status", { name: "Loading menu items" }),
    ).toBeVisible();
  } finally {
    releaseItems();
  }

  await page.getByRole("button", { name: "Add Category" }).click();
  await page.getByRole("button", { name: "Save category" }).click();
  await expect(
    page.getByRole("dialog").getByText("Name is required.", { exact: true }),
  ).toBeVisible();
  const name = prefix + " Breads";
  await page.getByLabel("Category name").fill(name);
  await page.getByRole("button", { name: "Save category" }).click();
  await expect(page.getByText("Category added")).toBeVisible();
  await page.getByRole("button", { name: "Manage categories" }).click();
  const categoriesFiltered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === categories &&
      url.searchParams.get("search") === name &&
      response.ok()
    );
  });
  await page.getByRole("textbox", { name: "Search categories" }).fill(name);
  await categoriesFiltered;
  await expect(
    page.getByRole("status", { name: "Loading categories" }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Actions for " + name }).click();
  await page.getByRole("menuitem", { name: "Edit category" }).click();
  await page.getByLabel("Display order").fill("7");
  await page.getByRole("button", { name: "Save category" }).click();
  await expect(page.getByText("Category updated")).toBeVisible();

  await page.getByRole("button", { name: "Add Item" }).click();
  const itemForm = page.getByRole("dialog", { name: "Add menu item" });
  await itemForm
    .getByLabel("Item name", { exact: true })
    .fill(prefix + " Butter Naan");
  await itemForm.getByLabel("Find a category").fill(name);
  await itemForm
    .getByLabel("Category", { exact: true })
    .selectOption({ label: name });
  await itemForm.getByLabel("Selling price (₹)").fill("25.50");
  await itemForm.getByRole("button", { name: "Save menu item" }).click();
  await expect(itemForm).toBeHidden();
  const itemsFiltered = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === items &&
      url.searchParams.get("search") === prefix &&
      response.ok()
    );
  });
  await page
    .getByRole("textbox", { name: "Search by item name or code" })
    .fill(prefix);
  await itemsFiltered;
  const row = page
    .getByRole("list", { name: "Menu items" })
    .getByRole("listitem")
    .filter({ hasText: prefix + " Butter Naan" });
  await expect(row.getByText("₹25.50")).toBeVisible();
  await row.getByRole("switch").click();
  await expect(row.getByText("Unavailable", { exact: true })).toBeVisible();
  await row
    .getByRole("button", { name: "Actions for " + prefix + " Butter Naan" })
    .click();
  await page.getByRole("menuitem", { name: "Archive item" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await expect(row).toHaveCount(0);
  await page.getByLabel("Archived status").selectOption("archived");
  await expect(row).toBeVisible();
  await row
    .getByRole("button", { name: "Actions for " + prefix + " Butter Naan" })
    .click();
  await page.getByRole("menuitem", { name: "Restore item" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Restore", exact: true })
    .click();
  await expect(row).toHaveCount(0);
  await page.getByLabel("Archived status").selectOption("active");

  await page.getByRole("button", { name: "Add Item" }).click();
  await itemForm
    .getByLabel("Item name", { exact: true })
    .fill(prefix + " Dal with Portions");
  await itemForm.getByLabel("Find a category").fill(name);
  await itemForm
    .getByLabel("Category", { exact: true })
    .selectOption({ label: name });
  await itemForm.getByLabel("Pricing type").selectOption("VARIANT");
  await itemForm.getByRole("button", { name: "Add portion" }).click();
  await itemForm.getByLabel("Portion name").fill("Half");
  await itemForm.getByLabel("Full price (₹)").fill("180");
  await itemForm.getByRole("button", { name: "Save menu item" }).click();
  await expect(itemForm).toBeHidden();
  await expect(
    page
      .getByRole("list", { name: "Menu items" })
      .getByRole("listitem")
      .filter({ hasText: prefix + " Dal with Portions" })
      .getByText("₹180.00"),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("textbox", { name: "Search by item name or code" })
    .fill(prefix + " no such item");
  await expect(page.getByText("No matching items")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("heading", { name: "Categories" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
