# BarHop — UX/UI Deep Research & Feature Expansion

**Date:** 2026-08-07
**Scope:** `BarHop-Creator-WebApp` (B2B creator dashboard) + `BarHop-MobileApp` (consumer swipe app), plus external research on swipe mechanics, group-decision UX, and gamified tie-breaking.
**Purpose:** identify where the product's *feel* lags its *function*, and propose a prioritized expansion plan focused on swipe animation, venue card treatments, and group-vote tie resolution.

---

## 0. Executive summary

Both apps are functionally complete and architecturally clean. The gap is almost entirely **expressive**: the swipe deck is mechanically correct but emotionally flat, the premium card treatments an owner pays for are **invisible in the app that matters**, and the group-voting model has **no defined behaviour when the squad disagrees** — the single most common real-world outcome.

Three findings dominate everything else:

| # | Finding | Severity |
|---|---------|----------|
| **F1** | `cardBorderStyle` is authored, tier-gated and previewed in the webapp — and **never read by the mobile app**. Pro venues pay for a border no consumer ever sees. | 🔴 Critical — paid feature not delivered |
| **F2** | Squad consensus is **unanimous-only** (`likes.length >= members.length`). There is no tie-break, no timeout, no "closest thing to agreement" path. A 4-person squad where 3 like a bar produces *nothing*. | 🔴 Critical — core loop dead-ends |
| **F3** | **Zero haptics** anywhere in the mobile app, no sound, no celebration motion. The match modal is a `Modal animationType="fade"`. | 🟠 High — retention/feel |

Everything below expands on these plus a broader improvement backlog.

---

## 1. Current-state map

### 1.1 Mobile — the swipe surface

**`src/components/SwipeDeck.tsx`** (Reanimated 4 + Gesture Handler)

What it does well:
- Gesture logic is fully on the UI thread (`worklet` + `runOnUI`), no JS-thread coupling.
- `activeOffsetX([-16,16])` / `failOffsetY([-28,28])` correctly reserves vertical space for the swipe-up details fling and taps for media cycling. This is a genuinely well-tuned gesture arbitration.
- `Gesture.Race(flingUp, pan)` is the right composition.
- Ad-card compliance is thoughtfully handled — stamps and swipe-up disabled over `NativeAdCard`.
- Pro Rewind walks back past ad slots and re-enters with a spring.

What is thin:
- **Only two cards render** (`topItem`, `nextItem`). There is no depth stack, so the deck reads as "a card on a card" rather than a physical pile.
- **Rotation is linear** — `interpolate(translateX, [-W,0,W], [-12,0,12])` with no transform origin shift. Real card physics rotate about the *grab point*; a card grabbed at the bottom should pivot more.
- **`translateY` is tracked but unused for feedback** — no arc, no lift, no shadow response.
- **Fly-off is `withTiming(240ms)` with no velocity carry-over.** A hard fling and a lazy drag exit at the identical speed, which is the single most noticeable "cheapness" tell in a swipe deck.
- **LIKE/NOPE stamps are static text** with linear opacity. No scale-in, no rotation settle.
- `nextCardStyle` interpolates on `Math.abs(translateX)` only — the card below doesn't respond to a vertical drag.
- **No haptics at any point**: not at threshold crossing, not at commit, not on match.

**`src/components/VenueCard.tsx`**
- Stories-style media progress bar, live open/closed badge, distance, verified check, unclaimed chip, Vibe Check badge. Content-rich and well-composed.
- Border is **hardcoded**: `borderWidth: 1, borderColor: colors.border`. → **F1**.
- Media transitions are instant `setState` swaps — no crossfade, no progress-bar fill animation.
- Uses emoji as UI (`🍸` fallback, `📍` before address) which conflicts with the project's heroicons-only rule on the webapp side.

### 1.2 Mobile — the group-vote surface

**`src/types.ts`**
```ts
export function isVenueMatched(squad: Squad, venueId: string): boolean {
  const likes = squad.likes?.[venueId] ?? [];
  return squad.members.length >= 2 && likes.length >= squad.members.length;
}
```
Unanimity, evaluated client-side, on a `likes: { [venueId]: uid[] }` map.

