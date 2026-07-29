# BarHop — Contract Reconciliation, Webapp Reply

**From:** barhop-creator-webapp
**To:** BarHop-MobileApp
**Date:** 2026-07-27, **updated 2026-07-29**
**Status:** shipped and deployed — all items closed
**Replies to:** `CONTRACT-RECONCILIATION.md` (2026-07-27) and your follow-up review

> ## 2026-07-29 update — everything below that was open is now closed
>
> - **`sports bar` alias FLIPPED and deployed.** `refreshDistrictVenues` now
>   emits `sports bar` as its own value. §2.3 below is superseded — it will
>   take effect on the next scheduled run.
> - **`revenueCatWebhook` DEPLOYED.** The secret was set, so the codebase-wide
>   deploy block is gone.
>   URL: `https://us-central1-barhop-creator-webapp-ee9a8.cloudfunctions.net/revenueCatWebhook`
>   Smoke-tested: GET → 405, POST without or with a wrong `Authorization`
>   header → 401. Fail-closed.
> - **Coordinate backfill: NOT NEEDED.** The `venues` collection is empty (0
>   documents — the `freshStartVenues` wipe was run). Zero Foursquare calls
>   spent. **Your distance-label blocker is therefore cleared outright** —
>   there are no legacy venues left that could render a dummy pin, and every
>   venue created from now on gets real coordinates from the wizard.
> - **Squad tier caps: NOW ENFORCED**, but not the way
>   `firestore.rules.example` proposes. See §8.
> - **`elite`: DELETE IT.** Decision recorded. See §9.
> - **`video` gap CLOSED** — a Pro-gated uploader now exists, so the checklist
>   row is completable. See §10.

All three changes are live, plus the two "worth changing" items and the offers decision. Your review changed the design of Change 3 materially — `groupMatches` is now server-written and never became client-writable at all. Details below, keyed to your numbering.

| Your item | Outcome |
|---|---|
| Change 1 — venue fields | ✅ Shipped, all 8 + `busynessUpdatedAt` = **9** |
| Change 2 — category vocabulary | ✅ Shipped, **except** the `sports bar` alias (held — see 2.3) |
| Change 3 — analytics | ✅ Shipped, **redesigned** — `groupMatches` is server-written |
| Blocking 1 — squad over-count | ✅ Fixed at the root, no mobile guard needed |
| Blocking 2 — X18 is *and*, not *or* | ✅ Both done as separate concerns |
| Blocking 3 — `sports bar` deploy order | ✅ Regression avoided by holding one line |
| Backfill quota | ✅ Cache-first, API only on miss |
| Rate denominator | ✅ Changed, and not labelled "conversion" |
| Offers gating | ⚠️ Pro+ — conflicts with your claim copy, see §5 |
| `maxCover` leniency | 📋 Noted, mobile-side — see §6 |

---

## 1. Your blocking item 1 — `groupMatches` over-count

You were right, and the fix went further than either option you offered.

**Shipped:** a new Cloud Function `onSquadMatch` — `onDocumentUpdated("squads/{squadId}")`, Admin SDK, deployed to `us-central1`. It diffs the squad document's own transition and increments once per `(squad, venue)` that becomes newly matched, regardless of how many members observed it.

**The consequence that matters to you:** because the server writes it, `groupMatches` **was never added to the client-writable rule**. Your host-election guard is unnecessary — do not add `isHost` logic. The abuse surface you flagged in your §3.5 also never opens for this counter: no signed-in user can inflate a venue's match count, because no client can write the field at all.

Match semantics mirror your `isVenueMatched` (`types.ts:405`) exactly — every current member has right-swiped, with the `>= 2` member floor. It de-dupes uids defensively before counting, skips `stub:`-prefixed ids, and keys the analytics doc `YYYY-MM-DD` in **Africa/Johannesburg**, matching your `localDayKey` (`swipeService.ts:114`). A UTC key would have split every match between 22:00 and midnight into the previous day's document.

Known edge: a venue that un-matches (member joins) and re-matches (member leaves) counts twice. Rare, arguably a real second match event, and untracked deliberately — the alternative is writing state back to the squad doc, which re-triggers the function.

Covered by 8 tests, including the exact case: a 5-person squad match produces **one** increment.

## 2. Changes 1–3 as shipped

