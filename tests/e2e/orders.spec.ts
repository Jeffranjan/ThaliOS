import { randomUUID } from "node:crypto";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import type { ItemDetails, MenuCatalog } from "../../lib/menu/model";
import {
  catalogSnapshot,
  type OrderDetails,
  type OrderList,
} from "../../lib/orders/model";

const orders = "/api/orders";
const items = "/api/menu/items";
const writeEnabled = process.env.E2E_ORDER_WRITE === "1";

async function signIn(page: Page, role: "ADMIN" | "CASHIER") {
  const email = process.env["E2E_" + role + "_EMAIL"];
  const password = process.env["E2E_" + role + "_PASSWORD"];
  test.skip(!email || !password, "Use dedicated staff test accounts.");
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(role === "ADMIN" ? /\/dashboard$/ : /\/pos$/);
}

async function data<T>(
  response: Pick<APIResponse, "status" | "text" | "json">,
  status = 200,
): Promise<T> {
  expect(response.status(), await response.text()).toBe(status);
  return (await response.json()).data as T;
}

async function code(response: APIResponse, status: number, expected: string) {
  expect(response.status(), await response.text()).toBe(status);
  expect((await response.json()).error.code).toBe(expected);
}

async function menuFixture(request: APIRequestContext) {
  const label = "POS E2E " + randomUUID().slice(0, 8);
  const category = await data<{ id: string }>(
    await request.post("/api/menu/categories", {
      data: { name: label, description: null, sortOrder: 0 },
    }),
    201,
  );
  const common = {
    categoryId: category.id,
    dietaryType: "VEG",
    description: null,
    sortOrder: 0,
    isAvailable: true,
    taxRateBps: 0,
    taxInclusive: false,
  };
  const fixed = {
    ...common,
    name: label + " Naan",
    pricingType: "FIXED",
    pricePaise: 5000,
    variants: [],
  };
  const variable = {
    ...common,
    name: label + " Dal",
    pricingType: "VARIANT",
    pricePaise: null,
    variants: [
      { name: "Half", sortOrder: 0, isAvailable: true, pricePaise: 18000 },
      { name: "Full", sortOrder: 1, isAvailable: true, pricePaise: 28000 },
    ],
  };
  const fixedId = (
    await data<{ id: string }>(await request.post(items, { data: fixed }), 201)
  ).id;
  const variableId = (
    await data<{ id: string }>(
      await request.post(items, { data: variable }),
      201,
    )
  ).id;
  const catalog = await data<MenuCatalog>(
    await request.get("/api/menu/catalog"),
  );
  const group = catalog.categories.find(({ id }) => id === category.id)!;
  const naan = group.items.find(({ id }) => id === fixedId)!;
  const dal = group.items.find(({ id }) => id === variableId)!;
  const snapshot = catalogSnapshot(group, naan, null);
  const half = catalogSnapshot(group, dal, dal.variants[0]);
  return { label, fixed, fixedId, variableId, snapshot, half };
}

function newLine(snapshot: ReturnType<typeof catalogSnapshot>, quantity = 1) {
  const {
    menuItemId,
    menuItemVariantId: variantId,
    unitPricePaise,
    taxRateBps,
    taxInclusive,
  } = snapshot;
  return {
    menuItemId,
    variantId,
    quantity,
    observed: { unitPricePaise, taxRateBps, taxInclusive },
  };
}

test("guests cannot list, read, create, edit or cancel orders", async ({
  request,
}) => {
  const detail = orders + "/" + randomUUID();
  for (const response of await Promise.all([
    request.get(orders),
    request.get(detail),
    request.post(orders, { data: {} }),
    request.patch(detail, { data: {} }),
    request.post(detail + "/cancel", { data: {} }),
  ]))
    await code(response, 401, "UNAUTHENTICATED");
});

test("disabled staff cannot list or save orders", async ({
  context,
  baseURL,
}) => {
  const email = process.env.E2E_DISABLED_EMAIL;
  const password = process.env.E2E_DISABLED_PASSWORD;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  test.skip(
    !email || !password || !url || !key || !baseURL,
    "Use a disabled staff test account.",
  );
  const supabase = createServerClient(url!, key!, {
    cookies: {
      getAll: () => [],
      setAll: async (cookies) =>
        context.addCookies(
          cookies.map(({ name, value }) => ({ name, value, url: baseURL! })),
        ),
    },
  });
  expect(
    (
      await supabase.auth.signInWithPassword({
        email: email!,
        password: password!,
      })
    ).error,
  ).toBeNull();
  await code(await context.request.get(orders), 403, "FORBIDDEN");
  await code(
    await context.request.post(orders, { data: {} }),
    403,
    "FORBIDDEN",
  );
});

