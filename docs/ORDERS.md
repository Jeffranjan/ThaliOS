# Point of Sale and order management

Active Admins and Cashiers share the restaurant's orders. Open `/pos` to search the sellable catalog by name or code, filter by category, and choose items and portions. The cart supports Dine-in, Takeaway and Delivery, optional customer details, and order and line notes.

**Save order** saves an open order and keeps it in the workspace. **Hold order** saves it and clears the workspace after success. **Held orders** lists open orders and fetches their current details before resuming. The Orders page supports search, status, type and business-date filters, pagination and historical detail. Cancelling an open order requires a reason and preserves its latest saved lines. Cancel only after saving any edits you want to retain. Completed and cancelled orders are read-only.

## Database and pricing

`20261214140000_pos_orders.sql` adds:

- `orders` with UUID identity, lifecycle metadata, optional customer fields, an integer merchandise subtotal, a version, actor references and an actor-scoped creation key. A PostgreSQL sequence generates order numbers with at least six digits. Sequence gaps are allowed.
- `order_items` with category, menu item and variant references, historical display names and codes, dietary type, quantity, unit price and line subtotal in paise, effective tax settings and notes. Restricting foreign keys protect historical references. Menu archiving continues to use the Phase 2 lifecycle.
- Unique order number and creation-key constraints, cancellation and completion checks, amount and version checks, and line quantity, subtotal, tax rate and variant checks. List indexes cover creation time, status, type and creator. The line index covers order lookup and line order.
- RLS on both tables and revocation of table and sequence privileges from browser roles. The server verifies an active staff profile through the existing session service.

The server reads new selections through the Phase 2 sellable catalog query, which returns menu, variant and effective tax values from one PostgreSQL statement snapshot. Price observations supplied by the client are compared with the server values. Server values are the source for all stored monetary data. Unavailable items or portions are rejected for additions. An order can contain up to 200 lines with 1–999 units per line, and its merchandise subtotal fits a PostgreSQL integer.

Saved quantities keep their original snapshots. A later addition is resolved at the current price and effective tax. The POS presents added units separately from saved quantities. The API can also accept an increase against a saved line and consolidate it when the complete snapshots and notes match. Existing unavailable or archived items remain readable and may be reduced in an open order. Unset tax values remain nullable, and explicit zero and false are preserved.

The merchandise subtotal is the sum of quantity multiplied by selling price, including tax where the snapshot specifies inclusive pricing. Phase 4 will derive finalized billing from persisted snapshots, including any resolution it requires for unset tax settings.

## API

All responses use the shared ThaliOS JSON envelope. Error responses may contain structured `error.details`.

| Method | Path                      | Behavior                                                                                                                                                                                                               |
| ------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/orders`             | List by optional `search`, `status`, `orderType`, `startDate`, `endDate`, `page` and `pageSize`. Date filters are inclusive restaurant-local dates in `YYYY-MM-DD`. Results sort by creation time and UUID descending. |
| POST   | `/api/orders`             | Create an open order with a UUID `createKey`. Returns 201 with historical lines, actors, timestamps and version.                                                                                                       |
| GET    | `/api/orders/[id]`        | Retrieve the historical order and lines.                                                                                                                                                                               |
| PATCH  | `/api/orders/[id]`        | Replace the working contents of an open order using its expected `version`.                                                                                                                                            |
| POST   | `/api/orders/[id]/cancel` | Cancel an open order with `version` and a non-empty `reason`.                                                                                                                                                          |

Create and edit requests send `orderType`, optional `customerName`, `customerPhone` and `notes`, and an `items` array. New lines send `menuItemId`, nullable `variantId`, `quantity`, optional `notes` and `observed` (the displayed `unitPricePaise`, `taxRateBps` and `taxInclusive`). Retained lines send `orderItemId`, `quantity` and optional `notes`. When increasing a saved line directly through the API, supply the current observation for the additional quantity. Omitted lines are removed on a successful edit. Clients cannot submit authoritative totals, staff IDs or lifecycle status.

A stale observation returns `409 PRICE_CHANGED`, with the affected request indexes and their current snapshots. The POS shows the previous and current amounts and requires explicit acceptance followed by a new save. Unavailable selections identify the request index when possible. Stale order versions return `409 VERSION_CONFLICT`. A closed order returns `409 ORDER_CLOSED`.

Create retries use the same normalized request and creation key. An actor-scoped database lock and unique constraint allow concurrent matching requests to replay the original successful result. A different request with that key returns `409 IDEMPOTENCY_CONFLICT`. The original response is retained with the order for exact replay. Keep the same request after an ambiguous save. The POS offers a retry of that request.

Order edits and cancellations acquire the same row lock before checking status and expected version. Changes to the order, lines and critical audit events commit together. `ORDER_CREATED`, `ORDER_UPDATED` and `ORDER_CANCELLED` record the actor, order identity and relevant changes. Updates record changed customer field names without copying customer details into audit metadata.

## Workspace and boundaries

TanStack Query manages the catalog, listings and order detail cache. Zustand holds the current in-memory cart. Saving replaces it with server-confirmed data. Leaving POS via workspace navigation or discarding unsaved edits triggers a non-blocking Sonner confirmation toast (`Discard & leave`, `Discard & reload`, etc.), while closing or refreshing the browser tab uses `beforeunload` where supported. Browser-persisted drafts and shortcuts are deferred. If a tab closes after an ambiguous save, check Orders for the saved order before starting it again.

Phase 4 owns settlement, tax calculation, discounts, charges, rounding, payments, completion and invoices. Phase 3 has no completion action.

## Migration and verification

Follow the [reviewed migration workflow](../README.md#database-migrations) with `supabase db push --dry-run` and verify the version in `supabase migration list`. After the authorized push, verify that an Admin and a Cashier can save, hold, resume and cancel a test order with the hosted menu. Verify the cancelled order remains visible in history. Use a disposable database for `E2E_ORDER_WRITE=1` and `E2E_MENU_WRITE=1`.
