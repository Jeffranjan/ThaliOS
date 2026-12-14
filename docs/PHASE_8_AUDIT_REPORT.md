
# ThaliOS Phase 8 audit

**Verdict: CONDITIONAL GO.** Complete the operational checks in [Release readiness](RELEASE_READINESS.md) before live use. This audit covers the single-outlet MVP. The implementation baseline was clean at `40d46d2` on December 14, 2026.

## Verification and scope

The baseline passed typecheck, ESLint, 88 unit tests, a production build, and 30 Playwright tests. The final Phase 8 checks passed TypeScript, ESLint, all 88 unit tests, and a production build and start. All 32 Playwright tests passed on the rebuilt production app with disposable PostgreSQL 17 and synthetic Auth. The run included regression tests for request policy, concurrent staff changes and concurrent payment settings, plus real PostgreSQL rollback and constraints. See [Release readiness](RELEASE_READINESS.md) for checks that need the deployment or real hardware.

Reviewed the App Router pages and handlers, staff Auth and server actions, pooled database client, Drizzle mappings and Supabase SQL, financial services, cart and TanStack Query state, print templates, reports, settings, tests, and environment boundaries. Financial coverage includes inclusive and exclusive GST, rounding, discount allocation, split and manual payments, cash change, failure rollback, concurrent settlement and edits, stale quotes, atomic numbering, exact idempotent replay and snapshot immutability. Quote and settlement use the same calculator and historical order inputs. Settlement and cancellation lock the same order. Invoice counter updates and their audit records commit with settlement.

Open orders are editable using the expected version. Completed and cancelled orders leave the held list. Completed records are read through immutable invoice snapshots. Reports aggregate invoice and payment streams separately and distinguish applied cash from tender and returned change. The cart uses local state and server responses reconcile persisted state. Reviewed nullable tax settings, explicit zero rates, payment flags, filtered totals, invoice identifiers, and paginated response shapes. Existing authenticated responses use private no-store caching. The app does not consume user-supplied outbound URLs or support uploads. Reviewed parameterized SQL and whitelisted report sorts. No workload benchmark at restaurant-scale volumes was performed.

Settings writes lock the settings row and settlement reads it under a shared lock. The settlement fingerprint includes billing policy and enabled payment methods. If the settings update wins, checkout rejects the stale quote before writing financial records. If settlement wins, the invoice captures the reviewed policy. A fresh quote still rejects allocations using a disabled method. The PostgreSQL-backed settings workflow exercises this race and settles a separate UPI-only payment through the API.

| Required concurrency scenario | Regression coverage |
| --- | --- |
| Concurrent edits | [Orders](../tests/e2e/orders.spec.ts) asserts a stale version cannot overwrite the newer order. |
| Concurrent settlement and retry | [Billing](../tests/e2e/billing.spec.ts) checks competing settlements, identical replay and changed-payload conflicts. |
| Edit or cancellation versus settlement | Billing checks both pairs of concurrent writes and requires one successful result. Separate cases check finalized orders and persisted payments. |
| Settings update and payment disablement versus settlement | [Settings](../tests/e2e/settings.spec.ts) races a Card disable against a reviewed Card payment, checks the winning state and rejects a disabled allocation against a fresh quote. |
| Concurrent invoice numbering | Billing checks uniqueness on concurrent finalizations and verifies counter rollback under injected failure. |
| Concurrent Admin demotion | Settings races reciprocal demotions and requires one successful mutation, one denial and one remaining active Admin. |

Changes are limited to shared JSON request handling, three bodyless menu handlers, staff mutation authorization, Next.js response headers, the affected Playwright files and these reports. No migration or package change was needed.