test("Cashier can select portions, save, hold, resume, edit and cancel from the workspace", async ({
  page,
  browser,
}) => {
  test.skip(
    !writeEnabled,
    "Set E2E_ORDER_WRITE=1 only on a disposable database.",
  );
  test.setTimeout(120_000);
  const admin = await browser.newPage();
  await signIn(admin, "ADMIN");
  const { label } = await menuFixture(admin.request);
  await admin.close();
  await signIn(page, "CASHIER");
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("textbox", { name: "Search menu" }).fill("Naan");
  await page.getByRole("button", { name: new RegExp(label + " Naan") }).click();
  await page.getByLabel("Increase " + label + " Naan", { exact: true }).click();
  await page.getByRole("textbox", { name: "Search menu" }).fill("Dal");
  await page.getByRole("button", { name: new RegExp(label + " Dal") }).click();
  await page.getByRole("button", { name: /Half/ }).click();
  await page.getByRole("button", { name: "Takeaway", exact: true }).click();
  await page.getByText("Customer & order notes", { exact: true }).click();
  await page.getByLabel("Customer name", { exact: true }).fill("Test customer");
  await page.getByLabel("Order notes", { exact: true }).fill("Pack separately");
  await page
    .getByLabel("Notes for " + label + " Naan", { exact: true })
    .fill("No butter");
  await expect(page.getByLabel("Merchandise subtotal")).toContainText("280.00");
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith(orders) && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save order", exact: true }).click();
  const order = await data<OrderDetails>(await created, 201);
  expect(order).toMatchObject({
    orderType: "TAKEAWAY",
    subtotalPaise: 28000,
    customerName: "Test customer",
    notes: "Pack separately",
  });
  expect(
    order.items.map((line) => [line.variantName, line.quantity, line.notes]),
  ).toEqual([
    [null, 2, "No butter"],
    ["Half", 1, null],
  ]);
  await expect(page.getByText(order.orderNumber + " · Saved")).toBeVisible();
  await page.getByRole("button", { name: "Hold order", exact: true }).click();
  await expect(
    page.getByText("Select a menu item to start the order."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Held orders", exact: true }).click();
  await page
    .getByRole("button", { name: "Resume " + order.orderNumber, exact: true })
    .click();
  await expect(page.getByText(order.orderNumber + " · Saved")).toBeVisible();

  await page.getByLabel("Decrease " + label + " Naan", { exact: true }).click();
  await page.getByRole("button", { name: "Save order", exact: true }).click();
  await expect(page.getByText(order.orderNumber + " · Saved")).toBeVisible();
  expect(
    (await data<OrderDetails>(await page.request.get(orders + "/" + order.id)))
      .subtotalPaise,
  ).toBe(23000);
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await page
    .getByRole("link", { name: order.orderNumber, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: order.orderNumber }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel order", exact: true }).click();
  await page.getByLabel("Cancellation reason").fill("Restaurant closed early");
  await page
    .getByRole("button", { name: "Confirm cancellation", exact: true })
    .click();
  await expect(
    page.getByText("Restaurant closed early", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Resume in POS" })).toHaveCount(
    0,
  );
  const held = await data<OrderList>(
    await page.request.get(orders + "?status=OPEN&search=" + order.orderNumber),
  );
  expect(held.total).toBe(0);
});

test("authoritative pricing, idempotency, historical snapshots and concurrent updates", async ({
  page,
}) => {
  test.skip(
    !writeEnabled,
    "Set E2E_ORDER_WRITE=1 only on a disposable database.",
  );
  test.setTimeout(120_000);
  await signIn(page, "ADMIN");
  const req = page.request;
  const fixture = await menuFixture(req);
  const line = newLine(fixture.snapshot, 2);
  const payload = {
    createKey: randomUUID(),
    orderType: "DELIVERY",
    customerName: fixture.label,
    items: [line],
  };
  const results = await Promise.all([
    req.post(orders, { data: payload }),
    req.post(orders, { data: payload }),
  ]);
  const [original, replay] = await Promise.all(
    results.map((response) => data<OrderDetails>(response, 201)),
  );
  expect(replay).toEqual(original);
  expect(original.subtotalPaise).toBe(10000);
  expect(original.items[0]).toMatchObject({
    taxRateBps: 0,
    taxInclusive: false,
  });
  await code(
    await req.post(orders, { data: { ...payload, notes: "different" } }),
    409,
    "IDEMPOTENCY_CONFLICT",
  );
  const originalPath = orders + "/" + original.id;
  const when = new Intl.DateTimeFormat("en-CA", {
    timeZone: original.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(original.createdAt));
  const day = ["year", "month", "day"]
    .map((part) => when.find(({ type }) => part === type)?.value)
    .join("-");
  const datedSearch = orders + "?search=" + original.orderNumber;
  expect(
    (
      await data<OrderList>(
        await req.get(datedSearch + "&startDate=" + day + "&endDate=" + day),
      )
    ).total,
  ).toBe(1);
  expect(
    (await data<OrderList>(await req.get(datedSearch + "&endDate=1999-12-31")))
      .total,
  ).toBe(0);
  await code(
    await req.post(originalPath + "/cancel", {
      data: { version: original.version, reason: " " },
    }),
    400,
    "VALIDATION_ERROR",
  );
  const [before] = original.items;
  const current = await data<ItemDetails>(
    await req.get(items + "/" + fixture.fixedId),
  );
  await data(
    await req.patch(items + "/" + fixture.fixedId, {
      data: {
        ...fixture.fixed,
        code: current.code,
        revision: current.updatedAt,
        pricePaise: 6500,
        taxRateBps: 500,
        taxInclusive: true,
      },
    }),
  );
  expect(await data<OrderDetails>(await req.get(originalPath))).toEqual(
    original,
  );
  const rejected = await req.post(orders, {
    data: { ...payload, createKey: randomUUID(), items: [line] },
  });
  const rejection = await rejected.json();
  expect(rejected.status()).toBe(409);
  expect(rejection.error).toMatchObject({
    code: "PRICE_CHANGED",
    details: [
      {
        index: 0,
        current: { unitPricePaise: 6500, taxRateBps: 500, taxInclusive: true },
      },
    ],
  });
  await code(
    await req.post(orders, {
      data: {
        ...payload,
        createKey: randomUUID(),
        items: [{ ...newLine(fixture.half), menuItemId: fixture.fixedId }],
      },
    }),
    409,
    "VARIANT_UNAVAILABLE",
  );
  expect(
    (
      await data<OrderList>(
        await req.get(orders + "?search=" + encodeURIComponent(fixture.label)),
      )
    ).total,
  ).toBe(1);

  const edit = {
    orderType: "DELIVERY",
    customerName: fixture.label,
    version: original.version,
    items: [
      {
        orderItemId: before.id,
        quantity: 3,
        observed: { unitPricePaise: 6500, taxRateBps: 500, taxInclusive: true },
      },
    ],
  };
  const simultaneous = await Promise.all([
    req.patch(originalPath, { data: edit }),
    req.patch(originalPath, { data: edit }),
  ]);
  const accepted = simultaneous.find((response) => response.ok());
  expect(accepted).toBeDefined();
  const split = await data<OrderDetails>(accepted!);
  await code(
    simultaneous.find((response) => !response.ok())!,
    409,
    "VERSION_CONFLICT",
  );
  expect(
    split.items.map(
      ({ unitPricePaise, quantity, taxRateBps, taxInclusive }) => [
        unitPricePaise,
        quantity,
        taxRateBps,
        taxInclusive,
      ],
    ),
  ).toEqual([
    [5000, 2, 0, false],
    [6500, 1, 500, true],
  ]);
  expect(split.subtotalPaise).toBe(16500);

  const allowed = {
    ...line,
    observed: { unitPricePaise: 6500, taxRateBps: 500, taxInclusive: true },
  };
  const otherOrders = await Promise.all(
    [0, 1, 2].map(async () =>
      data<OrderDetails>(
        await req.post(orders, {
          data: { ...payload, createKey: randomUUID(), items: [allowed] },
        }),
        201,
      ),
    ),
  );
  expect(
    new Set([original, ...otherOrders].map((order) => order.orderNumber)).size,
  ).toBe(4);
  await code(
    await req.patch(originalPath, {
      data: {
        ...edit,
        version: split.version,
        items: [{ orderItemId: otherOrders[0].items[0].id, quantity: 1 }],
      },
    }),
    400,
    "INVALID_ORDER_LINE",
  );
  await code(
    await req.patch(originalPath, {
      data: { ...edit, version: split.version, status: "COMPLETED" },
    }),
    400,
    "VALIDATION_ERROR",
  );
  await code(
    await req.post(orders, {
      data: { ...payload, createKey: randomUUID(), createdBy: randomUUID() },
    }),
    400,
    "VALIDATION_ERROR",
  );
  expect(await data<OrderDetails>(await req.get(originalPath))).toEqual(split);
  await data(
    await req.patch(items + "/" + fixture.fixedId + "/availability", {
      data: { isAvailable: false },
    }),
  );
  await code(
    await req.post(orders, {
      data: { ...payload, createKey: randomUUID(), items: [allowed] },
    }),
    409,
    "ITEM_UNAVAILABLE",
  );
  expect((await data<OrderDetails>(await req.get(originalPath))).items).toEqual(
    split.items,
  );

  const editAgainstCancel = {
    orderType: "TAKEAWAY",
    version: split.version,
    items: split.items.map((ordLine) => ({
      orderItemId: ordLine.id,
      quantity: 1,
    })),
  };
  const outcomes = await Promise.all([
    req.patch(originalPath, { data: editAgainstCancel }),
    req.post(originalPath + "/cancel", {
      data: { version: split.version, reason: "Concurrent cancellation" },
    }),
  ]);
  expect(outcomes.map((result) => result.status()).sort()).toEqual([200, 409]);
  let latest = await data<OrderDetails>(await req.get(originalPath));
  if (latest.status === "OPEN")
    latest = await data<OrderDetails>(
      await req.post(originalPath + "/cancel", {
        data: { version: latest.version, reason: "Close test order" },
      }),
    );
  expect(latest.status).toBe("CANCELLED");
  await code(
    await req.patch(originalPath, {
      data: { ...editAgainstCancel, version: latest.version },
    }),
    409,
    "ORDER_CLOSED",
  );
});

test("completed orders can be read but cannot be changed or cancelled", async ({
  page,
}) => {
  const id = process.env.E2E_COMPLETED_ORDER_ID;
  test.skip(
    !writeEnabled || !id,
    "Provision a completed order in the disposable test database.",
  );
  await signIn(page, "ADMIN");
  const path = orders + "/" + id;
  const order = await data<OrderDetails>(await page.request.get(path));
  expect(order.status).toBe("COMPLETED");
  await code(
    await page.request.patch(path, {
      data: {
        orderType: order.orderType,
        version: order.version,
        items: [{ orderItemId: order.items[0].id, quantity: 1 }],
      },
    }),
    409,
    "ORDER_CLOSED",
  );
  await code(
    await page.request.post(path + "/cancel", {
      data: { version: order.version, reason: "Test" },
    }),
    409,
    "ORDER_CLOSED",
  );
});

test("Cashiers review current prices and can recover from a stale POS workspace", async ({
  page,
  browser,
}) => {
  test.skip(
    !writeEnabled,
    "Set E2E_ORDER_WRITE=1 only on a disposable database.",
  );
  test.setTimeout(120_000);
  const admin = await browser.newPage();
  await signIn(admin, "ADMIN");
  const fixture = await menuFixture(admin.request);
  await signIn(page, "CASHIER");
  const selectNaan = () =>
    page.getByRole("button", { name: new RegExp(fixture.label + " Naan") });
  const subtotal = page.getByLabel("Merchandise subtotal");
  const save = page.getByRole("button", { name: "Save order", exact: true });
  await selectNaan().click();
  await expect(subtotal).toContainText("50.00");
  async function changePrice(pricePaise: number) {
    const current = await data<ItemDetails>(
      await admin.request.get(items + "/" + fixture.fixedId),
    );
    await data(
      await admin.request.patch(items + "/" + fixture.fixedId, {
        data: {
          ...fixture.fixed,
          code: current.code,
          revision: current.updatedAt,
          pricePaise,
        },
      }),
    );
  }
  await changePrice(6500);
  await save.click();
  await expect(
    page.getByRole("heading", { name: "Review menu pricing changes" }),
  ).toBeVisible();
  await expect(subtotal).toContainText("50.00");
  await page.getByRole("button", { name: "Accept updated prices" }).click();
  await expect(subtotal).toContainText("65.00");
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith(orders) && response.request().method() === "POST",
  );
  await save.click();
  const order = await data<OrderDetails>(await created, 201);
  await expect(page.getByText(order.orderNumber + " · Saved")).toBeVisible();
  await changePrice(7000);

  const orderPath = orders + "/" + order.id;
  await admin.goto("/pos?order=" + order.id);
  await expect(admin.getByText(order.orderNumber + " · Saved")).toBeVisible();
  await expect(admin.getByLabel("Merchandise subtotal")).toContainText("65.00");
  await admin
    .getByLabel("Increase " + fixture.label + " Naan", { exact: true })
    .click();
  await expect(admin.getByLabel("Merchandise subtotal")).toContainText(
    "135.00",
  );
  await admin.getByRole("button", { name: "Save order", exact: true }).click();
  await expect(admin.getByText(order.orderNumber + " · Saved")).toBeVisible();
  await page.getByRole("button", { name: "Delivery", exact: true }).click();
  await save.click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Someone else changed this order" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Delivery", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    (await data<OrderDetails>(await page.request.get(orderPath))).orderType,
  ).toBe("DINE_IN");
  await page.getByRole("button", { name: "Reload saved order" }).click();
  await page.getByRole("button", { name: "Discard & reload" }).click();
  await expect(page.getByText(order.orderNumber + " · Saved")).toBeVisible();
  await expect(subtotal).toContainText("135.00");
  await admin.close();
});
