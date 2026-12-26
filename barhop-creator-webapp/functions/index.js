const {onCall, onRequest, HttpsError} =
  require("firebase-functions/v2/https");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {setGlobalOptions} = require("firebase-functions/v2");
const admin = require("firebase-admin");
const crypto = require("crypto");
const {recordFoursquareUsage} = require("./foursquareUsage");
const financeSources = require("./financeSources");

if (!admin.apps.length) {
  admin.initializeApp();
}

// Caps the bill if traffic spikes or someone abuses an endpoint. Each instance
// serves 80 requests at once. Must run before the functions below are defined,
// and reaches each function the next time it is deployed.
setGlobalOptions({maxInstances: 20});

// Below setGlobalOptions: these files define functions too.
const {takeOne} = require("./getPlanRoute");
const {assertAdmin, isPaidTier, venueTier, goLive, missingFromCard,
  updateVenues} = require("./adminAction");

// ==============================
//  DISTRICT VENUE CACHE (scheduled Foursquare refresh)
// ==============================

// Lives in its own module; re-exported here so Firebase discovers it from
// index.js (the functions `main`). Required AFTER initializeApp so the Admin
// SDK is ready. Deploy SCOPED — never `--only functions`, which would delete
// the other repo's functions in this shared project:
//   firebase deploy --only functions:refreshDistrictVenues
exports.refreshDistrictVenues =
  require("./refreshDistrictVenues").refreshDistrictVenues;

// ==============================
//  CONSUMER APP (mobile) FUNCTIONS
// ==============================

// These belong to the consumer mobile app but deploy from THIS repo's
// functions codebase — the shared Firebase project has a single deployable
// functions source. Source of truth is BarHop-MobileApp/cloud-functions;
// keep these copies in sync. Required AFTER initializeApp so the Admin SDK
// is ready. Deploy SCOPED — never `--only functions`, which would delete
// the other functions in the project:
//   firebase deploy --only functions:redeemVoucher
//   firebase deploy --only functions:revenueCatWebhook
// NOTE: firebase-tools validates EVERY secret it discovers in this codebase
// before ANY deploy, so an UNSET secret here blocks even unrelated scoped
// deploys with "no value for the secret". REVENUECAT_WEBHOOK_SECRET is set
// (2026-07-29), so this is no longer blocking — but the same trap applies to
// the next `defineSecret` added anywhere in this codebase. Set it before you
// need to deploy anything else:
//   firebase functions:secrets:set <NAME>
exports.redeemVoucher = require("./redeemVoucher").redeemVoucher;
exports.revenueCatWebhook = require("./revenueCatWebhook").revenueCatWebhook;

// Firestore trigger on squads/{id} that records group matches onto the B2B
// analytics logs. Server-side because N squad members each observe the same
// match independently — see the header of onSquadMatch.js.
//   firebase deploy --only functions:onSquadMatch
exports.onSquadMatch = require("./onSquadMatch").onSquadMatch;
// Night Engine: popularity scores the app reads (venuePopularity/current).
exports.publishVenuePopularity =
    require("./publishVenuePopularity").publishVenuePopularity;
// Pushes about friends, squads and photos (friend requests, squad joins and
// matches, squad chat, friend matches, a friend's first photo of the night,
// like milestones). All six, or the ones left out never send.
//   firebase deploy --only functions:pushFriendship,functions:pushSquad,
//     functions:pushChat,functions:pushMatch,functions:pushMemory,
//     functions:pushLike
Object.assign(exports, require("./socialPushes").triggers);
// Hides a photo once 3 people report it.
//   firebase deploy --only functions:countReports
exports.countReports = require("./countReports").countReports;
// Profile > Delete account in the consumer app.
//   firebase deploy --only functions:deleteMyAccount
exports.deleteMyAccount = require("./deleteAccount").deleteMyAccount;
// Street route between the stops of a plan, for the Android map.
//   firebase deploy --only functions:getPlanRoute
exports.getPlanRoute = require("./getPlanRoute").getPlanRoute;

// Admin console actions, and the trigger that gives a paying owner's new venue
// their plan. The deploy order is at the top of adminAction.js.
exports.adminAction = require("./adminAction").adminAction;
exports.onVenueWrite = require("./adminAction").onVenueWrite;

// ==============================
//  SHARED CONFIG
// ==============================

const PAYSTACK_API = "https://api.paystack.co";

// BarHop's platform fee (percent) taken from split payments routed to a
// venue's subaccount (future ticket sales). Adjust before going live.
const PLATFORM_FEE_PERCENT = 5;

// Server-side tier x interval -> plan allowlist: the client never sends
// a raw Paystack Plan code, so callers cannot subscribe to arbitrary
// plans. Amounts are in ZAR cents; Paystack requires an amount on
// initialize even though the plan's own amount overrides it.
// Annual plans price 10 months for 12 ("2 months free").
//
// ⚠️  These are LIVE-MODE plan codes (created 2026-08-06 via
// scripts/createLivePlans.js). Paystack plan codes are scoped to a mode:
// these do NOT resolve under a test key, and the previous test-mode codes
// do not resolve under a live one. If you ever point PAYSTACK_SECRET_KEY
// back at sk_test_, this block has to go back to the test codes too, or
// every checkout fails with "plan not found" while the pricing page
// carries on looking perfectly healthy.
//
// The superseded test codes, for reference:
//   starter    PLN_eumlxpc74xnlxtb / PLN_hiyzfesa3aqomwm
//   pro        PLN_f1l5n9fcm5mtxjd / PLN_o8lbkmqx0qjmmpf
//   enterprise PLN_l4uxhbneb1hexu3 / PLN_v582c5klvrmb91n
const TIER_PLANS = {
  starter: {
    monthly: {planCode: "PLN_hqbpgmnlzfctvod", amountCents: 49700},
    annual: {planCode: "PLN_zkapaw0spssmwyi", amountCents: 497000},
  },
  pro: {
    monthly: {planCode: "PLN_l9d1x74vfljwihs", amountCents: 149700},
    annual: {planCode: "PLN_3vi7820owo8wnti", amountCents: 1497000},
  },
  enterprise: {
    monthly: {planCode: "PLN_wr8p66krrtcufmn", amountCents: 349700},
    annual: {planCode: "PLN_f6dq33gmm6f88qy", amountCents: 3497000},
  },
};