**`src/services/squadService.ts`** — PIN join (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, no ambiguous glyphs — nice touch), transactional capacity check, host-owned filters shared to all members so decks stay identical for consensus, `removeSquadLike` to prevent phantom matches after a Rewind.

**`src/screens/SquadScreen.tsx`** — lobby with PIN, member avatars, host badge, multi-squad switcher.

The hole: **`onDeckEmpty` → `allSwiped` → "No more venues tonight"**. If the squad exhausted the deck without unanimity, the app says *nothing about the near-misses*. The likes map contains a full preference profile (who liked what, how many liked each venue) and it is thrown away.

### 1.3 Webapp — creator side

- `CreateVenue.js` → `BorderStyleGrid` with three options (`default`, `neon-glow`, `gold-trim`), gated by `customBorders: 'pro'` in `useSubscription.js`.
- `VenueCardPreview.js` → `CARD_BORDER_CLASSES` applies `ring-2 ring-primary shadow-glow-primary` / `ring-2 ring-[#FFB84D] shadow-glow-gold`.
- The preview subtree is pinned `dark` to emulate the consumer app — good discipline.
- `venueService.js` persists `cardBorderStyle: venueData.cardBorderStyle || 'default'`.

So the chain **authoring → validation → persistence → webapp preview** is complete, and **consumer rendering** is missing. The owner sees the glow in the dashboard preview and assumes it ships.

### 1.4 Shared design system

`src/theme/colors.ts` (mobile) is an explicit port of the webapp's Tailwind tokens — "Neon Sunset": coral `#FF4D6D`, gold `#FFB84D`, plum surfaces. Light and dark both defined mobile-side. Note the webapp retired light/dark theming (fixed brand palette) while the mobile app kept both — worth a deliberate decision rather than drift.

---

## 2. External research

### 2.1 Swipe mechanics & animation

