# ThaliOS architecture

ThaliOS is a single-outlet modular monolith using the Next.js App Router. Repository directories remain at the root to preserve the existing scaffold.

| Directory | Responsibility |
| --- | --- |
| `app/(auth)`, `app/(workspace)` | App Router screens, protected layouts and placeholder modules |
| `app/api` | Explicit HTTP endpoints |
| `components/ui`, `components/shared`, `components/layouts` | shadcn primitives, shared presentation and workspace shell |
| `components/providers` | Per-app TanStack Query client and Sonner |
| `lib/auth`, `lib/env`, `lib/api` | Staff access, environment validation and HTTP contracts |
| `lib/supabase`, `drizzle`, `db/schema` | SSR clients, pooled server access and typed table mappings |
| `lib/menu`, `components/menu` | Menu validation, queries, audited mutations and Admin presentation |
| `supabase/migrations` | Authoritative, reviewable Postgres DDL and access policies |
| `tests`, `docs` | Verification and operating conventions |

## Request and authorization boundaries

Next.js Proxy renews Supabase Auth cookies and marks auth responses private. The server verifies the authenticated Supabase user, then derives access from the matching active database profile on each request. React request caching deduplicates the lookup within a render. User metadata may change independently and carries no application authority. The shared policy feeds page guards and navigation. Route handlers collect results through the same session service and serialize 401, 403, validation and unexpected errors consistently.

| Route | Admin | Cashier |
| --- | --- | --- |
| Dashboard, Menu, Sales & Reports, Settings | Yes | No |
| Point of Sale, Orders | Yes | Yes |
| `GET /api/auth/me` | Own active profile | Own active profile |
| Menu management APIs | Yes | No |
| Sellable menu catalog | Yes | Read-only |

Privileged Postgres access runs only on the server and may bypass RLS. Perform checks before business reads and writes. The only client table grant is authenticated read of the user’s own active profile. Profiles cannot be changed by clients. Restaurant settings and audit logs have RLS and no client grants. Keep logs free of raw request bodies, provider messages, credentials and tokens.

## Data and state conventions

Version-controlled SQL defines complete constraints, policies, grants and triggers. Drizzle maps the schema for server queries. Keep the typed mappings and SQL aligned when evolving columns. Auth user IDs are the profile IDs. Restaurant settings have a checked singleton key. Tax defaults are nullable and a rate is represented in basis points. Rounding increments are in paise. Audit entries support a nullable actor ID so system events and retained records can be modeled.

Use TanStack Query for remote state and local component state for interactions. Define keys by feature and resource, for example `["orders", "detail", id]`, and invalidate related keys after a successful mutation. Introduce Zustand only for a concrete shared client workflow such as the future POS cart.

Menu mutations invalidate menu list, detail and catalog queries. The menu service applies category, item and portion sellability to both the administrative availability filter and the catalog. See [menu management](MENU.md) for the database and API contracts.

## Request contracts

Success responses use `{ success: true, data }`. Errors use `{ success: false, error: { code, message } }`. Validate external input with Zod and use the reusable API helpers for errors and authentication. Never return stack traces or database/provider errors.

Future money values use integer paise or exact decimals. Final financial calculations belong on the server. Mutations must be transactional, settlement idempotent, historical price and tax snapshots retained, and finalized invoices protected from silent edits and deletion.
