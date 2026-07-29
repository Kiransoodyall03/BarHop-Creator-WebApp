# BarHop Creator WebApp — Feature Inventory

**Purpose:** a complete inventory of what the B2B webapp (venue-owner dashboard + internal admin console) does today, written so it can be handed to the **BarHop-MobileApp** repo as a cross-repo review reference. When you change the consumer app, use §6 and §7 to decide whether the owner side or the admin side needs a matching change.

Accurate as of **2026-07-27**. Both apps share ONE Firebase project (`barhop-creator-webapp-ee9a8`), ONE Firestore ruleset, and ONE deployable Cloud Functions codebase — all three live in **this** repo. That shared surface is the reason this document exists.

---

## 1. Access model

| Persona | Entry | Gate |
|---|---|---|
| **Public** | `/`, `/privacy`, `/login`, `/register` | none |
| **Venue owner** | `/dashboard` + all owner routes | signed in **and** `users/{uid}.verificationStatus === 'VERIFIED'`, else bounced to `/register` |
| **Admin** | `/admin` | email allowlist only (`src/config/admin.js` → `kiransoodyall03@gmail.com`); admins skip Paystack verification and are redirected away from the owner dashboard |

Owner verification is **Paystack KYB**, not email verification — nothing checks `emailVerified`. `createPaystackSubaccount` validates SA bank details synchronously; success flips `verificationStatus` to `VERIFIED`, which `VerificationContext` picks up via a live listener.

---

## 2. Owner-side features

### 2.1 Auth & onboarding — `/register`, `/login`
- 4-step wizard: **Personal Details → Owner Details → Business Details → Verification**.
- Collects: name/email/password, phone + business role, registered & trading name, category, registration/VAT number, year established, locations count, capacity, business contact, website, Instagram, full SA address, then settlement bank + account number.
- Email/password and Google sign-in. `createUserDocument` is create-if-absent (never overwrites an existing profile).
- Final step calls `createPaystackSubaccount` → subaccount + `VERIFIED`.

### 2.2 Venue card builder — `/venue/create`, `/venue/edit/:id`
4-step wizard, same component for create and edit (loads by `:id`):
1. **Identity** — name, address, phone, website, plus **Foursquare place lookup** (`searchFoursquarePlaces` proxy) that stamps `venues/{id}.placeId` with the `fsq_place_id`.
2. **Category** — up to **3** from a fixed vocabulary: `bar, club, restaurant, lounge, rooftop, sports bar, adult entertainment`. First pick is the primary (`category`); all picks go to `categories[]`. Picking *adult entertainment* triggers the FPB X18 notice in Settings.
3. **Images** — Cloudinary upload to `venues/{venueId}/images`, up to 4.
4. **Operations** — weekly hours, social links (instagram/facebook/tiktok), **card border style** (`default` / `neon-glow` / `gold-trim`, Pro-gated).

"Save Draft" writes an unpublished venue and routes to `/venue/edit/:id` (resumable); "Launch Venue" validates then saves. **Drafts are simply unpublished venues** — the old `venue_drafts` collection is abandoned.

### 2.3 Preview & publish — `/venue/preview/:id`
- Renders the real consumer card via `VenueCardPreview` + `toPreviewData()`.
- Venue switcher, basic info/description/media summary, "Optimize Card" link.
- **Publish toggle gated on Starter+.** Non-subscribers get no toggle at all, only a "Subscribe to Publish" link to `/plans`. Unpublishing is always allowed. Enforced **server-side** too (see §6.5).

### 2.4 Marketing dashboard — `/dashboard`
- Venue switcher + 7 / 30 / 90-day window.
- KPI cards: **Right Swipes**, **Left Swipes**, **Profile Expansions**, **Group Matches** (with like-rate and match-rate percentages).
- **Swipe Activity** horizontal bar chart, last 7 days.
- **Card Checklist** — 3+ images, description, categories, hours, phone, socials, video.
- **Active Customer View** — live card render.

### 2.5 VIP Reservations — `/reservations`
- **Pro-gated** via `FeatureLocked` (blurred sample guestlist + upgrade CTA for locked tiers).
- Tonight's guestlist list + add-reservation form (guest name, party size, table, time). Writes `venues/{id}/reservations`.

### 2.6 Plans & billing — `/plans`, `/settings?tab=billing`
- 3 tiers × monthly/annual: **Starter** R497/mo, **Pro** R1,497/mo, **Enterprise** R3,497/mo (annual ≈ 2 months free). Display copy in `src/data/plans.js`; real plan codes + amounts server-side in `functions/index.js` `TIER_PLANS`.
- Paystack hosted checkout via `initializePaystackSubscription` (client never sends a plan code or amount).
- Self-serve portal: subscription status, next charge, card on file, **update card**, **cancel auto-renewal**, billing history.

