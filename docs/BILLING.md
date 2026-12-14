# Billing, payments and invoice generation

Active Admins and Cashiers calculate authoritative bills, record manual payments and complete orders from `/pos`, then inspect immutable invoices on `/orders/[id]` and `/invoices/[id]`.

## Financial calculation architecture

`lib/billing/calculate.ts` is the sole authoritative billing engine (`calculateBill` and `applyPayments`). Bill previews, billing adjustment persistence, transactional settlement and unit tests all use this module. It has no React, Zustand, browser, wall-clock, randomness or database dependencies; `lib/billing/service.ts` loads persisted inputs and passes normalized values into the engine.

- **Monetary representation**: All monetary values are integer paise (`0` through `2,147,483,647`), and all tax or percentage discount rates are integer basis points (`0` through `10,000`, where `500` = `5%` and `10000` = `100%`). Intermediate multiplications and divisions use `BigInt` with explicit half-up rounding (`(numerator + denominator / 2) / denominator`) and overflow bounds checking (`BILL_LIMIT`).
- **Tax-exclusive pricing**: Discounted line amount is the taxable value (`taxablePaise = sellingPaise - discountPaise`), and tax is `roundHalfUp(taxablePaise * rateBps, 10000)`.
- **Tax-inclusive pricing**: Taxable value is extracted from the post-discount selling amount as `roundHalfUp(net * 10000, 10000 + rateBps)`, and `includedTaxPaise = net - taxablePaise`. Included tax is never added to the payable amount a second time.
- **Mixed tax handling**: Each line uses its historical `tax_rate_bps` and `tax_inclusive` snapshot stored on `order_items`. When `restaurant_settings.billing_tax_mode` is `INTRA_STATE` or `INTER_STATE`, every item must have a non-null saved `tax_rate_bps` (and `tax_inclusive` when `tax_rate_bps > 0`). When `billing_tax_mode` is `UNREGISTERED`, null or zero item rates bill at 0 tax, while any non-zero saved tax rate is rejected (`409 TAX_CONFIGURATION`).
- **Tax rounding and GST components**: Tax rounds half-up per line. Under `INTRA_STATE`, even tax splits equally into `cgstPaise` and `sgstPaise`; odd fractional paise alternate between CGST and SGST per `rateBps` in line order so rounding bias does not accumulate on one component. Under `INTER_STATE`, `igstPaise = taxPaise`. Under `UNREGISTERED`, all GST components are `0`.
- **Discount allocation**: Supports one order-level discount (`NONE`, `FIXED` in paise, or `PERCENTAGE` in basis points up to `10,000`). Percentage discounts compute `roundHalfUp(merchandiseSubtotalPaise * value, 10000)`. Discounts cannot exceed `merchandiseSubtotalPaise` (`400 INVALID_DISCOUNT`) and never discount packaging or delivery charges. Order-level discounts allocate proportionally across merchandise lines using largest-remainder integer allocation with saved-line-order tie-breaking so line discounts always sum exactly to `totals.discountPaise`.
- **Additional charges and charge tax**: Packaging charges apply only to `TAKEAWAY` and `DELIVERY` orders; delivery charges apply only to `DELIVERY` orders (`400 INVALID_CHARGE`). Non-zero charges require explicit `packaging_tax_rate_bps`/`packaging_tax_inclusive` or `delivery_tax_rate_bps`/`delivery_tax_inclusive` in `restaurant_settings` (`409 CHARGE_TAX_UNSET`) and are taxed through the same `taxLine` rule as items.
- **Invoice rounding**: Supports `none`, `nearest` (half-up), `up` and `down` using `restaurant_settings.rounding_mode` and `rounding_increment_paise`. Individual line prices and taxes are never altered; the signed adjustment is recorded explicitly as `roundOffPaise = grandTotalPaise - preRoundingPaise`.

## Payments, settlement and invoices

- **Supported methods**: Manual recording of `CASH`, `UPI` and `CARD`. Split payments exist in checkout UI state and persist as multiple `payments` rows (up to 12 allocations). `SPLIT` is never persisted as a payment method.
- **Payment rules**: Applied payment amounts must be positive and sum exactly to `grandTotalPaise` (`400 PAYMENT_TOTAL`). Partial payments and customer credit balances are not supported. Zero-value bills (for example, a 100% discount) settle with `0` payment rows (`applyPayments(0, [])`).
- **Cash tender and change**: `CASH` payments require `cashTenderedPaise >= amountPaise` (`400 CASH_TENDER`) and store `changePaise = cashTenderedPaise - amountPaise` with `reference = null`. `UPI` and `CARD` payments store `cashTenderedPaise = null`, `changePaise = null` and an optional `reference` rejecting spaces and 13–19 digit card-like numbers.
- **Atomic settlement transaction**: `POST /api/orders/[id]/settle` executes inside one PostgreSQL transaction:
  1. Acquire transaction advisory lock on `(actor.id, settlementKey)` and check `invoices` for an existing idempotent settlement.
  2. Lock the `orders` row `FOR UPDATE`, verify `status = 'OPEN'` and matching `version`.
  3. Lock `restaurant_settings` (`id = 1`) `FOR SHARE`, read `order_items`, recompute the bill and verify the SHA-256 preview `fingerprint` (`409 PREVIEW_STALE` on mismatch).
  4. Validate payment allocations and cash tender.
  5. Allocate the next financial-year invoice number in `invoice_counters`.
  6. Insert the immutable `invoices` row, insert `payments` rows, update `orders` to `COMPLETED` with `completed_at`, `version + 1` and `billing_adjustments`, and insert `ORDER_DISCOUNT_UPDATED`, `ORDER_CHARGES_UPDATED` (when changed), `ORDER_SETTLED`, `INVOICE_CREATED` and `PAYMENT_RECORDED` entries into `audit_logs`.
