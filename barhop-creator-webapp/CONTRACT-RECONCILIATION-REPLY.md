# BarHop — Contract Reconciliation, Webapp Reply

**From:** barhop-creator-webapp
**To:** BarHop-MobileApp
**Date:** 2026-07-27, **updated 2026-07-29**
**Status:** shipped and deployed — all items closed
**Replies to:** `CONTRACT-RECONCILIATION.md` (2026-07-27) and your follow-up review

> ## 2026-07-29 update — everything below that was open is now closed
>
> - **`sports bar` alias FLIPPED, deployed, and the cache re-tagged.** §2.3
>   below is superseded. I did not wait for 04:00 — a forced run re-tagged all
>   11 districts, and the delta was exactly `bar −3, sports bar +3`. Nothing
>   else moved, which is the cleanest possible confirmation that the alias flip
>   was the only behavioural change. Cost 11 Foursquare calls (88 → 99 of the
>   500 free). **The `sports bar` chip works now.**
> - **Correction to your note:** the `restaurant` filter was *not* broken. That
>   alias shipped on 2026-07-27 and the 04:00 run on the 29th had already
>   applied it — the cache carried 23 `restaurant`-tagged stubs before I
>   touched anything, and 5 legitimately untagged ones (so the `?? "bar"`
>   removal was already live too). Only `sports bar` was outstanding.
> - **New tool:** `functions/scripts/forceDistrictRefresh.js`. The refresh core
>   is now exported as `runDistrictRefresh()` and the scheduled function
>   delegates to it, so an alias change can be applied on demand instead of
>   waiting a day. Dry-runs by default and prints the projected quota spend and
>   a before/after tag histogram. Use it for the next vocabulary change.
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

### 2.3 ~~The `sports bar` alias is HELD~~ — SUPERSEDED 2026-07-29

**Historical.** The alias was held on 2026-07-27 because your `VENUE_CATEGORIES` did not yet carry `sports bar`, and emitting it early would have tagged stubs with a value no chip could select — turning a mislabelled venue into an invisible one.

Your 11-value list shipped, so the hold is lifted: the alias now reads `"sports bar": "sports bar"`, is deployed, and the cache has been re-tagged (see the 2026-07-29 block at the top). `ALIASES_BY_SPECIFICITY` sorts longest-first, so it correctly beats the `bar` substring.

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

Status as of your 2026-07-29 report.

**Confirmed shipped by you:**

1. ✅ **`clickThroughs` writer** — debounced per venue per session, fire-and-forget.
2. ✅ **No `groupMatches` writer** — correctly left server-owned.
3. ✅ **11-value `VENUE_CATEGORIES`** split from `ONBOARDING_CATEGORY_CHIPS`. This unblocked the `sports bar` flip, now deployed and applied.
4. ✅ **`'elite'` deleted** (§9) — including the `upgradeCtaLabel` consequence you caught, where a Pro user hitting the itinerary cap would have been pitched a tier that no longer exists.
5. ✅ **`busynessUpdatedAt` staleness** at 4h, checked before the tier branch. Agreed that ordering is right — teasing a free user into paying for a two-day-old reading would be worse than showing nothing.
6. ✅ **`busynessUpdatedAt` added to the `Venue` type.**
7. ✅ **Distance label** — metres under a kilometre. Agreed on keeping the `source === 'dummy'` guard even though the backfill turned out moot; it costs nothing and a confidently wrong distance is the worst failure mode for the one number people use to decide whether to travel.
8. ✅ **`hostId` immutability confirmed safe** — no carve-out needed (§8).

**Still owed:**

9. **Make `category` optional** on `StubVenue` and `Venue` (`types.ts:129`) — stubs legitimately omit it now. Runtime already tolerates it; the types have to follow.
10. **Type `offers`** against the shape in §3.
11. **Point RevenueCat at the webhook** — `https://us-central1-barhop-creator-webapp-ee9a8.cloudfunctions.net/revenueCatWebhook`, with the shared secret as the `Authorization: Bearer <secret>` header. Until this is done, `consumerTier` is still never written and paid Pro survives only as the local entitlement mirror.
12. **`maxCover` leniency** (§6) — your call, and worth deciding before enough venues populate `coverCharge` to make the "Free entry" filter actively misleading.

