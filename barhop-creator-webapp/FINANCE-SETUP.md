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

### a. Find your publisher ID

AdMob → Settings → Account information. Format: `pub-0000000000000000`.

### b. Create OAuth credentials

1. Google Cloud console → the **same project** as AdMob → APIs & Services.
2. Enable the **AdMob API** (`admob.googleapis.com`).
3. OAuth consent screen → External → add yourself as a **Test user**.
4. Credentials → Create credentials → **OAuth client ID** → *Desktop app*.
5. Note the client ID and client secret.

### c. Get a refresh token

Visit this URL in the browser signed in as the AdMob account owner, replacing
`CLIENT_ID`:

```
https://accounts.google.com/o/oauth2/v2/auth?client_id=CLIENT_ID&redirect_uri=http://localhost&response_type=code&scope=https://www.googleapis.com/auth/admob.readonly&access_type=offline&prompt=consent
```

Approve, then copy the `code=` value out of the `localhost` URL you land on
(the page itself will fail to load — that is expected) and exchange it:

```bash
curl -X POST https://oauth2.googleapis.com/token \
  -d client_id=CLIENT_ID \
  -d client_secret=CLIENT_SECRET \
  -d code=THE_CODE \
  -d grant_type=authorization_code \
  -d redirect_uri=http://localhost
```

`access_type=offline` + `prompt=consent` is what makes Google return a
`refresh_token`. Without both, you get only a one-hour access token and the
feed dies the same afternoon.

### d. Store and deploy

```bash
firebase functions:secrets:set ADMOB_PUBLISHER_ID     # pub-...
firebase functions:secrets:set ADMOB_CLIENT_ID
firebase functions:secrets:set ADMOB_CLIENT_SECRET
firebase functions:secrets:set ADMOB_REFRESH_TOKEN
firebase deploy --only functions:getAdminRevenue
```

**Caveats the UI already states:** earnings are *estimates* that settle over
roughly 24 hours, and they arrive in the AdMob account's own reporting
currency — set that to ZAR or the figures will not reconcile with Paystack.

> The mobile app is still on Google's **test** ad unit IDs. Until
> `EXPO_PUBLIC_ADMOB_NATIVE_AD_UNIT` and `EXPO_PUBLIC_ADMOB_REWARDED_AD_UNIT`
> are set to real units and a build ships, this feed will correctly report R0 —
> see `src/ads/adsModule.ts` in BarHop-MobileApp. Never click your own live
> ads; that is an invalid-traffic violation.

---

## 2. RevenueCat — consumer subscriptions

1. RevenueCat dashboard → Project settings → **API keys**.
2. Create a **v2 secret key** (not the public SDK key, and not a v1 key — the
   metrics endpoint this uses is v2 only).
3. Copy the project ID from the same page.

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
