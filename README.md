# ThaliOS

Every order. Every bill. Simplified.

ThaliOS is a single-outlet restaurant billing and Point of Sale (POS) web application built for Indian restaurants with Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, Drizzle ORM, and Supabase.

## Implemented Capabilities

- **Staff Authentication & RBAC (`/login`, `/account`)**: Supabase Auth email/password sign-in, server-verified sessions against `public.profiles`, `ADMIN` and `CASHIER` role policies, disabled-account enforcement, and self-service profile/password updates.
- **Menu & Category Management (`/menu`)**: Admin CRUD for categories, fixed-price and portion-variant items, dietary tags (`VEG`, `NON_VEG`, `EGG`), tax rate overrides/inheritance, availability toggles, archiving/restoration, and read-only sellable catalog API ([docs/MENU.md](docs/MENU.md)).
- **Point of Sale & Order Lifecycle (`/pos`, `/orders`, `/orders/[id]`)**: Fast item & portion selection, Zustand working cart, Dine-in / Takeaway / Delivery order types, customer details & line notes, hold/resume open orders, optimistic version checks, historical item/tax snapshots, and audited cancellation ([docs/ORDERS.md](docs/ORDERS.md)).
- **Billing, Payments & Invoices (`/invoices/[id]`)**: Deterministic integer-paise / basis-points billing engine (`lib/billing/calculate.ts`), tax-inclusive and tax-exclusive GST calculations (CGST/SGST/IGST), fixed & percentage order discounts with remainder allocation, packaging/delivery charges, configurable round-off, Cash/UPI/Card and split payments, financial-year invoice numbering, durable settlement idempotency, and immutable invoice snapshots ([docs/BILLING.md](docs/BILLING.md)).
- **Invoice Presentation & Printing (`/invoices/[id]/print`)**: Dedicated authenticated print views for **58mm thermal**, **80mm thermal**, and **A4 invoice** formats, native browser print and Save as PDF workflow, `₹` / `INR` glyph toggle, and post-settlement print routing ([docs/PRINTING.md](docs/PRINTING.md)).
- **Dashboard & Sales Reports (`/dashboard`, `/reports`)**: Admin KPIs, previous-period comparisons, sales trend chart, payment and order-type breakdowns, top items, recent transactions, open order snapshot, detailed paginated reports (Daily, Items, Categories, Payments, Taxes & Discounts, Cancellations), and formula-safe CSV exports ([docs/REPORTS.md](docs/REPORTS.md)).
- **Restaurant Settings & Staff Management (`/settings`)**: Sectioned Admin workspace for General identity, Tax & GST treatment, Billing & invoice prefix/rounding, Receipts & Printing (with live sample preview), enabled Payment methods, Staff provisioning/role/status management (with last-Admin lockout protection), My Account, and Audit Log viewer ([docs/SETTINGS.md](docs/SETTINGS.md)).
- **Theme & Interaction System**: Light, **Warm Charcoal** Dark, and System theme switcher (`next-themes`) in the workspace header and `/login`, WCAG AA contrast tokens, paper-white `@media print` isolation, centralized Motion micro-interactions (`lib/motion.ts`, `MotionConfig reducedMotion="user"`), and Sonner toast notifications.

## Tech Stack

