// ─────────────────────────────────────────────────────────────────────────────
// Border artwork validation — the single set of checks, shared by every caller.
//
// TWO CALLERS, ONE IMPLEMENTATION:
//   • Border Studio (admin dashboard) decodes the dropped file with <canvas>
//     and calls this before allowing an upload.
//   • scripts/validateBorderArt.js decodes PNGs from disk and calls this, so
//     art can be checked in bulk without opening a browser.
//
// Everything here is PURE: it takes decoded pixels and returns findings. No
// DOM, no fs, no network — that is what lets both callers share it, and what
// makes it testable.
//
// MODULE FORMAT: CommonJS, deliberately, against the ESM style of the rest of
// src/. scripts/validateBorderArt.js is a plain node script with no build step
// and must require() this; webpack and Jest both interop, so the app still
// imports it with normal named ESM imports.
//
// WHY THESE CHECKS EXIST: a frame that violates any of them does not error at
// runtime, it renders subtly wrong on a paying venue's card — smeared corners,
// a streaked edge, a hairline gap at the bleed. Those are exactly the failures
// nobody notices until a customer complains, so they are caught at upload.
// ─────────────────────────────────────────────────────────────────────────────

/** Alpha at or below this counts as transparent (PNG antialiasing dithers). */
const TRANSPARENT_MAX_ALPHA = 8;

/** Canvas size bounds. Below MIN, hand-drawn detail dies on the downscale. */
const MIN_CANVAS = 256;
const MAX_CANVAS = 2048;

/** Bundle-size budget, bytes. Art is fetched per device, so this is real cost. */
const IDEAL_BYTES = 60 * 1024;
const MAX_BYTES = 250 * 1024;

/** Hard ceiling on slice as a fraction of canvas — at 0.5 nothing can stretch. */
const MAX_SLICE_FRACTION = 0.5;
/** Recommended ceiling. Past this the stretchable band gets uncomfortably thin. */
const IDEAL_SLICE_FRACTION = 0.4;

const check = (id, label, level, passed, detail) => ({
  id,
  label,
  level,
  passed,
  detail,
});

/** Alpha of pixel (x, y) in an RGBA buffer. */
function alphaAt(image, x, y) {
  return image.data[(y * image.width + x) * 4 + 3];
}

/** Share of pixels in a rect that are opaque enough to count as ink, 0–1. */
function inkRatio(image, x0, y0, x1, y1) {
  let ink = 0;
  let total = 0;
  for (let y = Math.max(0, y0); y < Math.min(image.height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(image.width, x1); x++) {
      if (alphaAt(image, x, y) > TRANSPARENT_MAX_ALPHA) ink++;
      total++;
    }
  }
  return total === 0 ? 0 : ink / total;
}

/**
 * Coefficient of variation of per-slot ink coverage. Near 0 means the band is
 * uniform along its run and will stretch cleanly; a high value means there is a
 * motif in there that will smear into a streak when pulled to card width.
 */
function coverageVariation(slots) {
  if (slots.length < 2) return 0;
  const mean = slots.reduce((a, b) => a + b, 0) / slots.length;
  if (mean === 0) return 0;
  const variance =
    slots.reduce((sum, v) => sum + (v - mean) ** 2, 0) / slots.length;
  return Math.sqrt(variance) / mean;
}

// ── Shared checks ────────────────────────────────────────────────────────────

function canvasChecks(image) {
  const { width, height } = image;
  return [
    check(
      'canvas.square',
      'Canvas is square',
      'error',
      width === height,
      width === height
        ? `${width}×${height}`
        : `${width}×${height} — the nine-slicer assumes one edge length; non-square art skews`
    ),
    check(
      'canvas.size',
      'Canvas within 256–2048px',
      'error',
      width >= MIN_CANVAS && width <= MAX_CANVAS,
      width < MIN_CANVAS
        ? `${width}px is too small — detail will not survive the downscale`
        : width > MAX_CANVAS
          ? `${width}px is larger than any device needs`
          : `${width}px`
    ),
    check(
      'alpha.present',
      'Has a transparent background',
      'error',
      inkRatio(image, 0, 0, image.width, image.height) < 0.98,
      'A fully opaque image would cover the whole card'
    ),
  ];
}

