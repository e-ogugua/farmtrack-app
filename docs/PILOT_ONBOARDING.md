# FarmTrack commercial pilot

Date: 2026-12-19, Africa/Lagos
Branch: `cursor/farmtrack-poultry-pilot-b115`

This pilot is a local server. It is not the public demonstration at https://farmtrack.apps.grok.bot, and it has not been published.

## What it does

- Signs a user in with a server-side password check and an HttpOnly session cookie.
- Keeps each farm's flocks, records, suppliers, and customers separate.
- Gives owner, manager, and worker roles. Workers can add records. Only owners and managers can correct records. Only the owner can download a backup.
- Stores flocks, egg collections, feed, mortality, broiler weights, medication, movements, expenses, sales, inventory, and contacts in SQLite.
- Records sales and expenses in NGN, USD, GBP, or EUR. Cash movement is sales minus expenses in the same currency. Currencies are not converted, and cash movement is not called profit.
- Exports CSV and an owner backup.
- Uses bird-days for egg and feed rates. Each flock counts once per date, using the bird count stored on that flock-day. A later feed or mortality row for the same flock and date does not add the birds again.
- Shows a warning that real farm records must not be entered.

## Local start

```bash
cd farmtrack-app
npm run test:pilot
FARMTRACK_PILOT_PORT=4327 npm run pilot
```

Open `http://127.0.0.1:4327`.

Demonstration accounts, for this local pilot only:

- `owner@pilot.farmtrack.test`
- `manager@pilot.farmtrack.test`
- `worker@pilot.farmtrack.test`
- `other@pilot.farmtrack.test`

The seeded password is set by `FARMTRACK_PILOT_PASSWORD`. If that variable is unset, the local default is the demonstration password documented for developers in the pilot server. Replace it before any shared deployment. Do not publish this server with the demonstration password.

## What this pilot does not do

- It does not replace the public static demonstration.
- It has no subscriptions or payments. A later subscription would need a separate entitlement check. No payment collection is enabled.
- It is online-only. Offline entry and later synchronization are not implemented in this pilot.
- It is not offline. The public demonstration remains browser-local.
- It has not been reviewed as a production agricultural system.

## Suggested demonstration

1. Sign in as the demonstration owner.
2. Record egg collection, feed, and a mortality for Layers A.
3. Record a broiler weight and a medication for Broilers B.
4. Add an expense and a sale.
5. Download the CSV.
6. Sign in as the other farm owner and confirm the first farm's records are absent.
7. Sign in as the worker and confirm a correction is refused.
