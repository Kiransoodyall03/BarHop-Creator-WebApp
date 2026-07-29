// ─────────────────────────────────────────────────────────────────────────────
// onSquadMatch — the ONLY writer of venues/{id}/analytics/{day}.groupMatches.
//
// Deploy SCOPED — this project's functions come from two repos, and an
// unscoped `--only functions` deletes the ones this repo doesn't define:
//     firebase deploy --only functions:onSquadMatch
//
// ── Why this is server-side ─────────────────────────────────────────────────
//
// A squad match is ONE event that N devices each observe independently. Every
// member's app derives the match locally from the shared squad document, so a
// client-written counter is incremented once per member — a 5-person squad
// would report 5 matches. Firestore rules cannot catch it: they validate one
// write at a time and have no notion of squad identity, so all 5 writes are
// individually legal.
//
// Driving the counter off the squad DOCUMENT's transition instead makes it
// exact and member-count independent — one increment per (squad, venue),
// whoever's swipe happened to complete the set. It also keeps groupMatches out
// of the client-writable rule entirely (see firestore.rules), so no signed-in
// user can inflate a venue's match count the way they can with swipe counters.
//
// ── Match semantics ─────────────────────────────────────────────────────────
//
// Mirrors isVenueMatched() in BarHop-MobileApp/src/types.ts:405 — a venue is
// matched when EVERY current member has right-swiped it, with a >= 2 member
// floor so a lone host in the lobby doesn't instantly match everything. Keep
// the two in sync; this is the authoritative copy for analytics.
// ─────────────────────────────────────────────────────────────────────────────

const {onDocumentUpdated} = require("firebase-functions/v2/firestore");
const {logger} = require("firebase-functions/v2");
const admin = require("firebase-admin");

// Auto-created district stubs have no venues/{id} parent document. Writing
// their analytics would litter the venues collection with phantom subcollection
// paths under non-existent docs, which no dashboard reads. Mirrors
// isStubVenueId() in the mobile app (districtService.ts:44).
const STUB_ID_PREFIX = "stub:";

// The consumer app is South Africa only and writes its daily analytics doc
// under a DEVICE-local day key. Fixing the server to SAST keeps this trigger
// writing the same document the swipe counters land in; a UTC day key would
// split every match between 22:00 and midnight into the previous day's doc.
const DAY_KEY_TIME_ZONE = "Africa/Johannesburg";

/**
 * Whether every current member has right-swiped this venue.
 *
 * @param {Array<string>} members Current squad member uids.
 * @param {Array<string>} likedBy Uids who right-swiped the venue.
 * @return {boolean} True when the squad has consensus on the venue.
 */
function isMatched(members, likedBy) {
  if (!Array.isArray(members) || members.length < 2) return false;
  // De-duped because a member could appear twice if a client ever wrote a
  // non-atomic union; the mobile app uses arrayUnion, but this is the
  // authoritative count and must not be fooled by a repeat.
  const unique = new Set(
      (likedBy || []).filter((uid) => members.includes(uid)),
  );
  return unique.size >= members.length;
}

/**
 * "YYYY-MM-DD" in SAST, matching the mobile app's localDayKey().
 *
 * @param {Date} date Instant to key.
 * @return {string} Day key for the analytics document id.
 */
function dayKey(date) {
  // en-CA formats as YYYY-MM-DD, which is exactly the key shape we need.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DAY_KEY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Local midnight for the given day key, as a Date. The mobile writer stores
 * local midnight in `date`, and the dashboard's charts read it — so a doc this
 * trigger creates first must carry the same value.
 *
 * @param {string} key "YYYY-MM-DD" in SAST.
 * @return {Date} Midnight SAST for that day, as an absolute instant.
 */
function midnightFor(key) {
  // SAST is UTC+2 year-round — South Africa observes no daylight saving, so a
  // fixed offset is correct here and avoids pulling in a tz library.
  return new Date(`${key}T00:00:00+02:00`);
}

exports.onSquadMatch = onDocumentUpdated("squads/{squadId}", async (event) => {
  const before = event.data?.before?.data();
  const after = event.data?.after?.data();
  if (!after) return;

  const members = after.members || [];
  // Cheapest possible exit: this trigger fires on EVERY squad write, including
  // every join, name change and filter tweak. Bail before touching Firestore.
  if (members.length < 2) return;

  const afterLikes = after.likes || {};
  const beforeLikes = (before && before.likes) || {};
  const beforeMembers = (before && before.members) || [];

  // Newly matched = matched now, not matched before. Driving off the
  // transition means a repeated write of the same likes map is a no-op, so
  // retries and unrelated squad edits cost nothing.
  const newlyMatched = Object.keys(afterLikes).filter(
      (venueId) =>
        isMatched(members, afterLikes[venueId]) &&
      !isMatched(beforeMembers, beforeLikes[venueId]),
  );

  if (newlyMatched.length === 0) return;

  const countable = newlyMatched.filter(
      (venueId) => !venueId.startsWith(STUB_ID_PREFIX),
  );
  if (countable.length === 0) return;

  const db = admin.firestore();
  const key = dayKey(new Date());
  const date = admin.firestore.Timestamp.fromDate(midnightFor(key));

  // set(merge) rather than update() so the trigger can create the day's doc if
  // a match somehow lands before any swipe counter did.
  const batch = db.batch();
  for (const venueId of countable) {
    batch.set(
        db.collection("venues").doc(venueId)
            .collection("analytics").doc(key),
        {date, groupMatches: admin.firestore.FieldValue.increment(1)},
        {merge: true},
    );
  }

  try {
    await batch.commit();
    logger.info(
        `onSquadMatch: squad ${event.params.squadId} matched ` +
      `${countable.length} venue(s) → ${countable.join(", ")}`,
    );
  } catch (error) {
    // Analytics must never break the squad session. The squad doc write that
    // triggered us has already committed; swallowing here just loses one
    // counter increment.
    logger.error("onSquadMatch: failed to record group matches", error);
  }
});