function fileSizeCheck(byteLength) {
  if (typeof byteLength !== 'number') return [];
  const kb = Math.round(byteLength / 1024);
  if (byteLength > MAX_BYTES) {
    return [
      check(
        'file.size',
        'File size',
        'error',
        false,
        `${kb} KB — over the ${Math.round(MAX_BYTES / 1024)} KB ceiling; run it through pngquant/TinyPNG`
      ),
    ];
  }
  return [
    check(
      'file.size',
      'File size',
      'warn',
      byteLength <= IDEAL_BYTES,
      byteLength <= IDEAL_BYTES
        ? `${kb} KB`
        : `${kb} KB — over the ${Math.round(IDEAL_BYTES / 1024)} KB target; every device downloads this`
    ),
  ];
}

// ── Card frames (nine-slice) ─────────────────────────────────────────────────

function cardChecks(image, slice) {
  const size = image.width;
  const checks = [];

  const sliceValid =
    Number.isFinite(slice) && slice > 0 && slice < size * MAX_SLICE_FRACTION;
  checks.push(
    check(
      'slice.range',
      'Slice leaves a stretchable band',
      'error',
      sliceValid,
      sliceValid
        ? `${slice}px of ${size}px (${Math.round((slice / size) * 100)}%)`
        : `${slice}px of ${size}px — must be under ${Math.floor(size * MAX_SLICE_FRACTION)}px or there is no middle band to stretch`
    )
  );
  if (!sliceValid) return checks;

  checks.push(
    check(
      'slice.comfortable',
      'Slice under 40% of canvas',
      'warn',
      slice <= size * IDEAL_SLICE_FRACTION,
      slice <= size * IDEAL_SLICE_FRACTION
        ? 'Good headroom'
        : 'The stretchable band is very thin — edges will look sparse on a tall card'
    )
  );

  // Bleed: the outermost pixel of the PNG is the outermost pixel of the frame.
  // A transparent margin shows as a gap between the frame and the card edge.
  const edgeBands = {
    top: [0, 0, size, 1],
    bottom: [0, size - 1, size, size],
    left: [0, 0, 1, size],
    right: [size - 1, 0, size, size],
  };
  const bledSides = Object.entries(edgeBands).filter(
    ([, r]) => inkRatio(image, r[0], r[1], r[2], r[3]) > 0.02
  );
  checks.push(
    check(
      'bleed.edges',
      'Art bleeds to all four edges',
      'error',
      bledSides.length === 4,
      bledSides.length === 4
        ? 'All four sides reach the canvas edge'
        : `Only ${bledSides.map(([s]) => s).join(', ') || 'none'} reach the edge — a transparent margin leaves a gap around the card`
    )
  );

  // The centre is discarded at render time; ink there is wasted bytes and a
  // sign the art was drawn as a full card rather than as a frame.
  const centreInk = inkRatio(image, slice, slice, size - slice, size - slice);
  checks.push(
    check(
      'centre.transparent',
      'Centre is transparent',
      'error',
      centreInk < 0.02,
      centreInk < 0.02
        ? 'Clear'
        : `${Math.round(centreInk * 100)}% of the centre has ink — it is discarded at render time and would cover the photo if it were not`
    )
  );

  // Corners are pinned, so this is where detail belongs. An empty corner means
  // the frame will look broken exactly where the eye goes first.
  const corners = {
    'top-left': [0, 0],
    'top-right': [size - slice, 0],
    'bottom-left': [0, size - slice],
    'bottom-right': [size - slice, size - slice],
  };
  const emptyCorners = Object.entries(corners).filter(
    ([, [x, y]]) => inkRatio(image, x, y, x + slice, y + slice) < 0.02
  );
  checks.push(
    check(
      'corners.content',
      'All four corners carry art',
      'error',
      emptyCorners.length === 0,
      emptyCorners.length === 0
        ? 'All four drawn'
        : `Empty: ${emptyCorners.map(([c]) => c).join(', ')}`
    )
  );

  // Edge bands stretch along their run. A motif here smears into a streak —
  // the single most common way hand-drawn frame art goes wrong.
  const SLOTS = 24;
  const band = size - slice * 2;
  const step = band / SLOTS;

  const horizontalSlots = (y0, y1) =>
    Array.from({ length: SLOTS }, (_, i) =>
      inkRatio(
        image,
        Math.floor(slice + i * step),
        y0,
        Math.floor(slice + (i + 1) * step),
        y1
      )
    );
  const verticalSlots = (x0, x1) =>
    Array.from({ length: SLOTS }, (_, i) =>
      inkRatio(
        image,
        x0,
        Math.floor(slice + i * step),
        x1,
        Math.floor(slice + (i + 1) * step)
      )
    );

  const bands = {
    top: horizontalSlots(0, slice),
    bottom: horizontalSlots(size - slice, size),
    left: verticalSlots(0, slice),
    right: verticalSlots(size - slice, size),
  };

  const emptyBands = Object.entries(bands).filter(
    ([, slots]) => slots.reduce((a, b) => a + b, 0) / slots.length < 0.01
  );
  checks.push(
    check(
      'edges.content',
      'All four edges carry art',
      'error',
      emptyBands.length === 0,
      emptyBands.length === 0
        ? 'All four drawn'
        : `Empty: ${emptyBands.map(([b]) => b).join(', ')} — the frame will break between corners`
    )
  );

  const varied = Object.entries(bands)
    .map(([name, slots]) => [name, coverageVariation(slots)])
    .filter(([, cv]) => cv > 0.35);
  checks.push(
    check(
      'edges.uniform',
      'Edges stretch cleanly',
      'warn',
      varied.length === 0,
      varied.length === 0
        ? 'Uniform along their runs'
        : `Uneven: ${varied.map(([n, cv]) => `${n} (${cv.toFixed(2)})`).join(', ')} — a motif in an edge band smears when stretched; keep detail in the corners`
    )
  );

  return checks;
}

