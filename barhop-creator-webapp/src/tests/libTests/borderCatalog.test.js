import { normalizeBorder, CARD_BORDERS } from '../../data/cardBorders';
import {
  validateBorderArt,
  suggestSlice,
} from '../../lib/borderArtValidation';

// The catalog is remote, admin-authored data that feeds straight into style
// objects on both apps. These tests pin the two things that keep that safe:
// normalization refuses what it cannot render, and the merge can never lose
// the default border.

jest.mock('../../firebase/config', () => ({ db: {} }));

const { mergeCatalog } = require('../../firebase/borderCatalogService');

describe('normalizeBorder', () => {
  const valid = {
    key: 'art-baroque',
    name: 'Baroque',
    description: 'Gilded',
    kind: 'card',
    minTier: 'enterprise',
    ring: { width: 2, color: '#C9A227' },
    glow: { color: '#C9A227', radius: 20, opacity: 0.4 },
    artwork: { url: 'https://cdn/x.png', size: 512, slice: 96, width: 22 },
  };

  it('accepts a well-formed entry', () => {
    expect(normalizeBorder(valid)).toMatchObject({
      key: 'art-baroque',
      kind: 'card',
      minTier: 'enterprise',
    });
  });

  it.each([null, undefined, 'nope', {}, { key: '' }])(
    'rejects unusable entry %p',
    (input) => {
      expect(normalizeBorder(input)).toBeNull();
    }
  );

  it('refuses a slice that leaves nothing to stretch', () => {
    // slice >= size/2 renders the frame inside out, so the entry is dropped
    // and the built-in of the same key renders instead.
    expect(
      normalizeBorder({
        ...valid,
        artwork: { ...valid.artwork, size: 512, slice: 256 },
      })
    ).toBeNull();
  });

  it('coerces junk numbers and colours to renderable defaults', () => {
    const border = normalizeBorder({
      ...valid,
      ring: { width: 'wide', color: 'burnt sienna' },
      glow: { color: '#GGG', radius: NaN, opacity: 42 },
    });
    expect(border.ring.width).toBe(2);
    expect(border.ring.color).toBe('#FFFFFF');
    expect(border.glow.radius).toBe(18);
    expect(border.glow.opacity).toBe(1); // clamped, not passed through
  });

  it('floors the pulse duration so a fast value cannot flicker', () => {
    const border = normalizeBorder({
      ...valid,
      pulse: { durationMs: 60, minOpacity: 0.4 },
    });
    expect(border.pulse.durationMs).toBe(1600);
  });

  it('defaults an unknown tier to the most restrictive one', () => {
    // Fail closed: a typo must not hand a premium frame to every venue.
    expect(normalizeBorder({ ...valid, minTier: 'freebie' }).minTier).toBe(
      'enterprise'
    );
  });

  it('keeps an avatar kind', () => {
    expect(normalizeBorder({ ...valid, kind: 'avatar' }).kind).toBe('avatar');
  });
});

describe('mergeCatalog', () => {
  it('falls back to the built-ins for an empty or missing catalog', () => {
    expect(mergeCatalog(null)).toBe(CARD_BORDERS);
    expect(mergeCatalog([])).toBe(CARD_BORDERS);
  });

  it('appends new keys and replaces matching ones', () => {
    const merged = mergeCatalog([
      {
        key: 'neon-glow',
        name: 'Restyled Neon',
        ring: { width: 3, color: '#00FF00' },
      },
      { key: 'brand-new', name: 'New', ring: { width: 2, color: '#123456' } },
    ]);
    expect(merged.find((b) => b.key === 'neon-glow').name).toBe('Restyled Neon');
    expect(merged.find((b) => b.key === 'brand-new')).toBeTruthy();
  });

  it('always keeps a default border', () => {
    // Every resolver falls back to `default`; a catalog that dropped it would
    // leave unmatched venues with nothing to render.
    const merged = mergeCatalog([
      { key: 'only-this', name: 'Only', ring: { width: 1, color: '#FFFFFF' } },
    ]);
    expect(merged.some((b) => b.key === 'default')).toBe(true);
  });

  it('drops unrenderable entries rather than the whole catalog', () => {
    const merged = mergeCatalog([
      { nope: true },
      { key: 'good', name: 'Good', ring: { width: 2, color: '#FFFFFF' } },
    ]);
    expect(merged.some((b) => b.key === 'good')).toBe(true);
  });
});

