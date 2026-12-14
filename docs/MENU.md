# Menu and category management

Use the Admin-only `/menu` workspace for categories, items and portions. The [POS workspace](ORDERS.md) uses the read-only catalog to display available items and resolve new order snapshots.

## Database

| Table                | Relationship and integrity                                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `categories`         | UUID records with trim and non-negative order checks, case-insensitive unique active names, and nullable archival timestamps                                            |
| `menu_items`         | An item belongs to one category through a restricted foreign key. Codes are globally unique and normalized to uppercase. Dietary and pricing values are database enums. |
| `menu_item_variants` | A portion belongs to one item through a restricted foreign key. Active portion names are unique per item, case-insensitively.                                           |

The additive migration `20261214120000_menu_management.sql` supplies constraints, display and availability indexes, trigram search indexes, timestamp triggers, RLS and explicit client grant revocation. The service checks staff roles before querying via the privileged backend connection. The migration uses the `pg_trgm` extension in `extensions`.

Item creation and edits save the parent, portions and audit entries in a transaction. Full edits require the record’s `updatedAt` as the `revision` field to detect a stale form. Reusing a portion ID keeps that record; omission archives it and makes it available to restore from the item form. Changing the pricing type requires confirmation and switching to fixed pricing archives existing portions. The service uses a database unique index with UUID-derived automatic item codes, and archive confirmation covers categories with active items.

## Money, tax and sellability

- Store rupee prices as integer paise from 0 through 2,147,483,647. Form inputs convert decimal digits directly, then format display amounts in INR. Fixed-price items have a base price and no active portions. Variant-based items have no base price and at least one active portion. Each portion price is the full selling price.
- Tax rates are nullable integer basis points from 0 through 10,000. Null rate or inclusivity independently inherits the corresponding value in `restaurant_settings`. A null effective rate or inclusivity indicates a default has yet to be configured. Explicit zero and false are preserved.
- Sellability requires an active category and item, item availability, and valid pricing. Variant items also need at least one active available portion. The same SQL predicate drives the catalog and the administrative availability filter.
- Once billing is configured, the catalog also checks whether the effective tax settings can be billed. Unregistered outlets can sell only zero-rated items or items with no configured rate. GST-registered outlets need an explicit effective rate, including zero where applicable. The Admin menu flags incompatible items for review. Saved order tax snapshots remain intact.
- Archiving a category leaves item and portion records alone. On restoration, individually archived items stay archived. Restoring an item under an archived category requires restoring its category first.
- Important changes are written to `audit_logs` with actor, entity ID and changes. Price changes include the old and new fixed or portion prices. Audit records roll back with failed business changes.

## HTTP API

Responses follow the shared `{ success, data }` or `{ success, error: { code, message } }` envelope. Guest calls return 401. Disabled users and unauthorized Cashiers receive 403.

| Endpoint                                        | Methods                                                                                   | Role           |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------- |
| `/api/menu/categories`                          | GET list, POST create                                                                     | Admin          |
| `/api/menu/categories/[id]`                     | GET details, PATCH edit                                                                   | Admin          |
| `/api/menu/categories/[id]/archive`, `/restore` | PATCH status; use `{ "confirmActiveItems": true }` for a category containing active items | Admin          |
| `/api/menu/items`                               | GET list, POST create                                                                     | Admin          |
| `/api/menu/items/[id]`                          | GET details, PATCH edit                                                                   | Admin          |
| `/api/menu/items/[id]/availability`             | PATCH `{ "isAvailable": true }`                                                           | Admin          |
| `/api/menu/items/[id]/archive`, `/restore`      | PATCH status                                                                              | Admin          |
| `/api/menu/catalog`                             | GET sellable categories, items and available portions                                     | Admin, Cashier |

Lists return `{ rows, page, pageSize, total }`. Use `search`, `archived=active|archived|all`, `page`, `pageSize` (maximum 100), `sortBy` and `sortOrder=asc|desc`. Item lists also support `categoryId`, `dietaryType` and `availability=all|available|unavailable`. Category sorts are `display` and `name`; items additionally support `code` and `updated`. The displayed price range includes active portions, even temporarily unavailable ones. The catalog includes only sellable data.

Catalog response data contains `categories[]` with stable IDs, names, descriptions and ordered `items[]`. Items have stable IDs, names, codes, descriptions, dietary types, pricing types, effective `tax: { rateBps, inclusive }` and either a fixed `pricePaise` or available `variants[]` with stable IDs, names and full prices. Categories with no sellable items are omitted. Saved orders retain the selected IDs and historical snapshots.

On create, omit the item code or send an empty string to generate it. An empty code during edit keeps the current code. Send the complete desired list of active variants with each item edit. Use `confirmPricingChange: true` after confirming a change between fixed and variant pricing.

## Migrate, seed and test

Follow the [Supabase CLI migration commands](../README.md#database-migrations). Review the dry run before applying the `menu_management` migration to any hosted database.

If you have a local copy of `scripts/seed-menu.mjs`, you can use it to load 6 categories and 24 representative items into a disposable local database with the foundation and menu migrations applied. Git ignores `scripts/`, so fresh checkouts require a separate copy of the script. It refuses non-loopback URLs and existing menu rows outside the seed. Running it again preserves existing rows.

```powershell
$env:MENU_SEED_DATABASE_URL = '<local PostgreSQL connection URI>'
node scripts/seed-menu.mjs
```

Run `pnpm test` for unit tests. For end-to-end tests, use a disposable migrated test database and the staff test account variables described in the README. Set `E2E_MENU_WRITE=1` to enable tests that create and archive test menu records. Keep it unset for production smoke runs. Catalog and authorization checks do not require enabling writes.
