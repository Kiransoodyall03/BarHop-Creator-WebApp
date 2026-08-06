// revenuecatVerify.js — check a RevenueCat v2 secret key and project ID work
// BEFORE storing them, so a wrong key type costs seconds instead of a deploy.
//
// The mistake this catches: RevenueCat issues several kinds of key, and only
// one of them can read project metrics.
//
//   goog_... / appl_...  PUBLIC SDK keys. App-scoped, shipped inside the
//                        mobile bundle. Cannot read metrics.
//   v1 secret keys       Legacy. The metrics/overview endpoint does not exist
//                        on v1 at all.
//   sk_...               v2 SECRET key. This is the one.
//
// ── How to run ──────────────────────────────────────────────────────────────
//    export REVENUECAT_PROJECT_ID="proj..."
//    read -rs REVENUECAT_API_KEY && export REVENUECAT_API_KEY
//    node revenuecatVerify.js

const API = "https://api.revenuecat.com/v2";

const KEY = process.env.REVENUECAT_API_KEY;
const PROJECT_ID = process.env.REVENUECAT_PROJECT_ID;

/**
 * Formats a metric for display, tolerating the units RevenueCat reports.
 *
 * @param {Object} metric One entry from the overview response.
 * @return {string} A printable value.
 */
function show(metric) {
  const value = typeof metric.value === "number" ? metric.value : "—";
  const unit = metric.unit ? ` ${metric.unit}` : "";
  return `${value}${unit}`;
}

/**
 * Calls the overview endpoint and reports what came back.
 *
 * @return {Promise<void>} Resolves when the run finishes.
 */
async function main() {
  if (!KEY || !PROJECT_ID) {
    throw new Error(
        "Set REVENUECAT_API_KEY and REVENUECAT_PROJECT_ID — see this file's " +
        "header.");
  }

  if (/^(goog_|appl_|amzn_)/.test(KEY)) {
    throw new Error(
        "That is a PUBLIC SDK key (the one the mobile app ships). It is " +
        "app-scoped and cannot read project metrics. You need the v2 SECRET " +
        "key, which starts sk_.");
  }
  if (!KEY.startsWith("sk_")) {
    console.log("⚠ Key does not start with sk_ — if this is a v1 key the " +
      "call below will 404, because metrics/overview is v2 only.\n");
  }

  const response = await fetch(
      `${API}/projects/${PROJECT_ID}/metrics/overview`,
      {headers: {"Authorization": `Bearer ${KEY}`}});

  const body = await response.json().catch(() => null);

  if (response.status === 401 || response.status === 403) {
    throw new Error("Rejected by RevenueCat (HTTP " + response.status +
      "). The key is wrong, revoked, or lacks project read access.");
  }
  if (response.status === 404) {
    throw new Error("Project not found (HTTP 404). Check REVENUECAT_" +
      "PROJECT_ID — it looks like 'proj' followed by an id, and is visible " +
      "in the dashboard URL.");
  }
  if (!response.ok || !body || !Array.isArray(body.metrics)) {
    throw new Error("Unexpected response: " +
      ((body && (body.message || body.error)) || `HTTP ${response.status}`));
  }

  console.log(`\nVerified — project ${PROJECT_ID} is readable.\n`);
  console.log("Metrics the dashboard will use:");
  body.metrics.forEach((metric) => {
    const used = ["mrr", "active_subscriptions", "revenue"]
        .includes(metric.id);
    console.log(`  ${used ? "→" : " "} ${String(metric.id).padEnd(24)} ` +
      `${show(metric)}`);
  });

  const mrr = body.metrics.find((m) => m.id === "mrr");
  if (mrr && mrr.unit && mrr.unit.toUpperCase() !== "ZAR") {
    console.log(`\n⚠ RevenueCat reports in ${mrr.unit}, not ZAR. The finance ` +
      "tab treats every figure as Rand, so a non-ZAR display currency will " +
      "silently mis-total against Paystack. Change it in RevenueCat → " +
      "Project settings → display currency.");
  }

  console.log("\n─── Store these, then redeploy ───\n");
  console.log("firebase functions:secrets:set REVENUECAT_API_KEY");
  console.log("firebase functions:secrets:set REVENUECAT_PROJECT_ID");
  console.log("firebase deploy --only functions:getAdminRevenue");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("\nrevenuecatVerify failed:", error.message);
      process.exit(1);
    });