// ── Avatar frames (circular overlay) ─────────────────────────────────────────

function avatarChecks(image) {
  const size = image.width;
  const centre = size / 2;
  const checks = [];

  // The photo shows through the middle, so it must be clear well past the
  // avatar's own circle — the frame sits ON the photo's edge, not over it.
  let holeInk = 0;
  let holeTotal = 0;
  const holeRadius = centre * 0.72;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - centre;
      const dy = y - centre;
      if (dx * dx + dy * dy > holeRadius * holeRadius) continue;
      holeTotal++;
      if (alphaAt(image, x, y) > TRANSPARENT_MAX_ALPHA) holeInk++;
    }
  }
  const holeRatio = holeTotal === 0 ? 0 : holeInk / holeTotal;
  checks.push(
    check(
      'avatar.hole',
      'Centre circle is clear',
      'error',
      holeRatio < 0.02,
      holeRatio < 0.02
        ? 'The photo will show through'
        : `${Math.round(holeRatio * 100)}% ink inside the inner 72% — it would cover the profile photo`
    )
  );

  // Ink must live in the ring between the hole and the canvas edge.
  let ringInk = 0;
  let ringTotal = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - centre;
      const dy = y - centre;
      const d2 = dx * dx + dy * dy;
      if (d2 <= holeRadius * holeRadius || d2 > centre * centre) continue;
      ringTotal++;
      if (alphaAt(image, x, y) > TRANSPARENT_MAX_ALPHA) ringInk++;
    }
  }
  const ringRatio = ringTotal === 0 ? 0 : ringInk / ringTotal;
  checks.push(
    check(
      'avatar.ring',
      'Frame ring carries art',
      'error',
      ringRatio > 0.05,
      ringRatio > 0.05
        ? `${Math.round(ringRatio * 100)}% coverage`
        : 'The ring between the photo hole and the edge is essentially empty'
    )
  );

  // Rotational balance: an avatar frame is seen at 40px, where a lopsided ring
  // reads as a rendering bug rather than a design.
  const SECTORS = 12;
  const sectors = new Array(SECTORS).fill(0);
  const sectorTotals = new Array(SECTORS).fill(0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - centre;
      const dy = y - centre;
      const d2 = dx * dx + dy * dy;
      if (d2 <= holeRadius * holeRadius || d2 > centre * centre) continue;
      const angle = Math.atan2(dy, dx) + Math.PI;
      const index = Math.min(
        SECTORS - 1,
        Math.floor((angle / (Math.PI * 2)) * SECTORS)
      );
      sectorTotals[index]++;
      if (alphaAt(image, x, y) > TRANSPARENT_MAX_ALPHA) sectors[index]++;
    }
  }
  const cv = coverageVariation(
    sectors.map((v, i) => (sectorTotals[i] ? v / sectorTotals[i] : 0))
  );
  checks.push(
    check(
      'avatar.balance',
      'Ring is evenly weighted',
      'warn',
      cv <= 0.5,
      cv <= 0.5
        ? `Even (${cv.toFixed(2)})`
        : `Lopsided (${cv.toFixed(2)}) — at 40px an uneven ring reads as a glitch`
    )
  );

  return checks;
}

