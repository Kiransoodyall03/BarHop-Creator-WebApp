// One-off: seed the hand-curated district registry that the
// refreshDistrictVenues scheduled function reads.
//
// Needs credentials for the project (the Firebase CLI login is NOT enough).
// Simplest is a service-account key — Firebase Console → Project settings →
// Service accounts → Generate new private key — then, from the repo root:
//
//   export GOOGLE_APPLICATION_CREDENTIALS="/c/path/to/serviceAccountKey.json"
//   node functions/scripts/seedDistricts.js
//
// (Or `gcloud auth application-default login` if you have gcloud installed.)
// The project id is set explicitly below, so only credentials are required.
//
// Idempotent (merge): re-running updates values in place without duplicating
// docs. Not shipped with the deployed functions (see firebase.json
// functions.ignore). ⚠️ Sanity-check the coordinates/radii below before running
// — a wrong center silently pulls the wrong venues into that district's deck.

const admin = require("firebase-admin");

// Explicit project id so the script never fails on env auto-detection; the
// service-account key (or ADC) still supplies the credentials.
const projectId =
  process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.GCLOUD_PROJECT ||
  "barhop-creator-webapp-ee9a8";

admin.initializeApp({projectId});

// ⚠️  COST, NOT CORRECTNESS, IS THE BINDING CONSTRAINT ON THIS LIST.
// refreshDistrictVenues spends one Foursquare call per ACTIVE district per RUN,
// so the monthly bill is `active districts × runs per month` — both halves
// matter, and neither is visible from this file alone.
//
// At the current every-other-day cadence, all 22 below cost ~341 calls/month
// (352 in a 31-day month). WHICH POOL that spends is not the free Pro tier: the
// org holds ~20 000 credits as of 2026-08-10, so the refresh requests photos
// and bills PREMIUM FROM CREDITS, drawing none of the 500 Pro calls. Runway
// against those credits is unquantified — see the table in
// refreshDistrictVenues.js.
//
// The Pro-tier sums matter only on the credits-exhausted fallback path, where:
//
//   * Returning to a DAILY cadence: 22 × 30 = 660/month, 32% over. Daily only
//     fits at ≤16 active districts.
//   * 31 active is the ceiling at the current cadence (31 × 16 = 496), which is
//     what MAX_DISTRICTS_PER_RUN enforces.
//
// The seed prints the resulting spend on every run; read it.
const DISTRICTS = [
  // ── Gauteng — live ─────────────────────────────────────────────────────────
  // ⚠️  braamfontein and newtown OVERLAP: 1161m apart with radii summing to
  // 1500m, a 339m intrusion — the only overlapping pair in the registry, and
  // pre-existing rather than introduced by the coastal expansion. Consequences
  // are mild here (each district gets its own districtVenues/{id} doc, so a
  // shared venue costs a slot in both 50-result caps, not data integrity) — so
  // it is documented rather than urgently patched. Fixing it means
  // dropping braamfontein to ~600m or newtown to ~500m.
  {id: "braamfontein", name: "Braamfontein",
    center: {latitude: -26.1929, longitude: 28.0305}, radiusM: 800},
  {id: "maboneng", name: "Maboneng",
    center: {latitude: -26.2044, longitude: 28.0575}, radiusM: 700},
  {id: "newtown", name: "Newtown",
    center: {latitude: -26.2028, longitude: 28.0342}, radiusM: 700},
  {id: "melville", name: "Melville",
    center: {latitude: -26.1755, longitude: 27.9985}, radiusM: 800},
  {id: "rosebank", name: "Rosebank",
    center: {latitude: -26.1440, longitude: 28.0416}, radiusM: 900},
  {id: "sandton", name: "Sandton Central",
    center: {latitude: -26.1076, longitude: 28.0567}, radiusM: 1000},
  {id: "parkhurst", name: "Parkhurst",
    center: {latitude: -26.1360, longitude: 28.0130}, radiusM: 600},
  {id: "greenside", name: "Greenside",
    center: {latitude: -26.1512, longitude: 28.0088}, radiusM: 700},
  {id: "norwood", name: "Norwood",
    center: {latitude: -26.1580, longitude: 28.0790}, radiusM: 700},
  {id: "fourways", name: "Fourways",
    center: {latitude: -26.0170, longitude: 28.0110}, radiusM: 1200},
  {id: "soweto-vilakazi", name: "Soweto (Vilakazi St)",
    center: {latitude: -26.2340, longitude: 27.9070}, radiusM: 1000},

  // ── Western Cape — live ────────────────────────────────────────────────────
  // Bree and Long run parallel two blocks apart; one district, not two, or the
  // 50-result cap gets split across the same venues. The 155m buffer to Kloof
  // is the tightest NON-OVERLAPPING pair here — do not widen either radius.
  // It is NOT the tightest pair outright: braamfontein/newtown above already
  // overlap by 339m, per the note on them.
  {id: "cpt-cbd-bree-long", name: "Bree & Long Street CBD",
    center: {latitude: -33.9214, longitude: 18.4186}, radiusM: 650},
  {id: "cpt-kloof-gardens", name: "Kloof Street & Gardens",
    center: {latitude: -33.9285, longitude: 18.4060}, radiusM: 600},
  {id: "cpt-green-point", name: "Green Point (Somerset Rd)",
    center: {latitude: -33.9073, longitude: 18.4025}, radiusM: 500},
  {id: "cpt-sea-point", name: "Sea Point (Regent Rd)",
    center: {latitude: -33.9173, longitude: 18.3883}, radiusM: 800},
  {id: "cpt-camps-bay", name: "Camps Bay (Victoria Rd)",
    center: {latitude: -33.9504, longitude: 18.3787}, radiusM: 800},
  {id: "cpt-observatory", name: "Observatory (Lower Main Rd)",
    center: {latitude: -33.9372, longitude: 18.4657}, radiusM: 900},

  // ── KwaZulu-Natal — live ───────────────────────────────────────────────────
  {id: "dbn-umhlanga-village", name: "Umhlanga Village",
    center: {latitude: -29.7270, longitude: 31.0850}, radiusM: 1000},
  // ⚠️  UNVERIFIED CENTROID — the highest-risk entry in this file, and the only
  // one still resting on an estimate rather than a check.
  //
  // The source report put this at -29.5300, 31.2000, which sits inland toward
  // the N2. The centre below is 1399m southeast of that — note that this is
  // INSIDE the report's own 1500m radius, so the correction re-centres coverage
  // rather than rescuing venues that were being missed entirely. Both centres
  // are estimates; neither has been confirmed against a map.
  //
  // A wrong centre fails SILENTLY — it returns N2 filling-station venues rather
  // than erroring — so confirm against the first run's sample-names log line.
  {id: "dbn-ballito", name: "Ballito Lifestyle Node",
    center: {latitude: -29.5355, longitude: 31.2130}, radiusM: 1500},
  {id: "dbn-la-lucia", name: "La Lucia Hub",
    center: {latitude: -29.7538, longitude: 31.0645}, radiusM: 1000},
  {id: "dbn-florida-road", name: "Florida Road (Morningside)",
    center: {latitude: -29.8304, longitude: 31.0133}, radiusM: 1000},
  {id: "dbn-durban-north", name: "Durban North (Swapo Rd)",
    center: {latitude: -29.7780, longitude: 31.0330}, radiusM: 1000},
];

