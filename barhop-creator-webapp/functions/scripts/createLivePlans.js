// createLivePlans.js — recreate the six subscription plans in Paystack LIVE
// mode and print the TIER_PLANS block to paste into functions/index.js.
//
// ── Why this is mandatory, not optional ─────────────────────────────────────
// Paystack plan codes are scoped to a MODE. The six PLN_* codes currently in
// TIER_PLANS were created with a test key and DO NOT EXIST under a live key.
// Swap PAYSTACK_SECRET_KEY to live without doing this and every single
// checkout fails — the server resolves a code from TIER_PLANS, Paystack
// answers "plan not found", and initializePaystackSubscription throws. The
// pricing page keeps working, so the breakage only shows up at the moment a
// real customer tries to pay.
//
// Creating six plans by hand in the dashboard and copying six codes across is
// exactly where a transcription slip silently mis-prices one tier. Hence this.
//
// ── How to run ──────────────────────────────────────────────────────────────
// Pass the LIVE secret key by environment variable — never as an argument
// (arguments land in shell history and process listings):
//
//    export PAYSTACK_LIVE_KEY="sk_live_..."
//    node createLivePlans.js            # DRY RUN — shows what it would create
//    node createLivePlans.js --confirm  # create them, print the code block
//
// The script refuses to run against a test key, and re-uses any live plan that
// already has a matching name so a second run cannot create duplicates.

const PAYSTACK_API = "https://api.paystack.co";

const args = process.argv.slice(2);
const CONFIRM = args.includes("--confirm");
const KEY = process.env.PAYSTACK_LIVE_KEY;

// Amounts in ZAR cents, mirroring TIER_PLANS in index.js and data/plans.js.
// Annual bills 10 months for 12 — the "2 Months Free" framing on the pricing
// page. Paystack spells the yearly interval "annually".
const PLAN_SPECS = [
  {tier: "starter", interval: "monthly", name: "Starter Monthly",
    amountCents: 49700, paystackInterval: "monthly"},
  {tier: "starter", interval: "annual",
    name: "Starter Annual (2 Months Free)",
    amountCents: 497000, paystackInterval: "annually"},
  {tier: "pro", interval: "monthly", name: "Pro Monthly",
    amountCents: 149700, paystackInterval: "monthly"},
  {tier: "pro", interval: "annual", name: "Pro Annual (2 Months Free)",
    amountCents: 1497000, paystackInterval: "annually"},
  {tier: "enterprise", interval: "monthly", name: "Enterprise Monthly",
    amountCents: 349700, paystackInterval: "monthly"},
  {tier: "enterprise", interval: "annual",
    name: "Enterprise Annual (2 Months Free)",
    amountCents: 3497000, paystackInterval: "annually"},
];

/**
 * Calls the Paystack API and returns the parsed body, throwing on failure.
 *
 * @param {string} path API path beginning with a slash.
 * @param {Object} [payload] JSON body; omit for a GET.
 * @return {Promise<Object>} The parsed response body.
 */
async function paystack(path, payload) {
  const response = await fetch(`${PAYSTACK_API}${path}`, {
    method: payload ? "POST" : "GET",
    headers: {
      "Authorization": `Bearer ${KEY}`,
      "Content-Type": "application/json",
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || body.status === false) {
    throw new Error((body && body.message) || `HTTP ${response.status}`);
  }
  return body;
}

/**
 * Creates (or re-uses) each live plan and prints the resulting TIER_PLANS.
 *
 * @return {Promise<void>} Resolves when the run finishes.
 */
async function main() {
  if (!KEY) {
    throw new Error("Set PAYSTACK_LIVE_KEY to your sk_live_... secret key.");
  }
  if (!KEY.startsWith("sk_live_")) {
    throw new Error(
        "PAYSTACK_LIVE_KEY is not a live key. This script only runs against " +
        "sk_live_... — the test plans already exist.");
  }

  const existingBody = await paystack("/plan?perPage=100");
  const existing = existingBody.data || [];
  console.log(`Live mode currently has ${existing.length} plan(s).\n`);

  if (!CONFIRM) {
    PLAN_SPECS.forEach((spec) => {
      const match = existing.find((plan) => plan.name === spec.name);
      console.log(`  ${match ? "REUSE " : "CREATE"}  ${spec.name}  ` +
        `R${spec.amountCents / 100}  ${spec.paystackInterval}` +
        `${match ? `  (${match.plan_code})` : ""}`);
    });
    console.log("\nDRY RUN — nothing created. Re-run with --confirm.");
    return;
  }

  const created = {};
  for (const spec of PLAN_SPECS) {
    const match = existing.find((plan) => plan.name === spec.name);
    let code;
    if (match) {
      code = match.plan_code;
      console.log(`REUSED  ${spec.name} -> ${code}`);
    } else {
      const body = await paystack("/plan", {
        name: spec.name,
        amount: spec.amountCents,
        interval: spec.paystackInterval,
        currency: "ZAR",
      });
      code = body.data.plan_code;
      console.log(`CREATED ${spec.name} -> ${code}`);
    }
    if (!created[spec.tier]) created[spec.tier] = {};
    created[spec.tier][spec.interval] =
      {planCode: code, amountCents: spec.amountCents};
  }

  console.log("\n─── Paste over TIER_PLANS in functions/index.js ───\n");
  console.log("const TIER_PLANS = {");
  ["starter", "pro", "enterprise"].forEach((tier) => {
    const monthly = created[tier].monthly;
    const annual = created[tier].annual;
    console.log(`  ${tier}: {`);
    console.log(`    monthly: {planCode: "${monthly.planCode}", ` +
      `amountCents: ${monthly.amountCents}},`);
    console.log(`    annual: {planCode: "${annual.planCode}", ` +
      `amountCents: ${annual.amountCents}},`);
    console.log("  },");
  });
  console.log("};");
  console.log("\nThen redeploy the seven functions bound to the secret — see " +
    "GO-LIVE.md.");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("\ncreateLivePlans failed:", error.message);
      process.exit(1);
    });