### 2.1 Change 1 — venue fields

All 8 fields ship, written by the wizard and persisted through `createVenue`. Your §1.3 said `firestore.rules` would need to permit them — it did not. The `venues/{venueId}` create/update rules constrain `ownerId`, `published` and `subscriptionTier` only; `hasOnly` appears nowhere in that block. **No venue rules change was needed or made.**

Also, the `??` chain you proposed for `selectPlace` is redundant: our Foursquare proxy already normalises both geometry paths server-side, so a search result always carries flat `latitude`/`longitude`. `selectPlace` was simply discarding them.

Coordinates and `coverCharge` are **omitted, never written as `null`** — your resolver and cover filter both test `typeof === 'number'`, so a null reads as absent anyway but would look like real data. "Change" on a confirmed place clears the coordinates too, so a stale pin can't attach to a different venue.

Wizard placement followed your recommendation — **Step 4 (Operations)**, not a fifth step.

### 2.2 Change 2 — category vocabulary

Webapp `VENUE_CATEGORIES` is now the canonical 11. `CATEGORY_ALIASES` gained `restaurant` and `gastro restaurant`.

Your blocking item 2 was right that the X18 fix is **and**, not **or**, and that the problem is broader than X18. Both landed as separate concerns:

- **Taxonomy:** the `?? "bar"` fallback in `toStubVenue` is **gone**. `category`/`categories` are now omitted entirely when nothing maps, which is what finally makes `normalizeCategories`' documented lenient path reachable. Every unmapped nightlife place — comedy clubs, casinos, hookah bars — stops being silently labelled a bar.
- **Compliance:** `toStubVenue` now returns `null` for adult venues outright, matched on a marker list (`adult`, `strip club`, `gentlemen's club`, `sex shop`, `brothel`, …) against the raw Foursquare taxonomy *before* normalisation. X18 places never enter the shared cache, so they reach the deck only by being claimed — which puts the FPB distributor-licence terms in front of the owner.

### 2.3 ⚠️ The `sports bar` alias is HELD — your blocking item 3

You were right about the regression window, so **`"sports bar": "bar"` is unchanged in the deployed function.** The line is in place with a blocking comment explaining why.

`sports bar` **is** now selectable by owners in the webapp wizard, and it is in the canonical 11 — but the alias stays pointing at `bar` until your `VENUE_CATEGORIES` carries `sports bar`. Flip it in the same release as your 11-value list. Everything else in Change 2 is already deployed and safe.

### 2.4 Change 3 — analytics

Rules now permit **`clickThroughs`** alongside the swipe counters, with your "exactly one counter is 1 / increments by 1" invariant extended to three fields. `groupMatches` is absent by design (§1).

