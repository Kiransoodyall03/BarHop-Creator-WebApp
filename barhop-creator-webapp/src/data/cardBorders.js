// ─────────────────────────────────────────────────────────────────────────────
// Premium swipe-card border registry — THE canonical catalogue.
//
// This file is the single source of truth for which border treatments exist,
// what they look like, and which tier unlocks them. Its twin lives at
// BarHop-MobileApp/src/theme/cardBorders.ts and MUST be kept in sync: the
// webapp renders the owner's preview, the consumer app renders the real card,
// and an owner who pays for a border they never see in the app is the bug this
// registry exists to prevent.
//
// ADDING A BORDER: see CARD-BORDERS.md at the repo root. Short version — add
// one entry here, add the same entry to the mobile registry, done. No
// component changes anywhere.
//
// ── Why inline styles and not Tailwind classes ───────────────────────────────
// The previous implementation mapped keys to Tailwind classes
// (`ring-2 ring-primary shadow-glow-primary`). Tailwind compiles by scanning
// source text, so a border defined with any new colour would produce a class
// that does not exist in the stylesheet and would silently render nothing.
// Building the CSS from the spec at runtime keeps custom colours working and
// keeps the web and native renderers derivable from ONE description.
//
// ── Firestore contract ───────────────────────────────────────────────────────
// `key` is persisted verbatim to venues/{id}.cardBorderStyle. NEVER rename a
// key that has shipped — existing venue documents carry it, and a renamed key
// resolves to the default border, silently downgrading a paying venue. To
// retire a treatment, set `retired: true` (see DEFAULT_BORDER_KEY notes).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} BorderRing
 * @property {number} width  Ring thickness in px/dp. 0 = no ring.
 * @property {string} color  Hex, `#RRGGBB`. Ignored when `gradient` is set.
 *
 * @typedef {Object} BorderGlow
 * @property {string} color    Hex, `#RRGGBB`.
 * @property {number} radius   Blur radius in px/dp.
 * @property {number} opacity  0–1.
 *
 * @typedef {Object} BorderGradient
 * @property {string[]} colors  2+ hex stops, painted around the ring.
 * @property {number} angle     Degrees, 0 = left→right, 90 = top→bottom.
 *
 * @typedef {Object} BorderPulse
 * @property {number} durationMs  One full breath, ms. Keep >= 1600.
 * @property {number} minOpacity  Trough opacity of the ring, 0–1.
 *
 * @typedef {Object} BorderArtwork
 * Hand-drawn frame art, drawn as a NINE-SLICE: the four corners are pinned,
 * the four edges stretch. `slice` is how far in from each side of the source
 * image the corner artwork ends — get this wrong and the corners smear.
 * See CARD-BORDERS.md for the full art spec (canvas size, safe areas, export).
 * @property {string} slug   Asset basename, no extension, no path.
 * @property {number} size   Source canvas edge length in px. The art spec
 *                           requires a SQUARE canvas, so one number covers both
 *                           axes. Unused by CSS `border-image` (which reads it
 *                           from the file) but REQUIRED for parity: the native
 *                           nine-slicer needs it to compute sprite offsets.
 * @property {number} slice  Corner inset in SOURCE pixels (all four sides).
 * @property {number} width  Rendered frame thickness in px/dp.
 *
 * @typedef {Object} CardBorder
 * @property {string} key           Persisted to Firestore. Never rename.
 * @property {string} name          Shown in the picker.
 * @property {string} description   One short line, shown under the name.
 * @property {string} minTier       Gate: 'starter' | 'pro' | 'enterprise'.
 * @property {BorderRing} ring      Flat fallback. Always required — it is what
 *                                  renders if artwork fails to load.
 * @property {BorderGlow|null} glow
 * @property {BorderGradient|null} gradient
 * @property {BorderPulse|null} pulse
 * @property {BorderArtwork|null} artwork  Wins over ring/gradient when set.
 * @property {boolean} [retired]    Hidden from the picker, still renders.
 */

/** Fallback for absent, unknown and retired-without-replacement values. */
export const DEFAULT_BORDER_KEY = 'default';

