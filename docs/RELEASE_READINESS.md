
# Phase 8 release readiness

**CONDITIONAL GO.** This is a hardening verdict for the existing single-outlet MVP. Use the operational conditions below as release gates. Evidence and the authorization matrix are in the [audit report](PHASE_8_AUDIT_REPORT.md).

| Area | Status | Evidence or action |
| --- | --- | --- |
| Type checking, lint, unit tests and production build | PASS | Typecheck and ESLint passed. All 88 unit tests passed. Next.js built and started in production mode. |
| Production-mode Playwright and PostgreSQL integration | PASS | All 32 tests passed on disposable PostgreSQL 17 with the six Supabase migrations and synthetic Auth. Coverage included real row-lock contention, rollback, order reconciliation and staff access. |
| Authentication, session persistence, logout and disabled accounts | PASS | Disposable staff sessions through the production app, including role denial and revocation after reactivation. |
| Admin and Cashier authorization and sensitive API caching | PASS | Server route guards and actor scope reviewed. Existing suite covers guest, Cashier and disabled-staff denials. |
| Menu, POS, saved orders, hold, resume, cancellation | PASS | PostgreSQL-backed Playwright workflows and menu tests. |
| Billing, tax, discounts, charges, rounding, cash and split payments | PASS | Unit fixtures and PostgreSQL-backed settlement workflows. UPI and card are manually recorded. |
| Invoice numbering, idempotency, concurrency and rollback | PASS | Existing PostgreSQL-backed tests exercise unique numbering, stale writes and rollback of invoice, payment and audit failures. |
| Historical snapshots, reporting and settings | PASS | Checkout, reporting, immutable invoice and settings tests, plus hosted aggregate checks. |
| Invoice presentation and browser print layouts | PASS | Automated rendering and format navigation. |
| Physical 58 mm and 80 mm printer output | NOT TESTED | Print a real receipt on each supported printer and paper size before operational reliance. |
| Keyboard-only and assistive technology coverage | PARTIAL | Automated coverage exercises narrow screens and semantic roles. Complete a manual pass through sign-in, POS and billing, including focus order and error announcements. |
| Hosted RLS, grants, migration history and current data reconciliation | PASS | Supabase MCP read-only evidence, six migrations, and disposable replay. |
| Auth provisioning and password changes with hosted provider | NOT TESTED | Validate with one disposable staff account and the intended server-only admin credential. |
| Dependency security and repository secrets review | PASS | Production audit clear, one documented development advisory, and focused tracked files and history checks. |
| Live GST treatment and statutory invoice review | BLOCKED | Confirm business registration, charges and appropriate invoice use. The current hosted outlet is marked Unregistered. Keep the incompatible demo item out of checkout unless its correct tax setting is established. |
| Deployment configuration, restore drill and production load | BLOCKED | Approve the launch environment. Verify backups and a restore path, configure provider-level abuse controls, confirm pool capacity, and verify HTTPS and same-origin mutation behavior on the actual deployment URL. |
| Payment gateways, automatic payment verification, offline sync and refunds | NOT APPLICABLE | Manual payment confirmation and internet connectivity are required. Refunds and credit notes remain deferred. |

## Operational release gates

1. Run the app with the intended HTTPS origin and server-only environment configuration. Have the trusted proxy set the public host and scheme in forwarded headers and overwrite inbound values. Verify production sign-in, Admin and Cashier permissions, and CSRF protections on that origin. Use a test account for provisioning, password change and offboarding. Address the hosted leaked-password setting or document an explicit exception.
2. Confirm tax policy and invoice obligations with the restaurant owner and qualified reviewer. Use the configured POS for representative paid orders and confirm expected totals and payment methods.
3. Confirm receipt output on the actual printer and driver. Walk through sign-in, POS and billing with the keyboard and assistive technology used at the outlet. Run an isolated PostgreSQL restore drill and agree on recovery ownership, incident response, provider-level abuse controls and capacity limits.
4. Complete Phase 9 deployment approval separately. This phase makes no hosted data, migration, deployment or credential changes.
