
# Technical debt and remediation backlog

| ID | Severity | Category and module | Impact and reason deferred | Next action | Release blocker |
| --- | --- | --- | --- | --- | --- |
| SHIP-01 | P1 | Business configuration, billing and invoice presentation | Statutory requirements vary with the outlet and use. The hosted outlet is Unregistered and the incompatible demo item is excluded by the POS guard. | Confirm intended tax treatment and invoice requirements before issuing commercial GST documents. | Yes for live GST use |
| SHIP-02 | P2 | Hardware, printing | Browser layout tests do not verify printer margins, scaling or fonts. | Test the actual printer, driver, 58 mm or 80 mm paper and PDF workflow. | Yes for live printing |
| SHIP-03 | P2 | Infrastructure, Auth | The hosted advisor reports leaked-password protection is disabled. Availability may depend on the project plan. Hosted staff provisioning and password changes were outside disposable test Auth. | Enable the setting where available or approve an exception. Validate provider operations on a disposable staff account. | Conditional release gate |
| SHIP-04 | P2 | Infrastructure, backups and runtime | No deployed TLS/origin smoke, recovery drill or measured production-scale load. | Run the restore and deployment checks in [Release readiness](RELEASE_READINESS.md). Measure throughput and connection use before sizing. | Yes for rollout |
| DEBT-01 | P2 | Supply chain, Drizzle Kit | Development dependency only. The advisory affects esbuild's own development HTTP server. ThaliOS uses the Next.js server. | Upgrade the compatible toolchain when a tested fix is available. Retest schema tooling and rerun pnpm audit. | No for current runtime |
| DEBT-02 | P3 | Performance, PostgreSQL | Advisory reports unused indexes and some foreign keys without a covering index on sparse data. | Obtain production-like plans and workloads before changing indexes. | No |
| DEBT-03 | P3 | Web hardening and accessibility | Current CSP covers framing, plugins and base URLs. Full script CSP and an independent manual accessibility pass remain. | Validate a CSP rollout on the deployed hostname and test keyboard/assistive navigation across the workspace. | No known immediate blocker |
| MVP-01 | — | Accepted limitations | Payments are recorded manually, internet access is required, and refunds or statutory credit notes are outside the current workflow. | Retain operational procedures for these limitations. | No for the approved MVP |
