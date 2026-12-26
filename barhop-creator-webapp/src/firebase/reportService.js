// Reported photos, chat messages and people, for the admin console's Reports tab.
//
// The app writes one reports/{memoryId}_{uid} doc per person. A chat message has
// memoryId `chat~{squadId}~{messageId}`, a person has `user~{uid}`.
// A chat report's reason carries the sender and text as the reporter's phone sent
// them; the server adds the real text as `actualText`. firestore.rules lets only the admin account read or clear them.

import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
} from 'firebase/firestore';
import { db } from './config';

export const REPORT_LIMIT = 200;

/**
 * One entry per reported photo, message or person, newest report first.
 *
 * @param {Object[]} docs Report documents with their ids.
 * @return {Object[]} Groups of { memoryId, chat, personId, reportIds, reasons, latest,
 *   actualText, actualSenderId }. The last two are undefined until the server
 *   has checked, and null when the message is gone.
 */
export function groupReports(docs) {
  const groups = new Map();
  docs.forEach((report) => {
    const { id, memoryId, reason, createdAt } = report;
    const [kind, squadId, messageId] = memoryId.split('~');
    const group = groups.get(memoryId) || {
      memoryId,
      chat: kind === 'chat' && messageId ? { squadId, messageId } : null,
      personId: kind === 'user' && squadId ? squadId : null,
      reportIds: [],
      reasons: [],
      latest: 0,
    };
    group.reportIds.push(id);
    if (!group.reasons.includes(reason)) group.reasons.push(reason);
    // A later report can find the message gone, so real text wins over null.
    group.actualText = group.actualText ?? report.actualText;
    group.actualSenderId = group.actualSenderId ?? report.actualSenderId;
    group.latest = Math.max(group.latest, createdAt?.toMillis?.() ?? 0);
    groups.set(memoryId, group);
  });
  return [...groups.values()].sort((a, b) => b.latest - a.latest);
}

/**
 * True when a reporter's words or sender are not the message's real ones. The app
 * cuts its reason at 200 characters, so the real text is cut the same way.
 */
export function reasonMismatch(reason, senderId, actualText) {
  const real = `Chat message from ${senderId}: ${actualText}`;
  return Array.from(real).slice(0, 200).join('') !== reason;
}

/** Newest reports only; onNext's second argument says when there may be more. */
export function subscribeToReports(onNext, onError) {
  return onSnapshot(
    query(
      collection(db, 'reports'),
      orderBy('createdAt', 'desc'),
      limit(REPORT_LIMIT)
    ),
    (snap) =>
      onNext(
        groupReports(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
        snap.docs.length >= REPORT_LIMIT
      ),
    onError
  );
}

/** The reported photo, or null when its owner has deleted it since. */
export async function getReportedPhoto(memoryId) {
  const snap = await getDoc(doc(db, 'memories', memoryId));
  return snap.exists() ? snap.data() : null;
}

async function isSuspended(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() && snap.data().suspended === true;
}

/**
 * Settles a report: hides the photo or deletes the message (remove), or leaves
 * it up, unhiding a photo that 3 reports had hidden unless its owner is
 * suspended. Clears its reports either way, so the count starts again.
 *
 * @param {Object} report A group from groupReports.
 * @param {boolean} remove Whether it breaks the rules.
 * @return {Promise<void>}
 */
export async function resolveReport(report, remove) {
  const batch = writeBatch(db);
  const isPhoto = !report.chat && !report.personId;
  // Read again: the owner may have been suspended since the card was drawn.
  const photo = isPhoto ? await getReportedPhoto(report.memoryId) : null;
  if (remove && photo?.hiddenBySuspend) {
    // The rules let this page change only `hidden`, so the mark would stay.
    throw new Error(
      'This photo is hidden only while its owner is suspended. Use Delete photo to remove it for good.'
    );
  }
  if (report.chat && remove) {
    const { squadId, messageId } = report.chat;
    batch.delete(doc(db, 'squads', squadId, 'messages', messageId));
  } else if (photo && (remove || !(await isSuspended(photo.ownerId)))) {
    batch.update(doc(db, 'memories', report.memoryId), { hidden: remove });
  }
  report.reportIds.forEach((id) => batch.delete(doc(db, 'reports', id)));
  await batch.commit();
}