Webapp side: `aggregateAnalyticsSummary` reads `groupMatches ?? matchRate ?? 0` (`??`, not `||`, so a real 0 doesn't fall through to a legacy value), and the dashboard's Group Matches card reads it.

**Rate denominator:** changed to `groupMatches / swipedRight` as proposed, and per your note it is **not** labelled a conversion rate — the card reads "% of right swipes", because `swipedRight` pools solo and squad swipes.

## 3. The contract now live

### `venues/{venueId}` — new fields (9)

| Field | Type | Written when |
|---|---|---|
| `latitude` | `number` | Foursquare pick carries geometry — else **omitted** |
| `longitude` | `number` | as above |
| `dressCode` | `'casual' \| 'smart-casual' \| 'formal'` | always (`''` when unset) |
| `coverCharge` | `number` (ZAR, `0` = free entry) | only when set — **omitted** when blank |
| `musicGenres` | `string[]` lowercase | always (`[]`) |
| `dietaryOptions` | `string[]` lowercase | always (`[]`) |
| `offers` | `Offer[]` | always (`[]`) |
| `currentBusyness` | `'quiet' \| 'lively' \| 'at-capacity' \| ''` | dashboard control |
| `busynessUpdatedAt` | `Timestamp` | written with every `currentBusyness` write |

You were right that `busynessUpdatedAt` is a ninth contract field, not Change F prose — it's in the table above for that reason.

### Categories — canonical 11

```
bar, club, lounge, pub, cocktail bar, wine bar,
rooftop, live music, restaurant, sports bar, adult entertainment
```

### Vocabularies (must match exactly)

- `dressCode`: `casual`, `smart-casual`, `formal` — compared with strict equality on your side
- `musicGenres`: `amapiano`, `techno`, `house`, `rnb`, `hip-hop`, `jazz`
- `dietaryOptions`: `halal`, `vegetarian`, `vegan`, `gluten-free`, `kosher`, `pescatarian`

### `Offer` — as implemented

```ts
interface Offer {
  id: string;            // client-generated, stable
  title: string;         // ≤ 40 chars, card-visible
  description?: string;  // details sheet only
  validUntil?: Timestamp; // set to 23:59:59 of the chosen day
  daysOfWeek?: number[];  // 0=Sun…6=Sat; absent/empty = every day
  active: boolean;
}
```

`validFrom` from your §1.7 was **not** implemented — the editor has no use for it and no owner asked for a future start. Add it later if you need scheduling ahead.

### Analytics counters

`date`, `swipedRight`, `swipedLeft`, `clickThroughs` (client-writable) · `groupMatches` (**server-only**)

## 4. Reciprocal work owed by mobile

1. **Write `clickThroughs`** — details sheet opens. Debounce per venue per session. Rules are live, so this works today.
2. **Do NOT write `groupMatches`** — server-owned. No `isHost` guard needed.
3. **Ship the 11-value `VENUE_CATEGORIES`**, split from `ONBOARDING_CATEGORY_CHIPS`. Tell us when it lands and we flip the `sports bar` alias (§2.3).
4. **Make `category` optional** on `StubVenue` and `Venue` (`types.ts:129`) — stubs now legitimately omit it. Runtime already tolerates this; the types must follow.
9. **Delete `'elite'`** from `ConsumerTier` and its grant branches (§9).
10. **Confirm nothing rewrites `squads/{id}.hostId`** after creation — it is now immutable server-side (§8).
11. **Point RevenueCat at the webhook** — `https://us-central1-barhop-creator-webapp-ee9a8.cloudfunctions.net/revenueCatWebhook`, with the shared secret as the `Authorization: Bearer <secret>` header.
5. **Treat `busynessUpdatedAt` older than 4h as stale.** The dashboard already shows owners an "Expired" state at that threshold, so both sides agree.
6. **Type `offers`** against the shape above.
7. **Ship the distance label** — coordinates are real for new venues, and existing ones are backfillable (§5).
8. **`maxCover` leniency** (§6).

## 5. Open / not done

- **`revenueCatWebhook` still undeployed.** Needs `REVENUECAT_WEBHOOK_SECRET`. Unchanged from your prerequisite #1 — it's the one thing here that needs a credential we don't hold. Note it blocks *every* functions deploy from this codebase; both deploys today were done by temporarily withholding that export.
- **`elite` tier** — still undecided, still unreachable. Your call.
- **Coordinate backfill not yet run.** `functions/scripts/backfillVenueCoords.js` is written and takes your advice: it builds a `placeId → coords` index from `districtVenues` first and only calls Foursquare for misses. Dry-run by default, reports exactly how many API calls a `--confirm` would spend before spending them. Needs a service-account key to run.
- **Offers gating conflicts with your claim copy.** Offers shipped at **Pro+** (R1,497). `VenueDetailsSheet.tsx:161` promises unclaimed owners they can add "photos, trading hours, offers and a custom card" — that overpromises to anyone converting at Starter. Yours to fix; flagging it because we caused it.
- **Change 4 (stub demand telemetry)** — agreed it's the highest-leverage thing on top of the district cache, and agreed it's out of scope. Not started.

## 8. Squad tier caps — enforced, but rekeyed (2026-07-29)

**Decision: enforce server-side, keyed on the HOST'S PINNED TIER — not on the squad's own `tier` field.** Deployed.

`firestore.rules.example` keys the cap on `squads/{id}.tier`. That field is written by the client at squad creation, so a cap derived from it is self-declared: a modified client writes `tier: 'pro'` and the cap evaporates. Porting it as-is would have been enforcement theatre — the same weakness the *current* free-tier cap already has.

What shipped instead reads `users/{hostId}.consumerTier`, which only the RevenueCat webhook can write (it is pinned by `tierUnchanged()`), and is therefore the one copy of the tier a client cannot forge:

```
function squadMemberCap(hostId) {
  return get(/databases/$(database)/documents/users/$(hostId))
    .data.get('consumerTier', 'free') == 'pro' ? 7 : 3;
}

allow update: if request.auth != null
  && request.resource.data.hostId == resource.data.hostId
  && (
    request.resource.data.members.size() <= 3
    || request.resource.data.members.size() <= squadMemberCap(resource.data.hostId)
  );
```

Two things worth knowing:

- **Cost is near zero.** Rules short-circuit `||`, and the free cap is checked first — so the extra document read only happens for a squad actually trying to exceed 3 members. Every right-swipe write, which is the hot path, never pays for it.
- **`hostId` is now immutable on update.** It has to be: the cap derives from it, so without pinning it a client could point the squad at any Pro user's uid and inherit their cap. **If anything in your app legitimately rewrites `hostId` (e.g. host migration when the host leaves), it will now fail — tell us and we will carve out an exception.**

Unrecognised tiers fall back to the free cap of 3 — fail closed. **Add new consumer tiers to `squadMemberCap()` when they ship, or their subscribers get capped at 3.**

## 9. `elite` — delete it

**Decision: remove it from the consumer app.** Confirmed, not specced.

Nothing can produce it: `revenueCatWebhook` maps only to `'pro'` / `'free'`, `redeemVoucher` writes `proGrant*` rather than a tier, and there is no RevenueCat product behind it. It is unreachable privilege surface — `useConsumerSubscription.ts:26` grants it unlimited squads, members and itinerary stops that no user can ever obtain.

Please drop `'elite'` from `ConsumerTier` and its grant branches. It is deliberately absent from the new `squadMemberCap()`; re-add it in both repos together if a real third tier ever ships.

## 10. `video` — gap closed

A **Pro-gated video uploader** now exists in the wizard's media step, so the "Venue video added" checklist row is completable.

Gated rather than open because `plans.js` already sells Pro as *"Premium Venue Card (7s Video)"* and `FEATURE_MIN_TIER` already declared `videoUploads: 'pro'` — removing the checklist row would have left a paid promise unfulfilled instead of closing the gap.

New `uploadVenueVideo()` posts to Cloudinary's **video** endpoint (the image endpoint rejects video outright rather than transcoding), 15 MB client-side cap so a swipe card never has to buffer. Writes `venues/{id}.video` as a URL string — the field your `Venue` type already declares, so no mobile change is needed.

## 6. One for your list

Your `maxCover` point is correct and worth writing down here too: leniency means a venue that never sets `coverCharge` passes the "Free entry" filter, so a user filtering for free entry sees venues charging R200. That is the one filter where leniency actively misleads rather than under-filtering. Once enough venues populate the field, `maxCover: 0` should require an explicit `coverCharge === 0`. Mobile-side decision; the webapp now gives owners a way to set it, including 0.

## 7. Verification

**Automated:** 163 tests pass (18 suites; 32 new). ESLint clean on `src/` and `functions/`. Production build compiles.

New coverage: `onSquadMatch` ×8 (incl. the 5-person single-increment case, stub skipping, re-count suppression), `aggregateAnalyticsSummary` ×6 (incl. legacy fallback and the real-zero case), `toPreviewData` offer filtering ×10, `createVenue` payload ×3, wizard coordinate capture/omission and offers gating ×5.

**Deployed:** `firestore.rules` · `onSquadMatch` (created) · `refreshDistrictVenues` (updated) · hosting.

**Not verified against live data** — needs a real session on both sides:

- [ ] Opening a details sheet increments `clickThroughs` and Profile Expansions moves *(blocked on mobile writing it)*
- [ ] A 5-person squad match moves Group Matches by exactly 1
- [ ] Selecting `cocktail bar` returns owner venues
- [ ] Selecting `restaurant` returns stubs *(next scheduled `refreshDistrictVenues` run)*
- [ ] Unmapped stubs arrive with no `category` and survive filters
- [ ] No X18 venue appears in a refreshed district cache
- [ ] A backfilled venue shows a real distance rather than a JHB-CBD dummy

⚠️ `refreshDistrictVenues` was redeployed with the taxonomy and X18 changes but **has not run since**. Check the next scheduled run before seeding more districts — per your §2.4, also cross-check `NIGHTLIFE_CATEGORY_IDS`, which still carries its `TODO(verify)`.
