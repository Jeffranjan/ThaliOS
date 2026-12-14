# ThaliOS

Every order. Every bill. Simplified.

ThaliOS is a single-outlet restaurant POS under development. The protected staff workspace includes menu and category management, the point of sale and order history. Sales and settings are planned for later phases.

## Setup

Use Node.js 24 and pnpm 12.21.0.

```powershell
pnpm install --frozen-lockfile
Copy-Item .env.example .env.local
pnpm dev
```

Set the values in `.env.local` using the Supabase **Connect** panel. Next.js also loads an existing Git-ignored `.env` if the database URL was set there. Restart the app after an environment change.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase HTTPS project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key, beginning with `sb_publishable_` |
| `DATABASE_URL` | Server-only PostgreSQL transaction pooler URI, normally port 6543 |
| `MIGRATION_DATABASE_URL` | Separate server-only session pooler or direct URI for the migration operator |
| `SUPABASE_SECRET_KEY` | Optional server-only secret key (`sb_secret_...` or `service_role`) required only for Admin staff provisioning in `/settings` |

URL-encode special characters in database passwords. Keep actual values in ignored env files or your deployment?s secret store. Use TLS for hosted PostgreSQL. `SUPABASE_SECRET_KEY` is needed only on the server for creating new staff accounts from Settings.

## Database migrations

The Supabase project?s GitHub integration was inspected on December 13, 2026. Its **Deploy to production** switch was off and the working directory was the repository root. The **Supabase CLI is the sole hosted migration runner** for this setup. Keep automatic GitHub database deployment off while this workflow is in use. The repo contains no database deployment automation.

Use Supabase CLI v3 from the repository root. Load the migration URI into your shell without printing it. The migration URI must target the intended database and use direct or session-mode connectivity. Review the SQL and preview the operation first.

```powershell
supabase db push --dry-run "--remote=$env:MIGRATION_DATABASE_URL"
supabase db push "--remote=$env:MIGRATION_DATABASE_URL"
supabase migration list "--remote=$env:MIGRATION_DATABASE_URL"
```

The first migration creates `profiles`, `restaurant_settings` and `audit_logs`. The menu migration adds categories, items and portion variants. The POS migration adds orders, historical lines and the order number sequence. The billing migration adds restaurant billing tax settings, order billing adjustments, `invoice_counters`, immutable `invoices` and `payments`. The reporting migration adds non-destructive reporting indexes. The settings migration adds `receipt_default_format`, enabled payment flags, and `version` to `restaurant_settings`. SQL in `supabase/migrations` is authoritative. Drizzle Kit provides schema tooling. Review subsequent DDL before allowing a database migration.

## Provision the first Admin

1. After the migration is applied, use **Authentication ? Sign In / Providers** in the Supabase dashboard to allow email/password sign-in and turn off **Allow new users to sign up**. Leave anonymous sign-ins disabled. This closes the hosted self-service endpoint as well as keeping registration out of the app.
2. As the project owner, use **Authentication ? Users ? Add user** to provision a confirmed staff user with a strong password delivered privately. Copy that user?s UUID from the dashboard and verify the email before assigning a role.
3. In the trusted Supabase SQL Editor, replace the sample UUID and name below with the confirmed user?s values and run the statement once. Choose `CASHIER` for cashier accounts.

```sql
insert into public.profiles (id, full_name, role)
values ('00000000-0000-0000-0000-000000000000', 'Staff name', 'ADMIN');
```

When disabling a staff account, set `is_active = false` through a trusted administrative channel. Existing sessions are denied access on the next protected request. Sign in at `/login` as each provisioned role. Admins land on `/dashboard`; cashiers land on `/pos`.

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

Playwright covers guest redirects, API denial, form validation and incorrect credentials. Point the suite at a dedicated test environment before using real staff fixtures. Set `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`, `E2E_CASHIER_EMAIL`/`E2E_CASHIER_PASSWORD`, and `E2E_DISABLED_EMAIL`/`E2E_DISABLED_PASSWORD` in the test shell to enable the role, persistence, logout, tablet navigation and disabled-account checks. Supply `PLAYWRIGHT_BASE_URL` when testing an already started instance. Do not use production staff credentials.

Set `E2E_ORDER_WRITE=1`, `E2E_MENU_WRITE=1` and `E2E_BILLING_WRITE=1` only with a disposable test database to exercise write workflows. See [billing, payments and invoices](docs/BILLING.md), [point of sale and orders](docs/ORDERS.md) and [menu management](docs/MENU.md) for the API contracts, operational controls and test coverage. See [architecture](docs/ARCHITECTURE.md) and the [development plan](docs/DEVELOPMENT_PLAN.md) for phase boundaries.