// Origins allowed to receive post-checkout redirects.
// Each origin has its own sign-in, so the owner must come back to the
// site they paid from (Netlify is the live one).
const ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "https://barhopcreator.netlify.app",
  "https://barhop-creator-webapp-ee9a8.web.app",
  "https://barhop-creator-webapp-ee9a8.firebaseapp.com",
];
const DEFAULT_APP_URL = "https://barhopcreator.netlify.app";

/**
 * Resolves the app URL to redirect back to, falling back to the
 * production URL when the client-supplied origin is not allowlisted.
 * @param {string} origin Origin reported by the client.
 * @return {string} A safe base URL for redirects.
 */
function resolveAppUrl(origin) {
  return ALLOWED_ORIGINS.includes(origin) ? origin : DEFAULT_APP_URL;
}

/**
 * Calls the Paystack API and returns the parsed JSON body. Throws an
 * HttpsError carrying Paystack's own message (e.g. "Could not resolve
 * account name") so the frontend can show something actionable.
 * @param {string} secret Paystack secret key.
 * @param {string} path API path, e.g. "/subaccount".
 * @param {Object} payload JSON body to POST.
 * @return {Promise<Object>} Parsed Paystack response body.
 */
async function paystackPost(secret, path, payload) {
  const response = await fetch(`${PAYSTACK_API}${path}`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  let body = null;
  try {
    body = await response.json();
  } catch (err) {
    body = null;
  }

  if (!response.ok || !body || body.status === false) {
    const message = (body && body.message) ||
      `Paystack API error (HTTP ${response.status}).`;
    console.error(`Paystack ${path} error:`, message);
    throw new HttpsError("failed-precondition", message);
  }

  return body;
}

/**
 * Calls the Paystack API with a GET request and returns the parsed
 * JSON body. Mirrors paystackPost: throws an HttpsError carrying
 * Paystack's own message on failure.
 * @param {string} secret Paystack secret key.
 * @param {string} path API path, e.g. "/customer/CUS_x".
 * @return {Promise<Object>} Parsed Paystack response body.
 */
async function paystackGet(secret, path) {
  const response = await fetch(`${PAYSTACK_API}${path}`, {
    method: "GET",
    headers: {"Authorization": `Bearer ${secret}`},
  });

  let body = null;
  try {
    body = await response.json();
  } catch (err) {
    body = null;
  }

  if (!response.ok || !body || body.status === false) {
    const message = (body && body.message) ||
      `Paystack API error (HTTP ${response.status}).`;
    console.error(`Paystack ${path} error:`, message);
    throw new HttpsError("failed-precondition", message);
  }

  return body;
}

// ==============================
//  PAYSTACK SUBACCOUNT (KYB / OWNERSHIP VERIFICATION)
// ==============================

// Creates a Paystack Subaccount for the venue owner, linking their SA
// bank account to the BarHop platform. Paystack resolves the account
// against the bank synchronously — if creation succeeds the details are
// verified, so we mark the owner VERIFIED immediately (there is no
// later webhook for subaccount verification).
exports.createPaystackSubaccount = onCall(
    {secrets: ["PAYSTACK_SECRET_KEY"]},
    async (request) => {
      if (!request.auth) {
        throw new HttpsError("unauthenticated", "User must be logged in.");
      }

      const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
      if (!paystackSecret) {
        throw new HttpsError(
            "internal", "Paystack secret key is missing in Firebase.");
      }

      const {businessName, settlementBank, accountNumber} =
        request.data || {};
      if (!businessName || !settlementBank || !accountNumber) {
        throw new HttpsError(
            "invalid-argument",
            "Missing business name, bank, or account number.");
      }

      const ownerId = request.auth.uid;
      const db = admin.firestore();
      const userRef = db.collection("users").doc(ownerId);

      // A subaccount already on file means this owner is verified;
      // don't create duplicates on Paystack.
      const userDoc = await userRef.get();
      if (userDoc.exists && userDoc.data().paystackSubaccountId) {
        return {
          success: true,
          subaccountCode: userDoc.data().paystackSubaccountId,
        };
      }

      const body = await paystackPost(paystackSecret, "/subaccount", {
        business_name: businessName,
        settlement_bank: settlementBank,
        account_number: accountNumber,
        percentage_charge: PLATFORM_FEE_PERCENT,
        description: `BarHop Venue: ${businessName}`,
        // ownerId (User.uid, which Venue.ownerId points to) rides on the
        // subaccount so webhook events can be traced back to our user.
        metadata: {ownerId},
      });

      const subaccountCode = body.data.subaccount_code;

      try {
        await userRef.set({
          paystackSubaccountId: subaccountCode,
          verificationStatus: "VERIFIED",
          detailsSubmitted: true,
          payoutsEnabled: true,
        }, {merge: true});
        // Not venues.verified: a bank account does not prove who owns a venue.
      } catch (error) {
        console.error("Firestore update after subaccount failed:", error);
        throw new HttpsError("internal", error.message);
      }

      return {success: true, subaccountCode};
    });

// ==============================
//  PAYSTACK SUBSCRIPTION CHECKOUT
// ==============================

exports.initializePaystackSubscription = onCall(
    {secrets: ["PAYSTACK_SECRET_KEY"]},
    async (request) => {
      if (!request.auth) {
        throw new HttpsError("unauthenticated", "User must be logged in.");
      }

      const {tier, interval, venueId, origin, consent} = request.data || {};
      const plan = TIER_PLANS[tier] && TIER_PLANS[tier][interval];
      if (!plan) {
        throw new HttpsError("invalid-argument", "Unknown subscription plan.");
      }

      const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
      if (!paystackSecret) {
        throw new HttpsError(
            "internal", "Paystack secret key is missing in Firebase.");
      }

      // Billing email always comes from the verified auth token, never
      // from the client payload.
      const email = request.auth.token.email;
      if (!email) {
        throw new HttpsError(
            "failed-precondition",
            "Your account has no email address for billing.");
      }

      const appUrl = resolveAppUrl(origin);
      const ownerId = request.auth.uid;

      const db = admin.firestore();

      // The webhook publishes the venue named in metadata, so callers
      // may only checkout against a venue they own.
      if (venueId) {
        const venueDoc = await db.collection("venues").doc(venueId).get();
        if (!venueDoc.exists || venueDoc.data().ownerId !== ownerId) {
          throw new HttpsError(
              "permission-denied", "You do not own this venue.");
        }
        if (venueDoc.data().suspended === true) {
          throw new HttpsError("failed-precondition",
              "This venue is suspended. Contact support before you pay.");
        }
        const missing = missingFromCard(venueDoc.data());
        if (missing) {
          throw new HttpsError("failed-precondition",
              `Finish your venue card first. It still needs: ${missing}.` +
              (venueDoc.data().verified === true ?
                " If you cannot change it, email support." : ""));
        }
      }

      const owner = (await db.collection("users").doc(ownerId).get()).data() ||
        {};
      const billing = (await billingRef(db, ownerId).get()).data() || {};
      // Paying again is right after a failed renewal (unpaidSince).
      if (owner.subscriptionTier === tier && !billing.unpaidSince &&
          billing.planCode === plan.planCode) {
        // Venues added before onVenueWrite existed may still be on trial.
        await applyTierToVenues(db, ownerId, null, tier);
        throw new HttpsError("failed-precondition",
            "You already have this plan, and it covers all your venues. " +
            "You do not need to pay again.");
      }

      // The checkout review step records that the buyer accepted the Terms
      // and asked for immediate activation. Stamp it onto the transaction:
      // it is the evidence that the ECTA s42(2)(d) exclusion applies, so
      // the 7-day s44 cooling-off right does not. Normalised server-side —
      // never trust the shape the client sent.
      const consentRecord = consent ? {
        termsVersion: String(consent.termsVersion || "unknown"),
        acceptedAt: String(consent.acceptedAt || new Date().toISOString()),
        immediateActivation: consent.immediateActivation === true,
      } : null;

      // ownerId + venueId + tierLevel ride on the transaction so the
      // webhook can fulfil the resulting charge.success event.
      const body = await paystackPost(
          paystackSecret, "/transaction/initialize", {
            email: email,
            amount: plan.amountCents,
            plan: plan.planCode,
            callback_url: `${appUrl}/plans?checkout=success`,
            metadata: {ownerId, venueId: venueId || null, tierLevel: tier,
              interval, consent: consentRecord},
          });

      return {success: true, url: body.data.authorization_url};
    });

// ==============================
//  PAYSTACK SELF-SERVE BILLING PORTAL
// ==============================

// Subscription statuses the portal can still surface/act on, in
// preference order when a customer has more than one on file.
const MANAGEABLE_SUB_STATUSES = ["active", "attention", "non-renewing"];

/**
 * Reads the caller's stored Paystack customer code (written by the
 * webhook on the first successful charge), or null when the user has
 * never subscribed.
 * @param {string} uid Firebase auth uid.
 * @return {Promise<?string>} Paystack customer code.
 */
async function getCustomerCode(uid) {
  const userDoc = await admin.firestore().collection("users").doc(uid).get();
  if (!userDoc.exists) return null;
  return userDoc.data().paystackCustomerCode || null;
}

/**
 * Finds the caller's BarHop subscription: fetches the Paystack customer,
 * keeps only subscriptions on known TIER_PLANS plan codes, prefers the
 * one that is still running, and returns its full detail (email token,
 * card authorization, next payment date). Everything keys off the
 * server-stored customer code — clients never supply identifiers, so
 * they can only ever manage their own subscription.
 * @param {string} secret Paystack secret key.
 * @param {string} customerCode Paystack customer code.
 * @return {Promise<{customerId: ?number, subscription: ?Object}>}
 *   Customer id (for transaction lookups) and subscription detail.
 */
async function findSubscription(secret, customerCode) {
  const customerBody = await paystackGet(secret, `/customer/${customerCode}`);
  const customer = customerBody.data || {};
  const subs = customer.subscriptions || [];

  const statusRank = (sub) => {
    const index = MANAGEABLE_SUB_STATUSES.indexOf(sub.status);
    return index === -1 ? MANAGEABLE_SUB_STATUSES.length : index;
  };
  const candidates = subs
      .filter((sub) => {
        const planCode = (sub.plan && sub.plan.plan_code) ||
          sub.plan_code || null;
        // Unknown plan codes belong to other products — skip them, but
        // keep entries whose embedded plan is missing entirely.
        return planCode === null || tierFromPlanCode(planCode) !== null;
      })
      .sort((a, b) => statusRank(a) - statusRank(b));

  const match = candidates[0];
  if (!match || statusRank(match) === MANAGEABLE_SUB_STATUSES.length) {
    return {customerId: customer.id || null, subscription: null};
  }

  const detailBody = await paystackGet(
      secret, `/subscription/${match.subscription_code}`);
  return {customerId: customer.id || null, subscription: detailBody.data};
}

// Aggregates everything the billing portal renders: subscription
// status, plan, card on file, next charge, and recent charge history.
exports.getBillingOverview = onCall(
    {secrets: ["PAYSTACK_SECRET_KEY"]},
    async (request) => {
      if (!request.auth) {
        throw new HttpsError("unauthenticated", "User must be logged in.");
      }
      const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
      if (!paystackSecret) {
        throw new HttpsError(
            "internal", "Paystack secret key is missing in Firebase.");
      }

      const customerCode = await getCustomerCode(request.auth.uid);
      if (!customerCode) {
        return {subscription: null, transactions: []};
      }

      const {customerId, subscription} =
        await findSubscription(paystackSecret, customerCode);

      let subscriptionPayload = null;
      if (subscription) {
        const plan = subscription.plan || {};
        const card = subscription.authorization || null;
        subscriptionPayload = {
          status: subscription.status,
          tier: tierFromPlanCode(plan.plan_code),
          planName: plan.name || "BarHop Subscription",
          interval: plan.interval || null,
          amountCents: subscription.amount || plan.amount || 0,
          currency: plan.currency || "ZAR",
          nextPaymentDate: subscription.next_payment_date || null,
          card: card ? {
            brand: card.brand || card.card_type || "card",
            last4: card.last4 || "",
            expMonth: card.exp_month || "",
            expYear: card.exp_year || "",
          } : null,
        };
      }

      let transactions = [];
      if (customerId) {
        const txBody = await paystackGet(
            paystackSecret,
            `/transaction?customer=${customerId}&perPage=12`);
        transactions = (txBody.data || [])
            .filter((tx) => tx.status !== "abandoned")
            .map((tx) => ({
              reference: tx.reference,
              amountCents: tx.amount,
              currency: tx.currency || "ZAR",
              paidAt: tx.paid_at || tx.transaction_date || null,
              status: tx.status,
              description: (tx.plan && tx.plan.name) ||
                (tx.plan_object && tx.plan_object.name) ||
                "Subscription payment",
            }));
      }

      return {subscription: subscriptionPayload, transactions};
    });

// Generates a short-lived link to Paystack's hosted subscription
// management page, where the customer updates the card on file.
exports.getSubscriptionManageLink = onCall(
    {secrets: ["PAYSTACK_SECRET_KEY"]},
    async (request) => {
      if (!request.auth) {
        throw new HttpsError("unauthenticated", "User must be logged in.");
      }
      const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
      if (!paystackSecret) {
        throw new HttpsError(
            "internal", "Paystack secret key is missing in Firebase.");
      }

      const customerCode = await getCustomerCode(request.auth.uid);
      if (!customerCode) {
        throw new HttpsError(
            "failed-precondition", "You have no billing profile yet.");
      }
      const {subscription} =
        await findSubscription(paystackSecret, customerCode);
      if (!subscription) {
        throw new HttpsError(
            "failed-precondition",
            "No active subscription found for your account.");
      }

      const linkBody = await paystackGet(
          paystackSecret,
          `/subscription/${subscription.subscription_code}/manage/link`);
      return {link: linkBody.data.link};
    });

// Cancels auto-renewal for the caller's subscription (Paystack
// "disable"). Access continues until the paid period lapses — the
// subscription.disable webhook drops the tier when it actually ends.
exports.cancelPaystackSubscription = onCall(
    {secrets: ["PAYSTACK_SECRET_KEY"]},
    async (request) => {
      if (!request.auth) {
        throw new HttpsError("unauthenticated", "User must be logged in.");
      }
      const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
      if (!paystackSecret) {
        throw new HttpsError(
            "internal", "Paystack secret key is missing in Firebase.");
      }

      const customerCode = await getCustomerCode(request.auth.uid);
      if (!customerCode) {
        throw new HttpsError(
            "failed-precondition", "You have no billing profile yet.");
      }
      const {subscription} =
        await findSubscription(paystackSecret, customerCode);
      if (!subscription) {
        throw new HttpsError(
            "failed-precondition",
            "No active subscription found for your account.");
      }
      // Already scheduled to end — treat a repeat cancel as success.
      if (subscription.status === "non-renewing") {
        return {success: true, status: "non-renewing"};
      }

      await paystackPost(paystackSecret, "/subscription/disable", {
        code: subscription.subscription_code,
        token: subscription.email_token,
      });
      return {success: true, status: "non-renewing"};
    });

// ==============================
//  PAYSTACK WEBHOOK: SUBSCRIPTION FULFILLMENT
// ==============================

/**
 * Resolves the tier key ("starter" | "pro" | "enterprise") from a
 * Paystack plan code (monthly or annual), or null when unknown.
 * @param {string} planCode Paystack plan code from the event payload.
 * @return {?string} Matching tier key.
 */
function tierFromPlanCode(planCode) {
  for (const tierKey of Object.keys(TIER_PLANS)) {
    const intervals = TIER_PLANS[tierKey];
    for (const intervalKey of Object.keys(intervals)) {
      if (intervals[intervalKey].planCode === planCode) return tierKey;
    }
  }
  return null;
}

/**
 * Finds the owner's user document from a webhook event: prefer the
 * metadata.ownerId stamped at checkout, fall back to the stored
 * Paystack customer code for renewal charges (which drop metadata).
 * @param {FirebaseFirestore.Firestore} db Firestore instance.
 * @param {Object} data Paystack event data object.
 * @return {Promise<?FirebaseFirestore.DocumentReference>} User doc ref.
 */
async function resolveOwnerRef(db, data) {
  const metadataOwnerId = data.metadata && data.metadata.ownerId;
  if (metadataOwnerId) {
    return db.collection("users").doc(metadataOwnerId);
  }

  const customerCode = data.customer && data.customer.customer_code;
  if (!customerCode) return null;

  const snapshot = await db.collection("users")
      .where("paystackCustomerCode", "==", customerCode)
      .limit(1).get();
  return snapshot.empty ? null : snapshot.docs[0].ref;
}

/**
 * Server-only doc holding the owner's current Paystack plan code and when it
 * was last paid. Kept out of users/{uid} because firestore.rules lets owners
 * write their own user doc, and this gates whether a cancellation drops the
 * tier. No rules block matches this collection, so clients are denied.
 * @param {FirebaseFirestore.Firestore} db Firestore instance.
 * @param {string} uid Owner uid.
 * @return {FirebaseFirestore.DocumentReference} Billing doc ref.
 */
function billingRef(db, uid) {
  return db.collection("paystackBilling").doc(uid);
}

/**
 * True when planCode is the owner's current plan, or when no current
 * plan is recorded yet (owners who subscribed before it was tracked) or
 * the event carries no plan code (cannot tell, keep old behaviour).
 * @param {Object} billing The owner's billing doc data.
 * @param {?string} planCode Plan code from the event.
 * @return {boolean} Whether the event may change the tier.
 */
function isCurrentPlan(billing, planCode) {
  return !planCode || !billing.planCode || billing.planCode === planCode;
}

/**
 * Disables (stops renewal of) every BarHop subscription the customer
 * still has running, except the one just paid for. Already-disabled
 * subscriptions are skipped, so webhook retries are no-ops.
 * @param {string} secret Paystack secret key.
 * @param {number} customerId Paystack customer id (numeric).
 * @param {string} keepPlanCode Plan code of the new subscription.
 * @param {number} paidAt When the new subscription was paid for (ms).
 */
async function disableOtherSubscriptions(
    secret, customerId, keepPlanCode, paidAt) {
  // shortcut: first 100 subscriptions only, fine for one owner's history.
  const body = await paystackGet(
      secret, `/subscription?customer=${customerId}&perPage=100`);
  for (const sub of body.data || []) {
    const planCode = (sub.plan && sub.plan.plan_code) || sub.plan_code;
    if (!["active", "attention"].includes(sub.status) ||
        !tierFromPlanCode(planCode)) continue;
    // Signing up again on the same plan (after a failed card, say) must not
    // leave the old subscription charging too. The charge doesn't name its
    // subscription, so only one clearly older than the payment is the old one.
    const isOld = Date.parse(sub.createdAt) < paidAt - 60 * 60 * 1000;
    if (planCode === keepPlanCode && !isOld) continue;
    let token = sub.email_token;
    if (!token) {
      const detail = await paystackGet(
          secret, `/subscription/${sub.subscription_code}`);
      token = detail.data.email_token;
    }
    await paystackPost(secret, "/subscription/disable", {
      code: sub.subscription_code,
      token,
    });
    console.log(`Disabled superseded subscription ${sub.subscription_code}.`);
  }
}

/**
 * The plan an event paid for. Metadata alone is not proof: anyone with our
 * public key can start a small payment and write any tier into it, so without
 * a plan code the amount must match that tier's price.
 * @param {Object} data Paystack event data object.
 * @return {?string} A plan code from TIER_PLANS, or null.
 */
function paidPlanCode(data) {
  const planCode = data.plan && data.plan.plan_code;
  if (tierFromPlanCode(planCode)) return planCode;
  const plans = TIER_PLANS[data.metadata && data.metadata.tierLevel] || {};
  const match = data.currency === "ZAR" &&
    Object.values(plans).find((plan) => plan.amountCents === data.amount);
  return match ? match.planCode : null;
}

/**
 * Applies a subscription activation/renewal from a Paystack event:
 * updates the owner's user doc and the tier of all their venues, and
 * publishes the venue named in checkout metadata if it is approved. A
 * renewal arrives without metadata, and must never flip `published` back
 * on for a venue the owner manually unpublished. Idempotent —
 * charge.success and subscription.create both fire for a single signup,
 * in any order.
 *
 * A checkout charge (carries our metadata) makes its plan the owner's
 * current plan and disables every other BarHop subscription the
 * customer still has, so a plan change stops the old plan billing.
 * Events for any other plan (the old plan's renewals) are ignored, and so
 * is a checkout paid before the latest payment (Paystack resends for 72 h).
 * @param {FirebaseFirestore.Firestore} db Firestore instance.
 * @param {Object} data Paystack event data object.
 * @param {string} secret Paystack secret key.
 */
async function applyTierActivation(db, data, secret) {
  const ownerRef = await resolveOwnerRef(db, data);
  const planCode = paidPlanCode(data);
  const metadata = data.metadata || {};
  const tier = tierFromPlanCode(planCode);
  const customerCode = data.customer && data.customer.customer_code;

  // Only plan charges drive tiers; ignore one-off payments and events
  // we cannot attribute (subscription.create carries no metadata — the
  // paired charge.success completes activation instead).
  if (!ownerRef || !tier) {
    // Only charges have paid_at. A one-off payment is no error; one that names
    // a tier, or a plan charge with no owner, is money without a plan.
    if (data.paid_at && (tier || metadata.tierLevel)) {
      console.error(`Payment ${data.reference} gave nobody a plan.`);
    }
    return;
  }

  const isCheckout = Boolean(metadata.ownerId);
  const billing = (await billingRef(db, ownerRef.id).get()).data() || {};
  const paidAt = Date.parse(data.paid_at);
  if (isCheckout ? paidAt < billing.paidAt :
    !isCurrentPlan(billing, planCode)) {
    console.log(`Ignoring event for superseded plan ${planCode}.`);
    return;
  }
  // subscription.create has no paid_at: keep the one already stored.
  await billingRef(db, ownerRef.id).set({
    planCode,
    ...(paidAt ? {paidAt, unpaidSince: null} : {}),
  }, {merge: true});

  const update = {subscriptionTier: tier};
  if (customerCode) {
    // Remember the customer for renewals, which arrive without our
    // checkout metadata.
    update.paystackCustomerCode = customerCode;
  }
  await ownerRef.set(update, {merge: true});

  await applyTierToVenues(db, ownerRef.id, metadata.venueId, tier);

  // Last, so a Paystack fault never holds back what the owner paid for.
  // It still fails the event, and the (idempotent) retry disables again.
  if (isCheckout && data.customer && data.customer.id) {
    await disableOtherSubscriptions(
        secret, data.customer.id, planCode, paidAt);
  }
}

/**
 * Finds the owner losing their plan to a subscription.disable or
 * invoice.payment_failed event, or null when the event is about a
 * subscription they have already replaced.
 * @param {FirebaseFirestore.Firestore} db Firestore instance.
 * @param {Object} data Paystack event data object.
 * @param {string} secret Paystack secret key.
 * @return {Promise<?Object>} The owner's {ref, billing}.
 */
async function ownerLosingPlan(db, data, secret) {
  const ref = await resolveOwnerRef(db, data);
  if (!ref) return null;
  const billing = (await billingRef(db, ref.id).get()).data() || {};
  if (!isCurrentPlan(billing, data.plan && data.plan.plan_code)) return null;

  // They may have signed up to the same plan again, which the plan code
  // cannot show. An invoice nests its subscription.
  const code = data.subscription_code ||
    (data.subscription && data.subscription.subscription_code);
  const customerCode = data.customer && data.customer.customer_code;
  if (code && customerCode) {
    const customer = await paystackGet(secret, `/customer/${customerCode}`);
    const other = (customer.data.subscriptions || []).find((sub) =>
      sub.status === "active" && sub.subscription_code !== code);
    if (other) {
      console.log(`${code} ended, ${other.subscription_code} still runs.`);
      return null;
    }
  }
  return {ref, billing};
}

/**
 * Ends an owner's paid plan: trial tier, and their venues come off the
 * consumer app (Terms section 5, Refunds section 2). `hiddenUnpaid` marks
 * the ones taken down here, so a later renewal can put them back.
 * @param {FirebaseFirestore.Firestore} db Firestore instance.
 * @param {FirebaseFirestore.DocumentReference} ownerRef Owner's user doc.
 */
async function endPaidTier(db, ownerRef) {
  await ownerRef.set({subscriptionTier: "trial"}, {merge: true});
  await updateVenues(db, ownerRef.id, (venue) => tierLost(venue, "trial"));
}

/**
 * The fields for a venue whose plan or free period ended.
 * @param {Object} venue The venue's data.
 * @param {string} ownerTier The plan its owner still has, or "trial".
 * @return {Object} Fields to update.
 */
function tierLost(venue, ownerTier) {
  const subscriptionTier = venueTier(venue, ownerTier);
  return {
    subscriptionTier,
    ...(venue.published && !isPaidTier(subscriptionTier) ?
      {published: false, hiddenUnpaid: true} : {}),
  };
}

// Days a venue keeps its plan after a failed renewal. The Terms (sections 5
// and 15) and the Billing page promise 7: change all three together.
const GRACE_DAYS = 7;

// Ends plans whose renewal failed and was not paid within the grace period.
// Paystack only tries the card again on the NEXT payment date, so without
// this a failed renewal is a free month, or a free year on an annual plan.
// Also ends the free plans the admin gave (venues.compUntil).
//   firebase deploy --only functions:endUnpaidPlans
exports.endUnpaidPlans = onSchedule(
    {schedule: "every day 06:00", timeZone: "Africa/Johannesburg"},
    async () => {
      const db = admin.firestore();
      const unpaid = await db.collection("paystackBilling")
          .where("unpaidSince", "<=", Date.now() - GRACE_DAYS * 86400000)
          .get();
      for (const doc of unpaid.docs) {
        await endPaidTier(db, db.collection("users").doc(doc.id));
        await doc.ref.set({unpaidSince: null}, {merge: true});
        console.log(`Ended the unpaid plan of ${doc.id}.`);
      }

      const comped = await db.collection("venues")
          .where("compUntil", "<=", Date.now()).get();
      for (const doc of comped.docs) {
        const {ownerId} = doc.data();
        const owner = (await db.collection("users").doc(ownerId).get()).data();
        const ownerTier = (owner && owner.subscriptionTier) || "trial";
        await updateVenues(db, ownerId, (venue, id) => id === doc.id ?
          {...tierLost(venue, ownerTier), compUntil: null} : null);
        console.log(`Ended the free plan of venue ${doc.id}.`);
      }
    });

/**
 * Gives all of the owner's venues their plan. The one named at checkout goes
 * live, and so do those hidden because the plan was unpaid, but only once
 * approved and while not suspended (goLive).
 * @param {FirebaseFirestore.Firestore} db Firestore instance.
 * @param {string} ownerId Owner uid.
 * @param {?string} venueId Venue from the checkout metadata.
 * @param {string} tier Tier key to apply.
 */
async function applyTierToVenues(db, ownerId, venueId, tier) {
  await updateVenues(db, ownerId, (venue, id) => {
    const subscriptionTier = venueTier(venue, tier);
    return {
      subscriptionTier,
      ...(id === venueId || venue.hiddenUnpaid ?
        goLive({...venue, subscriptionTier}) : {}),
    };
  });
}

// Paystack calls this endpoint (server-to-server) for account events.
// charge.success / subscription.create activate or renew a
// subscription tier; subscription.disable drops the owner back to the
// trial tier; invoice.payment_failed starts the grace period.
exports.paystackWebhookHandler = onRequest(
    {secrets: ["PAYSTACK_SECRET_KEY"], cors: false},
    async (req, res) => {
      const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
      if (!paystackSecret) {
        console.error("Paystack secret key is missing in Firebase.");
        res.status(500).send("Webhook is not configured.");
        return;
      }

      // Paystack signs the raw body with the account's secret key.
      const signature = req.headers["x-paystack-signature"];
      const expected = crypto.createHmac("sha512", paystackSecret)
          .update(req.rawBody).digest("hex");
      if (!signature || signature !== expected) {
        console.error("Paystack webhook signature verification failed.");
        res.status(401).send("Invalid signature.");
        return;
      }

      const event = req.body;
      const eventName = event.event || event.type;
      const db = admin.firestore();

      try {
        if (eventName === "charge.success" ||
            eventName === "subscription.create") {
          await applyTierActivation(
              db, event.data || {}, paystackSecret);
        } else if (eventName === "subscription.not_renew") {
          // Portal cancellation: the subscription stays paid up until
          // the period lapses. Paystack sends subscription.disable when
          // it actually ends — that is when the tier drops.
        } else if (eventName === "subscription.disable") {
          const owner = await ownerLosingPlan(
              db, event.data || {}, paystackSecret);
          if (owner) await endPaidTier(db, owner.ref);
        } else if (eventName === "invoice.payment_failed") {
          const data = event.data || {};
          const owner = await ownerLosingPlan(db, data, paystackSecret);
          // Skip an invoice that was paid in the end, and don't restart the
          // clock when Paystack sends the same failure twice.
          if (owner && !owner.billing.unpaidSince &&
              !(Date.parse(data.created_at) < owner.billing.paidAt)) {
            await billingRef(db, owner.ref.id)
                .set({unpaidSince: Date.now()}, {merge: true});
          }
        }

        res.json({received: true});
      } catch (error) {
        // Non-2xx makes Paystack retry the event later, so fail loudly
        // on Firestore errors instead of acknowledging a dropped update.
        console.error("Paystack webhook handling error:", error);
        res.status(500).send("Webhook handler failed.");
      }
    });

// ==============================
//  FOURSQUARE PLACE LOOKUP (owner venue ownership confirmation)
// ==============================

// Same host + version as functions/refreshDistrictVenues.js, so the
// fsq_place_id captured here shares the namespace the scheduled district
// refresh writes onto stubs — that is what lets the consumer app dedupe an
// owner's real card against its bare Foursquare stub
// (src/services/venueService.ts). KEEP THESE TWO IN SYNC with that file.
const FSQ_SEARCH_URL = "https://places-api.foursquare.com/places/search";
const FSQ_API_VERSION = "2025-06-17";

// Proxied place search used by venue creation to CONFIRM the venue is a real
// Foursquare place and capture its fsq_place_id (→ venues/{id}.placeId).
// Server-side so the Foursquare key never reaches the browser bundle — a
// REACT_APP_* key would ship to every visitor. Requests only Pro (default)
// fields; no `fields` param, so it stays on the free/Pro tier.
exports.searchFoursquarePlaces = onCall(
    {secrets: ["FOURSQUARE_API_KEY"]},
    async (request) => {
      if (!request.auth) {
        throw new HttpsError("unauthenticated", "User must be logged in.");
      }

      const apiKey = process.env.FOURSQUARE_API_KEY;
      if (!apiKey) {
        throw new HttpsError(
            "internal", "Foursquare API key is missing in Firebase.");
      }

      const {query, near, ll} = request.data || {};
      if (!query || !String(query).trim()) {
        throw new HttpsError(
            "invalid-argument", "A venue name to search for is required.");
      }
      // Every search is billed.
      if (!(await takeOne(request.auth.uid, "search", 50))) {
        throw new HttpsError("resource-exhausted",
            "You have used today's venue searches. Try again tomorrow.");
      }

      const params = new URLSearchParams({
        query: String(query).trim(),
        limit: "10",
      });
      // Explicit coordinates win; otherwise search "near" a place name,
      // defaulting to Johannesburg so a bare venue name still resolves.
      if (ll && /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(ll)) {
        params.set("ll", ll);
      } else {
        params.set(
            "near", (near && String(near).trim()) || "Johannesburg, ZA");
      }

      let response;
      try {
        response = await fetch(`${FSQ_SEARCH_URL}?${params}`, {
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "X-Places-Api-Version": FSQ_API_VERSION,
            "accept": "application/json",
          },
        });
      } catch (err) {
        throw new HttpsError("unavailable", "Could not reach Foursquare.");
      }

      if (!response.ok) {
        console.error(`Foursquare search error (HTTP ${response.status}).`);
        throw new HttpsError(
            "failed-precondition", "Foursquare place search failed.");
      }

      const body = await response.json();
      const results = (body.results || [])
          .map((place) => {
            const geo = (place.geocodes && place.geocodes.main) || {};
            const loc = place.location || {};
            return {
              placeId: place.fsq_place_id,
              name: place.name || "",
              address: loc.formatted_address || loc.address || "",
              latitude:
                place.latitude != null ? place.latitude : geo.latitude,
              longitude:
                place.longitude != null ? place.longitude : geo.longitude,
              categories: (place.categories || [])
                  .map((c) => c.name)
                  .filter(Boolean),
            };
          })
          .filter((p) => p.placeId);

      // Track the billed search call for the admin console (best-effort).
      await recordFoursquareUsage(admin.firestore(), "search", 1)
          .catch(() => {});

      return {results};
    });

