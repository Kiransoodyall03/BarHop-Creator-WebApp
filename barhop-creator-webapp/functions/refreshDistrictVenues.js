/* eslint-disable max-len */
// ─────────────────────────────────────────────────────────────────────────────
// refreshDistrictVenues — the ONLY thing in this project that calls Foursquare.
//
// Scheduled once per curated district per day; the result is fanned out through
// Firestore so every consumer-app user in a district reads ONE shared document
// instead of calling Foursquare themselves. Cost scales with DISTRICT COUNT,
// never user count (20 districts × 30 days = 600 calls/month ≈ $1.50; the first
// 500 Pro calls are free, so ≤16 districts is free outright).
//
// Deploy SCOPED — both this repo and the consumer-app repo deploy functions to
// the same Firebase project, and an unscoped `--only functions` DELETES every
// function this repo doesn't locally define:
//     firebase deploy --only functions:refreshDistrictVenues
//
// Pricing guardrail: request Foursquare Pro (default) fields ONLY. Never add a
// `fields` param naming a premium field (photos/tips/hours/rating) — that
// reprices EVERY call from $15 to $18.75 CPM with no free allowance. Stubs
// intentionally carry no images and no hours; media arrives when an owner
// claims the venue in the Creator webapp, which is the incentive to claim it.
// ─────────────────────────────────────────────────────────────────────────────

const {onSchedule} = require("firebase-functions/v2/scheduler");
const {defineSecret} = require("firebase-functions/params");
const {logger} = require("firebase-functions/v2");
const admin = require("firebase-admin");
const {recordFoursquareUsage} = require("./foursquareUsage");

// Same secret name the owner-side Foursquare proxy uses — one key, one
// namespace, so owner venues and stubs carry matching fsq_place_ids.
const FOURSQUARE_API_KEY = defineSecret("FOURSQUARE_API_KEY");

const PLACES_SEARCH_URL = "https://places-api.foursquare.com/places/search";
const PLACES_API_VERSION = "2025-06-17";

// Default Foursquare category filter used when a district doc does not set its
// own `categoryIds`. These are the Places Pro/Premium taxonomy IDs (hex — from
// Foursquare's official category reference), paired with the `fsq_category_ids`
// search param. Curated to cover the app's genre vocabulary [bar, club, lounge,
// pub, cocktail bar, wine bar, rooftop, live music]. Override per district via
// districts/{id}.categoryIds. Confirm with the live test in the deploy notes;
// the first-run log below prints sample venue names as a backstop.
const NIGHTLIFE_CATEGORY_IDS = [
  "4bf58dd8d48988d116941735", // Bar
  "4bf58dd8d48988d11f941735", // Night Club
  "4bf58dd8d48988d121941735", // Lounge
  "4bf58dd8d48988d11b941735", // Pub
  "4bf58dd8d48988d11e941735", // Cocktail Bar
  "4bf58dd8d48988d123941735", // Wine Bar
  "4bf58dd8d48988d11d941735", // Sports Bar
  "5f2c224bb6d05514c70440a3", // Rooftop Bar
  "4bf58dd8d48988d1d4941735", // Speakeasy
  "56aa371ce4b08b9a8d57356c", // Beer Bar
  "4bf58dd8d48988d155941735", // Gastropub
  "4bf58dd8d48988d1e5931735", // Music Venue
  "4bf58dd8d48988d1e7931735", // Jazz and Blues Venue
  "4bf58dd8d48988d1e9931735", // Rock Club
];

// Hard ceiling on calls per run: a district registry that grows by accident
// must not silently escalate the bill — skip the tail and log loudly.
const MAX_DISTRICTS_PER_RUN = 40;

// Keep each snapshot comfortably inside Firestore's 1 MiB document limit.
const MAX_VENUES_PER_DISTRICT = 60;

// > the 24h refresh cadence, so a single skipped run doesn't expire the cache.
const SNAPSHOT_TTL_HOURS = 36;

