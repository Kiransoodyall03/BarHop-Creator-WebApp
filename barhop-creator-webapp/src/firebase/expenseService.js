// ─────────────────────────────────────────────────────────────────────────────
// expenseService — BarHop's own operating costs, for the Revenue & Expenses tab.
//
// These are the company's internal books. firestore.rules restricts both
// collections to the allowlisted admin account in BOTH directions — unlike
// voucherRedemptions (a server-owned ledger the admin may only read), these
// are hand-maintained, so admin writes are the entire point.
//
// Two shapes, because two things behave differently over time:
//
//   expenseRecurring/{id}  a standing monthly cost — Firebase, Sentry,
//                          Cloudinary, Foursquare, Expo/EAS, a domain.
//     { label, category, amountCents, vendor, startMonth, endMonth|null,
//       createdAt }
//     startMonth / endMonth are 'YYYY-MM' strings BOUNDING when the cost
//     applies. Cancelling a subscription sets endMonth rather than deleting
//     the row, so last year's net profit is not retroactively rewritten.
//
//   expenseOneOff/{id}     a single dated cost — hardware, legal fees, a
//                          contractor invoice.
//     { label, category, amountCents, vendor, date, notes, createdAt }
//
// Money is INTEGER CENTS everywhere, matching Paystack and financeSources.js.
// Nothing in this file does arithmetic on it — see lib/finance.js for that.
// ─────────────────────────────────────────────────────────────────────────────

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from './config';

export const RECURRING_COLLECTION = 'expenseRecurring';
export const ONE_OFF_COLLECTION = 'expenseOneOff';

// Categories are a fixed list so the breakdown chart has a stable set of
// series. 'Other' is the escape hatch — resist growing this casually, since
// every addition changes the chart's colour assignment.
export const EXPENSE_CATEGORIES = [
  'Infrastructure',
  'Third-party APIs',
  'Payment fees',
  'Marketing',
  'Salaries & contractors',
  'Legal & compliance',
  'Tooling',
  'Other',
];

// Offered as one-tap presets when adding a recurring cost, so the operator
// does not have to remember the stack. Amounts are deliberately ZERO — real
// figures come off the actual invoices, and a plausible-looking default
// would silently become a wrong number in the books.
export const KNOWN_VENDORS = [
  { label: 'Firebase / Google Cloud', category: 'Infrastructure' },
  { label: 'Netlify', category: 'Infrastructure' },
  { label: 'Cloudinary', category: 'Third-party APIs' },
  { label: 'Foursquare Places', category: 'Third-party APIs' },
  { label: 'RevenueCat', category: 'Third-party APIs' },
  { label: 'Sentry', category: 'Tooling' },
  { label: 'Expo / EAS', category: 'Tooling' },
  { label: 'Apple Developer Program', category: 'Tooling' },
  { label: 'Google Play Developer', category: 'Tooling' },
  { label: 'Domain & DNS', category: 'Infrastructure' },
];

/**
 * Live subscription to the recurring expense list.
 *
 * @param {Function} onNext Receives the array of recurring expenses.
 * @param {Function} onError Receives a listener failure.
 * @return {Function} Unsubscribe.
 */
export function subscribeToRecurringExpenses(onNext, onError) {
  return onSnapshot(
    collection(db, RECURRING_COLLECTION),
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      // Sorted client-side rather than with orderBy: a row seeded by hand in
      // the Firebase console has no createdAt, and orderBy would drop it.
      rows.sort((a, b) => String(a.label).localeCompare(String(b.label)));
      onNext(rows);
    },
    onError
  );
}

/**
 * Live subscription to the one-off expense list, newest first.
 *
 * @param {Function} onNext Receives the array of one-off expenses.
 * @param {Function} onError Receives a listener failure.
 * @return {Function} Unsubscribe.
 */
export function subscribeToOneOffExpenses(onNext, onError) {
  return onSnapshot(
    collection(db, ONE_OFF_COLLECTION),
    (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date)));
      onNext(rows);
    },
    onError
  );
}

/**
 * Adds a standing monthly cost.
 *
 * @param {Object} params Expense fields.
 * @param {string} params.label Human name, e.g. 'Firebase Blaze'.
 * @param {string} params.category One of EXPENSE_CATEGORIES.
 * @param {number} params.amountCents Monthly cost in cents.
 * @param {string} params.startMonth 'YYYY-MM' the cost starts applying.
 * @param {string} [params.endMonth] 'YYYY-MM' it last applies, or null.
 * @param {string} [params.vendor] Supplier name.
 * @return {Promise<string>} The new document id.
 */
export async function addRecurringExpense({
  label,
  category,
  amountCents,
  startMonth,
  endMonth = null,
  vendor = '',
}) {
  const ref = await addDoc(collection(db, RECURRING_COLLECTION), {
    label: String(label).trim(),
    category,
    amountCents: Math.round(amountCents),
    startMonth,
    endMonth: endMonth || null,
    vendor: String(vendor).trim(),
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/**
 * Adds a single dated cost.
 *
 * @param {Object} params Expense fields.
 * @param {string} params.label Human name.
 * @param {string} params.category One of EXPENSE_CATEGORIES.
 * @param {number} params.amountCents Cost in cents.
 * @param {string} params.date ISO date, 'YYYY-MM-DD'.
 * @param {string} [params.vendor] Supplier name.
 * @param {string} [params.notes] Free text.
 * @return {Promise<string>} The new document id.
 */
export async function addOneOffExpense({
  label,
  category,
  amountCents,
  date,
  vendor = '',
  notes = '',
}) {
  const ref = await addDoc(collection(db, ONE_OFF_COLLECTION), {
    label: String(label).trim(),
    category,
    amountCents: Math.round(amountCents),
    date,
    vendor: String(vendor).trim(),
    notes: String(notes).trim(),
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/**
 * Stops a recurring cost from a given month onward.
 *
 * Preferred over deleting: the row stays in the books so historical months
 * keep the cost they actually incurred.
 *
 * @param {string} id Recurring expense document id.
 * @param {string} endMonth 'YYYY-MM' the cost last applies.
 * @return {Promise<void>}
 */
export function endRecurringExpense(id, endMonth) {
  return updateDoc(doc(db, RECURRING_COLLECTION, id), { endMonth });
}

/**
 * Removes a recurring cost entirely. Use only for a row entered in error —
 * endRecurringExpense is the right call for something that genuinely ran
 * and then stopped.
 *
 * @param {string} id Recurring expense document id.
 * @return {Promise<void>}
 */
export function deleteRecurringExpense(id) {
  return deleteDoc(doc(db, RECURRING_COLLECTION, id));
}

/**
 * Removes a one-off cost.
 *
 * @param {string} id One-off expense document id.
 * @return {Promise<void>}
 */
export function deleteOneOffExpense(id) {
  return deleteDoc(doc(db, ONE_OFF_COLLECTION, id));
}
