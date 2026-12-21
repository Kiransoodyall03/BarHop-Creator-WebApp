/* eslint-disable */
// Offline check of paystackWebhookHandler: upgrades, retries, superseded plans.
//   node functions/scripts/checkPaystackWebhook.js
const assert = require("assert");
const path = require("path");
const crypto = require("crypto");
const FN = path.join(__dirname, "..");
const Module = require("module");
// Fake Firestore: map path -> data.
const store = {};
const docRef = (p) => ({id: p.split("/").pop(), path: p,
  get: async () => ({exists: p in store, data: () => store[p]}),
  set: async (d) => { store[p] = {...(store[p] || {}), ...d}; },
  update: async (d) => { store[p] = {...store[p], ...d}; }});
const query = (col, field, val) => ({limit: () => query(col, field, val),
  get: async () => { const docs = Object.keys(store).filter((k) => k.startsWith(col + "/") && k.split("/").length === 2 && store[k][field] === val).map((k) => ({ref: docRef(k)}));
    return {empty: !docs.length, docs, forEach: (f) => docs.forEach(f)}; }});
const db = {collection: (c) => ({doc: (id) => docRef(`${c}/${id}`), where: (f, _o, v) => query(c, f, v)}),
  batch: () => { const ops = []; return {update: (r, d) => ops.push([r, d]), commit: async () => { for (const [r, d] of ops) await r.update(d); }}; }};
const fakeAdmin = {initializeApp() {}, apps: [1], firestore: Object.assign(() => db, {FieldValue: {serverTimestamp: () => 0, increment: () => 0, arrayUnion: () => 0, delete: () => 0}, Timestamp: {now: () => 0}}), messaging: () => ({})};
const origLoad = Module._load;
Module._load = function(req, ...a) { return req === "firebase-admin" ? fakeAdmin : origLoad.call(this, req, ...a); };
process.env.PAYSTACK_SECRET_KEY = "sk_test";
// Fake Paystack.
const calls = []; let subs = []; let paystackDown = false;
global.fetch = async (url, opt) => { calls.push([opt.method, url, opt.body]);
  const u = new URL(url);
  if (opt.method === "POST" && u.pathname === "/subscription/disable") {
    if (paystackDown) return {ok: false, status: 500, json: async () => ({})};
    const b = JSON.parse(opt.body); const s = subs.find((x) => x.subscription_code === b.code);
    assert.strictEqual(b.token, s.email_token); s.status = "non-renewing";
    return {ok: true, json: async () => ({status: true})}; }
  if (u.pathname === "/subscription") return {ok: true, json: async () => ({status: true, data: subs})};
  throw new Error("unexpected " + url); };
const fns = require(path.resolve(FN, "index.js"));
const send = async (event, data) => { const raw = Buffer.from(JSON.stringify({event, data}));
  const req = {headers: {"x-paystack-signature": crypto.createHmac("sha512", "sk_test").update(raw).digest("hex")}, rawBody: raw, body: {event, data}, method: "POST"};
  let code = 200; const res = new (require("events"))();
  const done = () => res.emit("finish");
  Object.assign(res, {status(c) { code = c; return res; }, send: done, json: done, set() {}, setHeader() {}, getHeader() {}, end: done});
  await fns.paystackWebhookHandler(req, res); return code; };
(async () => {
  // Learn real plan codes from index.js TIER_PLANS via tierFromPlanCode is private; read file.
  const src = require("fs").readFileSync(path.resolve(FN, "index.js"), "utf8");
  const codes = [...src.matchAll(/planCode:\s*"([^"]+)"/g)].map((m) => m[1]);
  const [s1, p1] = [codes[0], codes.find((c, i) => i >= 2 && c !== codes[0] && c !== codes[1])];
  store["users/u1"] = {paystackCustomerCode: "CUS_1"}; store["venues/v1"] = {ownerId: "u1"};
  const cust = {id: 42, customer_code: "CUS_1"};
  // Legacy owner on starter: renewal with no tracking doc applies.
  assert.strictEqual(await send("charge.success", {plan: {plan_code: s1}, customer: cust}), 200);
  assert.strictEqual(store["users/u1"].subscriptionTier, "starter");
  subs = [{subscription_code: "SUB_old", status: "active", email_token: "tok_old", plan: {plan_code: s1}}];
  // Upgrade checkout to pro while Paystack can't disable: the venue still gets
  // what was paid for, and the 500 makes Paystack resend the event.
  const md = {ownerId: "u1", venueId: "v1", tierLevel: "pro"};
  paystackDown = true;
  assert.strictEqual(await send("charge.success", {plan: {plan_code: p1}, customer: cust, metadata: md}), 500);
  assert.strictEqual(store["venues/v1"].subscriptionTier, "pro");
  assert.strictEqual(store["venues/v1"].published, true);
  paystackDown = false;
  assert.strictEqual(await send("charge.success", {plan: {plan_code: p1}, customer: cust, metadata: md}), 200);
  subs.push({subscription_code: "SUB_new", status: "active", email_token: "tok_new", plan: {plan_code: p1}});
  assert.strictEqual(subs[0].status, "non-renewing");
  assert.strictEqual(store["users/u1"].subscriptionTier, "pro");
  // Retry of the same checkout event: no further disable calls.
  const before = calls.filter((c) => c[0] === "POST").length;
  assert.strictEqual(await send("charge.success", {plan: {plan_code: p1}, customer: cust, metadata: md}), 200);
  assert.strictEqual(calls.filter((c) => c[0] === "POST").length, before);
  // Old plan's late renewal / create / disable: ignored.
  await send("charge.success", {plan: {plan_code: s1}, customer: cust});
  await send("subscription.create", {plan: {plan_code: s1}, customer: cust, subscription_code: "SUB_old"});
  await send("subscription.disable", {plan: {plan_code: s1}, customer: cust, subscription_code: "SUB_old"});
  assert.strictEqual(store["users/u1"].subscriptionTier, "pro");
  assert.strictEqual(store["venues/v1"].subscriptionTier, "pro");
  // New plan renewal applies; new plan disable drops to trial.
  await send("subscription.create", {plan: {plan_code: p1}, customer: cust});
  assert.strictEqual(store["users/u1"].subscriptionTier, "pro");
  await send("subscription.disable", {plan: {plan_code: p1}, customer: cust});
  assert.strictEqual(store["users/u1"].subscriptionTier, "trial");
  console.log("OK", {s1, p1});
})().catch((e) => { console.error(e); process.exit(1); });