### 2.7 Settings & compliance — `/settings`
Four tabs: **General** (account info, verification badge), **Business Profile** (editable business details incl. POPIA Information Officer), **Billing & Subscriptions**, and **Legal & Compliance** — ECTA §43 disclosures, POPIA/PAIA (officer, PAIA manual, data-deletion request), ARB alcohol advertising code, **FPB X18 warning for adult-entertainment venues**, and FICA payout verification status.

---

## 3. Admin console — `/admin`

Four tabs, all live Firestore listeners except Revenue:

- **Overview** — live/total venues, subscribed count, owners, active vs configured districts, venues carrying a Foursquare ID; Foursquare monthly quota bar (500 free calls, split scheduled-refresh vs owner-lookup); venues by tier; district cache table with per-district venue counts and refresh times.
- **Venues & Owners** — searchable venue directory (name/address/placeId/ownerId) and owner directory (email/name), with tier and verification status.
- **Revenue** — Paystack MRR, active subscriptions, this month's volume, active subs by tier, recent charges (via the admin-gated `getAdminRevenue` callable).
- **Vouchers** — generate or hand-enter Pro giveaway codes (months, max redemptions, campaign, optional cutoff date), live table with redemption ledger, copy-to-clipboard, pause/resume, and delete for codes nobody has redeemed.

---

## 4. Tier & entitlement model

⚠️ **There are TWO separate tier namespaces. Do not conflate them.**

| | `venues/{id}.subscriptionTier` + `users/{uid}.subscriptionTier` | `users/{uid}.consumerTier` |
|---|---|---|
| Who it's for | B2B venue owner | Consumer app user |
| Values | `trial` (default) → `starter` → `pro` → `enterprise` | `free` → `pro` (mobile also references `elite`) |
| Written by | Paystack webhook (`paystackWebhookHandler`) | RevenueCat webhook (`revenueCatWebhook`) |
| Plus | — | `proGrantExpiresAt` / `proGrantCode` from `redeemVoucher` |

Owner gating lives in `src/hooks/useSubscription.js`. Rank-based: a tier unlocks a feature when its rank ≥ the feature's minimum. `trial`/null/unknown rank −1 and unlock nothing.

| Flag | Min tier | Wired to UI? |
|---|---|---|
| `canPublish` | starter | ✅ `Preview.js` |
| `vipReservations` | pro | ✅ `Reservations.js` |
| `customBorders` | pro | ✅ `CreateVenue.js` |
| `basicAnalytics`, `digitalGuestlist` | starter | ❌ declared only |
| `videoUploads`, `whatsappAutomation` | pro | ❌ declared only |
| `staffPayouts`, `advancedAnalytics`, `posSync` | enterprise | ❌ declared only |

---

## 5. Cloud Functions (all deploy from **this** repo)

The shared project has one functions codebase: `barhop-creator-webapp/functions/`. The mobile repo's `cloud-functions/` are **staging copies only** — they must be copied here and exported from `index.js` to deploy.

| Function | Type | Serves |
|---|---|---|
| `createPaystackSubaccount` | callable | owner KYB |
| `initializePaystackSubscription` | callable | checkout |
| `getBillingOverview`, `getSubscriptionManageLink`, `cancelPaystackSubscription` | callable | billing portal |
| `paystackWebhookHandler` | https | sets `subscriptionTier`, publishes venue |
| `searchFoursquarePlaces` | callable | owner venue lookup |
| `getAdminRevenue` | callable | admin Revenue tab |
| `refreshDistrictVenues` | scheduled | district stub cache for the **mobile deck** |
| `redeemVoucher` | callable | **mobile** voucher redemption |
| `revenueCatWebhook` | https | **mobile** `consumerTier` — ⚠️ NOT DEPLOYED (needs `REVENUECAT_WEBHOOK_SECRET`) |

**Deploy rules:** always scoped (`--only functions:<name>`) — an unscoped `--only functions` deletes the other app's functions. While `REVENUECAT_WEBHOOK_SECRET` is unset, *every* deploy from this codebase fails; either set it or temporarily comment out the `revenueCatWebhook` export.

---

## 6. Shared data contracts — the cross-repo review surface

