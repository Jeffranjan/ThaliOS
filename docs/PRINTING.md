# Invoice presentation and receipt printing

Phase 5 adds invoice presentation, format selection, browser-native printing, Save as PDF, settlement print links, and historical invoice reprinting without modifying the Phase 4 billing engine or immutable financial records.

## Presentation architecture

- **Contracts and helpers** ([lib/billing/print.ts](../../lib/billing/print.ts)): Defines the supported print formats (`58mm`, `80mm`, `a4`), query parameter validation (`resolvePrintFormat`), `TAX INVOICE` vs. `RECEIPT` title resolution (`invoiceDocumentTitle`), INR currency glyph options (`₹` symbol or `INR` code), and historical timezone date formatting (`formatReceiptDateTime`).
- **Thermal receipt template** ([components/billing/templates/thermal-receipt.tsx](../../components/billing/templates/thermal-receipt.tsx)): Single reusable monochrome component rendering both `58mm` (54mm printable width, stacked compact rows) and `80mm` (72mm printable width, aligned quantity/amount columns) layouts.
- **A4 invoice template** ([components/billing/templates/a4-invoice.tsx](../../components/billing/templates/a4-invoice.tsx)): Multi-page-safe A4 invoice layout with repeating table headers, row break protection, line-item tax breakdown, GST rate summary, payment breakdown, and totals.
- **Invoice detail view** ([components/billing/invoice.tsx](../../components/billing/invoice.tsx)): Served at `/invoices/[id]`, displaying the immutable invoice snapshot, format selector, **Print receipt**, **Save as PDF**, and **View order** actions.
- **Print preview & print route** ([components/billing/invoice-print.tsx](../../components/billing/invoice-print.tsx)): Served at `/invoices/[id]/print?format=80mm`, validating the `format` query parameter, providing live format and `₹` / `INR` glyph toggles, and rendering the exact template used for printing.

## Authoritative data and receipt preferences

- All financial, item, customer, tax, and restaurant registration fields come strictly from the persisted Phase 4 `InvoiceDetail` (`invoices.snapshot` and `payments`). Changing menu prices, item names, or restaurant tax settings never alters issued invoices.
- Non-financial presentation preferences (`receipt_paper_mm`, `receipt_header`, `receipt_footer`) are read from `public.restaurant_settings` (`id = 1`) via `getReceiptPreferences()` in `lib/billing/service.ts` (defaulting to `80mm` when unset).
- `TAX INVOICE` is shown only when the persisted invoice snapshot has a registered tax mode (`INTRA_STATE` or `INTER_STATE`) and non-null `gstin`; `UNREGISTERED` snapshots render `RECEIPT`. Statutory GST compliance and HSN/SAC requirements must be verified before live commercial use.
- Operational kitchen/order notes and raw UPI/card transaction references are excluded from customer thermal receipts.

## Print, Save as PDF, settlement, and reprinting

- **Native browser print**: Clicking **Print** calls `window.print()` only after the invoice query succeeds, the format is valid, and `document.fonts.ready` resolves. Scoped `@media print` styles in `app/globals.css`, `components/layouts/app-shell.tsx`, and `InvoicePrintView` hide the sidebar, workspace header, toasts, and toolbar controls, disable animations/transitions, force `color-scheme: light` with white `#ffffff` backgrounds and black `#000000` text regardless of Light/Dark UI theme, and apply format-specific `@page` rules.
- **Save as PDF**: Clicking **Save as PDF** selects the `a4` layout (unless thermal PDF is explicitly printed) and opens the native browser print dialog with instructions to select **Save as PDF** as the destination and disable browser headers/footers. No external PDF library is used.
- **Settlement integration**: After `POST /api/orders/[id]/settle` confirms success, `CheckoutSheet` displays **Print receipt** linking to `/invoices/[id]/print?format=<default>&autoprint=1`. Auto-print triggers at most once per settlement redirect and clears `autoprint` from the URL so reloads do not re-trigger printing.
- **Historical reprinting & search**: `/orders` searches by `invoice_number` alongside order number, customer name, and phone via a single joined query (`listOrders`), displays invoice numbers on completed rows, and links directly to `/invoices/[id]` and `/invoices/[id]/print`. Printing and reprinting are read-only operations and never mutate financial records or create financial audit entries.

## Authorization

`/invoices/[id]` and `/invoices/[id]/print` enforce `requirePageAccess("/orders")` so only active `ADMIN` and `CASHIER` profiles can view or print invoices. Unauthenticated requests redirect to `/login`; disabled profiles are denied. No public or token-based invoice URLs exist.

## Browser printing limitations and hardware setup

- Browsers do not report physical print completion, paper-out errors, or dialog cancellation; ThaliOS never marks an invoice as physically printed or shows synthetic print-success toasts.
- Actual thermal printable margins and `₹` glyph rendering depend on the OS driver and printer font support. Use the **INR Code** toggle on `/invoices/[id]/print` if a printer does not render `₹`.
- Direct USB/Bluetooth/serial ESC/POS printing, silent printing, and cash drawer triggers are out of scope for the MVP.
- **Physical printer verification status**: Browser print rendering and unit/E2E layout checks are implemented; physical 58mm/80mm thermal printer hardware validation remains outstanding when hardware is connected.

### Thermal printer setup steps

1. Install the operating system printer driver for your 58mm or 80mm thermal printer.
2. Connect and power on the printer (USB, LAN, or OS-paired Bluetooth).
3. Open **Print receipt** in ThaliOS and select the matching **58mm Thermal** or **80mm Thermal** format.
4. Click **Print** and choose the thermal printer in the browser print dialog.
5. Select the matching paper size (`58mm` or `80mm`) in the browser or printer driver. The receipt template sets the content width and lets the driver choose the paper length.
6. Keep print scaling at `100%` (or **Actual size** / **Default**) and margins set to **Minimum** or **None** if clipping occurs.
7. Disable **Headers and footers** in the browser print dialog.
8. Print a test receipt, confirm `₹` (or switch to **INR Code**), and verify text wrapping and margins before live billing.
