# FarmTrack demonstration security

Date: 2026-12-19, Africa/Lagos

The published app at https://farmtrack.apps.grok.bot is a public demonstration. It is not a production agricultural management system. Do not enter real farm records.

This note describes the secured replacement prepared on GitHub branch `cursor/farmtrack-poultry-pilot-b115`. The live demonstration was not republished. Production access was not changed.

## What the live demonstration does today

Checked again on 2026-12-19 at about 17:14 Africa/Lagos. The live root `Last-Modified` was still 15:03:31 UTC, and `/test-db/` still returned 200.

- Anyone with the link can open it. There is no site-wide warning that real farm records must not be entered.
- `/test-db/` still shows the Database Test Page, with Add Item and Clear All controls.
- `/lighthouse-report.json` and `/playwright-report/index.html` returned 404 on the live host.
- Response headers included HSTS, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'`, and `X-Robots-Tag: noindex`. They did not include `X-Content-Type-Options` or `Referrer-Policy`. `Access-Control-Allow-Origin: *` was present.
- The dashboard shows placeholder trend text such as "+20.1% from last month" beside zero totals. Those figures are not farm records.
- The poultry screen starts empty. Its subtitle says the rows are for controlled testing. After the labeled PoshPOULE pilot records are loaded, those rows are marked as pilot test data.
- Live poultry checks still say counts must be zero or more. They do not require whole numbers, real calendar dates, or one daily record per farm, flock, and date.
- Poultry records stay in the visitor's browser. There is no sign-in, no server database, and no farm-level isolation between people who use the same browser profile.

## Replacement prepared, not published

- The database test route is removed.
- Lighthouse reports, Playwright reports, and test-result screenshots and videos are removed from the repository and ignored.
- Internal `docs/` files are not part of the static page routes. They remain in the private source repository for developers.
- A site-wide warning tells visitors not to enter real farm records.
- Poultry rows saved in this demonstration are labeled as demonstration test data.
- `next.config.js` declares browser security headers for a Node host. Static export does not apply `headers()`. `public/_headers` repeats those values for hosts that read that file.
- Unused PDF and spreadsheet libraries with known advisories are removed from `package.json`. Next.js stays on 15.5.31. PostCSS is pinned to 8.5.35 through `overrides`. `npm audit --omit=dev` then reports 0 vulnerabilities. Next.js 16 was not installed.
- Controlled acceptance and rollback steps are in `docs/ACCEPTANCE_AND_ROLLBACK.md`. The live demonstration was not republished.
- The replacement dashboard reads demonstration sales, expenses, and inventory saved in the browser. It no longer shows the placeholder trends "+20.1%" and "+5.2%", and it no longer claims that farm sensors are connected.
- Pull-request checks on `94e57ce` passed on Node 20 and Node 22: lint, type-check, 22 unit tests, the production build, and 10 accessibility tests.

## Access options for Emmanuel

No option below has been applied.

1. Leave the current public demonstration online until the replacement is approved.
2. Restrict the published app to private access, so only the signed-in owner can open it.
3. Suspend or unpublish the app from its Publish Settings in Grok Build.

A later publish of the replacement still needs explicit approval. Restricting access is the safer choice while the app has no authentication.

## Repository relationship

- Canonical source: GitHub `e-ogugua/farmtrack-app`. `main` is unchanged. Development continues on `cursor/farmtrack-poultry-pilot-b115`.
- Published snapshot: the private Origin repository created when the demonstration was published, `emmanuel-ogugua/farmtrack`, at commit `cbd8fa3`. That snapshot is a copy of the earlier FarmTrack tree. It is not the GitHub `main` branch.
- Neither repository was overwritten to match the other. The replacement build lives on the GitHub development branch until Emmanuel approves a publish.

## Still not a production system

The public demonstration still has no authentication, farm isolation, or shared database. Browser storage cannot protect real farm records on a public link.

A separate local commercial pilot now lives in `pilot/`. It adds sign-in, farm isolation, roles, and SQLite storage for a controlled demonstration. It has not been published. See `docs/PILOT_ONBOARDING.md`.
