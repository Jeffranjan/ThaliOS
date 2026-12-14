# ThaliOS Phase 10 performance audit

## Baseline

The working tree started clean at `a5a835f`. The supplied live Dashboard Lighthouse run reported Performance 53 and Accessibility 94 with Chrome extensions active. It is an observation from the deployed build. A controlled comparison uses the same machine, production-mode Next.js, fresh Chromium contexts, a disposable PostgreSQL 17 fixture, and synthetic Auth. These timings exclude the live Supabase and Vercel network path.

Five unauthenticated requests to the live `/api/auth/me` endpoint on December 14, 2026 returned HTTP 401 with a median client-observed TTFB of 356 ms. This endpoint rejects guests before a profile query. Its observed Vercel response ID showed Mumbai ingress (`bom1`) and the Washington, D.C. execution region (`iad1`). The configured Supabase transaction pooler host is in Seoul (`ap-northeast-2`, port 6543). The live authenticated request path and cold-start frequency require Vercel Function logs to quantify.

The database client already reuses one postgres.js pool per warm process, uses a pool size of three and disables prepared statements for compatibility with transaction pooling. Read-only `pg_stat_statements` sampling of historical statements mentioning invoices or payments showed 966 calls with a weighted mean of 0.62 ms of database execution time. That sample spans diverse statements and excludes network, database connection waits and application runtime. It does not justify an index or a larger pool.

Bounded hosted `EXPLAIN` queries used `invoices_issued_idx` for invoice totals and `orders_cancelled_at_idx` for cancelled orders over a one-week business-date window. These were planner estimates without query execution. The deployed row counts are small, so the plans do not establish peak service performance.

## Measurement method

- The local baseline and comparison start with the same six migrations replayed on a fresh disposable PostgreSQL 17 instance, the same menu and staff fixtures, and the same synthetic Auth configuration. The benchmark runs before the regression suite writes test records. Both builds use `next build` and `next start`, one machine and the same Chromium version.
- Lighthouse 13.8.0 runs three times with extension-free headless Chromium, default simulated mobile throttling and the browser HTTP cache cleared before each run. The authenticated test profile is preserved, and every result checks its final URL is the Dashboard. Read medians and the ranges together, since the same baseline produced first-run and subsequent-run LCP differences.
- Separately, three fresh desktop browser contexts sign in as Admin, reload the Dashboard once, and follow the sidebar through POS, Orders, Menu, Dashboard, Reports and Settings twice. Navigation timing is measured from the click until the destination heading is visible. Where a heading appears in a structural fallback, this deliberately measures when the user sees the page structure. The 400 ms observation window after the heading collects network activity. Request counts omit traffic that finishes outside the window, and JavaScript bytes cover scripts completing in the navigation window.
- Warm reload FCP and navigation TTFB are unthrottled browser measurements. The per-API measure is request TTFB, which includes app, authorization and DB work. SQL statement counts are derived from the executed code paths. PostgreSQL server timings and browser request timings cannot be added together to estimate deployed latency.

## Confirmed bottlenecks

- POS waited for receipt preferences before it could mount the menu query. The print route already resolves the current default when a format is omitted.
- The authenticated workspace and root QueryClient already persist across ordinary Next.js navigation. The root cache nevertheless survives transitions into and out of Login, and the same 30-second freshness policy applied to both open orders and the menu catalog.
- Dashboard and sales reports make four sequential server-to-database queries for the overview totals. The underlying sales, merchandise, payment and cancellation aggregates are independent once the date bounds are known.
- The proxy handles session cookie refresh. App Router layout and page access checks already share the request-scoped React cache. Protected API calls independently verify the session, current profile and permissions.
- Reports used previous-query placeholder data even when the date-range key had changed. A refresh for the same key already has cache data available.
- Dashboard and POS route fallbacks show a single generic skeleton and a standalone loading message respectively, before their client subtrees can show operational structure.

## Changes

- The stable browser QueryClient now belongs to the authenticated workspace, keyed by staff identity and role. Navigating between workspace routes reuses it. Leaving the workspace for Login discards it. Theme and notifications remain at the root. The Motion provider travels with POS and Reports, which use it and retain the reduced-motion setting.
- Sidebar link pointer intent and keyboard focus warm the POS catalog, default Orders list, and Admin Dashboard using the same query options as the route. Next.js retains its built-in partial route prefetching. The sidebar keeps its unsaved-cart guard and labels icon-only links for assistive technology.
- Catalog freshness is two minutes, menu lists and restaurant settings one minute, open and mixed order lists ten seconds, completed order lists one minute, Dashboard and reports 30 seconds, and loaded immutable invoice data stays fresh for its browser cache lifetime. Existing targeted invalidation and stale-version checks still apply. Checkout quotes and current payment methods are verified by settlement.
- POS and Dashboard have structural fallbacks. Order details and POS defer receipt settings to the print destination. Checkout JavaScript loads on demand and starts downloading in parallel with a save when the cashier asks to review the bill. POS reuses its computed visible menu when local added-item feedback changes.
- Overview aggregate queries went from four statements to one on the existing transaction snapshot. Invoice totals, expanded merchandise lines, payments and cancellations are grouped independently before combining their one-row results. Reporting formulas, timezone boundaries and API payloads are unchanged. No index, migration, pool size or production infrastructure changes were needed for the code changes.
- Dashboard refresh retains current figures, and a failed refresh of the same range identifies the figures as previously loaded. A new date range does not inherit prior-range placeholders. Reports still fetch only the active tab and the data needed by that tab. Unobserved report requests may abort when the page or filter changes.

