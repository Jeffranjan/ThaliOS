# Dashboard and sales reports

Admin-only business insights at `/dashboard` and `/reports` derived directly from persisted Phase 3–4 transactions (`invoices`, `payments`, and `orders`) without separate analytics tables or background workers.

## Financial metrics glossary

| Metric                   | Definition & Authoritative Source                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Total Invoiced Sales** | Sum of `invoices.grand_total_paise` issued inside `[startDate, endDate + 1)` in `restaurant_settings.timezone`. Includes finalized discounts, packaging/delivery charges, taxes, and round-off.                                      |
| **Pre-tax Sales**        | Sum of finalized `snapshot.bill.totals.taxablePaise` (post-discount merchandise plus pre-tax packaging and delivery charges, excluding all GST).                                                                                     |
| **Merchandise Pre-tax**  | Sum of finalized line `taxablePaise` across `snapshot.bill.lines` (excludes packaging/delivery charges).                                                                                                                             |
| **Total Tax**            | Sum of persisted `snapshot.bill.totals.taxPaise` (`includedTaxPaise + additionalTaxPaise`; `cgstPaise + sgstPaise + igstPaise`). Never recalculated from live menu or current settings.                                              |
| **Total Discounts**      | Sum of finalized `snapshot.bill.totals.discountPaise`. Unpaid open and cancelled orders are excluded.                                                                                                                                |
| **Completed Orders**     | Count of `invoices` issued in the period (`1:1` with settled orders).                                                                                                                                                                |
| **Average Bill Value**   | `Total Invoiced Sales / Completed Orders` (`0` when completed order count is `0`; never `NaN` or `Infinity`).                                                                                                                        |
| **Payment Collections**  | Sum of applied `payments.amount_paise` where `payments.recorded_at` falls in the selected period. Split payments count per method (`CASH`, `UPI`, `CARD`); `cash_tendered_paise` is tracked separately and never treated as revenue. |
| **Open Orders**          | Live operational snapshot (`status = 'OPEN'`, independent of date filters): current count, **Open Order Subtotal** (`sum(subtotal_paise)`), and oldest `created_at`.                                                                 |
| **Cancelled Orders**     | Orders with `status = 'CANCELLED'` and `cancelled_at` inside the selected period, reporting **Cancelled Order Subtotal** (never mixed with refunds or subtracted from finalized sales).                                              |

Refunds were deferred in Phase 4; unsupported refund metrics are omitted rather than fabricated. Profit/margin metrics are omitted because ingredient/expense costing is outside scope.

## Timezone, date ranges, and chart bucketing

- All date filters resolve against `restaurant_settings.timezone` (default `Asia/Kolkata`) using half-open timestamp intervals `[startDate 00:00, (endDate + 1 day) 00:00)`.
- Sales and tax metrics use `invoices.issued_at` (so an order created yesterday and settled today counts toward today's sales). Payment collections use `payments.recorded_at`. Cancellations use `orders.cancelled_at`.
- Presets support **Today** (default), **Yesterday**, **Last 7 days**, **Last 30 days**, **This month**, **Last month**, and **Custom range** (validated `startDate <= endDate`, maximum `366` days).
- Trend charts fill missing chronological buckets with genuine `0` values: hourly (`24` buckets) for 1-day ranges, daily for `2–62` days, and monthly for `63–366` days.

## Aggregation strategy and join-multiplication safety

- Invoice totals, daily sales, order-type counts, and discount counts query `public.invoices` directly without joining `payments` or `lines`.
- Payment summaries query `public.payments` directly (`GROUP BY method`) and count distinct paid orders via `count(distinct invoice_id)`.
- Item-wise and category-wise sales expand `jsonb_array_elements(invoices.snapshot #> '{bill,lines}')` in isolation and group by stable historical `menuItemId` / `categoryId` using deterministic latest-issued historical names (`order by issued_at desc, invoice_id desc`). Item sales include item-level tax and discounts and exclude separate order charges and round-off.
- Tax summaries expand `jsonb_array_elements(invoices.snapshot #> '{bill,taxRates}')` grouped by `(taxMode, rateBps)`, capturing both item taxes and taxable packaging/delivery charges. This operational GST summary is not a statutory GSTR return.
- Numeric SQL aggregates (`bigint`) pass through `toSafeInt` to guarantee safe integer serialization.

## API contracts and authorization

All dashboard and report endpoints enforce `requireApiAccess(["ADMIN"])` (`401` for guests, `403` for disabled staff and `CASHIER` accounts) and return `Cache-Control: private, no-store`.

| Endpoint                         | Purpose                                                                                                                                                                                                                                                  |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/dashboard`             | KPIs (with prior-period comparison), trend buckets, payment & order-type breakdowns, top 8 items, recent 8 transactions, and live open orders snapshot.                                                                                                  |
| `GET /api/reports/sales`         | Financial overview, trend buckets, and paginated daily sales rows (`sortOrder`, `page`, `pageSize`).                                                                                                                                                     |
| `GET /api/reports/items`         | Paginated item-wise sales with `search`, historical `categoryId`, whitelisted `sortBy` (`salesPaise`, `quantitySold`, `itemName`), and `sortOrder`.                                                                                                      |
| `GET /api/reports/categories`    | Category-wise sales with distinct item counts, totals, and `%` share.                                                                                                                                                                                    |
| `GET /api/reports/payments`      | Method totals, cash tender/change totals, distinct paid order count, and paginated payment transaction rows. The optional `paymentMethod` filter applies to all of them.                                                                                 |
| `GET /api/reports/taxes`         | Tax breakdown by `(taxMode, rateBps)`, reconciled tax totals, and discount summary (`FIXED` vs. `PERCENTAGE`).                                                                                                                                           |
| `GET /api/reports/cancellations` | Cancelled order count, subtotal, and paginated cancellation log.                                                                                                                                                                                         |
| `GET /api/reports/export`        | UTF-8 BOM CSV export (`type=daily\|items\|categories\|payments\|taxes\|cancellations`) with signed decimal INR values and spreadsheet text escaping. Reports above 10,000 rows return `422 EXPORT_TOO_LARGE` and ask the operator to narrow the filters. |

## Database indexes

`supabase/migrations/20261214180000_reporting_indexes.sql` adds non-destructive indexes aligned with `db/schema/billing.ts` and `db/schema/orders.ts`:

- `invoices_issued_idx` on `public.invoices (issued_at desc, id desc)`
- `payments_recorded_method_idx` on `public.payments (recorded_at desc, method, id desc)`
- `orders_cancelled_at_idx` on `public.orders (cancelled_at desc, id desc) where status = 'CANCELLED'`
- `orders_open_created_idx` on `public.orders (created_at asc) where status = 'OPEN'`

Review and apply it via the [Supabase CLI migration workflow](../README.md#database-migrations).
