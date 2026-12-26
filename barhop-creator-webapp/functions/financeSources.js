// External revenue sources for the admin console's Revenue & Expenses and
// Predict Revenue tabs.
//
// Three independent feeds, each of which MUST be able to fail on its own
// without taking the tab down:
//
//   * Paystack   — B2B venue subscriptions. Always configured.
//   * AdMob      — consumer ad earnings. Needs an OAuth2 refresh token.
//   * RevenueCat — consumer in-app subscriptions. Needs a v2 API key.
//
// AdMob and RevenueCat are unconfigured until the operator completes their
// respective setup, so every fetcher here returns a {status, ...} envelope
// rather than throwing. "not_configured" and "error" are normal states the
// UI renders around — a missing ad feed must never break the Paystack
// figures, which are the ones the business actually runs on.
//
// All money crossing this module's boundary is INTEGER CENTS, matching the
// Paystack convention already used throughout index.js. AdMob reports
// micros and RevenueCat reports floats; both are converted here so the
// client never has to know which source a number came from.

const ADMOB_API = "https://admob.googleapis.com/v1";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVENUECAT_API = "https://api.revenuecat.com/v2";

/**
 * Formats a Date as the "YYYY-MM" key used everywhere in the finance UI.
 *
 * @param {Date} date Any date inside the wanted month.
 * @return {string} Zero-padded month key, e.g. "2026-08".
 */