/** @type {CardBorder[]} */
export const CARD_BORDERS = [
  {
    key: 'default',
    name: 'Default',
    description: 'Clean dark card',
    kind: 'card',
    minTier: 'starter',
    // The plain card shell every venue gets. `ring` here intentionally mirrors
    // the consumer card's own hairline so "default" is not a special case in
    // either renderer — it is just a border with no glow.
    ring: { width: 1, color: '#362A3D' },
    glow: null,
    gradient: null,
    pulse: null,
    artwork: null,
  },
  {
    key: 'neon-glow',
    name: 'Neon Glow',
    description: 'Coral ring & glow',
    kind: 'card',
    minTier: 'pro',
    ring: { width: 2, color: '#FF4D6D' },
    glow: { color: '#FF4D6D', radius: 18, opacity: 0.55 },
    gradient: null,
    pulse: null,
    artwork: null,
  },
  {
    key: 'gold-trim',
    name: 'Gold Trim',
    description: 'Gold ring & glow',
    kind: 'card',
    minTier: 'pro',
    ring: { width: 2, color: '#FFB84D' },
    glow: { color: '#FFB84D', radius: 18, opacity: 0.55 },
    gradient: null,
    pulse: null,
    artwork: null,
  },
  {
    key: 'sunset-fade',
    name: 'Sunset Fade',
    description: 'Coral→gold gradient ring',
    kind: 'card',
    minTier: 'pro',
    // Gradient rings ignore ring.color but still use ring.width. The colour is
    // kept as the flat fallback for any surface that cannot paint a gradient.
    ring: { width: 2, color: '#FF4D6D' },
    glow: { color: '#FF7A4D', radius: 20, opacity: 0.45 },
    gradient: { colors: ['#FF4D6D', '#FFB84D'], angle: 135 },
    pulse: null,
    artwork: null,
  },
  {
    key: 'pulse-electric',
    name: 'Electric Pulse',
    description: 'Breathing teal ring',
    kind: 'card',
    minTier: 'enterprise',
    ring: { width: 2, color: '#2DD4BF' },
    glow: { color: '#2DD4BF', radius: 22, opacity: 0.6 },
    gradient: null,
    pulse: { durationMs: 2400, minOpacity: 0.35 },
    artwork: null,
  },

  // ── TEMPLATE: hand-drawn frame art ─────────────────────────────────────────
  // Copy this block, drop your PNG into BOTH asset folders, register the slug
  // in the mobile ART_SOURCES map, and it ships. Full art spec in
  // CARD-BORDERS.md. Kept commented out because a registry entry whose asset
  // is missing crashes the Metro bundler at build time.
  //
  // {
  //   key: 'art-baroque',
  //   name: 'Baroque',
  //   description: 'Hand-drawn gilded frame',
  //   minTier: 'enterprise',
  //   // Still required: the flat ring is what renders if the asset 404s, and
  //   // it is what the picker swatch falls back to.
  //   ring: { width: 2, color: '#C9A227' },
  //   glow: { color: '#C9A227', radius: 20, opacity: 0.4 },
  //   gradient: null,
  //   pulse: null,
  //   artwork: { slug: 'art-baroque', size: 512, slice: 96, width: 22 },
  // },
];

const BY_KEY = Object.fromEntries(CARD_BORDERS.map((b) => [b.key, b]));

/** Every key currently in the registry, retired ones included. */
export const CARD_BORDER_KEYS = CARD_BORDERS.map((b) => b.key);

/** True when `key` is a border this build knows how to render. */
export function isCardBorderKey(key) {
  return typeof key === 'string' && Object.hasOwn(BY_KEY, key);
}

/**
 * The border spec for a persisted key. Always returns a spec — an unknown or
 * absent key falls back to the default rather than throwing, because this runs
 * on documents written by other builds of the app (including newer ones that
 * may know borders this build does not).
 * @returns {CardBorder}
 */
export function resolveCardBorder(key) {
  return BY_KEY[key] ?? BY_KEY[DEFAULT_BORDER_KEY];
}

/**
 * Pickable borders of one kind — retired treatments stay renderable but
 * unselectable. Pass the merged catalog to include admin-published borders;
 * omit it to get the built-ins only.
 */
export function selectableCardBorders(borders = CARD_BORDERS, kind = 'card') {
  return borders.filter((b) => !b.retired && (b.kind ?? 'card') === kind);
}

