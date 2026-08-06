// ─────────────────────────────────────────────────────────────────────────────
// finance — pure money maths for the Revenue & Expenses and Predict Revenue
// tabs. No React, no Firestore, no network: everything here is a function of
// its arguments, which is what makes the forecast testable.
//
// Money is INTEGER CENTS throughout, matching Paystack, financeSources.js and
// expenseService.js. Months are 'YYYY-MM' strings.
//
// ── On the word "predictive" ────────────────────────────────────────────────
// The forecast below is a DRIVER MODEL, not a machine-learning model, and it
// is labelled that way in the UI on purpose. It projects subscriber counts
// forward from acquisition and churn, prices them at the real plan rates, and
// grows the ad and consumer lines at rates the operator sets. Every number it
// produces can be traced to an input the operator can see and change.
//
// A neural net fitted to a handful of months of a pre-revenue SaaS would look
// more impressive and mean considerably less: with n < 24 there is nothing to
// learn that a trend line does not already capture, and a black box that
// cannot be interrogated is worse than useless for a business decision. The
// statistical baseline we DO provide is an ordinary least-squares trend with
// its R², so the operator can see how well a straight line even fits.
// ─────────────────────────────────────────────────────────────────────────────

import { PLANS } from '../data/plans';

// ==============================
//  MONTH KEYS
// ==============================

/**
 * Formats a Date as the 'YYYY-MM' key used across the finance UI.
 *
 * @param {Date} date Any date inside the wanted month.
 * @return {string} e.g. '2026-08'.
 */