- **Framework & UI:** Next.js 16.5 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Radix UI, Lucide React, Motion (`motion/react`), `next-themes`, Sonner
- **State & Forms:** Zustand, TanStack Query, React Hook Form, Zod
- **Database & Auth:** Supabase PostgreSQL, Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js`), Drizzle ORM, `postgres` (postgres.js)
- **Testing:** Vitest (unit/domain tests), Playwright (E2E)

## Setup

Use Node.js 24 and pnpm 12.21.0.

```powershell
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
pnpm dev
```

Set the values in `.env.local` using the Supabase **Connect** panel. Next.js also loads an existing Git-ignored `.env` if the database URL was set there. Restart `pnpm dev` after environment changes or after running `pnpm build` (both share `.next` unless `THALIOS_E2E=1` is set).

| Variable                               | Purpose                                                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase HTTPS project URL                                                                                                |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key, beginning with `sb_publishable_`                                                                |
| `DATABASE_URL`                         | Server-only PostgreSQL transaction pooler URI, normally port `6543`                                                       |
| `MIGRATION_DATABASE_URL`               | Separate server-only session pooler or direct URI (port `5432`) for the migration operator                                |
| `SUPABASE_SECRET_KEY`                  | Optional server-only secret key (`sb_secret_...` or `service_role`) required only for Admin staff creation in `/settings` |

URL-encode special characters in database passwords. Keep actual values in ignored env files or your deployment’s secret store. Use TLS for hosted PostgreSQL. Never prefix `DATABASE_URL`, `MIGRATION_DATABASE_URL`, or `SUPABASE_SECRET_KEY` with `NEXT_PUBLIC_`.

## Database Migrations

The **Supabase CLI (v3)** is the sole hosted migration runner for this repository. Keep automatic GitHub database deployment disabled in Supabase while this workflow is in use.

Load `MIGRATION_DATABASE_URL` into your shell without printing it, preview first, then apply and verify:

```powershell
Get-Content .env | ForEach-Object { if ($_ -match '^MIGRATION_DATABASE_URL=(.+)$') { $env:MIGRATION_DATABASE_URL = $matches[1].Trim() } }
npx --yes supabase@3.6.0 db push --dry-run "--remote=$env:MIGRATION_DATABASE_URL"
npx --yes supabase@3.6.0 db push "--remote=$env:MIGRATION_DATABASE_URL"
npx --yes supabase@3.6.0 migration list "--remote=$env:MIGRATION_DATABASE_URL"
```

Current migrations in `supabase/migrations/`:

1. `20261213180000_application_foundation.sql` — `profiles`, `restaurant_settings`, `audit_logs`, triggers, and RLS policies.
2. `20261214120000_menu_management.sql` — `categories`, `menu_items`, and `menu_item_variants`.
3. `20261214140000_pos_orders.sql` — `orders`, `order_items`, and the order number sequence.
4. `20261214160000_billing_settlement.sql` — restaurant tax/billing fields, order adjustments, `invoice_counters`, immutable `invoices`, and `payments`.
5. `20261214180000_reporting_indexes.sql` — non-destructive reporting indexes.
6. `20261214200000_restaurant_settings_payments.sql` — `receipt_default_format`, enabled payment method flags (`cash_enabled`, `upi_enabled`, `card_enabled`), and optimistic `version` on `restaurant_settings`.

SQL in `supabase/migrations` is authoritative. Drizzle (`db/schema/`) provides typed query mappings. Review subsequent DDL before applying any migration.

## Provision the First Admin

1. After migrations are applied, open **Authentication → Sign In / Providers** in the Supabase dashboard, enable **Email/Password**, turn off **Allow new users to sign up**, and leave anonymous sign-ins disabled.
2. Under **Authentication → Users → Add user**, provision a confirmed staff user with a strong password delivered privately and copy the user’s UUID.
3. In the Supabase SQL Editor, insert their profile row (choose `ADMIN` or `CASHIER`):

```sql
insert into public.profiles (id, full_name, role)
values ('00000000-0000-0000-0000-000000000000', 'Staff name', 'ADMIN');
```

4. Sign in at `/login` (`ADMIN` lands on `/dashboard`; `CASHIER` lands on `/pos`), then open `/settings` as Admin to initialize **General** restaurant settings and configure Tax, Billing, Receipts, and Payments.

## Verify

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
pnpm start
```

- **Unit tests (`pnpm test`)**: Covers foundation policies, menu validation, POS cart & order contracts, billing/tax/discount/rounding invariants, print format/helper contracts, reporting dates/CSV sanitization, settings/RBAC schemas, motion conventions, and dark-mode WCAG contrast/token invariants (`tests/unit/`).
- **End-to-end tests (`pnpm test:e2e`)**: Covers guest redirects, API denial, form validation, incorrect credentials, and Light/Dark theme persistence out of the box. Point the suite at a dedicated test environment and set `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`, `E2E_CASHIER_EMAIL`/`E2E_CASHIER_PASSWORD`, and `E2E_DISABLED_EMAIL`/`E2E_DISABLED_PASSWORD` for authenticated role checks. Use `PLAYWRIGHT_BASE_URL` when testing an already running server.
- Enable `E2E_MENU_WRITE=1`, `E2E_ORDER_WRITE=1`, `E2E_BILLING_WRITE=1`, and `E2E_SETTINGS_WRITE=1` only against a disposable test database. Never run write E2E suites against production data.

## Production Deployment (Vercel + Supabase)

1. Verify `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` succeed locally and review the operational gates in [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md).
2. Push your tested branch to GitHub (`main`) and import the repository in **Vercel** (`Next.js` preset, `pnpm`, Function region matched close to your Supabase DB region).
3. Configure **Production** environment variables in Vercel (keep **Preview** deployments isolated from your production database):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `DATABASE_URL` (Supabase **Transaction pooler**, port `6543`; `drizzle/db.ts` already configures `prepare: false` and `ssl: "require"`)
   - `SUPABASE_SECRET_KEY` _(optional server-only key; required if creating new staff accounts from `/settings`)_
4. After Vercel assigns your production URL, set **Site URL** in **Supabase → Authentication → URL Configuration** to your production URL (ThaliOS uses password login at `/login` and has no `/auth/callback` route).
5. Complete a controlled production smoke test (login/logout, Admin/Cashier RBAC, POS, checkout/settlement, physical 58mm/80mm/A4 receipt print test, settings, and Supabase backup verification).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Development Plan](docs/DEVELOPMENT_PLAN.md)
- [Menu & Category Management](docs/MENU.md)
- [POS & Order Lifecycle](docs/ORDERS.md)
- [Billing, Payments & Invoice Generation](docs/BILLING.md)
- [Invoice Presentation & Receipt Printing](docs/PRINTING.md)
- [Dashboard & Sales Reports](docs/REPORTS.md)
- [Restaurant Settings & Staff Management](docs/SETTINGS.md)
- [Phase 8 Release Readiness](docs/RELEASE_READINESS.md)
