import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db } from './config';

export const OWNER_LIMIT = 200;
export const HISTORY_LIMIT = 100;

/**
 * Fetches revenue & subscription figures from Paystack through the admin-gated
 * callable (rejects non-admins server-side). Venue / district / usage data is
 * read LIVE with Firestore listeners in the page, not through this —
 * Paystack is the only source that can't be a realtime listener.
 *
 * @return {Promise<Object>} MRR, active subs, this-month volume, recent charges.
 */
export async function getAdminRevenue() {
  const callable = httpsCallable(getFunctions(), 'getAdminRevenue');
  const { data } = await callable();
  return data;
}

/**
 * Runs one admin action on the server, which checks the caller and logs it.
 *
 * @param {Object} payload { action, id, reason, months }.
 * @return {Promise<Object>} The server's { ok: true, ... }.
 */
export async function runAdminAction(payload) {
  try {
    // The server may take 5 minutes to clear a big account; the default wait is 70 s.
    const callable = httpsCallable(getFunctions(), 'adminAction', {
      timeout: 300000,
    });
    const { data } = await callable(payload);
    return data;
  } catch (error) {
    // Firebase hides the cause of a crash behind the bare word "internal".
    if (/^internal$/i.test(error.message)) {
      throw new Error(
        'The server could not be reached or failed. Check the History tab.'
      );
    }
    throw error;
  }
}

const toList = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

// People write their own profile and venue, and React crashes on a non-text value.
export const asText = (value) => (typeof value === 'string' ? value : '');

const toPerson = (d) => {
  const data = d.data();
  return {
    ...data,
    id: d.id,
    email: asText(data.email),
    displayName:
      asText(data.displayName) ||
      `${asText(data.firstName)} ${asText(data.lastName)}`.trim(),
  };
};

/**
 * Venue owners only. The app's users share this collection, so it is never read
 * whole: businessRole is saved by Creator registration alone.
 */
export async function getOwners() {
  const snap = await getDocs(
    query(
      collection(db, 'users'),
      where('businessRole', '>', ''),
      limit(OWNER_LIMIT)
    )
  );
  return snap.docs.map(toPerson);
}

/**
 * Finds anyone by exact email or account ID.
 *
 * @param {string} text Email or uid.
 * @return {Promise<Object[]>} Matching users docs, usually one or none.
 */
export async function findPeople(text) {
  const key = text.trim();
  if (key.includes('@')) {
    const emails = [...new Set([key, key.toLowerCase()])];
    const snap = await getDocs(
      query(collection(db, 'users'), where('email', 'in', emails), limit(5))
    );
    return snap.docs.map(toPerson);
  }
  if (!key || key.includes('/')) return [];
  const snap = await getDoc(doc(db, 'users', key));
  return snap.exists() ? [toPerson(snap)] : [];
}

/** Newest admin actions first. */
export function subscribeToHistory(onNext, onError) {
  return onSnapshot(
    query(
      collection(db, 'adminLog'),
      orderBy('at', 'desc'),
      limit(HISTORY_LIMIT)
    ),
    (snap) => onNext(toList(snap)),
    onError
  );
}
