/* eslint-disable */
// Offline check of revenueCatWebhook: failed cards, late events, plan changes, moved accounts.
//   node functions/scripts/checkRevenueCatWebhook.js
const assert = require("assert");
const path = require("path");
const Module = require("module");
// Fake Firestore: map path -> data.
let store = {};
const docRef = (p) => ({path: p, collection: (c) => ({doc: (id) => docRef(`${p}/${c}/${id}`)})});
const snap = (ref) => ({exists: ref.path in store, data: () => store[ref.path]});
const db = {collection: (c) => ({doc: (id) => docRef(`${c}/${id}`)}),
  runTransaction: (fn) => fn({getAll: async (...refs) => refs.map(snap),
    set: (ref, d, o) => { store[ref.path] = {...(o?.merge ? store[ref.path] : {}), ...d}; }})};
const fakeAdmin = {firestore: Object.assign(() => db, {FieldValue: {serverTimestamp: () => 0}})};
const origLoad = Module._load;
Module._load = function(req, ...a) { return req === "firebase-admin" ? fakeAdmin : origLoad.call(this, req, ...a); };
process.env.REVENUECAT_WEBHOOK_SECRET = "s";
const {revenueCatWebhook} = require(path.join(__dirname, "..", "revenueCatWebhook.js"));
const send = async (event, auth = "Bearer s") => {
  const headers = {authorization: auth};
  const req = {method: "POST", headers, get: (h) => headers[h.toLowerCase()], body: {event}};
  let code = 200; const res = new (require("events"))();
  const done = () => res.emit("finish");
  Object.assign(res, {status(c) { code = c; return res; }, send: done, json: done, set() {}, setHeader() {}, getHeader() {}, end: done});
  await revenueCatWebhook(req, res); return code; };
const ev = (type, at, sub = "A", extra) => ({type, app_user_id: "u1", entitlement_ids: ["pro"], event_timestamp_ms: at, original_transaction_id: sub, ...extra});
const tier = (uid = "u1") => store[`users/${uid}`]?.consumerTier;
(async () => {
  store = {"users/u1": {displayName: "K"}, "users/u2": {}, "users/u3": {}};
  assert.strictEqual(await send(ev("INITIAL_PURCHASE", 10), "Bearer wrong"), 401);
  assert.strictEqual(tier(), undefined);
  assert.strictEqual(await send(ev("INITIAL_PURCHASE", 10)), 200);
  assert.strictEqual(tier(), "pro");
  assert.strictEqual(store["users/u1"].displayName, "K");
  // A failed card, a cancellation or a pause keeps what was paid for.
  for (const type of ["BILLING_ISSUE", "CANCELLATION", "SUBSCRIPTION_PAUSED", "TEST"]) await send(ev(type, 11));
  assert.strictEqual(tier(), "pro");
  // Plan change: the old subscription ending must not remove the new one.
  await send(ev("INITIAL_PURCHASE", 20, "B"));
  await send(ev("EXPIRATION", 21, "A"));
  assert.strictEqual(tier(), "pro");
  // Other entitlements are none of our business.
  await send(ev("EXPIRATION", 22, "B", {entitlement_ids: ["other"]}));
  assert.strictEqual(tier(), "pro");
  // The running one ending removes Pro, and a late older event can't bring it back.
  await send(ev("EXPIRATION", 30, "B"));
  assert.strictEqual(tier(), "free");
  await send(ev("RENEWAL", 25, "B"));
  assert.strictEqual(tier(), "free");
  await send(ev("RENEWAL", 40, "B"));
  assert.strictEqual(tier(), "pro");
  // Restored on another account: Pro moves, even if the event is sent twice.
  const move = {type: "TRANSFER", event_timestamp_ms: 50, transferred_from: ["u1"], transferred_to: ["u2"]};
  assert.strictEqual(await send(move), 200);
  assert.deepStrictEqual([tier("u1"), tier("u2")], ["free", "pro"]);
  await send(move);
  assert.deepStrictEqual([tier("u1"), tier("u2")], ["free", "pro"]);
  await send(ev("EXPIRATION", 60, "B", {app_user_id: "u2"}));
  assert.strictEqual(tier("u2"), "free");
  // An old account without Pro has nothing to give.
  await send({...move, event_timestamp_ms: 70, transferred_to: ["u3"]});
  assert.strictEqual(tier("u3"), undefined);
  // A deleted account's document stays deleted.
  await send(ev("EXPIRATION", 80, "C", {app_user_id: "gone"}));
  assert.ok(!("users/gone" in store));
  // Subscribers from before the billing state existed still expire.
  store["users/old"] = {consumerTier: "pro"};
  await send(ev("EXPIRATION", 90, "D", {app_user_id: "old"}));
  assert.strictEqual(tier("old"), "free");
  console.log("OK");
})().catch((e) => { console.error(e); process.exit(1); });
