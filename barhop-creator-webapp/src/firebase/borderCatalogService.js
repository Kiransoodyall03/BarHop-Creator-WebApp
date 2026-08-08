import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './config';
import { CLOUDINARY_CONFIG } from '../config/cloudinary';
import { CARD_BORDERS, normalizeBorder } from '../data/cardBorders';

// ─────────────────────────────────────────────────────────────────────────────
// Border catalog — the live, editable list of border treatments.
//
// ONE DOCUMENT: borderCatalog/current. Not a collection, deliberately. The
// consumer app reads this on launch, and a single document is ONE read no
// matter how many borders exist — the same reasoning behind districtIndex.
// The catalog is small (tens of entries, each a few hundred bytes) and nowhere
// near Firestore's 1 MiB limit, because the artwork lives on Cloudinary and
// only its URL is stored here.
//
// This is what makes new art a data change rather than a release: an admin
// uploads a PNG, publishes an entry, and every device picks it up on next
// launch. No app-store review, no Netlify deploy.
//
// The code registry in src/data/cardBorders.js remains the SEED and the
// offline fallback — see mergeCatalog.
// ─────────────────────────────────────────────────────────────────────────────

const CATALOG_DOC = ['borderCatalog', 'current'];

const catalogRef = () => doc(db, ...CATALOG_DOC);

/**
 * Overlays the published catalog on the built-in registry.
 *
 * Built-ins are the floor: they ship in the bundle, so they render before the
 * catalog has loaded, when the device is offline, and if the document is ever
 * lost. A catalog entry with the same key REPLACES its built-in (that is how a
 * shipped border gets restyled without a release); a new key is appended.
 *
 * `default` can never be removed this way — every renderer falls back to it,
 * so a catalog that dropped it would leave unmatched venues with nothing.
 */
export function mergeCatalog(remoteBorders) {
  if (!Array.isArray(remoteBorders) || remoteBorders.length === 0) {
    return CARD_BORDERS;
  }

  const merged = new Map(CARD_BORDERS.map((b) => [b.key, b]));
  for (const raw of remoteBorders) {
    const border = normalizeBorder(raw);
    if (border) merged.set(border.key, border);
  }
  if (!merged.has('default')) {
    merged.set(
      'default',
      CARD_BORDERS.find((b) => b.key === 'default')
    );
  }
  return [...merged.values()];
}

/** One-shot read. Returns the merged list, falling back to built-ins on error. */
export async function fetchBorderCatalog() {
  try {
    const snap = await getDoc(catalogRef());
    return mergeCatalog(snap.exists() ? snap.data().borders : null);
  } catch (error) {
    console.warn('[borderCatalog] read failed, using built-ins:', error);
    return CARD_BORDERS;
  }
}

/**
 * Live catalog. Errors are swallowed into the built-in list rather than
 * surfaced: a border catalog that cannot load must degrade to plain cards, not
 * break the dashboard.
 */
export function listenToBorderCatalog(onChange) {
  return onSnapshot(
    catalogRef(),
    (snap) => onChange(mergeCatalog(snap.exists() ? snap.data().borders : null)),
    (error) => {
      console.warn('[borderCatalog] listener failed, using built-ins:', error);
      onChange(CARD_BORDERS);
    }
  );
}

/**
 * Writes the full border list. The whole array is replaced rather than
 * patched: the catalog is authored in one place by one admin, and a
 * read-modify-write of the entire document is far easier to reason about than
 * per-entry array unions that can interleave.
 *
 * Only entries that DIFFER from their built-in are worth storing, but they are
 * all written anyway — the document stays tiny and it makes the stored state
 * self-describing rather than a diff nobody can read.
 */
export async function publishBorderCatalog(borders, adminEmail) {
  await setDoc(catalogRef(), {
    borders: borders.map(stripUndefined),
    updatedAt: serverTimestamp(),
    updatedBy: adminEmail ?? null,
  });
}

/** Firestore rejects undefined; the border spec is full of optional nulls. */
function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, stripUndefined(v)])
    );
  }
  return value;
}

/**
 * Uploads frame art and returns its URL.
 *
 * `format: 'png'` is forced. Cloudinary's default delivery can serve WebP/AVIF
 * to browsers that accept them, which is a win for photos and a hazard here:
 * the same URL is consumed by React Native's image loader, and a silently
 * re-encoded frame is exactly the kind of thing that renders on one platform
 * and not the other.
 */
export async function uploadBorderArt(file, slug) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset);
  formData.append('folder', 'card-borders');
  formData.append('public_id', slug);
  formData.append('format', 'png');

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`,
    { method: 'POST', body: formData }
  );
  if (!response.ok) {
    throw new Error('Failed to upload border art to Cloudinary');
  }
  const data = await response.json();
  return data.secure_url;
}