## Bundle and rendering review

The emitted Turbopack JavaScript in `.next/e2e/static/chunks` fell from 44 chunks and 1,770,138 raw bytes to 43 chunks and 1,659,199 bytes, a 6.3% reduction across the whole application. This sums emitted files before compression and does not measure what any one page downloads. The baseline contained chunks with Zod, Motion, TanStack Query and route-specific view code. Dashboard and Reports use the existing local sales trend component, and Recharts is absent from the installed project manifest. The dashboard-first path no longer imports the Motion wrapper through global providers. Checkout is a separate POS interaction chunk. Next.js still serves both Geist families needed by the application and printing.

POS cart state already lives in a scoped Zustand store. This phase keeps the store and its navigation behavior, and memoizes menu filtering across local highlight updates. Reduced-motion behavior remains under Motion's feature providers and existing CSS. A profiler trace of individual React commits and physical printer behavior were outside the benchmark.

## Before and after measurements

| Cold-cache local Dashboard, Lighthouse mobile |      Baseline |      Phase 10 |
| --------------------------------------------- | ------------: | ------------: |
| Performance                                   |            81 |            83 |
| Accessibility                                 |           100 |           100 |
| FCP                                           |        993 ms |        966 ms |
| LCP                                           |        993 ms |        966 ms |
| Total Blocking Time                           |        823 ms |        711 ms |
| Speed Index                                   |        993 ms |        966 ms |
| CLS                                           |        0.0085 |        0.0085 |
| JavaScript boot-up audit                      |      1,783 ms |      1,577 ms |
| Total transfer in Lighthouse trace            | 456,760 bytes | 517,247 bytes |

Baseline performance was 68–81 across three runs and Phase 10 was 82–84. Total Blocking Time was 817–960 ms before and 657–751 ms after. The local performance result remained below 90 and both builds exceeded the 200 ms blocking-time goal. The production score of 53 came from a different browser and deployment and is excluded from the comparison above. The optimized Dashboard showed lower blocking time with roughly 60 KB more total transfer in the Lighthouse trace. Emitted bundle size and per-page transfer measure different things. The trace comparison does not isolate which resources explain the increase.

| Median click to visible page structure | First before | First after | Repeat before | Repeat after |
| -------------------------------------- | -----------: | ----------: | ------------: | -----------: |
| Dashboard → POS                        |       588 ms |      124 ms |        392 ms |        62 ms |
| POS → Orders                           |       423 ms |      386 ms |        431 ms |       374 ms |
| Orders → Menu                          |       425 ms |      385 ms |        404 ms |       378 ms |
| Menu → Dashboard                       |       625 ms |       75 ms |        380 ms |        52 ms |
| Dashboard → Reports                    |       420 ms |      380 ms |        413 ms |       371 ms |
| Reports → Settings                     |       427 ms |      391 ms |        382 ms |       372 ms |

Both builds used SPA navigation for every sidebar transition. The total measured API completions in the desktop observation windows stayed at 24. Warm reload median Dashboard TTFB was 36 ms before and 33 ms after, and FCP was 512 ms before and 480 ms after. Browser request TTFB medians were mixed:

| API          | Before |  After |
| ------------ | -----: | -----: |
| Menu catalog |  80 ms |  69 ms |
| Order list   |  45 ms |  67 ms |
| Dashboard    | 137 ms | 201 ms |
| Sales report |  91 ms |  39 ms |
| Tax report   |  79 ms |  33 ms |
| Settings     |  42 ms |  24 ms |

The Dashboard API slowdown in this small browser sample remains open. The API values include local process scheduling, auth and database work. The overview change removes three SQL round trips per overview request while keeping its financial reconciliation. Additional instrumentation or a matched preview deployment would be needed to isolate the Dashboard API timing and the remaining main-thread cost. All after measurements above describe the isolated build.

## Regression verification

Typecheck, ESLint, all 96 unit tests, the production build and start, and all 35 Playwright tests passed. Two Playwright scenarios exercise authenticated shell persistence, catalog prefetch and cache reuse, back and forward navigation, preservation during a same-range refresh, and exclusion of stale metrics on a new Dashboard date range. Existing tests exercise authorization, disabled accounts, unsaved-cart behavior, menu changes, billing, duplicate settlement, PostgreSQL concurrency and rollback, reporting and receipt formatting. The narrow-menu scenario now waits for the debounced filter result before using row actions and checks its validation message in the form dialog. The final full suite reran against the same production build because only test selectors and synchronization changed after measuring it.

The checks used disposable PostgreSQL and fixture Auth. The phase introduces no migration or dependencies. A live authenticated benchmark, production function cold-start breakdown, detailed per-request DB timing, and physical hardware checks remain unverified.

## Deployment recommendation

Confirm the execution region and the production database region in the Vercel and Supabase project settings. If the Seoul database and `iad1` function regions are confirmed, move the Vercel Functions deployment to the closest supported region, preferably Seoul (`icn1`). Compare the same authenticated route and API timings after the change. Review deployment and Auth settings independently of code performance. [Vercel Function regions](https://vercel.com/docs/functions/configuring-functions/region) · [Vercel region codes](https://vercel.com/docs/regions)
