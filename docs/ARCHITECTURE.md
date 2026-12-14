# ThaliOS architecture

ThaliOS is a single-outlet modular monolith using the Next.js App Router. Repository directories remain at the root to preserve the existing scaffold.

| Directory                                                  | Responsibility                                                                |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `app/(auth)`, `app/(workspace)`                            | App Router screens and protected workspace routes                             |
| `app/api`                                                  | Explicit HTTP endpoints                                                       |
| `components/ui`, `components/shared`, `components/layouts` | shadcn primitives, shared presentation, theme toggle, and workspace shell     |
| `components/providers`                                     | `next-themes` provider, Motion `MotionConfig`, TanStack Query, and Sonner     |
| `lib/auth`, `lib/env`, `lib/api`, `lib/motion.ts`          | Staff access, environment validation, HTTP contracts, and motion tokens       |
| `lib/supabase`, `drizzle`, `db/schema`                     | SSR clients, pooled server access and typed table mappings                    |
| `lib/menu`, `components/menu`                              | Menu validation, queries, audited mutations and Admin presentation            |
| `lib/orders`, `components/orders`                          | POS cart, order history, transactional order services and snapshot contracts  |
| `lib/billing`, `components/billing`                        | Deterministic billing engine, preview, settlement, payments, invoices & print |
| `lib/reports`, `components/reports`                        | Admin dashboard, sales/item/category/payment/tax/cancellation reports & CSV   |
| `lib/settings`, `lib/staff`, `components/settings`         | Restaurant configuration, staff provisioning/access, audit viewer & account   |
| `supabase/migrations`                                      | Authoritative, reviewable Postgres DDL and access policies                    |
| `tests`, `docs`                                            | Verification and operating conventions                                        |

## Request and authorization boundaries

Next.js Proxy renews Supabase Auth cookies and marks auth responses private. The server verifies the authenticated Supabase user, then derives access from the matching active database profile on each request. React request caching deduplicates the lookup within a render. User metadata may change independently and carries no application authority. The shared policy feeds page guards and navigation. Route handlers collect results through the same session service and serialize 401, 403, validation and unexpected errors consistently.

| Route                                      | Admin                                              | Cashier            |
| ------------------------------------------ | -------------------------------------------------- | ------------------ |
| Dashboard, Menu, Sales & Reports, Settings | Yes                                                | No                 |
| Account (`/account`)                       | Yes                                                | Yes                |
| Point of Sale, Orders                      | Yes                                                | Yes                |
| Invoices (`/invoices/[id]`, `.../print`)   | Yes                                                | Yes                |
| `GET /api/auth/me`                         | Own active profile                                 | Own active profile |
| Menu management APIs                       | Yes                                                | No                 |
| Sellable menu catalog                      | Yes                                                | Read-only          |
| Order APIs                                 | List, create, edit open orders, cancel open orders | Same               |
| Billing & invoice APIs                     | Preview, adjust, settle open orders, view invoices | Same               |
| Dashboard & reports APIs                   | Aggregated sales, items, payments, taxes & CSV     | No                 |
| Settings & staff APIs                      | Restaurant profile, tax, billing, receipts, staff  | No                 |
| Account APIs (`/api/account`, `/password`) | View/edit own name, change own password            | Same               |

Privileged Postgres access runs only on the server and may bypass RLS. Perform checks before business reads and writes. The only client table grant is authenticated read of the user’s own active profile. Profiles cannot be changed by clients. Restaurant settings and audit logs have RLS and no client grants. Keep logs free of raw request bodies, provider messages, credentials and tokens.

## Data and state conventions

Version-controlled SQL defines complete constraints, policies, grants and triggers. Drizzle maps the schema for server queries. Keep the typed mappings and SQL aligned when evolving columns. Auth user IDs are the profile IDs. Restaurant settings have a checked singleton key. Tax defaults are nullable and a rate is represented in basis points. Rounding increments are in paise. Audit entries support a nullable actor ID so system events and retained records can be modeled.

Use TanStack Query for remote state and local component state for interactions. Define keys by feature and resource, for example `["orders", "detail", id]`, and invalidate related keys after a successful mutation. The POS uses Zustand for the working cart and metadata, and replaces them with authoritative data after saving.

Menu mutations invalidate menu list, detail and catalog queries. The menu service applies category, item and portion sellability to both the administrative availability filter and the catalog. See [menu management](MENU.md) for the database and API contracts.

Order mutations use transactions and preserve historical menu snapshots. An actor-scoped creation key prevents duplicate saves. Editing and cancellation agree on the same version check and row lock. See [point of sale and orders](ORDERS.md) for the schema, lifecycle and contracts.

Billing previews and transactional settlements share one deterministic billing engine using integer paise and basis points. Settlement locks the open order, verifies the reviewed bill fingerprint, allocates a financial-year invoice number, persists an immutable invoice snapshot and payment rows, transitions the order to `COMPLETED` and enforces idempotency with an actor-scoped settlement key. See [billing, payments and invoice generation](BILLING.md) for calculation rules, triggers and API contracts, and [invoice presentation and receipt printing](PRINTING.md) for the 58mm, 80mm and A4 browser print workflow.

Dashboard KPIs and Sales & Reports aggregate directly in PostgreSQL from immutable `invoices`, `payments`, and `orders` snapshots using restaurant-local business-date boundaries without separate analytics tables or join multiplication. See [dashboard and sales reports](REPORTS.md) for metric definitions, SQL strategies, and CSV export rules.

Restaurant settings (`restaurant_settings` singleton `id = 1`) use optimistic `version` checks, section-specific audited mutations, and live consumption across menu defaults, checkout payment methods, invoice numbering, and receipt preferences without altering issued invoices. Staff provisioning uses server-only `SUPABASE_SECRET_KEY` when creating Auth accounts, while role/status enforcement and transactional lockout protection run against `public.profiles`. See [restaurant settings and staff management](SETTINGS.md).

## Request contracts

Success responses use `{ success: true, data }`. Errors use `{ success: false, error: { code, message } }` with optional structured `details`. Validate external input with Zod and use the reusable API helpers for errors and authentication. Never return stack traces or database/provider errors.

Future money values use integer paise or exact decimals. Final financial calculations belong on the server. Mutations must be transactional, settlement idempotent, historical price and tax snapshots retained, and finalized invoices protected from silent edits and deletion.

## Theme, motion and interaction architecture

- **Theme system**: `next-themes` (`attribute="class"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`) drives Light and Warm Charcoal Dark (`#171615` / `#1c1a18` / `#23211f` / `#292623`) CSS custom properties in `app/globals.css`. `ThemeToggle` sits in the workspace header and on `/login` without altering Zustand cart state, TanStack Query caches, or navigation guards. Printable invoices (`ThermalReceipt`, `A4Invoice`) and `@media print` rules force paper-white `#ffffff` backgrounds and `#000000` text regardless of active UI theme.
- **Motion and notifications**: Shared durations and controlled springs live in `lib/motion.ts`, used in POS and Reports under `<MotionConfig reducedMotion="user">` alongside CSS `@media (prefers-reduced-motion: reduce)` and `@media print` transition overrides. POS interactions prioritize immediate local feedback (card tap compression, `justAddedId` highlight, `layoutId` active pills, and `AnimatePresence` cart line transitions) without delaying state updates, while Sonner toasts (`components/ui/sonner.tsx`) surface consequential saves, settlements, errors, and non-blocking unsaved-change confirmation actions (`Discard & leave`, `Discard & switch`, `Discard & reload`).
