import {
  CARD_BORDERS,
  DEFAULT_BORDER_KEY,
  cardBorderSwatchStyle,
  cardBorderWrapStyle,
  hexToRgba,
  isCardBorderKey,
  resolveCardBorder,
  selectableCardBorders,
} from '../../data/cardBorders';

// The registry is a cross-repo contract (its twin is
// BarHop-MobileApp/src/theme/cardBorders.ts) and a Firestore contract at the
// same time, so these tests guard the invariants that a careless edit breaks
// silently — in production, on a paying venue's card.

describe('registry invariants', () => {
  it('has a default border under the documented key', () => {
    expect(CARD_BORDERS.some((b) => b.key === DEFAULT_BORDER_KEY)).toBe(true);
  });

  it('has no duplicate keys', () => {
    const keys = CARD_BORDERS.map((b) => b.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives every border a flat ring fallback', () => {
    // The ring is what renders when a gradient cannot paint or frame art fails
    // to load, so it is required even for treatments that never show it.
    for (const border of CARD_BORDERS) {
      expect(typeof border.ring.color).toBe('string');
      expect(border.ring.width).toBeGreaterThanOrEqual(0);
    }
  });

  it('declares a known tier for every border', () => {
    for (const border of CARD_BORDERS) {
      expect(['starter', 'pro', 'enterprise']).toContain(border.minTier);
    }
  });

  it('keeps artwork slices inside the stretchable band', () => {
    // slice >= size/2 leaves no middle band to stretch and renders inside out.
    for (const { artwork } of CARD_BORDERS) {
      if (!artwork) continue;
      expect(artwork.slice).toBeLessThan(artwork.size / 2);
    }
  });
});

describe('resolveCardBorder', () => {
  it('resolves a known key', () => {
    expect(resolveCardBorder('neon-glow').key).toBe('neon-glow');
  });

  it.each([undefined, null, '', 'not-a-real-border'])(
    'falls back to the default for %p',
    (key) => {
      // A venue configured by a NEWER build carries a key this build has never
      // heard of. That must degrade to the plain card, never throw.
      expect(resolveCardBorder(key).key).toBe(DEFAULT_BORDER_KEY);
    }
  );
});

describe('isCardBorderKey', () => {
  it('accepts registered keys and rejects everything else', () => {
    expect(isCardBorderKey('gold-trim')).toBe(true);
    expect(isCardBorderKey('gold-trimm')).toBe(false);
    expect(isCardBorderKey(undefined)).toBe(false);
    expect(isCardBorderKey(42)).toBe(false);
  });

  it('is not fooled by inherited Object properties', () => {
    expect(isCardBorderKey('constructor')).toBe(false);
    expect(isCardBorderKey('toString')).toBe(false);
  });
});

describe('selectableCardBorders', () => {
  it('omits retired treatments', () => {
    const retired = CARD_BORDERS.filter((b) => b.retired).map((b) => b.key);
    const offered = selectableCardBorders().map((b) => b.key);
    for (const key of retired) expect(offered).not.toContain(key);
  });
});

describe('hexToRgba', () => {
  it('expands shorthand and applies alpha', () => {
    expect(hexToRgba('#FFF', 0.5)).toBe('rgb(255 255 255 / 0.5)');
    expect(hexToRgba('#FF4D6D', 1)).toBe('rgb(255 77 109 / 1)');
  });
});

describe('cardBorderWrapStyle', () => {
  it('draws a flat ring as a box-shadow so it never affects layout', () => {
    const style = cardBorderWrapStyle(resolveCardBorder('neon-glow'), 16);
    expect(style.boxShadow).toContain('0 0 0 2px #FF4D6D');
    expect(style.padding).toBeUndefined();
  });

  it('draws a gradient ring as padding, not a box-shadow ring', () => {
    const style = cardBorderWrapStyle(resolveCardBorder('sunset-fade'), 16);
    expect(style.padding).toBe('2px');
    expect(style.backgroundImage).toContain('linear-gradient(135deg');
    expect(style.boxShadow).not.toContain('0 0 0 2px');
  });

  it('adds the glow for treatments that carry one', () => {
    expect(cardBorderWrapStyle(resolveCardBorder('gold-trim')).boxShadow).toContain(
      'rgb(255 184 77 / 0.55)'
    );
  });

  it('leaves the default card unadorned apart from its hairline', () => {
    const style = cardBorderWrapStyle(resolveCardBorder('default'), 16);
    expect(style.boxShadow).toBe('0 0 0 1px #362A3D');
    expect(style.backgroundImage).toBeUndefined();
  });

  it('renders artwork as a nine-sliced border-image with a colour fallback', () => {
    const style = cardBorderWrapStyle({
      ...resolveCardBorder('default'),
      ring: { width: 2, color: '#C9A227' },
      artwork: { slug: 'art-test', size: 512, slice: 96, width: 22 },
    });
    expect(style.borderImageSource).toContain('/card-borders/art-test.png');
    expect(style.borderImageSlice).toBe('96');
    expect(style.borderImageRepeat).toBe('stretch');
    // The flat border underneath is what the browser paints if the asset 404s.
    expect(style.borderColor).toBe('#C9A227');
  });
});

describe('cardBorderSwatchStyle', () => {
  it('derives the picker swatch from the same spec as the card', () => {
    expect(cardBorderSwatchStyle(resolveCardBorder('neon-glow')).boxShadow).toContain(
      '#FF4D6D'
    );
    expect(
      cardBorderSwatchStyle(resolveCardBorder('sunset-fade')).backgroundImage
    ).toContain('linear-gradient');
  });
});