### 6.1 `venues/{venueId}`
Written by the webapp, read by the mobile deck. Fields: `id, placeId, ownerId, name, address, phone, website, category, categories[], description, images[], video, hours{}, socialLinks{}, subscriptionTier, cardBorderStyle, published, verified, createdAt, updatedAt`.
Mobile reads only `published == true`. `placeId` is the `fsq_place_id` shared with `districtVenues` so an owner card can replace an auto stub.

### 6.2 `venues/{venueId}/analytics/{docId}`
Mobile writes swipe counters; webapp reads them for the dashboard. **Rules cap client writes to exactly `date`, `swipedRight`, `swipedLeft`, one swipe at a time, never decreasing.**

### 6.3 `users/{uid}`
Owned by the client **except** six pinned fields — `consumerTier`, `consumerTierUpdatedAt`, `consumerTierSource`, `subscriptionTier`, `proGrantExpiresAt`, `proGrantCode` — which no client can write (`tierUnchanged()` in `firestore.rules`). The pin also blocks client deletes of a user doc, by design.

### 6.4 Other shared collections
`users/{uid}/swipedVenues` · `squads` (free tier capped at 3 members server-side) · `itineraries` (uid or squadId keyed) · `districts` / `districtIndex/current` / `districtVenues/{districtId}` (server-written, mobile read-only) · `voucherCodes` / `voucherRedemptions` (admin-only / server-only) · `apiUsage` (admin read).

### 6.5 Rules invariants worth knowing
- A venue may flip `published` false→true **only** on a paid tier; `subscriptionTier` is immutable to owners.
- New venues are forced to `published:false` + `subscriptionTier:'trial'`.
- **A rules deploy REPLACES the entire ruleset** — `firestore.rules` in this repo must always be the complete live set.

### 6.6 Vocabulary that must stay in sync
- **Categories:** `VENUE_CATEGORIES` in `CreateVenue.js` ↔ `CATEGORY_ALIASES` in `functions/refreshDistrictVenues.js` ↔ the app's genre filter. An unmapped Foursquare tag gets silently dropped from the deck.
- **Voucher code normalization:** `normalizeCode` must behave identically in `src/firebase/voucherService.js`, `functions/redeemVoucher.js`, and the mobile `voucherService.ts` (uppercase, strip spaces/dashes). Any drift makes new codes unredeemable.

---

## 7. "If you change this in the mobile app, check this here"

| Mobile change | What to check on the webapp / admin side |
|---|---|
| New field rendered on the venue card | `CreateVenue` must capture it → `createVenue()` must write it → `toPreviewData()` must map it → consider a `CardChecklist` row |
| New venue category | `VENUE_CATEGORIES` **and** `CATEGORY_ALIASES`; check the FPB/adult-entertainment branch in Settings |
| New analytics event | Analytics rules only permit 3 fields (§6.2) — anything else is denied; then `aggregateAnalyticsSummary` + Dashboard KPI cards |
| New consumer tier / entitlement field | Add a `tierUnchanged()` pin in `firestore.rules`; update `revenueCatWebhook`; note the admin console shows **no** consumer-tier view today |
| Voucher logic change | `normalizeCode` parity (§6.6), `redeemVoucher`, admin Vouchers tab semantics (pause vs delete, ledger ownership) |
| New Firestore collection | Add rules **to this repo's complete ruleset** and redeploy; mobile writes fail closed otherwise |
| New Cloud Function | Author in mobile `cloud-functions/`, copy into `functions/`, export from `index.js`, lint to Google style (double quotes, 80 cols), deploy scoped |
| Squad / itinerary feature | Rules only. No webapp or admin surface exists for either — consider whether admin needs visibility |
| RevenueCat / consumer billing | `revenueCatWebhook` is written but **not deployed**; admin Revenue tab covers Paystack B2B only |

---

## 8. Known gaps (scaffolded, not shipped)

- **7 of 10 tier flags are declared but never read** (§4) — the paywall copy promises features the code doesn't gate yet.
- **No video upload UI.** `video` is in the card checklist and `toPreviewData`, but `CreateVenue` has no uploader, so that checklist row can never be completed.
- **`clickThroughs` and `matchRate` have no writer.** The dashboard renders "Profile Expansions" and "Group Matches" from them, but analytics rules forbid clients from writing either — they will read 0 until a server-side writer or a rules change exists.
- **Dead service functions:** `getVenueStaff`, `getRevenueAnalytics`, `deleteVenue` are exported but unused — no staff/payout UI exists.
- **`revenueCatWebhook` undeployed** — consumer Pro from RevenueCat cannot land until its secret is set.
- **Admin console has no consumer-side view** — no users-by-`consumerTier`, no voucher-redemption-by-user, no squad/itinerary telemetry.
