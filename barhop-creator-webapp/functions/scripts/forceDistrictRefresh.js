// forceDistrictRefresh.js — re-run the district cache refresh on demand.
//
// The scheduled function runs once a day at 04:00 SAST, so a CATEGORY_ALIASES
// change does not reach users until the next morning. In the meantime every
// cached snapshot still carries the OLD tags, which makes a newly-added filter
// chip look broken to anyone testing. This runs the identical code path — it
// calls runDistrictRefresh() from the function module rather than duplicating
// any logic, so there is nothing here that can drift from production.
//
// ── Cost ────────────────────────────────────────────────────────────────────
// ONE Foursquare Pro call per active district, billed against the same
// 500/month free allowance the daily schedule already draws on. Dry run prints
// the projected spend and the current month's usage before you commit to it.
//
// ── Where to run it ─────────────────────────────────────────────────────────
//    export GOOGLE_APPLICATION_CREDENTIALS="C:/Users/humai/keys/admin.json"
//    export FOURSQUARE_API_KEY="$(firebase functions:secrets:access \
//        FOURSQUARE_API_KEY)"
//    node forceDistrictRefresh.js            # DRY RUN — reports, calls nothing
//    node forceDistrictRefresh.js --confirm  # actually refresh

const admin = require("firebase-admin");
admin.initializeApp();
const db = admin.firestore();

const {runDistrictRefresh} = require("../refreshDistrictVenues");

const CONFIRM = process.argv.slice(2).includes("--confirm");
const FREE_MONTHLY_CALLS = 500;

/**
 * Counts the canonical category tags across every cached snapshot, so a run
 * can be judged by what actually changed rather than by exit status.
 *
 * @return {Promise<Object>} tag → count, plus an "(untagged)" bucket.
 */
async function tagHistogram() {
  const snap = await db.collection("districtVenues").get();
  const tags = {};
  snap.docs.forEach((doc) => {
    (doc.data().venues || []).forEach((v) => {
      const key = v.category || "(untagged)";
      tags[key] = (tags[key] || 0) + 1;
    });
  });
  return tags;
}

(async () => {
  const month = new Date().toISOString().slice(0, 7);
  const usageRef = db.collection("apiUsage").doc(`foursquare_${month}`);
  const usage = await usageRef.get();
  const used = usage.exists ? usage.data().totalCalls || 0 : 0;

  const districts = await db
      .collection("districts")
      .where("active", "==", true)
      .get();

  console.log(`active districts:     ${districts.size}`);
  console.log(`calls used (${month}): ${used} / ${FREE_MONTHLY_CALLS} free`);
  console.log(`this run would cost:  ${districts.size} call(s)`);
  console.log(`remaining after:      ${
    FREE_MONTHLY_CALLS - used - districts.size}`);

  const before = await tagHistogram();
  console.log("\ncached tags BEFORE:", JSON.stringify(before));

  if (!CONFIRM) {
    console.log("\nDRY RUN — no Foursquare calls made. Re-run with --confirm.");
    return;
  }

  const apiKey = process.env.FOURSQUARE_API_KEY;
  if (!apiKey) throw new Error("FOURSQUARE_API_KEY is not set.");

  console.log("\nRefreshing…");
  const result = await runDistrictRefresh(db, apiKey);

  const after = await tagHistogram();
  console.log(`\n${result.succeeded}/${result.attempted} districts refreshed.`);
  console.log("cached tags AFTER: ", JSON.stringify(after));

  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const moved = keys
      .map((k) => [k, (after[k] || 0) - (before[k] || 0)])
      .filter(([, delta]) => delta !== 0);
  console.log(
      "delta:",
      moved.length ? JSON.stringify(Object.fromEntries(moved)) : "(no change)",
  );
})()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("forceDistrictRefresh failed:", error);
      process.exit(1);
    });
