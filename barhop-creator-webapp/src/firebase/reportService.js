// Reported photos and chat messages, for the admin console's Reports tab.
//
// The app writes one reports/{memoryId}_{uid} doc per person. A chat message has
// memoryId `chat~{squadId}~{messageId}`, and its reason carries the sender and
// text. firestore.rules lets only the admin account read or clear them.

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from './config';

/**
 * One entry per reported photo or message, newest report first.
 *
 * @param {Object[]} docs Report documents with their ids.
 * @return {Object[]} Groups of { memoryId, chat, reportIds, reasons, latest }.
 */
export function groupReports(docs) {
  const groups = new Map();
  docs.forEach(({ id, memoryId, reason, createdAt }) => {
    const [kind, squadId, messageId] = memoryId.split('~');
    const group = groups.get(memoryId) || {
      memoryId,
      chat: kind === 'chat' && messageId ? { squadId, messageId } : null,
      reportIds: [],
      reasons: [],
      latest: 0,
    };
    group.reportIds.push(id);
    if (!group.reasons.includes(reason)) group.reasons.push(reason);
    group.latest = Math.max(group.latest, createdAt?.toMillis?.() ?? 0);
    groups.set(memoryId, group);
  });
  return [...groups.values()].sort((a, b) => b.latest - a.latest);
}

export function subscribeToReports(onNext, onError) {
  return onSnapshot(
    collection(db, 'reports'),
    (snap) =>
      onNext(groupReports(snap.docs.map((d) => ({ id: d.id, ...d.data() })))),
    onError
  );
}

/** The reported photo, or null when its owner has deleted it since. */
export async function getReportedPhoto(memoryId) {
  const snap = await getDoc(doc(db, 'memories', memoryId));
  return snap.exists() ? snap.data() : null;
}

/**
 * Settles a report: hides the photo or deletes the message (remove), or leaves
 * it up, unhiding a photo that 3 reports had hidden. Clears its reports either
 * way, so the count starts again.
 *
 * @param {Object} report A group from groupReports.
 * @param {boolean} remove Whether it breaks the rules.
 * @param {boolean} photoExists False when there is no photo left to change.
 * @return {Promise<void>}
 */
export async function resolveReport(report, remove, photoExists) {
  const batch = writeBatch(db);
  if (report.chat && remove) {
    const { squadId, messageId } = report.chat;
    batch.delete(doc(db, 'squads', squadId, 'messages', messageId));
  } else if (!report.chat && photoExists) {
    batch.update(doc(db, 'memories', report.memoryId), { hidden: remove });
  }
  report.reportIds.forEach((id) => batch.delete(doc(db, 'reports', id)));
  await batch.commit();
}
