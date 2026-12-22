/* eslint-disable */
// Offline check of paystackWebhookHandler: upgrades, retries, superseded plans, failed renewals.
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
const query = (col, field, val, op) => ({limit: () => query(col, field, val, op),
  get: async () => { const docs = Object.keys(store).filter((k) => k.startsWith(col + "/") && k.split("/").length === 2 && (op === "<=" ? store[k][field] != null && store[k][field] <= val : store[k][field] === val)).map((k) => ({id: k.split("/")[1], ref: docRef(k), data: () => store[k]}));
    return {empty: !docs.length, docs, forEach: (f) => docs.forEach(f)}; }});
const db = {collection: (c) => ({doc: (id) => docRef(`${c}/${id}`), where: (f, o, v) => query(c, f, v, o)}),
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
  if (u.pathname === "/customer/CUS_1") return {ok: true, json: async () => ({status: true, data: {id: 42, subscriptions: subs}})};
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
  assert.strictEqual(store["venues/v1"].published, false); // Refunds section 2: live until the paid period ends

  // A late checkout message for an older payment must not undo a newer one.
  const day = (n) => new Date(Date.UTC(2027, 0, n)).toISOString();
  subs = [];
  await send("charge.success", {plan: {plan_code: p1}, customer: cust, metadata: md, paid_at: day(10)});
  await send("charge.success", {plan: {plan_code: s1}, customer: cust, metadata: {...md, tierLevel: "starter"}, paid_at: day(9)});
  assert.strictEqual(store["users/u1"].subscriptionTier, "pro");
  assert.strictEqual(store["venues/v1"].published, true);

  // Failed renewal: nothing changes for 7 days, then the plan ends and the venue is hidden.
  const DAY = 86400000;
  subs = [{subscription_code: "SUB_a", status: "attention", email_token: "tok_a", createdAt: day(10), plan: {plan_code: p1}}];
  const failed = {invoice_code: "INV_1", created_at: day(40), customer: cust, subscription: {subscription_code: "SUB_a"}};
  await send("invoice.payment_failed", {...failed, created_at: day(5)}); // already paid since
  assert.ok(!store["paystackBilling/u1"].unpaidSince);
  await send("invoice.payment_failed", failed);
  assert.ok(store["paystackBilling/u1"].unpaidSince);
  store["paystackBilling/u1"].unpaidSince = Date.now() - 6 * DAY;
  await send("invoice.payment_failed", failed); // sent twice: the clock keeps running
  await fns.endUnpaidPlans.run({});
  assert.strictEqual(store["users/u1"].subscriptionTier, "pro");
  store["paystackBilling/u1"].unpaidSince = Date.now() - 8 * DAY;
  await fns.endUnpaidPlans.run({});
  assert.strictEqual(store["venues/v1"].subscriptionTier, "trial");
  assert.strictEqual(store["venues/v1"].published, false);

  // The card works again next month: plan and listing come back.
  store["venues/v2"] = {ownerId: "u1", published: false}; // the owner took this one down
  await send("charge.success", {plan: {plan_code: p1}, customer: cust, paid_at: day(70)});
  assert.strictEqual(store["venues/v1"].published, true);
  assert.strictEqual(store["venues/v2"].published, false);

  // Paying again on the same plan stops the old subscription, and ends the grace period.
  await send("invoice.payment_failed", {...failed, created_at: day(100)});
  await send("charge.success", {plan: {plan_code: p1}, customer: cust, metadata: md, paid_at: day(101)});
  assert.strictEqual(subs[0].status, "non-renewing");
  assert.ok(!store["paystackBilling/u1"].unpaidSince);
  subs.push({subscription_code: "SUB_b", status: "active", email_token: "tok_b", createdAt: day(101), plan: {plan_code: p1}});
  await send("charge.success", {plan: {plan_code: p1}, customer: cust, metadata: md, paid_at: day(101)});
  assert.strictEqual(subs[1].status, "active");
  // The old one ending, on the same plan, must not end the new one.
  await send("subscription.disable", {plan: {plan_code: p1}, customer: cust, subscription_code: "SUB_a"});
  assert.strictEqual(store["users/u1"].subscriptionTier, "pro");
  assert.strictEqual(store["venues/v1"].published, true);
  console.log("OK", {s1, p1});
})().catch((e) => { console.error(e); process.exit(1); });
