# ThaliOS development plan

## Phase 1 foundation

- Establish Supabase staff sign-in and authorization, validated environment, versioned SQL, application shell, design tokens and verification.
- Provide explicit placeholders for Dashboard, POS, Orders, Menu, Sales & Reports and Settings.
- Before beginning Phase 2, review and apply the initial SQL migration through the approved runner, configure hosted Auth for invite/admin provisioning, provision the first staff profile, and complete the hosted sign-in acceptance checks in the README.

## Phase 2 menu and categories

- Manage categories, fixed-price items and portion variants through the Admin workspace. Support tax overrides, availability, archiving and restoration.
- Keep a typed read-only catalog for Admins and Cashiers. Verify its eligibility rules before using it in POS.
- Review and apply the [menu migration](MENU.md#migrate-seed-and-test) and smoke-test the hosted Admin menu and Cashier catalog before starting Phase 3.

## Later phases

Add POS and orders, billing and manual payment recording, finalized invoices and printing, sales reporting, and restaurant settings. Keep the financial rules in the architecture document throughout those phases.

Deferred scope includes tables and floor plans, kitchen displays, inventory and recipes, multi-tenancy and multiple outlets, offline sync, payment gateways, delivery integrations, CRM, loyalty and realtime infrastructure.