// ==============================
//  ADMIN CONSOLE
// ==============================

/**
 * Normalises an optional secret's value.
 *
 * Secret Manager entries for AdMob / RevenueCat must EXIST before any
 * deploy from this codebase succeeds, but the operator will not have real
 * credentials at that point. Placeholder values are therefore expected and
 * must read as "not configured" rather than being sent to an API.
 *
 * @param {string|undefined} value Raw environment value.
 * @return {string} The trimmed value, or "" when it is a placeholder.
 */
function cleanSecret(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const placeholders = ["unset", "none", "todo", "placeholder", "changeme"];
  return placeholders.includes(text.toLowerCase()) ? "" : text;
}

// How many months of history the Revenue & Expenses charts and the
// Predict Revenue regression run over.
const FINANCE_HISTORY_MONTHS = 12;

// Revenue & subscriptions for the admin console. Three external feeds:
// Paystack (B2B venue subscriptions), AdMob (consumer ad earnings) and
// RevenueCat (consumer in-app subscriptions). Expenses are NOT here — they
// live in Firestore and the page reads them with a live listener, same as
// venue / owner / usage figures.
//
// Only Paystack is load-bearing. AdMob and RevenueCat report their own
// {status} and the tab renders around whichever are missing, so the
// business-critical subscription numbers never depend on an ad account
// being wired up.
//
// SECRETS TRAP: firebase-tools validates every secret named below before
// ANY deploy from this codebase — an unset one blocks even unrelated
// scoped deploys. Create all five before deploying; a placeholder value is
// fine, the code treats anything falsy or "unset" as not-configured:
//   firebase functions:secrets:set ADMOB_PUBLISHER_ID
//   firebase functions:secrets:set ADMOB_CLIENT_ID
//   firebase functions:secrets:set ADMOB_CLIENT_SECRET
//   firebase functions:secrets:set ADMOB_REFRESH_TOKEN
//   firebase functions:secrets:set REVENUECAT_API_KEY
//   firebase functions:secrets:set REVENUECAT_PROJECT_ID
exports.getAdminRevenue = onCall(
    {
      secrets: [
        "PAYSTACK_SECRET_KEY",
        "ADMOB_PUBLISHER_ID",
        "ADMOB_CLIENT_ID",
        "ADMOB_CLIENT_SECRET",
        "ADMOB_REFRESH_TOKEN",
        "REVENUECAT_API_KEY",
        "REVENUECAT_PROJECT_ID",
      ],
      timeoutSeconds: 120,
    },
    async (request) => {
      assertAdmin(request);
      const secret = process.env.PAYSTACK_SECRET_KEY;
      if (!secret) {
        throw new HttpsError(
            "internal", "Paystack secret key is missing in Firebase.");
      }

      // Active subscriptions → MRR (monthly-equivalent) + per-tier counts.
      // shortcut: first 2,000 subscriptions, cancelled ones included; add
      // more pages once `truncated` comes back true.
      const subs = [];
      let truncated = true;
      for (let page = 1; page <= 20 && truncated; page += 1) {
        const body = await paystackGet(
            secret, `/subscription?perPage=100&page=${page}`);
        const rows = body.data || [];
        subs.push(...rows);
        truncated = rows.length === 100;
      }
      const activeStatuses = ["active", "non-renewing", "attention"];
      const byTier = {starter: 0, pro: 0, enterprise: 0};
      let mrrCents = 0;
      let activeSubscriptions = 0;
      subs.forEach((sub) => {
        if (!activeStatuses.includes(sub.status)) return;
        const plan = sub.plan || {};
        const tier = tierFromPlanCode(plan.plan_code || sub.plan_code);
        if (!tier) return;
        activeSubscriptions += 1;
        if (byTier[tier] !== undefined) byTier[tier] += 1;
        const amount = sub.amount || plan.amount || 0;
        const interval = plan.interval || "monthly";
        mrrCents += /year|annual/i.test(interval) ? amount / 12 : amount;
      });

      // This month's successful transaction volume.
      const monthStart = new Date();
      monthStart.setUTCDate(1);
      monthStart.setUTCHours(0, 0, 0, 0);
      const totalsBody = await paystackGet(
          secret, `/transaction/totals?from=${monthStart.toISOString()}`);
      const totals = totalsBody.data || {};

      // Most recent successful charges.
      const txBody = await paystackGet(secret, "/transaction?perPage=10");
      const recentTransactions = (txBody.data || [])
          .filter((tx) => tx.status === "success")
          .map((tx) => ({
            reference: tx.reference,
            amountCents: tx.amount,
            currency: tx.currency || "ZAR",
            paidAt: tx.paid_at || tx.transaction_date || null,
            email: (tx.customer && tx.customer.email) || "",
            plan: (tx.plan && tx.plan.name) ||
              (tx.plan_object && tx.plan_object.name) || "",
          }));

      // The three history/consumer feeds run in parallel — each resolves to
      // its own {status} envelope and never rejects, so one dead account
      // cannot take the whole tab down.
      const months = financeSources.recentMonthKeys(FINANCE_HISTORY_MONTHS);
      const [paystackHistory, admob, revenueCat] = await Promise.all([
        financeSources.fetchPaystackHistory(paystackGet, secret, months),
        financeSources.fetchAdMobRevenue({
          publisherId: cleanSecret(process.env.ADMOB_PUBLISHER_ID),
          clientId: cleanSecret(process.env.ADMOB_CLIENT_ID),
          clientSecret: cleanSecret(process.env.ADMOB_CLIENT_SECRET),
          refreshToken: cleanSecret(process.env.ADMOB_REFRESH_TOKEN),
        }, months),
        financeSources.fetchRevenueCatOverview(
            cleanSecret(process.env.REVENUECAT_API_KEY),
            cleanSecret(process.env.REVENUECAT_PROJECT_ID)),
      ]);

      // One row per month, already merged, so the client charts a single
      // aligned series instead of reconciling three shapes itself.
      const history = months.map((key) => {
        const pay = paystackHistory.byMonth[key] ||
          {volumeCents: 0, count: 0};
        const ads = admob.byMonth[key] ||
          {earningsCents: 0, impressions: 0, clicks: 0};
        return {
          month: key,
          subscriptionCents: pay.volumeCents,
          transactionCount: pay.count,
          adCents: ads.earningsCents,
          adImpressions: ads.impressions,
          adClicks: ads.clicks,
          totalCents: pay.volumeCents + ads.earningsCents,
        };
      });

      return {
        generatedAt: new Date().toISOString(),
        mrrCents: Math.round(mrrCents),
        activeSubscriptions,
        byTier,
        truncated: truncated || paystackHistory.truncated === true,
        thisMonth: {
          volumeCents: totals.total_volume || 0,
          count: totals.total_transactions || 0,
        },
        recentTransactions,
        history,
        consumer: revenueCat,
        ads: {
          status: admob.status,
          currency: admob.currency,
          message: admob.message || null,
        },
        sources: {
          paystack: paystackHistory.status,
          admob: admob.status,
          revenueCat: revenueCat.status,
        },
      };
    });
