import { randomUUID } from "node:crypto";
import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import type { BillPreview, InvoiceDetail } from "../../lib/billing/model";
import type { OrderDetails } from "../../lib/orders/model";
import type { AccountProfile, RestaurantSettingsState, StaffListResponse } from "../../lib/settings/model";

const writing = process.env.E2E_SETTINGS_WRITE === "1";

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

test("settings, staff, and account APIs enforce authentication and role authorization", async ({ request, page, context, baseURL }) => {
  for (const [method, path] of [
    ["GET", "/api/settings"],
    ["PATCH", "/api/settings/general"],
    ["PATCH", "/api/settings/tax"],
    ["PATCH", "/api/settings/billing"],
    ["PATCH", "/api/settings/receipts"],
    ["PATCH", "/api/settings/payments"],
    ["GET", "/api/settings/audit"],
    ["GET", "/api/staff"],
    ["POST", "/api/staff"],
    ["GET", "/api/account"],
    ["PATCH", "/api/account"],
  ] as const) {
    const res = method === "GET"
      ? await request.get(path)
      : await request.fetch(path, { method, data: {} });
    expect(res.status()).toBe(401);
  }
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);

  const email = process.env.E2E_DISABLED_EMAIL;
  const password = process.env.E2E_DISABLED_PASSWORD;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (email && password && url && key && baseURL) {
    const client = createServerClient(url, key, { cookies: {
      getAll: () => [],
      setAll: async (cookies) => context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL }))),
    } });
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
    expect((await context.request.get("/api/account")).status()).toBe(403);
    expect((await context.request.get("/api/settings")).status()).toBe(403);
  }
});

test("cashiers can manage own account but cannot access admin settings or staff APIs", async ({ page }) => {
  await login(page, "CASHIER");
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/pos$/);
  expect((await page.request.get("/api/settings")).status()).toBe(403);
  expect((await page.request.get("/api/staff")).status()).toBe(403);

  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "My Account" })).toBeVisible();
  const me = await data<AccountProfile>(await page.request.get("/api/account"));
  expect(me.role).toBe("CASHIER");
});

