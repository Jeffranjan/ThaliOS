# ThaliOS development plan

## Phase 1 foundation

- Establish Supabase staff sign-in and authorization, validated environment, versioned SQL, application shell, design tokens and verification.
- Provide explicit placeholders for Dashboard, POS, Orders, Menu, Sales & Reports and Settings.
- Before beginning Phase 2, review and apply the initial SQL migration through the approved runner, configure hosted Auth for invite/admin provisioning, provision the first staff profile, and complete the hosted sign-in acceptance checks in the README.

## Phase 2 menu and categories

- Manage categories, fixed-price items and portion variants through the Admin workspace. Support tax overrides, availability, archiving and restoration.
- Keep a typed read-only catalog for Admins and Cashiers. Verify its eligibility rules before using it in POS.
- Review and apply the [menu migration](MENU.md#migrate-seed-and-test) and smoke-test the hosted Admin menu and Cashier catalog before starting Phase 3.

## Phase 3 point of sale and orders

- Use the Phase 2 catalog in POS. Support cart, portions, customer details, notes and saved open orders for Admins and Cashiers.
- Hold and resume open orders, edit with version checks, and cancel with a recorded reason. Preserve order history and price and tax snapshots for settlement.
- Review and apply the [POS migration](ORDERS.md#migration-and-verification) in the approved environment. Smoke-test the hosted order lifecycle before starting Phase 4.

## Phase 4 billing, payments and invoice generation

- Implement one deterministic integer-paise/basis-points billing calculation engine covering tax-inclusive, tax-exclusive, mixed GST rates, proportional order-level discounts, packaging/delivery charges and invoice round-off.
- Add authoritative bill preview, billing adjustment persistence, atomic transactional settlement (`CASH`, `UPI`, `CARD` and split payments), financial-year invoice numbering, immutable invoice snapshots and durable settlement idempotency.
- Integrate POS checkout and read-only invoice views (`/invoices/[id]`, completed order billing details and order listing totals). Refunds and credit notes are deferred until tax-reporting adjustments are designed.
- Review and apply the [billing migration](BILLING.md#database-migration-and-configuration-assumptions) and configure `restaurant_settings` billing identity and GST mode before Phase 5.

## Phase 5 invoice presentation and receipt printing

- Enhance `/invoices/[id]` and add authenticated `/invoices/[id]/print` supporting `58mm`, `80mm`, and `a4` templates rendered solely from the persisted Phase 4 `InvoiceDetail` snapshot.
- Support native browser printing, Save as PDF instructions, `₹` / `INR` glyph toggle, post-settlement **Print receipt** flow, invoice number search in `/orders`, and historical reprinting using `restaurant_settings` receipt preferences.

## Phase 6 dashboard and sales reports

- Implement Admin-only `/dashboard` (KPIs, trend chart, payment/order-type distributions, top items, recent transactions, and live open orders) and `/reports` (Overview, Daily Sales, Items, Categories, Payments, Taxes & Discounts, Cancellations, and sanitized CSV exports) from PostgreSQL aggregations on immutable Phase 3–4 records.
- Review and apply the [reporting indexes migration](REPORTS.md#database-indexes) via the Supabase CLI workflow.

## Phase 7 restaurant settings and staff management

- Implement Admin-only `/settings` (General, Tax & Billing, Receipts & Printing with sample preview, Payments, Staff & Access, My Account, and Audit Log) and staff-accessible `/account` for own profile and password updates.
- Enforce enabled payment methods in checkout and settlement fingerprint verification, enforce transactional last-Admin lockout protection, and review/apply the [settings migration](SETTINGS.md#migration).

## Later phases

Proceed to Phase 8 comprehensive testing, security audit, and deployment readiness checks across all modules.

Deferred scope includes tables and floor plans, kitchen displays, inventory and recipes, multi-tenancy and multiple outlets, offline sync, payment gateways, delivery integrations, CRM, loyalty and realtime infrastructure.
