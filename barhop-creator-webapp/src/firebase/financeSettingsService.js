// ─────────────────────────────────────────────────────────────────────────────
// financeSettingsService — operator-tuned settings for the finance tabs.
//
// One document, financeSettings/fx, holding the USD→ZAR rate used to bring
// RevenueCat's dollar figures into the dashboard's Rand base.
//
// Why the rate is stored rather than fetched live: a converted figure has to
// stay reproducible. If the rate came from an FX API on every page load, last
// quarter's profit would quietly change every time someone opened the tab, and
// no reported number could be reconciled against anything. A stored rate is
// wrong in a visible, correctable way instead of an invisible one.
//
// Admin-only in both directions — see the financeSettings rule in
// firestore.rules.
// ─────────────────────────────────────────────────────────────────────────────

import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './config';

export const FX_DOC_PATH = ['financeSettings', 'fx'];

// Used until the operator sets a real one. Deliberately not a plausible
// current rate: the UI flags an unset rate so it gets replaced, and a
// believable default would just get left in place.
export const DEFAULT_USD_TO_ZAR = 0;

/**
 * Live subscription to the FX settings document.
 *
 * @param {Function} onNext Receives {usdToZar, updatedAt} (usdToZar may be 0).
 * @param {Function} onError Receives a listener failure.
 * @return {Function} Unsubscribe.
 */
export function subscribeToFxSettings(onNext, onError) {
  return onSnapshot(
    doc(db, ...FX_DOC_PATH),
    (snap) => {
      const data = snap.exists() ? snap.data() : {};
      onNext({
        usdToZar: Number(data.usdToZar) || DEFAULT_USD_TO_ZAR,
        updatedAt: data.updatedAt || null,
      });
    },
    onError
  );
}

/**
 * Stores the USD→ZAR rate.
 *
 * @param {number} usdToZar Rand per US dollar.
 * @return {Promise<void>}
 */
export function saveFxRate(usdToZar) {
  return setDoc(
    doc(db, ...FX_DOC_PATH),
    { usdToZar: Number(usdToZar), updatedAt: serverTimestamp() },
    { merge: true }
  );
}
