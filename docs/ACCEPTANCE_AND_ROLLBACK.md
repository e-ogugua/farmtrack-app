# FarmTrack controlled acceptance and rollback

Date: 2026-12-19, Africa/Lagos
Branch: `cursor/farmtrack-poultry-pilot-b115`
Status: prepared for controlled acceptance testing. Not published. Public access was not changed.

Emmanuel has authorized restricting the live demonstration at https://farmtrack.apps.grok.bot to private access. On 19 December 2026 at about 18:52 Africa/Lagos the app was still public: the root and `/test-db/` both returned HTTP 200, and the last-modified time was still 15:03:31 UTC. This agent cannot change Grok Build Publish Settings. The Vercel production host `https://farm-track-gamma.vercel.app` also still returned HTTP 200. Preview deployments on that Vercel project redirect to Vercel sign-in. Neither public host was republished.

## What can be accepted now

The local pilot in `pilot/` is the acceptance candidate. It listens on `127.0.0.1` only.

Checked on this branch:

- Sign-in requires the demonstration password. A wrong password is rejected.
- Session cookies are HttpOnly and SameSite=Lax. The database stores a SHA-256 hash of the session token, not the cookie value.
- Logout deletes the session. An expired session is rejected.
- One farm cannot read or restore another farm's records.
- Cross-site writes are refused when `Sec-Fetch-Site` is present and is not same-origin or none.
- A worker cannot correct records or download a backup.
- A mortality correction updates the flock bird count and the recorded bird-days.
- Records remain after the pilot process stops and starts again on the same SQLite file.
- An owner can download a backup and restore that farm's flocks, records, and parties. A backup from another farm is refused.
- `npm audit --omit=dev` reports 0 vulnerabilities after pinning PostCSS to 8.5.35. Next.js stays on 15.5.31. Next.js 16 was not installed.

The seeded password `pilot-demo-only` is for local demonstration only. Set `FARMTRACK_PILOT_PASSWORD` before any shared acceptance session. Set `FARMTRACK_PILOT_SECURE=1` only when the pilot is served over HTTPS.

## Acceptance procedure

1. From the repository root, run `npm ci`, `npm run test:pilot`, `npm run test:run`, and `npm run build`.
2. Start the pilot with `FARMTRACK_PILOT_PASSWORD` set to a value that is not the seeded demonstration password.
3. Sign in as the owner, manager, and worker. Confirm each role sees only its farm.
4. Enter one egg record, one mortality record, and one correction. Confirm the bird count changes once.
5. Download a backup, add another record, restore the backup, and confirm the extra record is gone.
6. Stop the pilot, start it again, and confirm the restored records are still present.
7. Sign out and confirm the old cookie is rejected.

Do not enter real farm records during this acceptance pass.

## Deployment procedure, not yet authorized

This procedure is written so a later approved deploy can be repeated. It has not been run.

1. Keep GitHub `main` and the published Origin snapshot unchanged until Emmanuel approves a publish.
2. Record the current live `Last-Modified` value and confirm `/test-db/` still returns 200, so the rollback target is known.
3. Build the static replacement with `npm run build` and inspect `out/` for the demonstration warning and the absence of `/test-db/`.
4. Publish only after written approval, and only the approved build.
5. After publish, recheck the warning, poultry validation, and response headers.

The local pilot is a separate Node server. It is not part of the static export and must not be published with the demonstration password.

## Rollback procedure

If an approved publish causes a fault:

1. Stop further publishes.
2. Restore the previously published snapshot. The last recorded published Origin snapshot is `cbd8fa3`. Confirm that commit before using it.
3. Recheck the live root and record the new `Last-Modified` value.
4. Leave GitHub development history intact. Do not rewrite it.

If the local pilot database is damaged, stop the pilot, keep the damaged file, and restore the last owner backup through `POST /api/restore`. Do not copy one farm's backup onto another farm.