/**
 * Writes each district to districts/{id}, merging so a re-run updates in place
 * rather than duplicating.
 *
 * `active` defaults to true and is written EXPLICITLY on every doc. No district
 * in the array currently sets it, so today that always resolves to true — the
 * mechanism is here for future staging, not because anything uses it now.
 *
 * It stays because merge semantics make it load-bearing the moment it IS used:
 * `{merge: true}` leaves absent fields untouched, so a district staged back to
 * `active: false` by DELETING the field would silently keep an earlier
 * `active: true` in Firestore and go on billing. Writing it unconditionally is
 * what makes staging work by editing this file alone.
 * @return {Promise<void>}
 */
async function seed() {
  const db = admin.firestore();
  const batch = db.batch();
  for (const d of DISTRICTS) {
    const {id, active = true, ...data} = d;
    batch.set(
        db.collection("districts").doc(id),
        {...data, active},
        {merge: true});
  }
  await batch.commit();

  // Worst case, not average: a 31-day month has 16 `*/2` days (the year
  // averages 15.5). The ceiling is what has to fit, so report that.
  const RUNS_PER_MONTH = 16;
  // Mirrors MAX_DISTRICTS_PER_RUN in refreshDistrictVenues.js — past this the
  // function truncates the registry and logs an error, so a seed that writes
  // more active districts than this has silently created districts that will
  // never refresh. That, not the monthly call count, is the real cliff.
  const MAX_ACTIVE = 31;

  const live = DISTRICTS.filter((d) => d.active !== false);
  const spend = live.length * RUNS_PER_MONTH;
  console.log(
      `Seeded ${DISTRICTS.length} districts — ` +
      `${live.length} active, ${DISTRICTS.length - live.length} staged.`);
  // Deliberately NOT compared against the 500 free Pro allowance: while the org
  // holds credits these bill Premium and draw none of it, so such a warning
  // would be inert. The number that matters is credit burn, and credits per
  // call is unknown — so print the spend and let the reader price it.
  console.log(
      `Foursquare spend: ${live.length} × ${RUNS_PER_MONTH} runs = ${spend} ` +
      "calls/month worst case, billed Premium from credits while they last " +
      "(see the runway table in refreshDistrictVenues.js).");
  if (live.length > MAX_ACTIVE) {
    console.warn(
        `⚠️  ${live.length} active districts exceeds MAX_DISTRICTS_PER_RUN ` +
        `(${MAX_ACTIVE}). The refresh processes the first ${MAX_ACTIVE} and ` +
        "SKIP the rest — those districts will hold stale or empty snapshots " +
        "indefinitely. Raise both limits together, deliberately.");
  }
}

seed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Seeding failed:", err);
      process.exit(1);
    });
