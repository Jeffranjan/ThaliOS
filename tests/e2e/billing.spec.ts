import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "@playwright/test";
import postgres from "postgres";
import {
  emptyAdjustments,
  type Adjustments,
  type BillPreview,
  type InvoiceDetail,
} from "../../lib/billing/model";
import type {
  CatalogItem,
  ItemDetails,
  MenuCatalog,
} from "../../lib/menu/model";
import type { OrderDetails, OrderList } from "../../lib/orders/model";

const writing = process.env.E2E_BILLING_WRITE === "1";
const orders = "/api/orders";
const detachedOrderId = "00000000-0000-4000-8000-000000000456";

async function login(page: Page, role: "ADMIN" | "CASHIER") {
  const email = process.env["E2E_" + role + "_EMAIL"];
  const secret = process.env["E2E_" + role + "_PASSWORD"];
  test.skip(!email || !secret, "Configure disposable staff credentials.");
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(secret!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(role === "ADMIN" ? /\/dashboard$/ : /\/pos$/);
}

async function data<T>(response: APIResponse, status = 200): Promise<T> {
  expect(response.status(), await response.text()).toBe(status);
  return (await response.json()).data as T;
}

async function failure(response: APIResponse, status: number, code: string) {
  expect(response.status(), await response.text()).toBe(status);
  expect((await response.json()).error.code).toBe(code);
}

async function fixture(request: APIRequestContext) {
  const name = "Billing E2E " + randomUUID().slice(0, 8);
  const category = await data<{ id: string }>(
    await request.post("/api/menu/categories", {
      data: { name, description: null, sortOrder: 0 },
    }),
    201,
  );
  const payload = {
    name,
    categoryId: category.id,
    dietaryType: "VEG",
    description: null,
    sortOrder: 0,
    isAvailable: true,
    pricingType: "FIXED",
    pricePaise: 10_000,
    taxRateBps: 500,
    taxInclusive: false,
    variants: [],
  };
  const { id } = await data<{ id: string }>(
    await request.post("/api/menu/items", { data: payload }),
    201,
  );
  return { name, id, payload };
}

async function createOrder(
  request: APIRequestContext,
  item: Pick<CatalogItem, "id">,
  customerName?: string,
) {
  return data<OrderDetails>(
    await request.post(orders, {
      data: {
        createKey: randomUUID(),
        orderType: "DELIVERY",
        customerName,
        items: [
          {
            menuItemId: item.id,
            variantId: null,
            quantity: 1,
            observed: {
              unitPricePaise: 10_000,
              taxRateBps: 500,
              taxInclusive: false,
            },
          },
        ],
      },
    }),
    201,
  );
}

function orderPath(order: OrderDetails) {
  return orders + "/" + order.id;
}

async function preview(
  request: APIRequestContext,
  order: OrderDetails,
  adjustments?: Adjustments,
) {
  return data<BillPreview>(
    await request.post(orderPath(order) + "/billing/preview", {
      data: { version: order.version, adjustments },
    }),
  );
}

function settlePayload(review: BillPreview, key = randomUUID()) {
  const due = review.bill.totals.grandTotalPaise;
  return {
    version: review.orderVersion,
    adjustments: review.adjustments,
    fingerprint: review.fingerprint,
    settlementKey: key,
    payments: due
      ? [{ method: "CARD", amountPaise: due, reference: "CARD-A1" }]
      : [],
  };
}

test("billing, payment, invoice and print routes require staff authentication", async ({
  request,
  page,
}) => {
  const path = orders + "/" + detachedOrderId;
  for (const response of await Promise.all([
    request.post(path + "/billing/preview", { data: {} }),
    request.patch(path + "/billing", { data: {} }),
    request.post(path + "/settle", { data: {} }),
    request.get(path + "/invoice"),
    request.get(path + "/payments"),
    request.get("/api/invoices/" + detachedOrderId),
  ]))
    await failure(response, 401, "UNAUTHENTICATED");
  await page.goto("/invoices/" + detachedOrderId + "/print");
  await expect(page).toHaveURL(/\/login$/);
});

test("disabled staff cannot settle orders", async ({ context, baseURL }) => {
  const {
    E2E_DISABLED_EMAIL: email,
    E2E_DISABLED_PASSWORD: password,
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  } = process.env;
  test.skip(
    !email || !password || !url || !key || !baseURL,
    "Configure disposable staff credentials.",
  );
  const client = createServerClient(url!, key!, {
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
      await client.auth.signInWithPassword({
        email: email!,
        password: password!,
      })
    ).error,
  ).toBeNull();
  await failure(
    await context.request.post(orders + "/" + detachedOrderId + "/settle", {
      data: {},
    }),
    403,
    "FORBIDDEN",
  );
});

test("cashier reviews charges and discount, records cash change and opens the immutable invoice", async ({
  page,
  browser,
}) => {
  test.skip(
    !writing,
    "Use E2E_BILLING_WRITE=1 on a disposable billing fixture.",
  );
  test.setTimeout(120_000);
  const admin = await browser.newPage();
  await login(admin, "ADMIN");
  const item = await fixture(admin.request);
  const catalog = await data<MenuCatalog>(
    await admin.request.get("/api/menu/catalog"),
  );
  expect(
    catalog.categories
      .flatMap((category) => category.items)
      .find(({ id }) => id === item.id),
  ).toBeDefined();
  await admin.close();
  await login(page, "CASHIER");
  await page.getByRole("textbox", { name: "Search menu" }).fill(item.name);
  await page
    .getByRole("region", { name: "Sellable menu" })
    .getByRole("button", { name: new RegExp("^Veg " + item.name) })
    .click();
  await page.getByRole("button", { name: "Delivery", exact: true }).click();
  await page.getByRole("button", { name: "Review bill", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("button", { name: /Pay .*105\.00/ }),
  ).toBeEnabled();
  await sheet.getByText("Discount and charges", { exact: true }).click();
  await sheet.getByLabel("Discount type").selectOption("PERCENTAGE");
  await sheet.getByLabel("Discount percentage").fill("10");
  await sheet.getByLabel("Packaging charge (₹)").fill("10");
  await sheet.getByLabel("Delivery charge (₹)").fill("11.80");
  await sheet.getByRole("button", { name: "Recalculate bill" }).click();
  await sheet.getByRole("button", { name: /Pay .*116\.80/ }).click();
  await sheet.getByLabel("Cash received (₹)").fill("150");
  await expect(sheet.getByText(/Change to return .*33\.20/)).toBeVisible();
  await sheet.getByRole("button", { name: "Confirm payment received" }).click();
  await expect(
    sheet.getByRole("heading", { name: "Order settled" }),
  ).toBeVisible();
  const print = sheet.getByRole("link", { name: "Print receipt" });
  await expect(print).toHaveAttribute("href", /\/print\?autoprint=1$/);
  await sheet.getByRole("link", { name: "View invoice" }).click();
  await expect(
    page.getByRole("heading", { name: /^Invoice INV-/ }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/invoices\/[a-f0-9-]+$/);
  await expect(
    page
      .getByRole("region", { name: "Invoice breakdown" })
      .getByRole("rowheader", { name: new RegExp(item.name) }),
  ).toBeVisible();
  const invoiceNumber = (
    (await page
      .getByRole("heading", { name: /^Invoice INV-/ })
      .textContent()) ?? ""
  )
    .replace(/^Invoice\s+/, "")
    .trim();
  await page.getByRole("link", { name: "Print receipt" }).click();
  await expect(page.locator("[data-receipt-format='80mm']")).toBeVisible();
  await page.getByRole("button", { name: "58mm Thermal" }).click();
  await expect(page.locator("[data-receipt-format='58mm']")).toBeVisible();
  await page.getByRole("button", { name: "A4 Invoice" }).click();
  await expect(page.locator("[data-receipt-format='a4']")).toBeVisible();
  await page.getByRole("button", { name: "INR Code" }).click();
  await expect(page.locator("[data-receipt-format='a4']")).toContainText(
    "INR ",
  );
  await page.getByRole("link", { name: "View order", exact: true }).click();
  await expect(page.getByText("Completed", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Resume in POS" })).toHaveCount(
    0,
  );
  await page.goto("/orders");
  await page
    .getByPlaceholder("Order, invoice, name or phone")
    .fill(invoiceNumber);
  await expect(page.getByText(invoiceNumber, { exact: true })).toBeVisible();
  const body = await data<OrderList>(
    await page.request.get(
      orders + "?status=OPEN&search=" + encodeURIComponent(item.name),
    ),
  );
  expect(body.total).toBe(0);
});

test("bill versions, exact allocations, safe retries and historical snapshots", async ({
  page,
}) => {
  test.skip(
    !writing,
    "Use E2E_BILLING_WRITE=1 on a disposable billing fixture.",
  );
  test.setTimeout(120_000);
  await login(page, "ADMIN");
  const req = page.request;
  const item = await fixture(req);
  const order = await createOrder(req, item);
  const path = orderPath(order);
  const first = await preview(req, order);
  expect(first.bill.totals.taxPaise).toBe(500);
  expect(await data<unknown[]>(await req.get(path + "/payments"))).toEqual([]);
  await failure(await req.get(path + "/invoice"), 404, "INVOICE_NOT_FOUND");

  const adjusted: Adjustments = {
    ...emptyAdjustments,
    discount: { kind: "FIXED", value: 1000, reason: "Test discount" },
  };
  const changed = await data<{ version: number }>(
    await req.patch(path + "/billing", {
      data: { version: order.version, adjustments: adjusted },
    }),
  );
  await failure(
    await req.post(path + "/settle", { data: settlePayload(first) }),
    409,
    "VERSION_CONFLICT",
  );
  const reviewed = await preview(req, { ...order, version: changed.version });
  expect(reviewed.adjustments).toEqual(adjusted);
  const key = randomUUID();
  const request = {
    ...settlePayload(reviewed, key),
    payments: [
      { method: "CASH", amountPaise: 4000, cashTenderedPaise: 5000 },
      { method: "UPI", amountPaise: 5450, reference: "UPI-123" },
    ],
  };
  await failure(
    await req.post(path + "/settle", {
      data: { ...request, fingerprint: "0".repeat(64) },
    }),
    409,
    "PREVIEW_STALE",
  );
  await failure(
    await req.post(path + "/settle", {
      data: { ...request, payments: [request.payments[0]] },
    }),
    400,
    "PAYMENT_TOTAL",
  );
  await failure(
    await req.post(path + "/settle", {
      data: {
        ...request,
        payments: [{ ...request.payments[0], amountPaise: 5000 }],
      },
    }),
    400,
    "PAYMENT_TOTAL",
  );
  await failure(
    await req.post(path + "/settle", {
      data: {
        ...request,
        payments: [
          { ...request.payments[0], cashTenderedPaise: 3999 },
          request.payments[1],
        ],
      },
    }),
    400,
    "CASH_TENDER",
  );
  expect(await data<unknown[]>(await req.get(path + "/payments"))).toEqual([]);

  const [firstResult, replay, rival] = await Promise.all([
    req.post(path + "/settle", { data: request }),
    req.post(path + "/settle", { data: request }),
    // A different key carrying an invalid fingerprint can never complete this order.
    req.post(path + "/settle", {
      data: {
        ...request,
        fingerprint: "f".repeat(64),
        settlementKey: randomUUID(),
      },
    }),
  ]);
  const invoice = await data<InvoiceDetail>(firstResult);
  expect(await data<InvoiceDetail>(replay)).toEqual(invoice);
  expect(rival.status()).toBe(409);
  expect(invoice.grandTotalPaise).toBe(9450);
  expect(
    invoice.payments.map((payment) => [
      payment.method,
      payment.amountPaise,
      payment.changePaise,
    ]),
  ).toEqual([
    ["CASH", 4000, 1000],
    ["UPI", 5450, null],
  ]);
  expect(invoice.snapshot.bill.lines[0]).toMatchObject({
    itemName: item.name,
    taxablePaise: 9000,
    taxPaise: 450,
  });
  await failure(
    await req.post(path + "/settle", {
      data: {
        ...request,
        payments: [
          { ...request.payments[0], cashTenderedPaise: 7000 },
          request.payments[1],
        ],
      },
    }),
    409,
    "IDEMPOTENCY_CONFLICT",
  );
  expect((await data<OrderDetails>(await req.get(path))).status).toBe(
    "COMPLETED",
  );
  await failure(
    await req.post(path + "/cancel", {
      data: { version: changed.version + 1, reason: "Attempt" },
    }),
    409,
    "ORDER_CLOSED",
  );

  const currentMenu = await data<ItemDetails>(
    await req.get("/api/menu/items/" + item.id),
  );
  await data(
    await req.patch("/api/menu/items/" + item.id, {
      data: {
        ...item.payload,
        name: item.name + " renamed",
        pricePaise: 11000,
        taxRateBps: 1800,
        code: currentMenu.code,
        revision: currentMenu.updatedAt,
      },
    }),
  );
  expect(
    await data<InvoiceDetail>(await req.get("/api/invoices/" + invoice.id)),
  ).toEqual(invoice);
  expect(await data<InvoiceDetail>(await req.get(path + "/invoice"))).toEqual(
    invoice,
  );
});

test("settlement shares order locks with updates and cancellation and supports zero-value bills", async ({
  page,
}) => {
  test.skip(
    !writing,
    "Use E2E_BILLING_WRITE=1 on a disposable billing fixture.",
  );
  test.setTimeout(120_000);
  await login(page, "ADMIN");
  const req = page.request;
  const item = await fixture(req);
  const targets = await Promise.all(
    [0, 1, 2, 3, 4].map(() => createOrder(req, item)),
  );
  const quotes = await Promise.all(
    targets.map((order, index) =>
      preview(
        req,
        order,
        index === 4
          ? {
              ...emptyAdjustments,
              discount: { kind: "PERCENTAGE", value: 10000, reason: null },
            }
          : undefined,
      ),
    ),
  );
  const outcomes = await Promise.all([
    req.post(orderPath(targets[0]) + "/settle", {
      data: settlePayload(quotes[0]),
    }),
    req.post(orderPath(targets[0]) + "/settle", {
      data: settlePayload(quotes[0]),
    }),
  ]);
  expect(outcomes.map((r) => r.status()).sort()).toEqual([200, 409]);
  const first = await data<InvoiceDetail>(outcomes.find((r) => r.ok())!);
  const cancelRace = await Promise.all([
    req.post(orderPath(targets[1]) + "/settle", {
      data: settlePayload(quotes[1]),
    }),
    req.post(orderPath(targets[1]) + "/cancel", {
      data: { version: targets[1].version, reason: "Concurrent cancellation" },
    }),
  ]);
  expect(cancelRace.map((r) => r.status()).sort()).toEqual([200, 409]);
  const editRace = await Promise.all([
    req.post(orderPath(targets[2]) + "/settle", {
      data: settlePayload(quotes[2]),
    }),
    req.patch(orderPath(targets[2]), {
      data: {
        orderType: "DELIVERY",
        version: targets[2].version,
        notes: "Concurrent edit",
        items: [{ orderItemId: targets[2].items[0].id, quantity: 1 }],
      },
    }),
  ]);
  expect(editRace.map((r) => r.status()).sort()).toEqual([200, 409]);

  const [paid, zero] = await Promise.all(
    [3, 4].map(async (n) =>
      data<InvoiceDetail>(
        await req.post(orderPath(targets[n]) + "/settle", {
          data: settlePayload(quotes[n]),
        }),
      ),
    ),
  );
  expect(
    new Set([first, paid, zero].map((invoice) => invoice.invoiceNumber)).size,
  ).toBe(3);
  expect(zero.grandTotalPaise).toBe(0);
  expect(zero.payments).toEqual([]);
});

test("invoice, payment and audit failures roll back settlement and invoice numbering", async ({
  page,
}) => {
  const url = process.env.E2E_BILLING_DATABASE_URL;
  test.skip(
    !writing || !url,
    "Use the dedicated loopback database fixture for rollback injection.",
  );
  test.setTimeout(120_000);
  const target = new URL(url!);
  expect(["127.0.0.1", "localhost", "[::1]"]).toContain(target.hostname);
  const db = postgres(url!, { max: 1, prepare: false });
  try {
    const [setting] =
      await db`select restaurant_name from public.restaurant_settings where id = 1`;
    expect(setting.restaurant_name).toBe("Billing fixture");
    const [policy] = await db`select
      (select bool_and(relrowsecurity) from pg_class where oid in ('public.invoices'::regclass,'public.payments'::regclass)) as rls,
      has_table_privilege('authenticated','public.invoices','INSERT') as browser_invoice_insert,
      has_table_privilege('anon','public.payments','SELECT') as browser_payment_select`;
    expect(policy).toEqual({
      rls: true,
      browser_invoice_insert: false,
      browser_payment_select: false,
    });
    await login(page, "ADMIN");
    const req = page.request;
    const item = await fixture(req);
    const totals =
      () => db`select (select count(*)::int from public.invoices) as invoices,
      (select count(*)::int from public.payments) as payments, (select coalesce(sum(last_value),0)::int from public.invoice_counters) as counter`;
    for (const name of [
      "E2E rollback invoice",
      "E2E rollback payments",
      "E2E rollback audit",
    ]) {
      const order = await createOrder(req, item, name);
      const quote = await preview(req, order);
      const before = await totals();
      await failure(
        await req.post(orderPath(order) + "/settle", {
          data: settlePayload(quote),
        }),
        500,
        "INTERNAL_ERROR",
      );
      expect(await totals()).toEqual(before);
      expect(
        (await data<OrderDetails>(await req.get(orderPath(order)))).status,
      ).toBe("OPEN");
      expect(
        await data<unknown[]>(await req.get(orderPath(order) + "/payments")),
      ).toEqual([]);
      const logs = await db`select count(*)::int as count from public.audit_logs
        where action = 'ORDER_SETTLED' and entity_id = ${order.id}`;
      expect(logs[0].count).toBe(0);
    }
    const order = await createOrder(req, item);
    const quote = await preview(req, order);
    await db`update public.restaurant_settings set rounding_mode = 'nearest', rounding_increment_paise = 100 where id = 1`;
    await failure(
      await req.post(orderPath(order) + "/settle", {
        data: settlePayload(quote),
      }),
      409,
      "PREVIEW_STALE",
    );
    const invoice = await data<InvoiceDetail>(
      await req.post(orderPath(order) + "/settle", {
        data: settlePayload(await preview(req, order)),
      }),
    );
    await db`update public.restaurant_settings set restaurant_name = 'Renamed fixture', invoice_prefix = 'NEW' where id = 1`;
    expect(
      await data<InvoiceDetail>(await req.get("/api/invoices/" + invoice.id)),
    ).toEqual(invoice);
    await expect(
      db`update public.invoices set grand_total_paise = 0 where id = ${invoice.id}`,
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      db`delete from public.payments where invoice_id = ${invoice.id}`,
    ).rejects.toMatchObject({ code: "23514" });
  } finally {
    await db.end({ timeout: 3 });
  }
});
