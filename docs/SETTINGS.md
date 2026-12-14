# Restaurant settings, staff management, and personal account

Administrators manage restaurant configuration, tax treatment, invoice numbering, receipt defaults, enabled payment methods, and staff accounts at `/settings`. Both Admins and Cashiers manage their own display name and password at `/account`.

## Restaurant settings architecture

`public.restaurant_settings` holds one checked singleton row (`id = 1`, optimistic `version` integer). Settings are never initialized with fake defaults on startup or `GET /api/settings`; when `configured` is `false`, saving **General** creates row `id = 1` safely, after which section-specific updates edit only their own fields inside a Postgres transaction with `audit_logs`.

- **General**: Display name, legal business name, address (required for GST-registered modes), phone, and email. `currency` (`INR`) and `timezone` (`Asia/Kolkata`) are read-only so historical integer-paise amounts and midnight reporting boundaries remain consistent.
- **Tax & GST**: `billing_tax_mode` (`UNREGISTERED`, `INTRA_STATE`, `INTER_STATE`), 15-character uppercase `gstin` validation (must be `null` when unregistered; required when registered), default menu tax rate in basis points (`0..10000` or `null`), default tax-inclusive flag, and optional packaging/delivery charge tax treatments. Explicit menu item overrides (including `0%`) and persisted `order_items` / `invoices` snapshots are never overwritten. Tax settings provide application-level calculation configuration and are not a statutory GST compliance or verification service.
- **Invoice prefix & billing rounding**: 1–4 alphanumeric uppercase `invoice_prefix` and `rounding_mode` (`none`, `nearest`, `up`, `down`) with `rounding_increment_paise`. Prefix changes apply only to future invoices without resetting `invoice_counters` or regenerating issued numbers. The preview displays the illustrative next number without incrementing the counter.
- **Receipts & printing**: `receipt_default_format` (`58mm`, `80mm`, `a4`, synced with `receipt_paper_mm`), plain-text `receipt_header`, `receipt_footer`, and a live non-financial sample preview reusing the Phase 5 templates.
- **Payment methods**: `cash_enabled`, `upi_enabled`, and `card_enabled` flags (database check enforces at least one enabled). Enabled methods are included in `BillPreview` (`enabledMethods`) and its SHA-256 `fingerprint`; disabling a method invalidates open previews and causes `POST /api/orders/[id]/settle` to reject disabled methods (`409 PAYMENT_METHOD_DISABLED`) while keeping historical payment records and reports intact.

## Staff management and account security

- **Listing & editing**: `GET /api/staff` joins `public.profiles` with `auth.users` server-side (never exposing password hashes or tokens). `PATCH /api/staff/[id]` updates `full_name` and `role` (`ADMIN` or `CASHIER`).
- **Staff provisioning (`POST /api/staff`)**: Uses the server-only Supabase Admin client (`SUPABASE_SECRET_KEY`, optional in `.env.example`, never prefixed with `NEXT_PUBLIC_`). When missing, provisioning returns `503 ADMIN_PROVISIONING_UNCONFIGURED`. Checks duplicate emails first (`409 DUPLICATE_EMAIL`), creates the Auth user via `auth.admin.createUser`, inserts `public.profiles` + `STAFF_CREATED` audit log, and compensates with `deleteUser` only if profile persistence fails for a newly created Auth ID. Temporary passwords are never logged or stored in application tables.
- **Activation & deactivation (`PATCH /api/staff/[id]/status`)**: Updates the profile and clears existing Supabase Auth sessions in the same transaction. Supabase removes their refresh tokens through a cascading foreign key. Protected ThaliOS pages and APIs check both the active profile and the session ID from the verified token, so an old session also stays invalid after reactivation. Historical orders, invoices, and audit references are preserved.
- **Administrative lockout prevention**: Transactions lock all active `ADMIN` rows `FOR UPDATE` before modifying role or status, blocking self-role-changes (`409 SELF_MODIFICATION_BLOCKED`), self-deactivation, and any demotion or deactivation that would leave `0` active Admins (`409 LAST_ADMIN_LOCKOUT`). Recovery if all Admins are ever lost externally requires inserting/activating an Admin profile via the trusted Supabase SQL Editor as documented in [README.md](../README.md#provision-the-first-admin).
- **Personal account (`/account`)**: `GET`/`PATCH /api/account` lets any active staff member view/update their own `full_name`; `POST /api/account/password` verifies `currentPassword` via `supabase.auth.signInWithPassword` before calling `supabase.auth.updateUser` and logging `ACCOUNT_PASSWORD_CHANGED`.

## APIs and authorization

| Endpoint                                                        | Access         | Purpose                                                                               |
| --------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------- |
| `GET /api/settings`                                             | Admin          | Retrieve restaurant settings state, operational lock status, and next invoice preview |
| `PATCH /api/settings/general\|tax\|billing\|receipts\|payments` | Admin          | Optimistically versioned, audited section updates                                     |
| `GET /api/settings/audit`                                       | Admin          | Paginated, read-only audit log viewer                                                 |
| `GET / POST /api/staff`                                         | Admin          | List staff accounts; provision a new staff user                                       |
| `PATCH /api/staff/[id]` & `/status`                             | Admin          | Edit staff name/role; activate or deactivate with lockout protection                  |
| `GET / PATCH /api/account` & `POST /api/account/password`       | Admin, Cashier | View/update own display name; change own password                                     |

## Migration

`supabase/migrations/20261214200000_restaurant_settings_payments.sql` adds `receipt_default_format`, `cash_enabled`, `upi_enabled`, `card_enabled`, and `version` to `public.restaurant_settings` with check constraints. Preview and apply via the [Supabase CLI workflow](../README.md#database-migrations).
