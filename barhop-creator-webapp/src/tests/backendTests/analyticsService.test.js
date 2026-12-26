import {
  aggregateAnalyticsSummary,
  getVenueAnalytics,
} from '../../firebase/analyticsService';
import { getDocs, where } from 'firebase/firestore';

jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(() => ({})),
  collection: jest.fn(),
  query: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
  where: jest.fn(),
  getDocs: jest.fn(),
}));

describe('getVenueAnalytics', () => {
  it('asks only for real dates, up to two days ahead', async () => {
    getDocs.mockResolvedValueOnce({ docs: [] });
    await getVenueAnalytics('v1');
    const [field, op, latest] = where.mock.calls[0];
    expect([field, op]).toEqual(['date', '<=']);
    expect(latest).toBeInstanceOf(Date);
    expect(latest - Date.now()).toBeLessThanOrEqual(2 * 86400000);
  });
});

describe('aggregateAnalyticsSummary', () => {
  it('sums every counter across days', () => {
    const summary = aggregateAnalyticsSummary([
      { swipedRight: 10, swipedLeft: 5, clickThroughs: 3, groupMatches: 1 },
      { swipedRight: 20, swipedLeft: 10, clickThroughs: 4, groupMatches: 2 },
    ]);

    expect(summary).toEqual({
      impressions: 45, // right + left across both days
      swipedRight: 30,
      swipedLeft: 15,
      clickThroughs: 7,
      groupMatches: 3,
    });
  });

  it('treats missing counters as zero', () => {
    expect(aggregateAnalyticsSummary([{ swipedRight: 4 }])).toEqual({
      impressions: 4,
      swipedRight: 4,
      swipedLeft: 0,
      clickThroughs: 0,
      groupMatches: 0,
    });
  });

  it('returns a zeroed summary for no logs', () => {
    expect(aggregateAnalyticsSummary([]).impressions).toBe(0);
    expect(aggregateAnalyticsSummary([]).groupMatches).toBe(0);
  });

  // `matchRate` is what this counter was called before it had any writer at
  // all. Tolerated so a hand-seeded document still reads, but nothing writes
  // it any more — the onSquadMatch trigger only emits groupMatches.
  it('falls back to the legacy matchRate field', () => {
    expect(aggregateAnalyticsSummary([{ matchRate: 6 }]).groupMatches).toBe(6);
  });

  it('prefers groupMatches when both are present', () => {
    expect(
      aggregateAnalyticsSummary([{ groupMatches: 2, matchRate: 99 }])
        .groupMatches
    ).toBe(2);
  });

  // A zero must win over a legacy value rather than falling through it —
  // `??` and not `||` is what makes that true.
  it('does not fall through a real zero', () => {
    expect(
      aggregateAnalyticsSummary([{ groupMatches: 0, matchRate: 99 }])
        .groupMatches
    ).toBe(0);
  });
});