- **Invoice numbering**: `invoice_counters` tracks one integer counter (`1..999,999`) per Indian financial year (April 1 through March 31 in `restaurant_settings.timezone`). Rollback-safe `INSERT ... ON CONFLICT DO UPDATE` generates `<PREFIX>-<YY><YY+1>-<000001>` (for example, `TH-2627-000012`). Sequence exhaustion returns `409 INVOICE_NUMBERS_EXHAUSTED`.
- **Immutable invoice snapshot**: Instead of a separate `invoice_items` table, `invoices.snapshot` stores a Zod-validated JSONB `InvoiceSnapshot` (`schemaVersion: 1`) containing `issuer`, `customer`, `order`, `settledByName`, `adjustments` and the full `bill` (per-line financial breakdown, charges, `taxRates` and `totals`). Database triggers block any `UPDATE` or `DELETE` on `invoices`, `payments` and `COMPLETED` orders, and a deferred constraint trigger ensures an invoice cannot exist unless its order is `COMPLETED` in the same transaction.
- **Idempotency and concurrency**: Replaying a settlement with the same actor, `settlementKey` and normalized SHA-256 `settlementHash` returns the original `InvoiceDetail` even though the order is now `COMPLETED`. Reusing a `settlementKey` with a different payload returns `409 IDEMPOTENCY_CONFLICT`. Order updates, cancellations and settlements share the same `FOR UPDATE` row lock and `version` check.

## Authorization and API contracts

Active `ADMIN` and `CASHIER` accounts share billing preview, adjustment persistence, settlement, payment history and invoice viewing. Unauthenticated requests receive `401 UNAUTHENTICATED`; inactive staff accounts receive `403 FORBIDDEN`. Client-supplied totals, actor IDs, roles, order statuses and payment statuses are rejected or ignored. Browser roles have no grants on `invoice_counters`, `invoices` or `payments`, and RLS is enabled on all three tables.

| Method | Path                               | Behavior                                                                                                                                                                                |
| ------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/orders/[id]/billing/preview` | Repeatable-read, read-only bill calculation returning `BillPreview` and SHA-256 `fingerprint` for `version` and optional `adjustments`. Does not mutate orders, invoices or audit logs. |
| PATCH  | `/api/orders/[id]/billing`         | Validates and persists `billing_adjustments` on an `OPEN` order with optimistic `version` increment and discount/charge audit logging.                                                  |
| POST   | `/api/orders/[id]/settle`          | Atomically settles an `OPEN` order using `version`, `adjustments`, `fingerprint`, `settlementKey` and `payments`, returning `InvoiceDetail`.                                            |
| GET    | `/api/orders/[id]/payments`        | Returns ordered `RecordedPayment[]` for the order's invoice (or `[]` while unsettled).                                                                                                  |
| GET    | `/api/orders/[id]/invoice`         | Returns `InvoiceDetail` for the order (`404 INVOICE_NOT_FOUND` if unsettled).                                                                                                           |
| GET    | `/api/invoices/[id]`               | Returns immutable `InvoiceDetail` by invoice UUID.                                                                                                                                      |

## Database migration and configuration assumptions

`supabase/migrations/20261214160000_billing_settlement.sql` adds `billing_tax_mode`, `packaging_tax_rate_bps`, `packaging_tax_inclusive`, `delivery_tax_rate_bps` and `delivery_tax_inclusive` to `restaurant_settings`, adds `billing_adjustments` to `orders`, creates `payment_method`, `invoice_counters`, `invoices` and `payments`, revokes client access and installs immutability and completion-integrity triggers. Review and push it via the [Supabase CLI workflow](../README.md#database-migrations).

Before billing on a database, row `id = 1` in `public.restaurant_settings` must exist with a valid `billing_tax_mode` (`UNREGISTERED`, `INTRA_STATE`, or `INTER_STATE`), valid `invoice_prefix` (`1..4` alphanumeric characters), valid `timezone`, and non-null `gstin` and `address` when registered; otherwise billing endpoints return `409 BILLING_SETUP_REQUIRED` or `409 BILLING_SETUP_INVALID`. Until Phase 7 builds the Settings UI, these fields are configured directly by the database operator.

## Known limitations, deferrals and Phase 5 handoff

- **Refunds and credit notes**: Deferred from Phase 4. A financial refund requires separate append-only reversal records and a GST credit-note/tax-reporting model; no non-functional refund endpoints or buttons are exposed.
- **Item-level discounts**: Deferred; only a single order-level `FIXED` or `PERCENTAGE` discount is supported.
- **Statutory tax compliance**: Supported modes (`UNREGISTERED`, `INTRA_STATE`, `INTER_STATE`) implement the configured ThaliOS calculation rules and must be verified against applicable GST rules before live commercial use.
- **Phase 5 integration**: Receipt printing (`/invoices/[id]/print`, 58mm/80mm/A4 layouts) reads directly from the persisted `InvoiceDetail` / `invoices.snapshot` (plus `restaurant_settings.receipt_paper_mm`, `receipt_header` and `receipt_footer` for presentation only) and never recalculates historical totals. See [invoice presentation and receipt printing](PRINTING.md).
