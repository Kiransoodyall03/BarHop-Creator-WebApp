# Go-live checklist

**The backend is LIVE as of 2026-08-06.** `PAYSTACK_SECRET_KEY` is
`sk_live_...`, `TIER_PLANS` holds live plan codes, and all seven bound
functions have been redeployed against both.

Steps 1–3 and 5 are done. **Step 4 (the live webhook) and step 6 (the frontend)
are still outstanding** — until the webhook is registered, a successful payment
grants nothing.

---

## ~~1. Create the six live plans~~ ✅ done 2026-08-06

Created via `scripts/createLivePlans.js`. All six verified resolving under the
live key at the right amount, interval and currency:

| Tier | Monthly | Annual |
|---|---|---|
| Starter | `PLN_hqbpgmnlzfctvod` R497 | `PLN_zkapaw0spssmwyi` R4 970 |
| Pro | `PLN_l9d1x74vfljwihs` R1 497 | `PLN_3vi7820owo8wnti` R14 970 |
| Enterprise | `PLN_wr8p66krrtcufmn` R3 497 | `PLN_f6dq33gmm6f88qy` R34 970 |

> Plan codes are **mode-scoped**. These do not resolve under a test key, and
> the old test codes do not resolve under this one. If `PAYSTACK_SECRET_KEY`
> ever goes back to `sk_test_`, `TIER_PLANS` must go back with it — otherwise
> the pricing page keeps looking healthy while every checkout fails with
> "plan not found". The superseded test codes are listed in a comment above
> `TIER_PLANS` in [functions/index.js](functions/index.js).

## ~~2. Point the app at the live key~~ ✅ done 2026-08-06

## ~~3. Redeploy every function bound to that secret~~ ✅ done 2026-08-06

A Cloud Function pins the secret **version** it saw at deploy time, so setting
a new value changes nothing until redeploy — and a partial redeploy splits the
app across both modes. All seven went together:

```bash
firebase deploy --only functions:createPaystackSubaccount,functions:initializePaystackSubscription,functions:getBillingOverview,functions:getSubscriptionManageLink,functions:cancelPaystackSubscription,functions:paystackWebhookHandler,functions:getAdminRevenue
```

## 4. Register the webhook in LIVE mode ⬅ **OUTSTANDING — do this next**

Webhooks are configured per mode — the test-mode registration does not carry
over.

Paystack Dashboard → **switch to Live** → Settings → API Keys & Webhooks →
Webhook URL:

```
https://us-central1-barhop-creator-webapp-ee9a8.cloudfunctions.net/paystackWebhookHandler
```

Events: `charge.success`, `subscription.create`, `subscription.disable`,
`subscription.not_renew`.

Without this, payments succeed and **no venue is ever published** — the webhook
is what grants the tier.

## ~~5. Clear the test-mode residue from Firestore~~ ✅ done 2026-08-06

Paystack's test and live data are separate, so the test subscriptions vanished
on their own. Firestore did not — it is one database. One user account
(`kiransoodyall03@gmail.com`) was carrying `tier=pro` and a **test-mode**
customer code `CUS_7apvp67hj9im0si`, which would not resolve under the live
key. Reset to trial, customer code dropped. Zero venues were affected — that
collection is empty.

Re-run any time with:

```bash
export GOOGLE_APPLICATION_CREDENTIALS="C:/Users/humai/keys/barhop-admin.json"
cd barhop-creator-webapp/functions/scripts
node clearTestBilling.js                        # dry run — lists what it finds
node clearTestBilling.js --confirm              # reset tiers to trial
node clearTestBilling.js --confirm --unpublish  # also hide those venues
```

Leaves `verificationStatus` and `paystackSubaccountId` alone — those come from
KYB, not from a payment, and clearing them would bounce you back into the
registration wizard.

## 6. Deploy the frontend ⬅ **OUTSTANDING**

Netlify env vars and deploy steps are in [FINANCE-SETUP.md](FINANCE-SETUP.md)
§3. Then, signed out in a private window, hard-refresh `/pricing`, `/terms`,
`/refunds`, `/legal` and `/privacy`.

## 7. Prove it end to end

Subscribe a real venue on the **Starter monthly** tier with a real card
(R497 — the cheapest way to test the whole path), then confirm:

- [ ] Paystack live dashboard shows the charge
- [ ] the venue flips to `published: true` and shows the right tier
- [ ] the invoice email arrives
- [ ] Admin → Revenue & Expenses shows the charge in **This Month**
- [ ] cancel it from Settings → Billing and confirm it goes `non-renewing`

Then refund it from the Paystack dashboard.

---

## Already done

| | |
|---|---|
| Paystack account approved | ✅ |
| Test subscriptions disabled (all 3) | ✅ 2026-08-06 |
| Test plan amounts verified against `TIER_PLANS` | ✅ all six match |
| `firestore.rules` deployed | ✅ |
| `getAdminRevenue` deployed | ✅ |
| Public legal pages built | ✅ |
| Checkout consent gate (ECTA s43(2)) | ✅ deployed |

## Still outstanding, unrelated to billing

- `cipcRegistrationNumber` in [src/data/platform.js](src/data/platform.js) is
  still the placeholder `2024/000000/07`. It renders publicly on `/legal`,
  `/terms` and `/privacy`.
- `SUPPORT_EMAIL` is a personal Gmail; a `@barhop` address reads better to a
  paying customer.
- The mobile app is on **test** AdMob unit IDs, so ad revenue reads R0 until
  real units ship — see [FINANCE-SETUP.md](FINANCE-SETUP.md) §1.
- Your Paystack **subaccount** is also test-mode. It does not affect
  subscriptions, but split payments and staff payouts will need it recreated
  under live keys before those features go live.