test("admin updates settings, preserves historical invoices, enforces disabled payments, and prevents lockout", async ({ page }) => {
  test.skip(!writing, "Set E2E_SETTINGS_WRITE=1 only on a disposable test database.");
  test.setTimeout(120_000);
  await login(page, "ADMIN");
  const req = page.request;

  const initialState = await data<RestaurantSettingsState>(await req.get("/api/settings"));
  let version = initialState.settings?.version ?? null;

  const generalRes = await data<RestaurantSettingsState>(await req.patch("/api/settings/general", {
    data: {
      version,
      restaurantName: "Settings Fixture Kitchen",
      legalBusinessName: "Settings Fixture Pvt Ltd",
      address: "100 Residency Road, Bengaluru",
      phone: "+91 80 4000 0000",
      email: "fixture@example.com",
    },
  }));
  version = generalRes.settings!.version;

  const taxRes = await data<RestaurantSettingsState>(await req.patch("/api/settings/tax", {
    data: {
      version,
      billingTaxMode: "INTRA_STATE",
      gstin: "29ABCDE1234F1Z5",
      defaultTaxRateBps: 500,
      defaultTaxInclusive: false,
      packagingTaxRateBps: 500,
      packagingTaxInclusive: false,
      deliveryTaxRateBps: 1800,
      deliveryTaxInclusive: true,
    },
  }));
  version = taxRes.settings!.version;

  const billRes = await data<RestaurantSettingsState>(await req.patch("/api/settings/billing", {
    data: { version, invoicePrefix: "SF", roundingMode: "none", roundingIncrementPaise: null },
  }));
  version = billRes.settings!.version;

  const itemName = "Settings E2E " + randomUUID().slice(0, 6);
  const cat = await data<{ id: string }>(await req.post("/api/menu/categories", { data: { name: itemName, description: null, sortOrder: 0 } }), 201);
  const item = await data<{ id: string }>(await req.post("/api/menu/items", {
    data: {
      name: itemName, categoryId: cat.id, dietaryType: "VEG", description: null, sortOrder: 0,
      isAvailable: true, pricingType: "FIXED", pricePaise: 10_000, taxRateBps: null, taxInclusive: null, variants: [],
    },
  }), 201);

  const order = await data<OrderDetails>(await req.post("/api/orders", {
    data: {
      createKey: randomUUID(), orderType: "DINE_IN",
      items: [{ menuItemId: item.id, variantId: null, quantity: 1, observed: { unitPricePaise: 10_000, taxRateBps: 500, taxInclusive: false } }],
    },
  }), 201);
  const quote = await data<BillPreview>(await req.post(`/api/orders/${order.id}/billing/preview`, { data: { version: order.version } }));
  const invoice = await data<InvoiceDetail>(await req.post(`/api/orders/${order.id}/settle`, {
    data: {
      version: quote.orderVersion, adjustments: quote.adjustments, fingerprint: quote.fingerprint,
      settlementKey: randomUUID(), payments: [{ method: "CARD", amountPaise: quote.bill.totals.grandTotalPaise, reference: "CARD-1" }],
    },
  }));
  expect(invoice.invoiceNumber).toMatch(/^SF-/);

  // Change restaurant name, prefix, rounding, and disable CARD
  const g2 = await data<RestaurantSettingsState>(await req.patch("/api/settings/general", {
    data: { version, restaurantName: "Renamed After Invoice", legalBusinessName: null, address: "100 Residency Road, Bengaluru", phone: null, email: null },
  }));
  const b2 = await data<RestaurantSettingsState>(await req.patch("/api/settings/billing", {
    data: { version: g2.settings!.version, invoicePrefix: "RN", roundingMode: "nearest", roundingIncrementPaise: 100 },
  }));
  const p2 = await data<RestaurantSettingsState>(await req.patch("/api/settings/payments", {
    data: { version: b2.settings!.version, cashEnabled: true, upiEnabled: true, cardEnabled: false },
  }));
  expect(p2.settings!.enabledMethods).toEqual(["CASH", "UPI"]);

  // Historical invoice remains unchanged
  expect(await data<InvoiceDetail>(await req.get(`/api/invoices/${invoice.id}`))).toEqual(invoice);

  // New order cannot settle with disabled CARD
  const order2 = await data<OrderDetails>(await req.post("/api/orders", {
    data: {
      createKey: randomUUID(), orderType: "DINE_IN",
      items: [{ menuItemId: item.id, variantId: null, quantity: 1, observed: { unitPricePaise: 10_000, taxRateBps: 500, taxInclusive: false } }],
    },
  }), 201);
  const quote2 = await data<BillPreview>(await req.post(`/api/orders/${order2.id}/billing/preview`, { data: { version: order2.version } }));
  expect(quote2.enabledMethods).toEqual(["CASH", "UPI"]);
  const blocked = await req.post(`/api/orders/${order2.id}/settle`, {
    data: {
      version: quote2.orderVersion, adjustments: quote2.adjustments, fingerprint: quote2.fingerprint,
      settlementKey: randomUUID(), payments: [{ method: "CARD", amountPaise: quote2.bill.totals.grandTotalPaise, reference: null }],
    },
  });
  expect(blocked.status()).toBe(409);

  // Staff self-protection check
  const staffList = await data<StaffListResponse>(await req.get("/api/staff"));
  const me = await data<AccountProfile>(await req.get("/api/account"));
  expect(staffList.rows.some((row) => row.id === me.id)).toBe(true);
  const selfDeactivate = await req.patch(`/api/staff/${me.id}/status`, { data: { isActive: false } });
  expect(selfDeactivate.status()).toBe(409);
  const selfDemote = await req.patch(`/api/staff/${me.id}`, { data: { fullName: me.fullName, role: "CASHIER" } });
  expect(selfDemote.status()).toBe(409);

  const taxBody = {
    version: p2.settings!.version, billingTaxMode: "UNREGISTERED", gstin: null, defaultTaxRateBps: 0,
    defaultTaxInclusive: false, packagingTaxRateBps: null, packagingTaxInclusive: null,
    deliveryTaxRateBps: null, deliveryTaxInclusive: null,
  };
  const incompatibleDefault = await req.patch("/api/settings/tax", { data: { ...taxBody, defaultTaxRateBps: 500 } });
  expect(incompatibleDefault.status()).toBe(400);
  await data(await req.patch("/api/settings/tax", { data: taxBody }));
  const priced = await data<{ id: string }>(await req.post("/api/menu/items", { data: {
    name: itemName + " GST override", categoryId: cat.id, dietaryType: "VEG", description: null, sortOrder: 0,
    isAvailable: true, pricingType: "FIXED", pricePaise: 10_000, taxRateBps: 500, taxInclusive: false, variants: [],
  } }), 201);
  const blockedItem = await data<{ sellable: boolean; taxCompatible: boolean }>(await req.get("/api/menu/items/" + priced.id));
  expect(blockedItem).toMatchObject({ sellable: false, taxCompatible: false });
  const catalog = await data<{ categories: { items: { id: string }[] }[] }>(await req.get("/api/menu/catalog"));
  expect(catalog.categories.flatMap((category) => category.items).some(({ id }) => id === priced.id)).toBe(false);
  const blockedSave = await req.post("/api/orders", { data: {
    createKey: randomUUID(), orderType: "DINE_IN",
    items: [{ menuItemId: priced.id, variantId: null, quantity: 1,
      observed: { unitPricePaise: 10_000, taxRateBps: 500, taxInclusive: false } }],
  } });
  expect(blockedSave.status()).toBe(409);
});

test("staff deactivation revokes a Cashier's current session through reactivation", async ({ page, browser }) => {
  test.skip(!writing, "Set E2E_SETTINGS_WRITE=1 only on a disposable test database.");
  await login(page, "ADMIN");
  const cashier = await browser.newPage();
  await login(cashier, "CASHIER");
  const account = await data<AccountProfile>(await cashier.request.get("/api/account"));
  const path = `/api/staff/${account.id}/status`;
  try {
    await data(await page.request.patch(path, { data: { isActive: false } }));
    expect([401, 403]).toContain((await cashier.request.get("/api/account")).status());
  } finally {
    await data(await page.request.patch(path, { data: { isActive: true } }));
  }
  expect((await cashier.request.get("/api/account")).status()).toBe(401);
  await login(cashier, "CASHIER");
  expect((await cashier.request.get("/api/account")).status()).toBe(200);
  await cashier.close();
});