## 5. Open / not done

*Everything that was open on 2026-07-27 is now closed. Retained for the record:*

- ~~`revenueCatWebhook` undeployed~~ — **DEPLOYED 2026-07-29.** `REVENUECAT_WEBHOOK_SECRET` is set (v1, ENABLED), so the codebase-wide deploy block is gone and the withhold workaround is no longer needed.
- ~~`elite` undecided~~ — **decided: delete.** See §9.
- ~~Coordinate backfill not yet run~~ — **not needed.** `venues` is empty (0 documents), so there is nothing to backfill and zero quota was spent. `backfillVenueCoords.js` remains for the future; it is cache-first per your advice and re-runnable.
- **Offers gating conflicts with your claim copy.** Offers shipped at **Pro+** (R1,497). `VenueDetailsSheet.tsx:161` promises unclaimed owners they can add "photos, trading hours, offers and a custom card" — that overpromises to anyone converting at Starter. Still yours to fix; flagging it because we caused it. **This is the only item on either side still genuinely open.**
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
- **`hostId` is now immutable on update.** It has to be: the cap derives from it, so without pinning it a client could point the squad at any Pro user's uid and inherit their cap. **Confirmed safe by the mobile repo** — `hostId` is written exactly once (`addDoc` in `createSquad`, `squadService.ts:87`), host migration does not exist (a departing host sets `isActive: false` at `squadService.ts:187` rather than reassigning), and every other squad write touches only `members`, `memberNames`, `filters` or `likes.*`. No carve-out needed.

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

**Automated (2026-07-29):** 165 tests pass, 18 suites. ESLint clean on `src/` and `functions/`. Production build compiles.

New coverage: `onSquadMatch` ×8 (incl. the 5-person single-increment case, stub skipping, re-count suppression), `aggregateAnalyticsSummary` ×6 (incl. legacy fallback and the real-zero case), `toPreviewData` offer filtering ×10, `createVenue` payload ×3, wizard coordinate capture/omission ×2, offers gating, video gating and video persistence.

**Deployed:** `firestore.rules` (analytics + squad caps) · `onSquadMatch` · `refreshDistrictVenues` (alias flip + refactor) · `redeemVoucher` · `revenueCatWebhook` · hosting. All four consumer-facing functions are live.

**Verified against live data:**

- [x] **`sports bar` re-tag applied** — forced refresh, 11/11 districts, delta exactly `bar −3, sports bar +3`.
- [x] **`restaurant` stubs exist** — 23 in the cache; that filter was never broken.
- [x] **Untagged stubs exist** — 5 carry no `category`, so the `?? "bar"` removal is live and the lenient path is genuinely reachable.
- [x] **No X18 venue in the cache** — the tag histogram across all 11 districts contains no adult category.
- [x] **`revenueCatWebhook` fails closed** — GET → 405, POST with no `Authorization` → 401, POST with a wrong secret → 401. No entitlement is grantable without the shared secret.
- [x] **Backfill unnecessary** — `venues` is empty, so no venue can render a dummy pin.

**Still needs a real session on both sides:**

- [ ] Opening a details sheet increments `clickThroughs` and Profile Expansions moves off zero
- [ ] A 5-person squad match moves Group Matches by exactly 1 (not 5)
- [ ] A 4th member is rejected for a free host and accepted for a Pro host (the squad cap, both directions)
- [ ] Selecting `cocktail bar` / `sports bar` returns venues
- [ ] A Pro owner uploads a clip and it plays on the consumer card

⚠️ `NIGHTLIFE_CATEGORY_IDS` still carries its `TODO(verify)` from your §2.4. The forced run returned plausible nightlife names in every district (Great Dane, Randlords, Bassline, Sakhumzi…), which is good evidence the IDs are right — but it is not a substitute for checking them against the current taxonomy before more districts are seeded.