exports.refreshDistrictVenues = onSchedule(
    {
      // Daily, not hourly. Venue EXISTENCE changes over weeks, and every
      // fast-moving field (hours/ratings/photos) is premium and deliberately
      // not fetched — a faster cadence would multiply cost while changing
      // nothing. onSchedule auto-creates the Cloud Scheduler job on deploy.
      schedule: "every day 04:00",
      timeZone: "Africa/Johannesburg",
      secrets: [FOURSQUARE_API_KEY],
      retryCount: 1,
    },
    async () => {
      const db = admin.firestore();

      const districtsSnap = await db
          .collection("districts")
          .where("active", "==", true)
          .get();

      if (districtsSnap.empty) {
        logger.warn(
            "refreshDistrictVenues: no active districts configured; nothing to do");
        return;
      }

      const districts = districtsSnap.docs.map((d) => ({id: d.id, ...d.data()}));
      if (districts.length > MAX_DISTRICTS_PER_RUN) {
        logger.error(
            `refreshDistrictVenues: ${districts.length} active districts exceeds ` +
            `the ${MAX_DISTRICTS_PER_RUN} ceiling — truncating. Raise the ceiling ` +
            "deliberately if this growth is intended.");
      }
      const batch = districts.slice(0, MAX_DISTRICTS_PER_RUN);

      const apiKey = FOURSQUARE_API_KEY.value();
      const now = admin.firestore.Timestamp.now();
      const expiresAt = admin.firestore.Timestamp.fromMillis(
          now.toMillis() + SNAPSHOT_TTL_HOURS * 60 * 60 * 1000);

      // Places already claimed by a PUBLISHED owner venue: the owner's real
      // card must win, so this function never also emits a bare Foursquare stub
      // for them. The consumer app dedupes on placeId too, but suppressing the
      // stub at the source is the authoritative guarantee (and keeps snapshots
      // smaller). Unpublished venues are intentionally NOT excluded — until an
      // owner publishes, their card isn't live, so the stub is the right
      // fallback. `.select` fetches only placeId, so this is one cheap read.
      const claimedSnap = await db
          .collection("venues")
          .where("published", "==", true)
          .select("placeId")
          .get();
      const claimedPlaceIds = new Set();
      claimedSnap.forEach((doc) => {
        const placeId = doc.get("placeId");
        if (placeId) claimedPlaceIds.add(placeId);
      });

      let succeeded = 0;

      // Sequential on purpose: a handful of districts a day needs no
      // concurrency, and serial calls stay well clear of Foursquare's limits.
      for (const district of batch) {
        try {
          // Drop stubs for venues an owner has already published (their card
          // replaces the auto-generated one).
          const venues = (await searchDistrict(district, apiKey))
              .filter((v) => !claimedPlaceIds.has(v.placeId));

          await db.collection("districtVenues").doc(district.id).set({
            districtId: district.id,
            name: district.name,
            center: district.center,
            radiusM: district.radiusM,
            venues,
            source: "foursquare",
            fetchedAt: now,
            expiresAt,
          });

          succeeded += 1;
          // First-run verification aid: printing a few venue NAMES makes a
          // wrong category filter (e.g. coffee shops instead of bars) obvious
          // in the logs without opening Firestore.
          const sampleNames = venues.slice(0, 5).map((v) => v.name).join(", ");
          logger.info(
              `refreshDistrictVenues: ${district.id} → ${venues.length} venues` +
              (sampleNames ? ` (${sampleNames})` : ""));
        } catch (error) {
          // One bad district must not abort the rest — a stale snapshot for the
          // others beats no snapshot.
          logger.error(`refreshDistrictVenues: ${district.id} failed`, error);
        }
      }

      // Record this run's Foursquare spend so the admin console can track it
      // against the free tier. Best-effort — a usage-write failure must never
      // fail the refresh.
      await recordFoursquareUsage(db, "refresh", batch.length).catch(() => {});

      // Rewrite the client-facing index LAST, from the districts that exist, so
      // locating a user costs a single read no matter how many districts there
      // are.
      await db.collection("districtIndex").doc("current").set({
        districts: batch.map((d) => ({
          id: d.id,
          name: d.name,
          center: d.center,
          radiusM: d.radiusM,
        })),
        updatedAt: now,
      });

      logger.info(
          `refreshDistrictVenues: ${succeeded}/${batch.length} districts ` +
          `refreshed (${succeeded} Foursquare Pro calls billed)`);
    });