The first production test pass caught a regression in the origin check. In a standalone production start, the Route Handler URL used the internal listener hostname. The guard now compares against the host headers used by Next.js for Server Action origin checks. Deployment verification includes confirming that the trusted proxy overwrites forwarded headers and that legitimate writes work on the public HTTPS URL. [Next.js data security guide](https://nextjs.org/docs/app/guides/data-security#allowed-origins-advanced)

To verify in a dedicated test environment, use the [README test setup](../README.md) and `pnpm test:e2e` against the production-mode instance. Enable `E2E_MENU_WRITE`, `E2E_ORDER_WRITE`, `E2E_BILLING_WRITE` and `E2E_SETTINGS_WRITE` only for the disposable fixture. Use distinct test Admin, Cashier and disabled staff accounts, a seeded `E2E_COMPLETED_ORDER_ID`, and a loopback-only `E2E_BILLING_DATABASE_URL` for failure injection. The test run uses fresh state and exercises real PostgreSQL locks and rollback. The synthetic Auth provider limits evidence about Supabase's hosted provisioning and password lifecycle.

## Authorization matrix

All restricted rows below require verified Auth, a current session, and an active staff profile. Admin and Cashier share outlet-level order access by design. Account APIs use the authenticated actor's own profile.

| Surface | Methods and operations | Roles | Enforcement |
| --- | --- | --- | --- |
| `/login` and login action | View and sign in | Guest entry | Server-validated input and Supabase Auth, then active profile check |
| Sign-out action | End the current session | Current session | Server Supabase Auth action |
| `/pos`, `/orders`, `/orders/[id]`, `/invoices/[id]`, `/invoices/[id]/print`, `/account` | View protected workspaces | Admin, Cashier | Workspace and page checks |
| `/dashboard`, `/reports`, `/settings`, `/menu` | View administrative workspaces | Admin | Server page checks |
| `/api/auth/me`, `/api/account`, `/api/account/password` | GET own profile, PATCH own display name, POST password change | Admin, Cashier | Session guard and actor-scoped service. Password change verifies current password |
| `/api/menu/catalog` | GET sellable menu | Admin, Cashier | Staff guard and catalog predicates |
| `/api/menu/categories`, `/api/menu/items` | GET lists, POST create | Admin | Menu route guard |
| `/api/menu/categories/[id]`, `/api/menu/items/[id]` | GET detail, PATCH edit | Admin | Menu route guard and validated IDs |
| Category and item `[id]/archive`, `[id]/restore`, item `[id]/availability` | PATCH lifecycle and availability | Admin | Menu route guard and same-origin policy |
| `/api/orders` and `/api/orders/[id]` | GET list or details, POST create, PATCH open order | Admin, Cashier | Staff guard, expected version and historical line ownership checks |
| Order `[id]/cancel`, `[id]/billing/preview`, `[id]/settle` | POST cancel, quote, settle | Admin, Cashier | Staff guard, lifecycle, version and financial controls |
| Order `[id]/billing`, `[id]/payments`, `[id]/invoice`, `/api/invoices/[id]` | PATCH billing adjustments, GET finalized finance | Admin, Cashier | Staff guard and persisted-order scope |
| `/api/dashboard` and report `/api/reports/{sales,items,categories,payments,taxes,cancellations,export}` | GET reporting and CSV | Admin | Server Admin guard, shared date/row/filter limits |
| `/api/settings`, `/api/settings/audit` | GET configuration and audit | Admin | Server Admin guard |
| Settings `/{general,tax,billing,receipts,payments}` | PATCH versioned section | Admin | Server Admin guard and settings row lock |
| `/api/staff`, `/api/staff/[id]`, `/api/staff/[id]/status` | GET staff, POST provision, PATCH role/profile/status | Admin | Server Admin guard and transactional Admin re-check |

## Findings register

| ID | Severity | Evidence and impact | Correction or release action |
| --- | --- | --- | --- |
| P8-01 | P2 | [API route helpers](../lib/api/route.ts) decoded JSON before applying input bounds, allowing avoidable memory use before validation. | Fixed. The guard counts bytes from the stream and uses Content-Length for early rejection. The production regression returned 413 for an oversized JSON submission and accepted a valid submission. |
| P8-02 | P2 | Cookie-authenticated mutations used SameSite and JSON media-type checks. The route layer lacked an explicit origin check, and menu archive/restore also include bodyless PATCH handlers. The response configuration lacked frame protection. | Fixed. Production Playwright confirmed rejection of mismatched origins on JSON and bodyless writes, legitimate same-origin writes, and browser response headers. A comprehensive script CSP remains deferred. |
| P8-03 | P1 | [Staff service](../lib/staff/service.ts) authorized the actor before acquiring the Admin row locks. An Admin who lost access while a write was queued could retain authority for that request. | Fixed. Staff mutations recheck actor membership under lock. The concurrent demotion regression passed with one successful mutation, one 403 and one remaining active Admin. The production suite also passed last-Admin self-protection. |
| P8-04 | P2 | Hosted security advisor reports leaked-password protection disabled. No production password or provider configuration was changed during the audit. | Enable or record a release exception for this setting and validate staff provisioning and password change with the actual provider. [Supabase password security](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) |
| P8-05 | P2 | Full pnpm audit reports a development-only transitive esbuild advisory under Drizzle Kit. The affected feature is esbuild's development HTTP server. ThaliOS serves through Next.js Turbopack and uses Drizzle Kit for schema tooling. Production audit reported zero advisories. | Track a compatible Drizzle Kit update and rerun the audit when available. [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) |

Zero P0 findings, one P1 and four P2 findings. The hosted advisor additionally reported the provider-owned `public.rls_auto_enable()` execute ACL. Catalog inspection confirmed the function returns PostgreSQL `event_trigger` and is attached to an enabled DDL event trigger. PostgreSQL provides that entry point for event-trigger execution. Recheck the provider ACL after platform updates. RLS without policies is intentional on the ten server-only application tables. Performance advisories included missing FK-covering indexes and unused indexes on the current small data set. No index was changed based on advisory text alone.

## Hosted database integrity

Read-only Supabase queries verified all six versioned migrations, RLS on all eleven public application tables, and the only explicit browser table grant as authenticated SELECT on the caller's protected profile. The order, invoice, payment, invoice counter, staff profile, audit log, settings, category, item, portion and order-line tables were inspected. Compared SQL constraints with Drizzle mappings and replayed SQL on disposable PostgreSQL. Invoice items are the immutable invoice JSON snapshot.

| Read-only check | Expected | Actual |
| --- | ---: | ---: |
| Group order numbers, invoice numbers and original invoices per order for duplicates | 0 each | 0 each |
| Check completed lifecycle against invoice presence | 0 | 0 |
| Left join order lines and payments to parents and check line ranges and amount math | 0 invalid each | 0 each |
| Sum payment allocations per invoice and saved lines per order | 0 mismatches each | 0 each |
| Check invoice snapshot version, line-array shape and total | 0 invalid | 0 |
| Check staff references, blank names and active Admin count | 0 invalid, at least 1 active Admin | 0 invalid, 1 active Admin |

Constraint and row-lock coverage exists for finalization, invoice uniqueness, payment sums, cancellation, order versions and historical amounts. The hosted results are a point-in-time check. They carry no customer details and do not substitute for high-volume tests.

## Secrets, deployment, and limitations

Only `.env.example` is tracked. Runtime and migration DB URLs, optional Supabase Auth admin key, and the publishable client configuration are documented in [README](../README.md). Server-only modules hold DB and Admin Auth access. The focused Git history check matched a synthetic connection-string fixture and the example contains placeholders. This check was pattern-based. No credentials were printed, rotated or deployed. Baseline production and disposable production-start tests use the existing Next.js App Router with server-only runtime credentials. Hosted connectivity was verified through read-only MCP, not a Phase 9 deployment.

The database uses SSL for hosted connections, disabled prepared statements for transaction pooling and a small per-process connection pool. Actual deployment backup, restore, platform throttling and pooler capacity remain operational checks. See [Production backlog](TECHNICAL_DEBT_AND_REMEDIATION_BACKLOG.md).