/**
 * Shape check for a value about to be persisted to `cardBorderStyle`.
 *
 * Deliberately a FORMAT check, not a membership check: the catalog is live, so
 * an admin can publish a border this build has never heard of and an owner can
 * legitimately select it. Rejecting unknown keys here would coerce every
 * freshly published border back to 'default' on save. Unrenderable keys are
 * already safe — every resolver falls back — so the only job here is to keep
 * junk out of the document.
 */
export function isWellFormedBorderKey(key) {
  return typeof key === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(key);
}

// ── Renderers ────────────────────────────────────────────────────────────────

/** `#RRGGBB` + alpha → `rgb(r g b / a)`. Accepts `#RGB` shorthand too. */
export function hexToRgba(hex, alpha = 1) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const int = Number.parseInt(h, 16);
  if (!Number.isFinite(int)) return `rgb(0 0 0 / ${alpha})`;
  // eslint-disable-next-line no-bitwise
  return `rgb(${(int >> 16) & 255} ${(int >> 8) & 255} ${int & 255} / ${alpha})`;
}

/**
 * URL of a border's frame art.
 *
 * Two sources, in priority order: a `url` written by the Border Studio (art
 * uploaded to Cloudinary — the no-redeploy path), or a `slug` naming a file
 * bundled in public/card-borders/ (the built-in path, which still works
 * offline and needs no Firestore).
 */
export function cardBorderArtUrl(artwork) {
  if (!artwork) return null;
  if (artwork.url) return artwork.url;
  if (!artwork.slug) return null;
  return `${process.env.PUBLIC_URL ?? ''}/card-borders/${artwork.slug}.png`;
}

// ── Catalog normalization ────────────────────────────────────────────────────

const TIERS = ['starter', 'pro', 'enterprise'];
const KINDS = ['card', 'avatar'];

const num = (value, fallback) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const hex = (value, fallback) =>
  typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value)
    ? value
    : fallback;

/**
 * Coerces one untrusted catalog entry into a renderable border, or null if it
 * is unusable.
 *
 * This runs on data fetched from Firestore, which the renderers treat as
 * trusted style input — a malformed number reaching a style object produces a
 * blank or broken card rather than an exception, which is the harder bug to
 * find. Anything unparseable is dropped here so the built-in of the same key
 * (or the default) renders instead.
 */
export function normalizeBorder(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.key !== 'string' || raw.key.length === 0) return null;

  const artwork =
    raw.artwork && (raw.artwork.url || raw.artwork.slug)
      ? {
          ...(raw.artwork.url ? { url: String(raw.artwork.url) } : {}),
          ...(raw.artwork.slug ? { slug: String(raw.artwork.slug) } : {}),
          size: num(raw.artwork.size, 512),
          slice: num(raw.artwork.slice, 96),
          width: num(raw.artwork.width, 20),
        }
      : null;

  // A slice at or past half the canvas leaves no band to stretch and renders
  // the frame inside out, so the entry is refused rather than drawn wrong.
  if (artwork && artwork.slice >= artwork.size / 2) return null;

  return {
    key: raw.key,
    name: typeof raw.name === 'string' ? raw.name : raw.key,
    description: typeof raw.description === 'string' ? raw.description : '',
    kind: KINDS.includes(raw.kind) ? raw.kind : 'card',
    minTier: TIERS.includes(raw.minTier) ? raw.minTier : 'enterprise',
    ring: {
      width: num(raw.ring?.width, 2),
      color: hex(raw.ring?.color, '#FFFFFF'),
    },
    glow: raw.glow
      ? {
          color: hex(raw.glow.color, '#FFFFFF'),
          radius: num(raw.glow.radius, 18),
          opacity: Math.min(1, Math.max(0, num(raw.glow.opacity, 0.5))),
        }
      : null,
    gradient:
      Array.isArray(raw.gradient?.colors) && raw.gradient.colors.length >= 2
        ? {
            colors: raw.gradient.colors.map((c) => hex(c, '#FFFFFF')),
            angle: num(raw.gradient.angle, 135),
          }
        : null,
    pulse: raw.pulse
      ? {
          // Anything faster than this reads as a flicker, not a feature — so
          // the floor is enforced here rather than trusted from the document.
          durationMs: Math.max(1600, num(raw.pulse.durationMs, 2400)),
          minOpacity: Math.min(1, Math.max(0, num(raw.pulse.minOpacity, 0.4))),
        }
      : null,
    artwork,
    ...(raw.retired ? { retired: true } : {}),
  };
}