// ── Art validation, against synthesised pixel buffers ────────────────────────

/** Builds an RGBA buffer from a per-pixel predicate. */
function makeImage(size, isInk) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const ink = isInk(x, y);
      data[o] = 200;
      data[o + 1] = 160;
      data[o + 2] = 40;
      data[o + 3] = ink ? 255 : 0;
    }
  }
  return { width: size, height: size, data };
}

const SIZE = 256;
const THICK = 8;
const SLICE = 48;

/** A frame that satisfies the spec: bleeds to the edge, chunky corners, clear centre. */
const goodFrame = makeImage(SIZE, (x, y) => {
  const onEdge = x < THICK || y < THICK || x >= SIZE - THICK || y >= SIZE - THICK;
  const inCorner =
    (x < SLICE || x >= SIZE - SLICE) && (y < SLICE || y >= SIZE - SLICE);
  const cornerBlob =
    inCorner &&
    (x < THICK * 3 || y < THICK * 3 || x >= SIZE - THICK * 3 || y >= SIZE - THICK * 3);
  return onEdge || cornerBlob;
});

describe('validateBorderArt — card frames', () => {
  it('passes a well-drawn frame', () => {
    const result = validateBorderArt(goodFrame, { slice: SLICE, kind: 'card' });
    expect(result.ok).toBe(true);
    expect(result.errors).toBe(0);
  });

  it('flags a frame that does not bleed to the edge', () => {
    const inset = makeImage(SIZE, (x, y) => {
      const M = 6;
      if (x < M || y < M || x >= SIZE - M || y >= SIZE - M) return false;
      return x < M + THICK || y < M + THICK || x >= SIZE - M - THICK || y >= SIZE - M - THICK;
    });
    const result = validateBorderArt(inset, { slice: SLICE, kind: 'card' });
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'bleed.edges').passed).toBe(false);
  });

  it('flags ink in the centre, which the renderer discards', () => {
    const solid = makeImage(SIZE, () => true);
    const result = validateBorderArt(solid, { slice: SLICE, kind: 'card' });
    expect(result.checks.find((c) => c.id === 'centre.transparent').passed).toBe(
      false
    );
  });

  it('rejects a slice with no stretchable band left', () => {
    const result = validateBorderArt(goodFrame, {
      slice: SIZE / 2,
      kind: 'card',
    });
    expect(result.checks.find((c) => c.id === 'slice.range').passed).toBe(false);
  });

  it('rejects a non-square canvas and skips the geometry checks', () => {
    const skewed = { width: 256, height: 128, data: new Uint8ClampedArray(256 * 128 * 4) };
    const result = validateBorderArt(skewed, { slice: 48, kind: 'card' });
    expect(result.checks.find((c) => c.id === 'canvas.square').passed).toBe(false);
    expect(result.checks.find((c) => c.id === 'bleed.edges')).toBeUndefined();
  });

  it('warns rather than blocks on an oversized file', () => {
    const result = validateBorderArt(goodFrame, {
      slice: SLICE,
      kind: 'card',
      byteLength: 120 * 1024,
    });
    expect(result.checks.find((c) => c.id === 'file.size').passed).toBe(false);
    expect(result.ok).toBe(true); // warnings never block
  });
});

describe('validateBorderArt — avatar frames', () => {
  const ring = makeImage(SIZE, (x, y) => {
    const c = SIZE / 2;
    const d = Math.hypot(x - c, y - c);
    return d > c * 0.8 && d <= c;
  });

  it('passes an even ring', () => {
    expect(validateBorderArt(ring, { kind: 'avatar' }).ok).toBe(true);
  });

  it('flags a frame that would cover the photo', () => {
    const filled = makeImage(SIZE, (x, y) => {
      const c = SIZE / 2;
      return Math.hypot(x - c, y - c) <= c;
    });
    const result = validateBorderArt(filled, { kind: 'avatar' });
    expect(result.checks.find((c) => c.id === 'avatar.hole').passed).toBe(false);
  });
});

describe('suggestSlice', () => {
  it('reaches past the edge band to the end of the corner ornament', () => {
    // The ornament runs to SLICE; guessing from the thin edge band alone would
    // slice straight through it and hand its detail to the stretching edge.
    const suggested = suggestSlice(goodFrame);
    expect(suggested).toBeGreaterThanOrEqual(SLICE);
    expect(suggested).toBeLessThan(SIZE * 0.4);
  });
});
