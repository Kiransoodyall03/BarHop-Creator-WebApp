// backfillVenueCoords.js — give pre-existing owner venues real coordinates.
//
// Venues created before the wizard started capturing geometry have a placeId
// but no latitude/longitude. The consumer app's resolver treats that as "no
// pin" and falls back to a deterministic dummy ~3 km around the Johannesburg
// CBD — so every one of those venues is mapped to a fictional location, and
// the app's distance filter is filtering on that fiction. This resolves them
// once, after which the wizard keeps new venues correct on its own.
//
// ── Quota ───────────────────────────────────────────────────────────────────
// Foursquare's free Pro allowance is 500 calls/month and refreshDistrictVenues
// already draws on it (districts × 30 days). So this script resolves from the
// districtVenues CACHE first: stubs are keyed by the same fsq_place_id an owner
// venue carries — that shared key is the whole point of placeId — and they
// already store latitude/longitude. Only cache misses cost an API call.
//
// ── Where to run it ─────────────────────────────────────────────────────────
// Uses the Firebase Admin SDK. Point GOOGLE_APPLICATION_CREDENTIALS at a
// service-account key (Windows path with forward slashes, NOT Git Bash /c/...):
//
//    export GOOGLE_APPLICATION_CREDENTIALS="C:/Users/humai/keys/admin.json"
//    export FOURSQUARE_API_KEY="..."       # only needed if there are misses
//    node backfillVenueCoords.js            # DRY RUN — reports, writes nothing
//    node backfillVenueCoords.js --confirm  # write the resolved coordinates
//    node backfillVenueCoords.js --confirm --no-api   # cache only, never call
//
// Re-runnable: venues that already have numeric coordinates are skipped, so a
// second run only picks up whatever the first could not resolve.

const admin = require("firebase-admin");
admin.initializeApp();
const db = admin.firestore();

const args = process.argv.slice(2);
const CONFIRM = args.includes("--confirm");
const NO_API = args.includes("--no-api");

const FSQ_LOOKUP_URL = "https://places-api.foursquare.com/places";
const FSQ_API_VERSION = "2025-06-17";

/**
 * Builds fsq_place_id → {latitude, longitude} from every cached district
 * snapshot. One read per district, and it usually covers most venues.
 *
 * @return {Promise<Map<string, {latitude: number, longitude: number}>>} Index.
 */
async function buildCacheIndex() {
  const index = new Map();
  const snap = await db.collection("districtVenues").get();

  for (const doc of snap.docs) {
    for (const stub of doc.data().venues || []) {
      if (
        stub.placeId &&
        typeof stub.latitude === "number" &&
        typeof stub.longitude === "number" &&
        !index.has(stub.placeId)
      ) {
        index.set(stub.placeId, {
          latitude: stub.latitude,
          longitude: stub.longitude,
        });
      }
    }
  }
  return index;
}

/**
 * Resolves one place's geometry from Foursquare. Requests default (Pro) fields
 * only — naming a premium field would reprice every call in the project.
 *
 * @param {string} placeId Foursquare fsq_place_id.
 * @return {Promise<?{latitude: number, longitude: number}>} Coords or null.
 */
async function fetchCoords(placeId) {
  const apiKey = process.env.FOURSQUARE_API_KEY;
  if (!apiKey) throw new Error("FOURSQUARE_API_KEY is not set.");

  const response = await fetch(
      `${FSQ_LOOKUP_URL}/${encodeURIComponent(placeId)}`,
      {
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "X-Places-Api-Version": FSQ_API_VERSION,
          "accept": "application/json",
        },
      },
  );

  if (!response.ok) return null;

  const place = await response.json();
  const latitude = place.latitude ?? place.geocodes?.main?.latitude;
  const longitude = place.longitude ?? place.geocodes?.main?.longitude;
  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return null;
  }
  return {latitude, longitude};
}

(async () => {
  const venues = await db.collection("venues").get();

  const needing = venues.docs.filter((doc) => {
    const v = doc.data();
    return (
      typeof v.latitude !== "number" &&
      typeof v.longitude !== "number" &&
      Boolean(v.placeId)
    );
  });

  const noPlaceId = venues.docs.filter(
      (doc) => !doc.data().placeId && typeof doc.data().latitude !== "number",
  );

  console.log(`venues total:            ${venues.size}`);
  console.log(`already have coords:     ${venues.size - needing.length -
    noPlaceId.length}`);
  console.log(`need coords (have id):   ${needing.length}`);
  console.log(`unresolvable (no id):    ${noPlaceId.length}`);

  if (needing.length === 0) {
    console.log("\nNothing to do.");
    return;
  }

  const cache = await buildCacheIndex();
  console.log(`district cache entries:  ${cache.size}\n`);

  const resolved = [];
  const misses = [];

  for (const doc of needing) {
    const {placeId, name} = doc.data();
    const hit = cache.get(placeId);
    if (hit) {
      resolved.push({doc, name, coords: hit, source: "cache"});
    } else {
      misses.push({doc, name, placeId});
    }
  }

  console.log(`resolvable from cache:   ${resolved.length} (0 API calls)`);
  console.log(`would need an API call:  ${misses.length}`);

  if (!CONFIRM) {
    console.log("\nDRY RUN — nothing written. Re-run with --confirm.");
    for (const r of resolved) console.log(`  cache  ${r.name}`);
    for (const m of misses) console.log(`  api    ${m.name}`);
    return;
  }

  if (misses.length > 0 && !NO_API) {
    console.log(`\nCalling Foursquare for ${misses.length} venue(s)…`);
    for (const miss of misses) {
      try {
        const coords = await fetchCoords(miss.placeId);
        if (coords) {
          resolved.push({...miss, coords, source: "api"});
        } else {
          console.warn(`  unresolved: ${miss.name} (${miss.placeId})`);
        }
      } catch (error) {
        console.error(`  failed: ${miss.name} — ${error.message}`);
      }
    }
  }

  const batch = db.batch();
  for (const r of resolved) {
    batch.update(r.doc.ref, {
      latitude: r.coords.latitude,
      longitude: r.coords.longitude,
    });
  }
  await batch.commit();

  const fromApi = resolved.filter((r) => r.source === "api").length;
  console.log(`\nWrote coordinates to ${resolved.length} venue(s).`);
  console.log(`Foursquare calls used: ${fromApi}`);
})().catch((error) => {
  console.error("backfillVenueCoords failed:", error);
  process.exit(1);
});