// ── Entry point ──────────────────────────────────────────────────────────────

/**
 * Runs every check for a border artwork.
 *
 * @param {{width:number, height:number, data:Uint8ClampedArray|Uint8Array}} image
 *        RGBA pixels, 4 bytes per pixel, row-major. Straight from
 *        `ctx.getImageData()` in the browser or the PNG decoder in the CLI.
 * @param {{slice?:number, kind?:'card'|'avatar', byteLength?:number}} options
 * @returns {{ok:boolean, errors:number, warnings:number, checks:Array}}
 *          `ok` means no ERRORS. Warnings never block — they are judgement
 *          calls, and the person who drew the art gets the final say.
 */
function validateBorderArt(image, options = {}) {
  const { slice, kind = 'card', byteLength } = options;

  const checks = [
    ...canvasChecks(image),
    // Geometry checks assume a square canvas; running them on a skewed one
    // produces confusing follow-on failures, so they are skipped instead.
    ...(image.width === image.height
      ? kind === 'avatar'
        ? avatarChecks(image)
        : cardChecks(image, slice)
      : []),
    ...fileSizeCheck(byteLength),
  ];

  return {
    ok: checks.every((c) => c.passed || c.level !== 'error'),
    errors: checks.filter((c) => !c.passed && c.level === 'error').length,
    warnings: checks.filter((c) => !c.passed && c.level === 'warn').length,
    checks,
  };
}

/** How deep ink runs from the top edge at column x, in px. */
function inkDepthAt(image, x, limit) {
  let depth = 0;
  for (let y = 0; y < limit; y++) {
    if (alphaAt(image, x, y) > TRANSPARENT_MAX_ALPHA) depth = y + 1;
  }
  return depth;
}

/**
 * Best-guess slice for a freshly dropped card frame — the pre-fill for the
 * Studio's slider, never a substitute for the admin's eye.
 *
 * The question it answers is "how far in from the corner does the ornament
 * extend", which is NOT the same as "how thick is the edge band". So it
 * measures the plain band's thickness at mid-edge first, then walks in from the
 * corner looking for the last column that runs meaningfully deeper than that.
 * Guessing from the band alone would slice straight through the ornament and
 * hand the corner's detail to the stretching edge.
 */
function suggestSlice(image) {
  const size = image.width;
  const limit = Math.floor(size * IDEAL_SLICE_FRACTION);
  const mid = Math.floor(size / 2);

  // Baseline: the plain edge band, sampled away from both corners.
  const bandDepth =
    Math.max(
      inkDepthAt(image, mid, limit),
      inkDepthAt(image, mid - 8, limit),
      inkDepthAt(image, mid + 8, limit)
    ) || 1;

  // Walk in from the corner; the ornament is where the art runs deeper.
  const threshold = bandDepth * 1.5;
  let ornamentEnd = 0;
  for (let x = 0; x < limit; x++) {
    if (inkDepthAt(image, x, limit) > threshold) ornamentEnd = x + 1;
  }

  if (ornamentEnd > 0) {
    // A few px of clearance so antialiasing on the ornament's inner tip does
    // not land in the stretching band.
    return Math.min(limit, ornamentEnd + Math.ceil(size * 0.01));
  }
  // A frame with no corner ornament at all (a plain stroke) only needs enough
  // slice to cover its own thickness.
  return Math.min(limit, Math.max(bandDepth * 2, Math.round(size * 0.05)));
}

module.exports = {
  validateBorderArt,
  suggestSlice,
  MIN_CANVAS,
  MAX_CANVAS,
  IDEAL_BYTES,
  MAX_BYTES,
  MAX_SLICE_FRACTION,
  IDEAL_SLICE_FRACTION,
};
