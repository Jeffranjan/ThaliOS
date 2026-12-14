import { randomUUID } from "node:crypto";
import { expect, test, type APIResponse, type Page } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import type { BillPreview, InvoiceDetail } from "../../lib/billing/model";
import type { OrderDetails } from "../../lib/orders/model";
import type {
  DashboardData,
  ItemReportResponse,
  PaymentReportResponse,
  SalesReportResponse,
  TaxReportResponse,
} from "../../lib/reports/model";

const writing = process.env.E2E_BILLING_WRITE === "1";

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

test("dashboard and report APIs reject guests and cashiers", async ({
  request,
  page,
  context,
  baseURL,
}) => {
  for (const path of [
    "/api/dashboard",
    "/api/reports/sales",
    "/api/reports/items",
    "/api/reports/categories",
    "/api/reports/payments",
    "/api/reports/taxes",
    "/api/reports/cancellations",
    "/api/reports/export?type=daily",
  ]) {
    const res = await request.get(path);
    expect(res.status()).toBe(401);
  }
  await page.goto("/reports");
  await expect(page).toHaveURL(/\/login$/);

  const email = process.env.E2E_DISABLED_EMAIL;
  const password = process.env.E2E_DISABLED_PASSWORD;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (email && password && url && key && baseURL) {
    const client = createServerClient(url, key, {
      cookies: {
        getAll: () => [],
        setAll: async (cookies) =>
          context.addCookies(
            cookies.map(({ name, value }) => ({ name, value, url: baseURL })),
          ),
      },
    });
    expect(
      (await client.auth.signInWithPassword({ email, password })).error,
    ).toBeNull();
    expect((await context.request.get("/api/dashboard")).status()).toBe(403);
    expect(
      (await context.request.get("/api/reports/export?type=daily")).status(),
    ).toBe(403);
  }
});

test("cashiers are denied dashboard and report pages and APIs", async ({
  page,
}) => {
  await login(page, "CASHIER");
  await page.goto("/reports");
  await expect(page).toHaveURL(/\/pos$/);
  expect((await page.request.get("/api/dashboard")).status()).toBe(403);
  expect((await page.request.get("/api/reports/sales")).status()).toBe(403);
  expect(
    (await page.request.get("/api/reports/export?type=daily")).status(),
  ).toBe(403);
});

test("admin dashboard, reports, and CSV export reconcile persisted transactions", async ({
  page,
}) => {
  test.skip(
    !writing,
    "Use E2E_BILLING_WRITE=1 on a disposable billing fixture.",
  );
  test.setTimeout(120_000);
  await login(page, "ADMIN");
  const req = page.request;

  const name = "Report E2E " + randomUUID().slice(0, 8);
  const category = await data<{ id: string }>(
    await req.post("/api/menu/categories", {
      data: { name, description: null, sortOrder: 0 },
    }),
    201,
  );
  const item = await data<{ id: string }>(
    await req.post("/api/menu/items", {
      data: {
        name,
        categoryId: category.id,
        dietaryType: "VEG",
        description: null,
        sortOrder: 0,
        isAvailable: true,
        pricingType: "FIXED",
        pricePaise: 50_000,
        taxRateBps: 500,
        taxInclusive: false,
        variants: [],
      },
    }),
    201,
  );

  const order = await data<OrderDetails>(
    await req.post("/api/orders", {
      data: {
        createKey: randomUUID(),
        orderType: "DINE_IN",
        items: [
          {
            menuItemId: item.id,
            variantId: null,
            quantity: 1,
            observed: {
              unitPricePaise: 50_000,
              taxRateBps: 500,
              taxInclusive: false,
            },
          },
        ],
      },
    }),
    201,
  );
  const quote = await data<BillPreview>(
    await req.post(`/api/orders/${order.id}/billing/preview`, {
      data: { version: order.version },
    }),
  );
  const invoice = await data<InvoiceDetail>(
    await req.post(`/api/orders/${order.id}/settle`, {
      data: {
        version: quote.orderVersion,
        adjustments: quote.adjustments,
        fingerprint: quote.fingerprint,
        settlementKey: randomUUID(),
        payments: [
          { method: "CASH", amountPaise: 20_000, cashTenderedPaise: 25_000 },
          {
            method: "UPI",
            amountPaise: quote.bill.totals.grandTotalPaise - 20_000,
            reference: "E2E-UPI",
          },
        ],
      },
    }),
  );

  const dashboard = await data<DashboardData>(await req.get("/api/dashboard"));
  expect(dashboard.kpis.totalSalesPaise).toBeGreaterThanOrEqual(
    invoice.grandTotalPaise,
  );
  expect(
    dashboard.recentTransactions.some((tx) => tx.invoiceId === invoice.id),
  ).toBe(true);

  const sales = await data<SalesReportResponse>(
    await req.get("/api/reports/sales"),
  );
  expect(sales.overview.totalSalesPaise).toBe(dashboard.kpis.totalSalesPaise);

  const items = await data<ItemReportResponse>(
    await req.get("/api/reports/items?search=" + encodeURIComponent(name)),
  );
  expect(items.rows[0]).toMatchObject({
    menuItemId: item.id,
    quantitySold: 1,
    salesPaise: invoice.grandTotalPaise,
  });

  const payments = await data<PaymentReportResponse>(
    await req.get("/api/reports/payments"),
  );
  expect(payments.totalCollectionsPaise).toBe(dashboard.kpis.collectionsPaise);
  const cashOnly = await data<PaymentReportResponse>(
    await req.get("/api/reports/payments?paymentMethod=CASH"),
  );
  expect(cashOnly.summary.map(({ method }) => method)).toEqual(["CASH"]);
  expect(cashOnly.totalRecordCount).toBe(cashOnly.total);
  expect(cashOnly.totalCollectionsPaise).toBe(
    payments.summary.find(({ method }) => method === "CASH")?.amountPaise,
  );
  expect(cashOnly.rows.every(({ method }) => method === "CASH")).toBe(true);

  const taxes = await data<TaxReportResponse>(
    await req.get("/api/reports/taxes"),
  );
  expect(taxes.totals.taxPaise).toBe(dashboard.kpis.taxPaise);

  const csvRes = await req.get(
    "/api/reports/export?type=items&search=" + encodeURIComponent(name),
  );
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()["content-type"]).toContain("text/csv");
  expect(await csvRes.text()).toContain(name);

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText(invoice.invoiceNumber)).toBeVisible();

  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "Sales & Reports" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Items" }).click();
  await page.getByPlaceholder("Item name or code").fill(name);
  await expect(
    page.getByRole("rowheader", { name, exact: true }),
  ).toBeVisible();
});
