import { toPreviewData } from '../../data/venuePreview';

// The card preview must show the owner what a GUEST sees, which for offers
// means applying the same active/expiry/day test the consumer app applies.
// Anything looser and the owner tunes a promo their customers never get.
describe('toPreviewData — offers', () => {
  const base = { name: 'Neon Nights', address: '1 Main Rd' };

  const withOffers = (offers) => toPreviewData({ ...base, offers }).offers;

  it('returns an empty list when the venue has no offers', () => {
    expect(toPreviewData(base).offers).toEqual([]);
    expect(withOffers(null)).toEqual([]);
  });

  it('keeps a plain active offer', () => {
    expect(withOffers([{ id: 'a', title: '2-for-1', active: true }])).toEqual([
      { id: 'a', title: '2-for-1', active: true },
    ]);
  });

  it('drops a paused offer', () => {
    expect(withOffers([{ id: 'a', title: 'Paused', active: false }])).toEqual(
      []
    );
  });

  it('drops an offer past its validUntil', () => {
    const yesterday = new Date(Date.now() - 86400000);
    expect(
      withOffers([{ id: 'a', title: 'Gone', active: true, validUntil: yesterday }])
    ).toEqual([]);
  });

  it('keeps an offer still inside its window', () => {
    const tomorrow = new Date(Date.now() + 86400000);
    expect(
      withOffers([{ id: 'a', title: 'Live', active: true, validUntil: tomorrow }])
    ).toHaveLength(1);
  });

  it('accepts a Firestore Timestamp for validUntil', () => {
    const tomorrow = new Date(Date.now() + 86400000);
    expect(
      withOffers([
        {
          id: 'a',
          title: 'Live',
          active: true,
          validUntil: { toDate: () => tomorrow },
        },
      ])
    ).toHaveLength(1);
  });

  it('keeps an offer scheduled for today and drops one that is not', () => {
    const today = new Date().getDay();
    const notToday = (today + 3) % 7;

    expect(
      withOffers([
        { id: 'yes', title: 'Today', active: true, daysOfWeek: [today] },
        { id: 'no', title: 'Other day', active: true, daysOfWeek: [notToday] },
      ])
    ).toEqual([{ id: 'yes', title: 'Today', active: true, daysOfWeek: [today] }]);
  });

  it('treats an empty daysOfWeek as every day', () => {
    expect(
      withOffers([{ id: 'a', title: 'Always', active: true, daysOfWeek: [] }])
    ).toHaveLength(1);
  });
});

describe('toPreviewData — discovery fields', () => {
  it('passes dressCode through and normalizes a missing one', () => {
    expect(toPreviewData({ name: 'X', dressCode: 'formal' }).dressCode).toBe(
      'formal'
    );
    expect(toPreviewData({ name: 'X' }).dressCode).toBe('');
  });

  // 0 is free entry, not "unset" — coercing it to null would lose that.
  it('preserves a zero cover charge and nulls a missing one', () => {
    expect(toPreviewData({ name: 'X', coverCharge: 0 }).coverCharge).toBe(0);
    expect(toPreviewData({ name: 'X', coverCharge: 80 }).coverCharge).toBe(80);
    expect(toPreviewData({ name: 'X' }).coverCharge).toBeNull();
  });
});