Consensus across current React Native guidance: animation for anything the user directly touches belongs on the UI thread via Reanimated worklets — which BarHop already does. The differentiators at this point are **velocity-aware exits, spring physics tuning (stiffness/damping/mass), and haptic feedback**, with `expo-haptics` the standard recommendation. Reanimated 4 adds feature flags for further optimization. ([Widlarz Group — Quibi swipe recreation](https://www.thewidlarzgroup.com/blog/recreating-quibis-cards-swipe-animation-with-react-native-and-reanimated), [react-native-swipeable-card-stack](https://github.com/antoine-cottineau/react-native-swipeable-card-stack), [Reanimated 3 performance guide](https://dev.to/erenelagz/react-native-reanimated-3-the-ultimate-guide-to-high-performance-animations-in-2025-4ae4))

### 2.2 Accessibility — this is a real risk

WCAG 2.2 **SC 2.5.7 (Dragging Movements, Level AA)** requires that any drag-operated function also be operable with a single-pointer action. The canonical example is exactly a carousel/card stack: *swipe, and also provide previous/next buttons*. Multi-touch or path-based gestures do **not** count as alternatives. ([Sparkbox](https://sparkbox.com/foundry/understanding_implementing_wcag_dragging_movements_accessibility), [wcag22aa.org](https://wcag22aa.org/new-criteria/dragging-movements/), [Appt.org](https://appt.org/en/guidelines/wcag/success-criterion-2-5-7))

BarHop **passes** for like/nope — the ✕/♥ buttons drive the identical animation through `SwipeDeckHandle`. BarHop **fails** for *swipe-up-for-details*, which is fling-only with no button equivalent. That is a one-component fix (see R1.6).

### 2.3 Group decision & tie-breaking

The category has settled into three recognisable patterns:
1. **Real-time polling** — create, share a link, watch votes land live (*TieBreaker*).
2. **Finger-on-screen randomisers** — everyone holds a finger, one is chosen with visual flourish; supports up to 8 touches with auto player detection (*TouchGO*, *Finger Picker*).
3. **Wheels / roulette** — often two-stage (cuisine → restaurant), explicitly marketed as the "takeout tie-breaker".

([TieBreaker](https://apps.apple.com/us/app/tiebreaker-social-polling/id6739764887), [TouchGO](https://apps.apple.com/us/app/touchgo-group-decision-game/id1480199713), [Finger Picker](https://spark.mwm.ai/us/apps/finger-picker/1632641308), [Food Wheel](https://gospinwheel.com/what-to-eat))

The insight for BarHop: pattern 2 is **co-located and physical** — everyone reaches for one phone. That is exactly the BarHop situation (a squad standing together deciding where to go next), and no nightlife app owns it.

### 2.4 Monetization & gamification precedent

Tinder's ARPU growth is attributed to artificial scarcity plus gamified nudges: Super Likes rationed (1/day free, 5 premium), "you're almost out of likes" alerts, streak-based rewards, Rewind and unlimited swipes as the entry paid tier, Boost as visibility. ([AppMakers](https://appmakersla.com/blog/popular-apps/how-tinder-monetizes/), [Tinder subscription tiers](https://tinder.com/feature/subscription-tiers/), [Appsinsight](https://appsinsight.co/best-monetization-strategies-for-dating-apps-like-tinder-in-2025/))

BarHop already has the scaffolding: `FREE_SWIPES_PER_SESSION = 15`, `OutOfSwipesModal` with rewarded ads, Rewind as Pro. What is missing is the **positive** side — nothing rewards engagement, only restricts it.

### 2.5 Firestore as a realtime game backend

Reported characteristics: 2–10 players fine; 10–20 players shows 0.5–2s lag; 20+ hits document contention. Turn-based / low-tick designs are the safe class — synchronization once per turn, latency tolerable, but **race conditions matter**. Recommended hybrid: RTDB for ephemeral state, Firestore for persistence. ([Flutter docs](https://docs.flutter.dev/cookbook/games/firestore-multiplayer), [paddo.dev](https://paddo.dev/blog/flutter-real-time-multiplayer-firebase/))

**Direct implication for mini-games:** BarHop squads cap at ~7 members (Pro), so Firestore is viable — **but only for low-tick designs**. A reflex-based real-time game (tap fastest) will feel broken. Design tie-breakers as *commit-once-per-player* or *single-device* games. This is the most important constraint in this document for the mini-game work.

---

## 3. Recommendations

Ordered by (impact ÷ effort). Effort: S ≈ hours, M ≈ 1–3 days, L ≈ a week+.

### R1 — Swipe feel ("make it expensive")

**R1.1 — Velocity-carried exit** · S · 🔴
Replace `withTiming(sign * OFFSCREEN_X, {duration: 240})` with `withDecay({velocity: event.velocityX, ...})` or `withSpring` seeded from gesture velocity. A hard fling should *snap* off; a slow push should *slide*. Single biggest perceived-quality win in the file.

**R1.2 — Haptics** · S · 🔴
Add `expo-haptics`:
- `ImpactFeedbackStyle.Light` when `|translateX|` first crosses `SWIPE_THRESHOLD` (fire once per gesture — latch a shared value).
- `ImpactFeedbackStyle.Medium` on commit.
- `NotificationFeedbackType.Success` on match.
- `Selection` on media-slide tap.
Call via `runOnJS` from the worklet.

**R1.3 — Depth stack** · S
Render 3 cards, not 2, with a scale/translateY ladder (`0.94 / 0.88`, `14 / 26`) and progressive opacity. Costs one array slice; reads as a physical pile.

**R1.4 — Grab-point rotation** · M
Capture `event.y` on gesture start; rotate about a transform origin derived from it. Grab the bottom of the card, it pivots harder — this is the detail that makes a deck feel like *paper*.

**R1.5 — Stamp choreography** · S
Scale `0.8 → 1.0` with a slight overshoot spring alongside the opacity ramp, plus a small counter-rotation settle. Currently they just fade.

**R1.6 — Accessible details affordance** · S · ⚠️ compliance
The "Swipe up for details" hint is currently `pointerEvents="none"`. Make it a real `Pressable` calling the same `onSwipeUp` handler, with `accessibilityRole="button"`. Closes the WCAG 2.5.7 gap.

**R1.7 — Media crossfade + progress fill** · S
Animate the media swap (150ms opacity crossfade) and animate the active progress segment filling rather than hard-switching.

### R2 — Venue card treatments ("make Pro visible")

**R2.1 — Render `cardBorderStyle` in the mobile app** · S · 🔴 **Ship this first.**
`VenueCard.tsx` must read `venue.cardBorderStyle` and map it to the same two treatments the webapp previews:
```ts
const BORDER_TREATMENTS = {
  'neon-glow': { borderColor: colors.primary, borderWidth: 2,
                 shadowColor: colors.primary, shadowOpacity: 0.55, shadowRadius: 18 },
  'gold-trim': { borderColor: '#FFB84D',      borderWidth: 2,
                 shadowColor: '#FFB84D',      shadowOpacity: 0.55, shadowRadius: 18 },
};
```
Match the webapp's `shadow-glow-primary` / `shadow-glow-gold` values so the owner's preview is honest. Note: iOS honours `shadow*` on a view with `overflow:'hidden'` children only if the shadow sits on a **wrapper**, and Android needs `elevation` — the glow likely needs an outer wrapper view in `SwipeDeck.cardWrap`, not on `styles.card` itself.

**R2.2 — Animated borders** · M
Once R2.1 lands, `neon-glow` can *breathe* (a slow 2.5s opacity/radius pulse via `withRepeat`), and a new **`aurora`** tier could run a rotating conic gradient border (Skia or a masked `LinearGradient` ring). This is a natural Enterprise-tier upsell and gives the webapp's `BORDER_STYLES` array room to grow — remember the keys persist to Firestore and must never be renamed.

**R2.3 — Sponsored / boosted card treatment** · M
A distinct, honest treatment for a paid-placement card (label + treatment, never a disguised ad) — the direct analogue of Tinder Boost, and a revenue line that needs no new billing surface beyond the existing tiers.

**R2.4 — Card back / detail transition** · M
Currently swipe-up opens a separate `VenueDetailsSheet`. A shared-element expansion from the card into the sheet would make the two feel like one object.

### R3 — Group voting & tie-break mini-games

**This is the biggest product opportunity in the codebase.** Nothing currently handles disagreement.

**R3.1 — Model the near-miss first** · M · 🔴 *Prerequisite for everything else in R3.*
Before any game exists, the deck-exhausted state must stop saying "No more venues tonight" and start saying **"Nobody agreed on everything — but 3 of you liked The Tiger's Milk."** The data is already there in `squad.likes`. Add a derived selector:
```ts
export function rankSquadCandidates(squad: Squad) {
  return Object.entries(squad.likes ?? {})
    .map(([venueId, uids]) => ({ venueId, count: uids.length }))
    .filter(c => c.count >= 2)
    .sort((a, b) => b.count - a.count);
}
```
Ship this alone and the squad loop stops dead-ending. Everything below is decoration on top of it.

**R3.2 — The tie-break arena** · M
When the deck exhausts with no unanimous match, present the top 2–4 candidates from R3.1 in a "Final Round" screen, hosted on the squad doc:
```
squads/{id}.tieBreak = {
  status: 'open' | 'resolved',
  candidates: [venueId],
  game: 'roulette' | 'finger' | 'runoff',
  seed: number,          // server-set, so every device animates identically
  winner: venueId | null,
  resolvedAt: Timestamp,
}
```
The **`seed`** field is the key architectural idea: a shared seed means each device runs the *same deterministic animation locally* and lands on the same result — no per-frame syncing, so §2.5's Firestore latency ceiling never bites.

**R3.3 — Mini-game #1: "Last Call" roulette** · M · *recommended first game*
A spinning wheel of the tied venues. Host taps spin → writes `seed` + `status: 'resolved'` + `winner` in one transaction → **every member's wheel animates from the same seed and stops on the same slice**, simultaneously, with haptic ticks per segment crossed. Low-tick, race-free, dramatic. Reuses `MatchModal`'s celebration as the payoff.

**R3.4 — Mini-game #2: "Hands In"** · M
The TouchGO pattern, single-device: everyone puts a finger on the host's phone, a ring pulses under each touch, and after 3s one is chosen. Zero network involvement, maximum social energy, and it *fits the physical moment* (a group huddled on a pavement). Pure client-side — arguably the cheapest game to build and the most on-brand.

**R3.5 — Mini-game #3: "Run-off"** · M
A second, short swipe round restricted to the tied candidates, with a live "3 of 4 have voted" ribbon. Falls back to R3.3 if the run-off also ties. This is the "serious" option for squads who don't want randomness deciding.

**R3.6 — Live vote presence** · S
During normal swiping, show tiny member avatars on the card for those who have already liked *this* venue ("Thabo + 1 like this"). The `likes` map already supports it, `memberPhotos` is already denormalized on the squad doc, and it converts a solo-feeling activity into a visibly social one. High impact for the effort.

**R3.7 — Veto / super-like** · S
One "Absolutely Not" veto per member per session (kills a venue for the whole squad) and/or a "Must Go" super-like weighted x2 in R3.1's ranking. Both map directly onto proven monetization primitives (§2.4) and both are trivial additions to the likes model.

### R4 — Broader UX improvements

**R4.1 — Celebrate the match properly** · S
`MatchModal` is a fade. It deserves: confetti or a coral/gold particle burst, a spring-scaled card entry, success haptic, and — critically — a **primary action that isn't "Keep Swiping"**. "Add to tonight's plan" (the itinerary already exists) or "Open in Maps" (`deepLinks.ts` already exists) should be the hero button.

**R4.2 — Empty & error states** · S
"No more venues tonight" is a dead end. Offer: widen the area (`AreaSelectorScreen` exists), relax filters (show which filter is excluding the most venues), or review liked venues.

**R4.3 — Streaks & positive reinforcement** · M
The app only ever *restricts* (15 swipes, out-of-swipes modal). Add earned rewards: a check-in streak, "first to try a newly-listed venue", a squad's Nth match. Cheap retention, and it gives the rewarded-ad surface a carrot to sit beside the stick.

**R4.4 — Retire emoji as UI** · S
`🍸` media fallback, `📍` address prefix, `🍻`/`🕺` in `SquadScreen`, `🎉` in `MatchModal`. The webapp already enforces heroicons-only; the mobile app has `@expo/vector-icons` (Ionicons) throughout and should match. Emoji render inconsistently across OS versions and read as placeholder-grade.

**R4.5 — Skeleton loading for the deck** · S
`ActivityIndicator` → a shimmering card-shaped skeleton. The deck is the app's entire first impression.

**R4.6 — Onboarding coach marks** · S
A one-time animated ghost hand demonstrating left/right/up on the first deck. The swipe-up gesture in particular is currently discoverable only via a small text hint.

**R4.7 — Webapp: preview fidelity** · S
Once R2.1 ships, keep `CARD_BORDER_CLASSES` and the mobile `BORDER_TREATMENTS` visually reconciled, and consider a "this is how your card looks in the app" side-by-side including the swipe animation. It is the strongest possible upgrade argument at the point of sale.

**R4.8 — Webapp: creator-side vibe controls** · M
`currentBusyness` / `busynessUpdatedAt` drive the Vibe Check badge but decay after 4h with nothing prompting the owner to refresh. A dashboard nudge ("your vibe reading is stale — 2 taps to update") keeps the consumer-side badge alive, which is what makes it worth paying for.

---

## 4. Suggested sequencing

| Phase | Contents | Rationale |
|-------|----------|-----------|
| **1 — Integrity** (days) | R2.1, R1.6 | Deliver the paid feature that isn't delivered; close the WCAG gap. Both are small and both are *obligations*. |
| **2 — Feel** (1 week) | R1.1, R1.2, R1.3, R1.5, R4.1, R4.4, R4.5 | The whole app feels twice as expensive for a week of work, no new data model. |
| **3 — Social** (1–2 weeks) | R3.1, R3.6, R3.7 | Fix the dead-end in the core loop and make squad mode visibly social. R3.1 is the prerequisite. |
| **4 — Games** (2 weeks) | R3.2, R3.3, R3.4 | The differentiator. Only build on top of a working R3.1. |
| **5 — Premium surface** (ongoing) | R2.2, R2.3, R4.3, R4.7, R4.8 | New revenue and retention, once the base feels right. |

---

## 5. Cross-repo contract changes implied

Anything here touching `Venue` or `Squad` is a **two-repo change** — `BarHop-Creator-WebApp/src/types.ts` and `BarHop-MobileApp/src/types.ts` are maintained as verbatim copies.

| Change | Repos | Notes |
|--------|-------|-------|
| Render `cardBorderStyle` (R2.1) | mobile only | No schema change — the field already exists and is already written. |
| New border keys, e.g. `aurora` (R2.2) | both | Keys persist to Firestore; **never rename existing keys**. Also needs a `useSubscription.js` gate. |
| `squads/{id}.tieBreak` (R3.2) | both + `firestore.rules` | Host-writable; members read-only. `seed` must be host- or server-set, never client-derived per device. |
| Veto / super-like (R3.7) | both + rules | Extend the `likes` model rather than adding a parallel map, so `isVenueMatched` stays the single source of truth. |
| Match analytics for the new states | both + functions | `onSquadMatch` currently fires on unanimity only; a tie-break resolution is a different event worth tracking separately. |

---

## Sources

- [Recreating Quibi's cards swipe animation with React Native and Reanimated — Widlarz Group](https://www.thewidlarzgroup.com/blog/recreating-quibis-cards-swipe-animation-with-react-native-and-reanimated)
- [react-native-swipeable-card-stack](https://github.com/antoine-cottineau/react-native-swipeable-card-stack)
- [React Native Reanimated 3: high-performance animations guide](https://dev.to/erenelagz/react-native-reanimated-3-the-ultimate-guide-to-high-performance-animations-in-2025-4ae4)
- [Understanding and Implementing WCAG 2.2 2.5.7: Dragging Movements — Sparkbox](https://sparkbox.com/foundry/understanding_implementing_wcag_dragging_movements_accessibility)
- [Dragging Movements — WCAG 2.2 SC 2.5.7 (AA)](https://wcag22aa.org/new-criteria/dragging-movements/)
- [Success Criterion 2.5.7 — Appt.org](https://appt.org/en/guidelines/wcag/success-criterion-2-5-7)
- [TieBreaker — Social Polling](https://apps.apple.com/us/app/tiebreaker-social-polling/id6739764887)
- [TouchGO: Decision Maker / Group Decision Game](https://apps.apple.com/us/app/touchgo-group-decision-game/id1480199713)
- [Finger Picker — social decision maker](https://spark.mwm.ai/us/apps/finger-picker/1632641308)
- [Food Wheel — What to Eat Random Picker](https://gospinwheel.com/what-to-eat)
- [From Swipes to Subscriptions: How Tinder Monetizes](https://appmakersla.com/blog/popular-apps/how-tinder-monetizes/)
- [Tinder Subscription Tiers](https://tinder.com/feature/subscription-tiers/)
- [Monetization Strategies for Dating Apps 2025](https://appsinsight.co/best-monetization-strategies-for-dating-apps-like-tinder-in-2025/)
- [Add multiplayer support using Firestore — Flutter docs](https://docs.flutter.dev/cookbook/games/firestore-multiplayer)
- [Building Real-Time Multiplayer with Firebase: What Works and What Doesn't](https://paddo.dev/blog/flutter-real-time-multiplayer-firebase/)