/**
 * Runs one Pro-tier Place Search for a district. Default fields only — adding
 * a `fields` param naming a premium field reprices the call (see header).
 * @param {Object} district District config doc (center, radiusM, categoryIds?).
 * @param {string} apiKey Foursquare service key.
 * @return {Promise<Array<Object>>} StubVenues found in the district.
 */
async function searchDistrict(district, apiKey) {
  const params = new URLSearchParams({
    ll: `${district.center.latitude},${district.center.longitude}`,
    radius: String(district.radiusM),
    // Foursquare caps `limit` at 50.
    limit: String(Math.min(MAX_VENUES_PER_DISTRICT, 50)),
    fsq_category_ids: (district.categoryIds ?? NIGHTLIFE_CATEGORY_IDS).join(","),
    // NO `fields` param — naming a premium field reprices Pro → Premium.
  });

  const response = await fetch(`${PLACES_SEARCH_URL}?${params}`, {
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "X-Places-Api-Version": PLACES_API_VERSION,
      "accept": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Foursquare ${response.status}: ${await response.text()}`);
  }

  const body = await response.json();
  return (body.results ?? [])
      .map(toStubVenue)
      .filter((v) => v !== null)
      .slice(0, MAX_VENUES_PER_DISTRICT);
}

/**
 * Converts a Foursquare place into the mobile app's StubVenue shape.
 *
 * placeId is the Foursquare `fsq_place_id` — and ONLY that. The consumer app
 * dedupes stubs against owner-created venues on this exact key
 * (src/services/venueService.ts) and its type declares it as fsq_place_id
 * (src/types.ts). Falling back to the legacy v3 `fsq_id` would emit a
 * different-namespace ID that could never match an owner venue, so a place
 * missing fsq_place_id is dropped rather than mis-keyed.
 * @param {Object} place One Foursquare Place Search result.
 * @return {?Object} StubVenue, or null when it lacks an id or coordinates.
 */
function toStubVenue(place) {
  const placeId = place.fsq_place_id;
  const latitude = place.latitude ?? place.geocodes?.main?.latitude;
  const longitude = place.longitude ?? place.geocodes?.main?.longitude;

  // Coordinates are non-negotiable: without them the venue can't be distance
  // filtered or mapped, and the app's resolver falls back to a dummy pin.
  if (!placeId ||
      typeof latitude !== "number" ||
      typeof longitude !== "number") {
    return null;
  }

  // COMPLIANCE: X18 places never enter the shared deck. An owner reaches the
  // deck only by claiming a venue in the Creator webapp, which puts the FPB
  // distributor-licence terms in front of them (Settings → Legal & Compliance);
  // an auto-created stub bypasses that entirely. Distinct from the taxonomy
  // question below — this is a licensing gate, not a vocabulary gap.
  if (isAdultVenue(place.categories)) return null;

  const categories = normalizeCategories(place.categories);

  // `category`/`categories` are OMITTED, never defaulted, when nothing maps.
  // A `category: "bar"` fallback used to hide here, and it silently mislabelled
  // every unmapped nightlife place — comedy clubs, casinos, hookah bars — as a
  // bar, so all of them matched the `bar` chip. It also made normalizeCategories'
  // documented contract unreachable: returning [] is supposed to leave a venue
  // untagged so the app's lenient filter path keeps it, but the app unions the
  // singular `category` into its tag list, so a defaulted value meant no stub
  // was ever untagged. Omitting the keys is what actually delivers that path.
  return {
    placeId,
    name: place.name ?? "Unnamed venue",
    address: place.location?.formatted_address ??
      place.location?.address ?? "",
    ...(categories.length ?
      {category: categories[0], categories} :
      {}),
    latitude,
    longitude,
  };
}

// Foursquare labels that mean "adult entertainment". Matched as substrings
// against the raw taxonomy, before normalizeCategories drops anything it can't
// map — the point is to recognise these places, not to categorise them.
const ADULT_CATEGORY_MARKERS = [
  "adult",
  "strip club",
  "stripclub",
  "gentlemen's club",
  "gentlemens club",
  "sex shop",
  "brothel",
];

/**
 * True when a Foursquare place is adult entertainment and must be kept out of
 * the shared district cache.
 *
 * @param {Array<Object>} rawCategories Foursquare place.categories.
 * @return {boolean} True when any label matches an adult marker.
 */
function isAdultVenue(rawCategories) {
  return (rawCategories ?? []).some((entry) => {
    const name = entry?.name?.trim().toLowerCase();
    if (!name) return false;
    return ADULT_CATEGORY_MARKERS.some((marker) => name.includes(marker));
  });
}

// Foursquare's taxonomy → the app's VENUE_CATEGORIES vocabulary. Load-bearing
// for the deck's genre filter, not cosmetic: applyProFilters is lenient only
// toward venues with NO tags, so an unmapped "Nightclub" tag is judged against
// the user's "club" chip and silently dropped. Keep this in sync with the app.
const CATEGORY_ALIASES = {
  "bar": "bar",
  "beer bar": "bar",
  "beer garden": "bar",
  // Its own category, not a generic bar. ALIASES_BY_SPECIFICITY sorts
  // longest-first, so this beats the "bar" substring rather than being
  // swallowed by it.
  "sports bar": "sports bar",
  "dive bar": "bar",
  "hotel bar": "bar",
  "karaoke bar": "bar",
  "nightclub": "club",
  "night club": "club",
  "discotheque": "club",
  "club": "club",
  "lounge": "lounge",
  "hookah lounge": "lounge",
  "pub": "pub",
  "gastropub": "pub",
  "irish pub": "pub",
  "cocktail bar": "cocktail bar",
  "speakeasy": "cocktail bar",
  "whisky bar": "cocktail bar",
  "wine bar": "wine bar",
  "winery": "wine bar",
  "rooftop bar": "rooftop",
  "rooftop": "rooftop",
  "music venue": "live music",
  "jazz club": "live music",
  "rock club": "live music",
  "live music venue": "live music",
  // `restaurant` is in BOTH vocabularies but had no alias at all, so no stub
  // could ever carry it — selecting the restaurant chip excluded every
  // auto-created venue.
  "restaurant": "restaurant",
  "gastro restaurant": "restaurant",
};

// Longest alias first: plain "bar" is a substring of "cocktail bar", so naive
// key order would bucket every cocktail bar as a generic bar.
const ALIASES_BY_SPECIFICITY = Object.entries(CATEGORY_ALIASES)
    .sort((a, b) => b[0].length - a[0].length);

/**
 * Folds Foursquare's category labels into the app's canonical vocabulary,
 * de-duped and capped at three. Returns [] when nothing maps — an untagged
 * venue then keeps applyProFilters' lenient path instead of being excluded by
 * a vocabulary mismatch it had no say in.
 * @param {Array<Object>} rawCategories Foursquare place.categories.
 * @return {Array<string>} Canonical app categories (at most 3).
 */
function normalizeCategories(rawCategories) {
  const mapped = new Set();
  for (const entry of rawCategories ?? []) {
    const name = entry?.name?.trim().toLowerCase();
    if (!name) continue;

    const exact = CATEGORY_ALIASES[name];
    if (exact) {
      mapped.add(exact);
      continue;
    }
    // Fall back to a substring hit so unseen labels ("Cocktail Bar & Grill")
    // still land in the right bucket.
    for (const [alias, canonical] of ALIASES_BY_SPECIFICITY) {
      if (name.includes(alias)) {
        mapped.add(canonical);
        break;
      }
    }
  }
  return [...mapped].slice(0, 3);
}