/**
 * Inline style for the element that WRAPS the card.
 *
 * Three mutually exclusive ways to draw the frame, in priority order:
 *  1. `artwork` → CSS `border-image`, which is precisely the nine-slice model
 *     the art spec is built around: corners pinned, edges stretched. The flat
 *     `border` underneath it is the fallback the browser paints if the asset
 *     fails to load, so it is always set.
 *  2. `gradient` → a padded gradient background (the padding IS the ring). The
 *     only way to stroke a gradient that follows a corner radius.
 *  3. flat `ring` → box-shadow, so it never affects layout.
 *
 * The glow is additive and rides along with all three.
 *
 * `radius` is the card's outer corner radius in px — pass the same value the
 * card itself uses so the frame hugs it.
 */
export function cardBorderWrapStyle(border, radius = 16) {
  const { ring, glow, gradient, artwork } = border;
  const glowShadow = glow
    ? `0 0 ${glow.radius}px ${hexToRgba(glow.color, glow.opacity)}`
    : null;

  if (artwork) {
    return {
      // border-image ignores border-radius, so the frame art must draw its own
      // rounded corners. The radius is still set for the glow to follow.
      borderRadius: `${radius}px`,
      borderStyle: 'solid',
      borderWidth: `${artwork.width}px`,
      borderColor: ring.color,
      borderImageSource: `url(${cardBorderArtUrl(artwork)})`,
      borderImageSlice: String(artwork.slice),
      borderImageWidth: `${artwork.width}px`,
      borderImageRepeat: 'stretch',
      ...(glowShadow ? { boxShadow: glowShadow } : {}),
    };
  }

  const shadows = [];
  if (!gradient && ring.width > 0) {
    shadows.push(`0 0 0 ${ring.width}px ${ring.color}`);
  }
  if (glowShadow) shadows.push(glowShadow);

  return {
    borderRadius: `${radius}px`,
    ...(shadows.length ? { boxShadow: shadows.join(', ') } : {}),
    ...(gradient
      ? {
          padding: `${ring.width}px`,
          backgroundImage: `linear-gradient(${gradient.angle}deg, ${gradient.colors.join(', ')})`,
        }
      : {}),
  };
}

/**
 * Class + CSS-variable pair driving the breathing animation. The keyframes
 * live in index.css (`@keyframes card-border-pulse`); returning the duration
 * as a variable keeps per-border timing out of the stylesheet.
 */
export function cardBorderPulseProps(border) {
  if (!border.pulse) return { className: '', style: {} };
  return {
    className: 'card-border-pulse',
    style: {
      '--card-border-pulse-duration': `${border.pulse.durationMs}ms`,
      '--card-border-pulse-min': String(border.pulse.minOpacity),
    },
  };
}

/**
 * Small preview swatch for the picker grid — the same treatment at a size where
 * a full card would not fit. Deliberately built from the same spec so a new
 * border needs no swatch of its own.
 */
export function cardBorderSwatchStyle(border) {
  const { ring, glow, gradient, artwork } = border;

  if (artwork) {
    // Half thickness at swatch scale — the full frame would swallow a 64×40 box.
    const w = Math.max(Math.round(artwork.width / 2), 4);
    return {
      borderRadius: '8px',
      borderStyle: 'solid',
      borderWidth: `${w}px`,
      borderColor: ring.color,
      borderImageSource: `url(${cardBorderArtUrl(artwork)})`,
      borderImageSlice: String(artwork.slice),
      borderImageWidth: `${w}px`,
      borderImageRepeat: 'stretch',
    };
  }

  return {
    borderRadius: '8px',
    ...(gradient
      ? {
          backgroundImage: `linear-gradient(${gradient.angle}deg, ${gradient.colors.join(', ')})`,
          padding: `${Math.max(ring.width, 2)}px`,
        }
      : {
          boxShadow: `inset 0 0 0 ${Math.max(ring.width, 2)}px ${ring.color}`,
        }),
    ...(glow
      ? {
          filter: `drop-shadow(0 0 ${glow.radius / 2}px ${hexToRgba(glow.color, glow.opacity)})`,
        }
      : {}),
  };
}
