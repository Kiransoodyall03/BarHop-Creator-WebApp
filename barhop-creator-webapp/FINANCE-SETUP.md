# Finance dashboard — setup handoff

Everything in the Revenue & Expenses and Predict Revenue tabs works today. Two
of the three revenue feeds need credentials before they report real numbers;
until then they show **"Not configured"** rather than a misleading zero.

Placeholder secrets (`unset`) are already created in Secret Manager, so deploys
from this codebase succeed. Replacing a placeholder with a real value and
redeploying is all that is needed to switch a feed on.

---

## 1. AdMob — ad revenue

AdMob has no API-key auth. A one-time OAuth2 consent produces a refresh token
that the function then uses non-interactively.

### a. Publisher ID — ✅ already set

`pub-6244997531055231`, derived from `androidAppId` in the mobile app's
`app.json` and stored as `ADMOB_PUBLISHER_ID` on 2026-08-06. Not a secret — it
already ships inside the client bundle.

### b. Create OAuth credentials — **you**

In the Google Cloud project linked to your AdMob account:

1. APIs & Services → enable the **AdMob API** (`admob.googleapis.com`).
2. OAuth consent screen → External → add yourself as a **Test user**.
3. Credentials → Create credentials → OAuth client ID → **Desktop app**.

Desktop app is required — it is the only client type allowed to use the
loopback redirect the helper script listens on.

### c. Get a refresh token

```bash
cd barhop-creator-webapp/functions/scripts
export ADMOB_CLIENT_ID="....apps.googleusercontent.com"
read -rs ADMOB_CLIENT_SECRET && export ADMOB_CLIENT_SECRET
node admobAuth.js
```

It prints a consent URL, catches the redirect on `localhost:8787` itself, then
prints the refresh token and verifies it against the live AdMob API — including
checking that the authorized account actually owns
`pub-6244997531055231`.

`access_type=offline` + `prompt=consent` are what make Google return a
`refresh_token` at all; the script sets both. If it reports no refresh token,
the app was already authorized — revoke at
<https://myaccount.google.com/permissions> and re-run.

### d. Store and deploy

```bash
firebase functions:secrets:set ADMOB_CLIENT_ID
firebase functions:secrets:set ADMOB_CLIENT_SECRET
firebase functions:secrets:set ADMOB_REFRESH_TOKEN
firebase deploy --only functions:getAdminRevenue
```

**Caveats the UI already states:** earnings are *estimates* that settle over
roughly 24 hours, and they arrive in the AdMob account's own reporting
currency — set that to ZAR in AdMob, or the figures will not reconcile with
Paystack.

> **Ad units are REAL** (`ca-app-pub-6244997531055231/3134170037` native,
> `/6498699977` rewarded), so Android is genuinely earning.
>
> **But `iosAppId` in the mobile `app.json` is still Google's sample app**
> (`ca-app-pub-3940256099942544~1458002511`). iOS earns nothing until that is
> replaced with your real iOS AdMob app ID and a build ships.
>
> Never click your own live ads — that is an invalid-traffic violation and can
> cost you the account.

---

## 2. RevenueCat — consumer subscriptions

RevenueCat is already live in the mobile app (`EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`
is a real `goog_...` key). What the dashboard needs is a *different* key.

1. RevenueCat dashboard → **Project settings → API keys**.
2. Create a **Secret API key** — it starts `sk_`. This is NOT the
   `goog_...` / `appl_...` public SDK key the app ships with: those are
   app-scoped and cannot read project metrics. It is also not a v1 key; the
   `metrics/overview` endpoint used here exists only on v2.
3. Copy the **project ID** from the same page (format `proj...`, also visible
   in the dashboard URL).

The secret key can read your whole project's revenue — treat it like a
password, and never put it in the mobile app.

```bash
firebase functions:secrets:set REVENUECAT_API_KEY
firebase functions:secrets:set REVENUECAT_PROJECT_ID
firebase deploy --only functions:getAdminRevenue
```

**Known limitation:** the v2 overview endpoint reports *current state only* —
MRR, active subscribers, trailing revenue. There is no monthly back-series, so
consumer income appears in the headline stat cards and feeds the forecast, but
not the historical chart. The tab says so rather than plotting a flat line.

Building real consumer history means accumulating `revenueCatWebhook` events
into a Firestore collection — a separate change, not done here.

---

## 3. Netlify — production deploy

`netlify.toml` at the repo root is configured: base directory
`barhop-creator-webapp`, SPA redirect, security headers, immutable caching on
fingerprinted assets.

**Before the first deploy**, set these in Netlify → Site configuration →
Environment variables. Create React App inlines them at *build* time, so a site
built without them ships a bundle with `undefined` for every Firebase key —
and adding them later requires a **redeploy**, not just a save:

```
REACT_APP_API_KEY
REACT_APP_AUTH_DOMAIN
REACT_APP_PROJECT_ID
REACT_APP_STORAGE_BUCKET
REACT_APP_MESSAGING_SENDER_ID
REACT_APP_APP_ID
```

Values are in `barhop-creator-webapp/.env` (gitignored).

`REACT_APP_USE_EMULATORS` is not needed — the emulator connection is gated on
`hostname === 'localhost'`, so production never reaches for it.

Then either connect the GitHub repo in the Netlify UI (recommended — every push
to `main` redeploys) or run `netlify deploy --prod` locally after
`npm i -g netlify-cli && netlify link`.

### After deploying, verify signed out

Open a private window and confirm `/pricing`, `/terms`, `/refunds`, `/legal`
and `/privacy` all load on a **hard refresh** — that exercises the SPA
redirect, and it is the exact path Paystack's reviewer takes.

---

## 4. What is already live

| Change | Status |
|---|---|
| `firestore.rules` — expense collections, admin-only | Deployed |
| `getAdminRevenue` — history + AdMob + RevenueCat | Deployed |
| Placeholder secrets so deploys don't break | Created |
| `netlify.toml` | Committed, awaiting a Netlify deploy |

## 5. Cost model note

Expenses are hand-entered — recurring costs repeat between `startMonth` and
`endMonth`, one-offs land on their date. **End a recurring cost rather than
deleting it**: deleting retroactively rewrites past months' profit, which is
the kind of thing that makes last quarter's numbers stop matching what you
reported. The forecast projects only the recurring base; a one-off is not a run
rate and compounding one would quietly wreck the projection.
