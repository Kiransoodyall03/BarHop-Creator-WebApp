// clearTestBilling.js — reset the Firestore state left behind by TEST-mode
// Paystack payments, so going live starts from an honest slate.
//
// ── Why this exists ─────────────────────────────────────────────────────────
// Paystack's test and live modes are entirely separate datasets: test
// subscriptions, customers and transactions are invisible once you swap to a
// live secret key. Firestore is NOT. It is one database, and the tiers those
// test payments granted persist straight into production — an account that
// "bought" Enterprise with card 4084084084084081 keeps Enterprise after
// go-live unless something clears it. This is that something.
//
// ── What it touches ─────────────────────────────────────────────────────────
//   users/{uid}    subscriptionTier -> 'trial', paystackCustomerCode removed
//   venues/{id}    subscriptionTier -> 'trial'   (+ published -> false, only
//                                                 with --unpublish)
//
// ── What it deliberately does NOT touch ─────────────────────────────────────
//   verificationStatus / paystackSubaccountId — these come from
//   createPaystackSubaccount (KYB), NOT from a payment. Clearing
//   verificationStatus would bounce the owner out of the dashboard back into
//   the registration wizard for no reason.
//
//   NOTE the subaccount itself IS test-mode and will not exist under live
//   keys. That only matters when split payments / payouts go live; it does not
//   affect subscriptions, so it is out of scope here.
//
// ── Where to run it ─────────────────────────────────────────────────────────
// Uses the Firebase Admin SDK. Point GOOGLE_APPLICATION_CREDENTIALS at a
// service-account key (Windows path with forward slashes, e.g. C:/Users/... —
// NOT Git Bash /c/...):
//
//    export GOOGLE_APPLICATION_CREDENTIALS="C:/Users/humai/keys/admin.json"
//    node clearTestBilling.js                       # DRY RUN — writes nothing
//    node clearTestBilling.js --confirm             # reset tiers
//    node clearTestBilling.js --confirm --unpublish # + unpublish those venues
//
// --unpublish is separate on purpose: a venue published by a test payment is
// live in the consumer app right now, and yanking it is a bigger decision than
// resetting a tier field. Decide it deliberately.

const admin = require("firebase-admin");
admin.initializeApp();
const db = admin.firestore();

const args = process.argv.slice(2);
const CONFIRM = args.includes("--confirm");
const UNPUBLISH = args.includes("--unpublish");

// Anything outside this set was never granted by a payment.
const PAID_TIERS = ["starter", "pro", "enterprise"];

/**
 * Finds and optionally resets every user and venue carrying a paid tier.
 *
 * @return {Promise<void>} Resolves when the run finishes.
 */
async function main() {
  const users = await db.collection("users").get();
  const venues = await db.collection("venues").get();

  const staleUsers = users.docs.filter((doc) => {
    const data = doc.data();
    return PAID_TIERS.includes(data.subscriptionTier) ||
      Boolean(data.paystackCustomerCode);
  });

  const staleVenues = venues.docs.filter((doc) =>
    PAID_TIERS.includes(doc.data().subscriptionTier));

  console.log(`\nusers:  ${staleUsers.length} of ${users.size} carry a paid ` +
    `tier or a Paystack customer code`);
  staleUsers.forEach((doc) => {
    const data = doc.data();
    console.log(`  - ${doc.id}  tier=${data.subscriptionTier || "—"}  ` +
      `customer=${data.paystackCustomerCode || "—"}  ` +
      `(${data.email || "no email"})`);
  });

  console.log(`\nvenues: ${staleVenues.length} of ${venues.size} carry a ` +
    `paid tier`);
  staleVenues.forEach((doc) => {
    const data = doc.data();
    console.log(`  - ${doc.id}  tier=${data.subscriptionTier}  ` +
      `published=${data.published === true}  ` +
      `(${data.name || data.tradingName || "unnamed"})`);
  });

  if (!CONFIRM) {
    console.log("\nDRY RUN — nothing written. Re-run with --confirm to apply.");
    console.log("Add --unpublish to also hide the venues listed above.");
    return;
  }

  const batch = db.batch();

  staleUsers.forEach((doc) => {
    batch.set(doc.ref, {
      subscriptionTier: "trial",
      paystackCustomerCode: admin.firestore.FieldValue.delete(),
    }, {merge: true});
  });

  staleVenues.forEach((doc) => {
    const update = {subscriptionTier: "trial"};
    if (UNPUBLISH) update.published = false;
    batch.update(doc.ref, update);
  });

  await batch.commit();

  console.log(`\nReset ${staleUsers.length} user(s) and ` +
    `${staleVenues.length} venue(s) to trial.`);
  if (UNPUBLISH) {
    console.log(`Unpublished ${staleVenues.length} venue(s).`);
  } else {
    console.log("Venues left published — re-run with --unpublish to hide " +
      "them.");
  }
  console.log("verificationStatus and paystackSubaccountId were left alone " +
    "(KYB, not billing).");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("clearTestBilling failed:", error);
      process.exit(1);
    });