function monthKey(date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${date.getUTCFullYear()}-${month}`;
}

/**
 * Builds the list of month keys ending with the current month, oldest
 * first. This is the x-axis every source aligns onto.
 *
 * @param {number} count How many months to include, including this one.
 * @return {Array<string>} e.g. ["2025-09", ..., "2026-08"].
 */
function recentMonthKeys(count) {
  const keys = [];
  const cursor = new Date();
  cursor.setUTCDate(1);
  cursor.setUTCHours(0, 0, 0, 0);
  for (let i = count - 1; i >= 0; i -= 1) {
    const month = new Date(cursor);
    month.setUTCMonth(cursor.getUTCMonth() - i);
    keys.push(monthKey(month));
  }
  return keys;
}

/**
 * First instant of the month a key names, as a Date.
 *
 * @param {string} key A "YYYY-MM" month key.
 * @return {Date} UTC midnight on the 1st.
 */
function monthStart(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
}

/**
 * First instant of the month AFTER the one a key names. Used as an
 * exclusive upper bound so month buckets cannot double-count a charge.
 *
 * @param {string} key A "YYYY-MM" month key.
 * @return {Date} UTC midnight on the 1st of the next month.
 */
function nextMonthStart(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
}

// ==============================
//  PAYSTACK — monthly history
// ==============================

/**
 * Pages through Paystack's transaction list and buckets successful
 * charges by calendar month.
 *
 * Deliberately paginates the raw transaction list rather than calling
 * /transaction/totals once per month: totals costs one HTTP round trip per
 * month (12+ calls) and still cannot break a month down by plan. One
 * paged sweep gives the same monthly sums plus room to grow.
 *
 * @param {function(string, string): Promise<Object>} paystackGet Bound
 *   GET helper from index.js.
 * @param {string} secret Paystack secret key.
 * @param {Array<string>} months Month keys to bucket into.
 * @return {Promise<Object>} {status, byMonth, transactionCount, truncated}.
 */
async function fetchPaystackHistory(paystackGet, secret, months) {
  const byMonth = {};
  months.forEach((key) => {
    byMonth[key] = {volumeCents: 0, count: 0};
  });

  // Anything older than the window is irrelevant, so stop paging once a
  // page's newest transaction predates it.
  const windowStart = monthStart(months[0]);
  const MAX_PAGES = 20;
  const PER_PAGE = 100;

  let transactionCount = 0;
  let truncated = true; // until a page shows there is nothing left to read
  try {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const body = await paystackGet(
          secret,
          `/transaction?status=success&perPage=${PER_PAGE}&page=${page}`);
      const rows = body.data || [];
      let sawOlderThanWindow = false;
      rows.forEach((tx) => {
        const paidAt = tx.paid_at || tx.transaction_date;
        if (!paidAt) return;
        const when = new Date(paidAt);
        if (Number.isNaN(when.getTime())) return;
        if (when < windowStart) {
          sawOlderThanWindow = true;
          return;
        }
        if (tx.status !== "success") return;
        const key = monthKey(when);
        if (!byMonth[key]) return;
        byMonth[key].volumeCents += tx.amount || 0;
        byMonth[key].count += 1;
        transactionCount += 1;
      });

      if (sawOlderThanWindow || rows.length < PER_PAGE) {
        truncated = false;
        break;
      }
    }
    return {status: "ok", byMonth, transactionCount, truncated};
  } catch (error) {
    console.error("Paystack history error:", error.message);
    return {status: "error", byMonth, transactionCount, message: error.message};
  }
}

// ==============================
//  ADMOB — estimated earnings
// ==============================

/**
 * Exchanges a long-lived OAuth2 refresh token for a short-lived access
 * token. AdMob has no API-key auth — a refresh token obtained once through
 * the consent screen is the only non-interactive option.
 *
 * @param {Object} config {clientId, clientSecret, refreshToken}.
 * @return {Promise<string>} A bearer access token.
 */
async function getAdMobAccessToken(config) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });

  const body = await response.json().catch(() => null);
  if (!response.ok || !body || !body.access_token) {
    const detail = (body && (body.error_description || body.error)) ||
      `HTTP ${response.status}`;
    throw new Error(`AdMob token exchange failed: ${detail}`);
  }
  return body.access_token;
}

/**
 * Reads a "YYYYMM" AdMob dimension value into our "YYYY-MM" key format.
 *
 * @param {string} raw AdMob's MONTH dimension value.
 * @return {string} Normalised month key.
 */
function admobMonthToKey(raw) {
  const text = String(raw || "");
  if (text.length !== 6) return text;
  return `${text.slice(0, 4)}-${text.slice(4)}`;
}

/**
 * Pulls estimated earnings, impressions and clicks per month from the
 * AdMob Network Report.
 *
 * Two caveats the UI surfaces to the operator: figures are ESTIMATED and
 * settle over roughly 24 hours, and they are reported in the AdMob
 * account's own currency, which is not necessarily ZAR.
 *
 * @param {Object} config {publisherId, clientId, clientSecret,
 *   refreshToken}.
 * @param {Array<string>} months Month keys to report over.
 * @return {Promise<Object>} {status, byMonth, currency}.
 */
async function fetchAdMobRevenue(config, months) {
  const byMonth = {};
  months.forEach((key) => {
    byMonth[key] = {earningsCents: 0, impressions: 0, clicks: 0};
  });

  const configured = config && config.publisherId && config.clientId &&
    config.clientSecret && config.refreshToken;
  if (!configured) {
    return {status: "not_configured", byMonth, currency: null};
  }

  try {
    const accessToken = await getAdMobAccessToken(config);
    const from = monthStart(months[0]);
    // AdMob's endDate is inclusive, so step back a day from the exclusive
    // bound to avoid pulling a stray day of next month.
    const to = new Date(nextMonthStart(months[months.length - 1]).getTime() -
      86400000);

    const response = await fetch(
        `${ADMOB_API}/accounts/${config.publisherId}/networkReport:generate`,
        {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            reportSpec: {
              dateRange: {
                startDate: {
                  year: from.getUTCFullYear(),
                  month: from.getUTCMonth() + 1,
                  day: from.getUTCDate(),
                },
                endDate: {
                  year: to.getUTCFullYear(),
                  month: to.getUTCMonth() + 1,
                  day: to.getUTCDate(),
                },
              },
              dimensions: ["MONTH"],
              metrics: ["ESTIMATED_EARNINGS", "IMPRESSIONS", "CLICKS"],
            },
          }),
        });

    const body = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(body)) {
      const detail = (body && body.error && body.error.message) ||
        `HTTP ${response.status}`;
      throw new Error(detail);
    }

    let currency = null;
    body.forEach((entry) => {
      if (entry.header && entry.header.localizationSettings) {
        currency = entry.header.localizationSettings.currencyCode || null;
      }
      if (!entry.row) return;
      const dims = entry.row.dimensionValues || {};
      const metrics = entry.row.metricValues || {};
      const key = admobMonthToKey(dims.MONTH && dims.MONTH.value);
      if (!byMonth[key]) return;

      // ESTIMATED_EARNINGS arrives in micros: 1,000,000 micros = 1 unit of
      // currency = 100 cents, so cents = micros / 10,000.
      const micros = Number(
          (metrics.ESTIMATED_EARNINGS &&
            metrics.ESTIMATED_EARNINGS.microsValue) || 0);
      byMonth[key].earningsCents = Math.round(micros / 10000);
      byMonth[key].impressions = Number(
          (metrics.IMPRESSIONS && metrics.IMPRESSIONS.integerValue) || 0);
      byMonth[key].clicks = Number(
          (metrics.CLICKS && metrics.CLICKS.integerValue) || 0);
    });

    return {status: "ok", byMonth, currency};
  } catch (error) {
    console.error("AdMob report error:", error.message);
    return {
      status: "error",
      byMonth,
      currency: null,
      message: error.message,
    };
  }
}

// ==============================
//  REVENUECAT — consumer subscriptions
// ==============================

/**
 * Reads current consumer subscription metrics from RevenueCat.
 *
 * The v2 overview endpoint reports CURRENT STATE only — there is no
 * monthly back-series here, so consumer revenue contributes to the
 * present-day totals and to forecast inputs, but not to the historical
 * chart. (Real consumer history would come from accumulating
 * revenueCatWebhook events into Firestore, which is a separate change.)
 *
 * @param {string} apiKey RevenueCat v2 secret API key.
 * @param {string} projectId RevenueCat project id.
 * @return {Promise<Object>} {status, mrrCents, activeSubscriptions,
 *   trailingRevenueCents, currency}.
 */
async function fetchRevenueCatOverview(apiKey, projectId) {
  const empty = {
    mrrCents: 0,
    activeSubscriptions: 0,
    trailingRevenueCents: 0,
    currency: null,
    currencyMatches: false,
  };

  if (!apiKey || !projectId) {
    return Object.assign({status: "not_configured"}, empty);
  }

  try {
    const response = await fetch(
        `${REVENUECAT_API}/projects/${projectId}/metrics/overview`,
        {headers: {"Authorization": `Bearer ${apiKey}`}});

    const body = await response.json().catch(() => null);
    if (!response.ok || !body || !Array.isArray(body.metrics)) {
      const detail = (body && (body.message || body.error)) ||
        `HTTP ${response.status}`;
      throw new Error(detail);
    }

    const valueOf = (id) => {
      const metric = body.metrics.find((m) => m.id === id);
      return metric && typeof metric.value === "number" ? metric.value : 0;
    };

    // RevenueCat reports in the project's DISPLAY currency, which is not
    // necessarily ZAR — the response carries it at the top level (the
    // per-metric `unit` is only a symbol like "$", too ambiguous to trust).
    //
    // Everything else in this dashboard is Rand. Silently adding USD MRR to
    // ZAR subscription revenue would corrupt every total, margin and forecast
    // on the page with no visible symptom, so a mismatch is reported and the
    // caller is expected to refuse the figure rather than convert it. We do
    // NOT apply an exchange rate: a hardcoded one goes stale, and a live FX
    // lookup makes historical figures irreproducible.
    const currency = String(body.currency || "").toUpperCase() || null;
    const currencyMatches = currency === "ZAR";

    return {
      status: "ok",
      // RevenueCat reports whole currency units as floats, not cents.
      mrrCents: Math.round(valueOf("mrr") * 100),
      activeSubscriptions: Math.round(valueOf("active_subscriptions")),
      trailingRevenueCents: Math.round(valueOf("revenue") * 100),
      currency,
      currencyMatches,
    };
  } catch (error) {
    console.error("RevenueCat overview error:", error.message);
    return Object.assign(
        {status: "error", message: error.message}, empty);
  }
}

module.exports = {
  monthKey,
  recentMonthKeys,
  monthStart,
  nextMonthStart,
  fetchPaystackHistory,
  fetchAdMobRevenue,
  fetchRevenueCatOverview,
};