export function monthKey(date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}`;
}

/**
 * Shifts a month key by a number of months.
 *
 * @param {string} key A 'YYYY-MM' key.
 * @param {number} delta Months to add; negative goes back.
 * @return {string} The shifted key.
 */
export function addMonths(key, delta) {
  const [year, month] = key.split('-').map(Number);
  return monthKey(new Date(Date.UTC(year, month - 1 + delta, 1)));
}

/**
 * The `count` month keys ending at `endKey`, oldest first.
 *
 * @param {string} endKey Last month in the range.
 * @param {number} count How many months, including endKey.
 * @return {Array<string>} Ascending month keys.
 */
export function monthRange(endKey, count) {
  const keys = [];
  for (let i = count - 1; i >= 0; i -= 1) keys.push(addMonths(endKey, -i));
  return keys;
}

/**
 * Short human label for a chart axis.
 *
 * @param {string} key A 'YYYY-MM' key.
 * @return {string} e.g. 'Aug 26'.
 */
export function formatMonthLabel(key) {
  const [year, month] = key.split('-').map(Number);
  const name = new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-ZA', {
    month: 'short',
    timeZone: 'UTC',
  });
  return `${name} ${String(year).slice(2)}`;
}

/**
 * Formats cents as Rand for display.
 *
 * Groups thousands by hand rather than via toLocaleString: the en-ZA locale
 * separates with a NON-BREAKING space (U+00A0), and whether Node even has
 * that locale data depends on the ICU build. Hand-grouping keeps the output
 * byte-identical in the browser, in CI and in a test assertion.
 *
 * @param {number} cents Integer cents.
 * @param {boolean} [compact] Abbreviate thousands as k / millions as m.
 * @return {string} e.g. 'R14 970' or 'R15.0k'.
 */
export function formatRand(cents, compact = false) {
  const rand = (Number(cents) || 0) / 100;
  const sign = rand < 0 ? '-' : '';
  const abs = Math.abs(rand);
  if (compact && abs >= 1000000) return `${sign}R${(abs / 1000000).toFixed(1)}m`;
  if (compact && abs >= 1000) return `${sign}R${(abs / 1000).toFixed(1)}k`;
  const grouped = String(Math.round(abs)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ' '
  );
  return `${sign}R${grouped}`;
}

// ==============================
//  CURRENCY
// ==============================

// The dashboard's base currency. Paystack settles in Rand, AdMob reports in
// Rand, and BarHop Technologies (Pty) Ltd files its financials, VAT and CIPC
// returns in Rand — so Rand is what the books have to be in for any of these
// numbers to reconcile against a bank statement.
export const BASE_CURRENCY = 'ZAR';

/**
 * Converts a figure into ZAR cents.
 *
 * Only USD is convertible, because RevenueCat is the only non-ZAR source and
 * it reports in dollars. Anything else returns null so the caller excludes it
 * rather than inventing a number — a silently wrong total is worse than a
 * visibly missing one.
 *
 * The rate is supplied by the operator and echoed back in the result so every
 * converted figure can be labelled with the rate that produced it. That is
 * what makes a month's numbers reproducible later; a live FX lookup would
 * silently restate history every time the page is opened.
 *
 * @param {number} amountCents Amount in the source currency's minor unit.
 * @param {string} currency ISO code of the source currency.
 * @param {number} usdToZar Rand per US dollar, e.g. 18.5.
 * @return {Object|null} {cents, rate, converted} or null if unconvertible.
 */
export function toZarCents(amountCents, currency, usdToZar) {
  const cents = Math.round(Number(amountCents) || 0);
  const code = String(currency || '').toUpperCase();

  if (!code || code === BASE_CURRENCY) {
    return { cents, rate: null, converted: false };
  }
  if (code === 'USD' && Number(usdToZar) > 0) {
    return {
      cents: Math.round(cents * Number(usdToZar)),
      rate: Number(usdToZar),
      converted: true,
    };
  }
  return null;
}

// ==============================
//  EXPENSES
// ==============================

/**
 * Whether a recurring cost applies in a given month.
 *
 * startMonth / endMonth are inclusive bounds, so a cost that ran Jan–Mar
 * charges in March and not in April. A missing startMonth is treated as
 * "always ran", which is the forgiving reading for a row seeded by hand.
 *
 * @param {Object} expense A recurring expense document.
 * @param {string} month The 'YYYY-MM' month being priced.
 * @return {boolean} True when the cost is live that month.
 */
export function recurringAppliesIn(expense, month) {
  const start = expense.startMonth || '0000-00';
  const end = expense.endMonth || '9999-99';
  return month >= start && month <= end;
}

/**
 * Totals every expense landing in one month, split by category.
 *
 * @param {Array<Object>} recurring Recurring expense documents.
 * @param {Array<Object>} oneOff One-off expense documents.
 * @param {string} month The 'YYYY-MM' month being priced.
 * @return {Object} {totalCents, byCategory}.
 */
export function expensesForMonth(recurring, oneOff, month) {
  const byCategory = {};
  let totalCents = 0;

  const add = (category, cents) => {
    const amount = Math.round(Number(cents) || 0);
    if (!amount) return;
    byCategory[category || 'Other'] =
      (byCategory[category || 'Other'] || 0) + amount;
    totalCents += amount;
  };

  (recurring || []).forEach((expense) => {
    if (recurringAppliesIn(expense, month)) {
      add(expense.category, expense.amountCents);
    }
  });

  (oneOff || []).forEach((expense) => {
    if (String(expense.date || '').slice(0, 7) === month) {
      add(expense.category, expense.amountCents);
    }
  });

  return { totalCents, byCategory };
}

// ==============================
//  MERGED HISTORY
// ==============================

/**
 * Merges the callable's revenue history with the Firestore expense ledger
 * into the single series both tabs chart from.
 *
 * @param {Object} params Inputs.
 * @param {Array<Object>} params.history Rows from getAdminRevenue.
 * @param {Array<Object>} params.recurring Recurring expense documents.
 * @param {Array<Object>} params.oneOff One-off expense documents.
 * @return {Array<Object>} One row per month, oldest first.
 */
export function buildFinanceSeries({
  history = [],
  recurring = [],
  oneOff = [],
}) {
  return history.map((row) => {
    const expenses = expensesForMonth(recurring, oneOff, row.month);
    const revenueCents =
      (row.subscriptionCents || 0) + (row.adCents || 0);
    return {
      month: row.month,
      label: formatMonthLabel(row.month),
      subscriptionCents: row.subscriptionCents || 0,
      adCents: row.adCents || 0,
      adImpressions: row.adImpressions || 0,
      revenueCents,
      expenseCents: expenses.totalCents,
      expensesByCategory: expenses.byCategory,
      netCents: revenueCents - expenses.totalCents,
    };
  });
}

/**
 * Adds up a finance series.
 *
 * @param {Array<Object>} series Rows from buildFinanceSeries.
 * @return {Object} Totals plus the best and worst months by net.
 */
export function summariseSeries(series) {
  const totals = series.reduce(
    (acc, row) => ({
      subscriptionCents: acc.subscriptionCents + row.subscriptionCents,
      adCents: acc.adCents + row.adCents,
      revenueCents: acc.revenueCents + row.revenueCents,
      expenseCents: acc.expenseCents + row.expenseCents,
      netCents: acc.netCents + row.netCents,
    }),
    {
      subscriptionCents: 0,
      adCents: 0,
      revenueCents: 0,
      expenseCents: 0,
      netCents: 0,
    }
  );

  const margin = totals.revenueCents
    ? totals.netCents / totals.revenueCents
    : 0;

  return { ...totals, marginRatio: margin };
}

// ==============================
//  STATISTICAL BASELINE
// ==============================

/**
 * Ordinary least-squares fit over evenly spaced points.
 *
 * Reported with R² so the UI can be honest about fit quality: a straight
 * line through four noisy months is a line, not a prediction, and the
 * operator should be able to see that.
 *
 * @param {Array<number>} values Y values, evenly spaced on x = 0, 1, 2...
 * @return {Object} {slope, intercept, r2, n}.
 */
export function linearTrend(values) {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: n === 1 ? values[0] : 0, r2: 0, n };

  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;

  let sxy = 0;
  let sxx = 0;
  values.forEach((y, x) => {
    sxy += (x - meanX) * (y - meanY);
    sxx += (x - meanX) ** 2;
  });

  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = meanY - slope * meanX;

  let ssRes = 0;
  let ssTot = 0;
  values.forEach((y, x) => {
    ssRes += (y - (slope * x + intercept)) ** 2;
    ssTot += (y - meanY) ** 2;
  });

  return {
    slope,
    intercept,
    r2: ssTot === 0 ? 0 : Math.max(0, 1 - ssRes / ssTot),
    n,
  };
}

/**
 * Standard deviation of month-over-month growth, used to widen the
 * forecast band. Months where the previous value was zero are skipped —
 * growth from nothing is infinite and would blow the band open.
 *
 * @param {Array<number>} values Historical values, oldest first.
 * @return {number} Standard deviation as a ratio, e.g. 0.18 for 18%.
 */
export function growthVolatility(values) {
  const rates = [];
  for (let i = 1; i < values.length; i += 1) {
    const prev = values[i - 1];
    if (prev > 0) rates.push((values[i] - prev) / prev);
  }
  if (rates.length < 2) return 0;
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
  const variance =
    rates.reduce((acc, r) => acc + (r - mean) ** 2, 0) / rates.length;
  return Math.sqrt(variance);
}

// ==============================
//  DRIVER FORECAST
// ==============================

/**
 * Blended monthly revenue per subscribed venue, given a tier mix.
 *
 * @param {Object} tierMix Proportions keyed by tier, need not sum to 1.
 * @return {number} Blended ARPU in cents per venue per month.
 */
export function blendedArpuCents(tierMix) {
  const weights = PLANS.map((plan) => ({
    cents: plan.priceMonthlyCents,
    weight: Math.max(0, Number(tierMix?.[plan.key]) || 0),
  }));
  const totalWeight = weights.reduce((acc, w) => acc + w.weight, 0);
  if (!totalWeight) return 0;
  return Math.round(
    weights.reduce((acc, w) => acc + w.cents * w.weight, 0) / totalWeight
  );
}

export const DEFAULT_ASSUMPTIONS = {
  // New paying venues signed each month.
  newVenuesPerMonth: 3,
  // Share of active venues lost each month.
  monthlyChurnRate: 0.05,
  // Month-over-month growth in ad earnings.
  adGrowthRate: 0.08,
  // Month-over-month growth in consumer subscription MRR.
  consumerGrowthRate: 0.06,
  // Month-over-month growth in operating costs.
  expenseGrowthRate: 0.02,
  horizonMonths: 12,
};

/**
 * Projects revenue, expenses and net forward from the current state.
 *
 * The subscriber line is a stock-and-flow: each month loses churn and gains
 * new signups, and is then priced at the real plan rates via the tier mix.
 * The ad and consumer lines compound at their own rates off the most recent
 * actuals. Expenses compound off the current recurring base — one-off costs
 * are deliberately NOT projected, because a once-off is by definition not a
 * run rate.
 *
 * @param {Object} params Inputs.
 * @param {Array<Object>} params.series Historical rows from
 *   buildFinanceSeries, oldest first.
 * @param {number} params.activeSubscriptions Current paying venues.
 * @param {Object} params.tierMix Current tier distribution.
 * @param {number} params.consumerMrrCents Current RevenueCat MRR.
 * @param {number} params.recurringExpenseCents Current monthly cost base.
 * @param {Object} params.assumptions Operator-tuned drivers.
 * @return {Object} {rows, breakEvenMonth, arpuCents, trend}.
 */
export function forecastRevenue({
  series = [],
  activeSubscriptions = 0,
  tierMix = {},
  consumerMrrCents = 0,
  recurringExpenseCents = 0,
  assumptions = DEFAULT_ASSUMPTIONS,
}) {
  const {
    newVenuesPerMonth,
    monthlyChurnRate,
    adGrowthRate,
    consumerGrowthRate,
    expenseGrowthRate,
    horizonMonths,
  } = { ...DEFAULT_ASSUMPTIONS, ...assumptions };

  const arpuCents = blendedArpuCents(tierMix);

  // Base the ad line on the mean of the last three actual months rather
  // than the latest one, so a single spike does not set the run rate.
  const recentAds = series.slice(-3).map((row) => row.adCents);
  const adBase = recentAds.length
    ? recentAds.reduce((a, b) => a + b, 0) / recentAds.length
    : 0;

  // Historical volatility widens the band. With too little history this is
  // 0 and the band collapses onto the base case — which is the honest
  // outcome: we have no evidence about spread yet.
  const volatility = growthVolatility(series.map((row) => row.revenueCents));

  const lastMonth = series.length
    ? series[series.length - 1].month
    : monthKey(new Date());

  const rows = [];
  let subs = activeSubscriptions;
  let cumulativeNet = 0;
  let breakEvenMonth = null;

  for (let i = 1; i <= horizonMonths; i += 1) {
    subs = subs * (1 - monthlyChurnRate) + newVenuesPerMonth;

    const subscriptionCents = Math.round(subs * arpuCents);
    const adCents = Math.round(adBase * (1 + adGrowthRate) ** i);
    const consumerCents = Math.round(
      consumerMrrCents * (1 + consumerGrowthRate) ** i
    );
    const revenueCents = subscriptionCents + adCents + consumerCents;
    const expenseCents = Math.round(
      recurringExpenseCents * (1 + expenseGrowthRate) ** i
    );
    const netCents = revenueCents - expenseCents;

    cumulativeNet += netCents;
    if (breakEvenMonth === null && netCents >= 0) {
      breakEvenMonth = addMonths(lastMonth, i);
    }

    // The band widens with the square root of elapsed months — uncertainty
    // compounds, but not linearly, which would imply the error is
    // systematic rather than random.
    const spread = volatility * Math.sqrt(i);
    rows.push({
      month: addMonths(lastMonth, i),
      label: formatMonthLabel(addMonths(lastMonth, i)),
      projected: true,
      subscribers: Math.round(subs),
      subscriptionCents,
      adCents,
      consumerCents,
      revenueCents,
      expenseCents,
      netCents,
      cumulativeNetCents: cumulativeNet,
      lowCents: Math.round(revenueCents * Math.max(0, 1 - spread)),
      highCents: Math.round(revenueCents * (1 + spread)),
    });
  }

  return {
    rows,
    breakEvenMonth,
    arpuCents,
    volatility,
    trend: linearTrend(series.map((row) => row.revenueCents)),
  };
}

/**
 * Derives a tier mix from live per-tier subscription counts, falling back
 * to an even split when nothing is subscribed yet (so ARPU is still a
 * usable number on day one rather than zero).
 *
 * @param {Object} byTier Counts keyed by tier.
 * @return {Object} Proportions keyed by tier.
 */
export function tierMixFromCounts(byTier) {
  const counts = PLANS.map((plan) => Number(byTier?.[plan.key]) || 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const mix = {};
  PLANS.forEach((plan, index) => {
    mix[plan.key] = total ? counts[index] / total : 1 / PLANS.length;
  });
  return mix;
}
