import {
  addMonths,
  blendedArpuCents,
  buildFinanceSeries,
  expensesForMonth,
  forecastRevenue,
  formatMonthLabel,
  formatRand,
  growthVolatility,
  linearTrend,
  monthKey,
  monthRange,
  recurringAppliesIn,
  summariseSeries,
  tierMixFromCounts,
  toZarCents,
} from '../../lib/finance.js';

// The forecast drives real business decisions, so every branch of the maths
// is pinned here. No Firebase, no React — lib/finance.js is pure by design.

describe('month keys', () => {
  it('formats and shifts months across year boundaries', () => {
    expect(monthKey(new Date(Date.UTC(2026, 7, 15)))).toBe('2026-08');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-08', 0)).toBe('2026-08');
  });

  it('builds an ascending range ending at the given month', () => {
    expect(monthRange('2026-03', 4)).toEqual([
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
    ]);
  });

  it('labels months for a chart axis', () => {
    expect(formatMonthLabel('2026-08')).toBe('Aug 26');
  });
});

describe('formatRand', () => {
  it('renders cents as whole Rand', () => {
    expect(formatRand(1497000)).toBe('R14 970');
    expect(formatRand(0)).toBe('R0');
  });

  it('keeps the sign on losses', () => {
    expect(formatRand(-50000)).toBe('-R500');
  });

  it('abbreviates when compact', () => {
    expect(formatRand(1497000, true)).toBe('R15.0k');
    expect(formatRand(250000000, true)).toBe('R2.5m');
    expect(formatRand(45000, true)).toBe('R450');
  });
});

describe('toZarCents', () => {
  it('passes ZAR through untouched', () => {
    expect(toZarCents(80000, 'ZAR', 18.5)).toEqual({
      cents: 80000,
      rate: null,
      converted: false,
    });
  });

  it('treats a missing currency as already ZAR', () => {
    expect(toZarCents(500, null, 18.5).converted).toBe(false);
    expect(toZarCents(500, '', 0).cents).toBe(500);
  });

  it('converts USD at the supplied rate and reports it back', () => {
    // $800.00 at R18.50 = R14 800.00
    expect(toZarCents(80000, 'USD', 18.5)).toEqual({
      cents: 1480000,
      rate: 18.5,
      converted: true,
    });
  });

  it('is case-insensitive about the currency code', () => {
    expect(toZarCents(100, 'usd', 20).cents).toBe(2000);
  });

  it('returns null for USD with no usable rate, rather than guessing', () => {
    expect(toZarCents(80000, 'USD', 0)).toBeNull();
    expect(toZarCents(80000, 'USD', null)).toBeNull();
    expect(toZarCents(80000, 'USD', -5)).toBeNull();
  });

  it('returns null for a currency it cannot convert', () => {
    expect(toZarCents(80000, 'EUR', 18.5)).toBeNull();
    expect(toZarCents(80000, 'GBP', 18.5)).toBeNull();
  });

  it('rounds to whole cents', () => {
    expect(Number.isInteger(toZarCents(333, 'USD', 18.33).cents)).toBe(true);
  });
});

describe('recurring expense windows', () => {
  const expense = { startMonth: '2026-01', endMonth: '2026-03' };

  it('includes the boundary months and excludes outside them', () => {
    expect(recurringAppliesIn(expense, '2025-12')).toBe(false);
    expect(recurringAppliesIn(expense, '2026-01')).toBe(true);
    expect(recurringAppliesIn(expense, '2026-03')).toBe(true);
    expect(recurringAppliesIn(expense, '2026-04')).toBe(false);
  });

  it('treats a missing endMonth as still running', () => {
    expect(recurringAppliesIn({ startMonth: '2026-01' }, '2030-06')).toBe(true);
  });

  it('treats a missing startMonth as always having run', () => {
    expect(recurringAppliesIn({}, '2020-01')).toBe(true);
  });
});

describe('expensesForMonth', () => {
  const recurring = [
    {
      label: 'Firebase',
      category: 'Infrastructure',
      amountCents: 40000,
      startMonth: '2026-01',
    },
    {
      label: 'Sentry',
      category: 'Tooling',
      amountCents: 15000,
      startMonth: '2026-01',
      endMonth: '2026-02',
    },
  ];
  const oneOff = [
    {
      label: 'Legal review',
      category: 'Legal & compliance',
      amountCents: 250000,
      date: '2026-03-14',
    },
  ];

  it('sums recurring costs live that month, by category', () => {
    const result = expensesForMonth(recurring, oneOff, '2026-02');
    expect(result.totalCents).toBe(55000);
    expect(result.byCategory).toEqual({
      Infrastructure: 40000,
      Tooling: 15000,
    });
  });

  it('drops an ended recurring cost and picks up a dated one-off', () => {
    const result = expensesForMonth(recurring, oneOff, '2026-03');
    expect(result.totalCents).toBe(290000);
    expect(result.byCategory.Tooling).toBeUndefined();
    expect(result.byCategory['Legal & compliance']).toBe(250000);
  });

  it('returns zero for a month with nothing in it', () => {
    expect(expensesForMonth([], [], '2026-05')).toEqual({
      totalCents: 0,
      byCategory: {},
    });
  });
});

describe('buildFinanceSeries', () => {
  it('merges revenue streams with expenses and nets them off', () => {
    const series = buildFinanceSeries({
      history: [
        { month: '2026-07', subscriptionCents: 300000, adCents: 20000 },
        { month: '2026-08', subscriptionCents: 450000, adCents: 35000 },
      ],
      recurring: [
        { category: 'Infrastructure', amountCents: 40000, startMonth: '2026-01' },
      ],
      oneOff: [],
    });

    expect(series).toHaveLength(2);
    expect(series[1]).toMatchObject({
      month: '2026-08',
      label: 'Aug 26',
      revenueCents: 485000,
      expenseCents: 40000,
      netCents: 445000,
    });
  });

  it('reports a loss when expenses exceed revenue', () => {
    const [row] = buildFinanceSeries({
      history: [{ month: '2026-08', subscriptionCents: 10000, adCents: 0 }],
      recurring: [{ category: 'Other', amountCents: 90000 }],
    });
    expect(row.netCents).toBe(-80000);
  });
});

describe('summariseSeries', () => {
  it('totals every stream and derives the margin', () => {
    const summary = summariseSeries([
      {
        subscriptionCents: 100000,
        adCents: 0,
        revenueCents: 100000,
        expenseCents: 25000,
        netCents: 75000,
      },
      {
        subscriptionCents: 100000,
        adCents: 0,
        revenueCents: 100000,
        expenseCents: 25000,
        netCents: 75000,
      },
    ]);
    expect(summary.revenueCents).toBe(200000);
    expect(summary.netCents).toBe(150000);
    expect(summary.marginRatio).toBeCloseTo(0.75);
  });

  it('does not divide by zero on an empty series', () => {
    expect(summariseSeries([]).marginRatio).toBe(0);
  });
});

describe('linearTrend', () => {
  it('recovers slope and intercept from a perfect line', () => {
    const fit = linearTrend([10, 20, 30, 40]);
    expect(fit.slope).toBeCloseTo(10);
    expect(fit.intercept).toBeCloseTo(10);
    expect(fit.r2).toBeCloseTo(1);
  });

  it('reports a poor fit as a low r2', () => {
    const fit = linearTrend([10, 90, 15, 80, 20]);
    expect(fit.r2).toBeLessThan(0.3);
  });

  it('handles too little data without dividing by zero', () => {
    expect(linearTrend([])).toMatchObject({ slope: 0, r2: 0, n: 0 });
    expect(linearTrend([42])).toMatchObject({ intercept: 42, n: 1 });
  });

  it('returns a flat line with zero r2 for constant values', () => {
    const fit = linearTrend([50, 50, 50]);
    expect(fit.slope).toBeCloseTo(0);
    expect(fit.r2).toBe(0);
  });
});

describe('growthVolatility', () => {
  it('is zero for perfectly steady growth', () => {
    expect(growthVolatility([100, 110, 121, 133.1])).toBeCloseTo(0);
  });

  it('rises with erratic growth', () => {
    expect(growthVolatility([100, 200, 110, 400])).toBeGreaterThan(0.3);
  });

  it('skips months growing from zero rather than returning Infinity', () => {
    const result = growthVolatility([0, 0, 100, 110, 121]);
    expect(Number.isFinite(result)).toBe(true);
  });

  it('needs at least two growth rates', () => {
    expect(growthVolatility([100, 110])).toBe(0);
  });
});

describe('blendedArpuCents', () => {
  it('prices an all-Pro book at the Pro rate', () => {
    expect(blendedArpuCents({ starter: 0, pro: 1, enterprise: 0 })).toBe(149700);
  });

  it('weights a mixed book', () => {
    // Half starter (R497), half enterprise (R3,497) → R1,997.
    expect(blendedArpuCents({ starter: 1, pro: 0, enterprise: 1 })).toBe(199700);
  });

  it('returns zero rather than NaN for an empty mix', () => {
    expect(blendedArpuCents({})).toBe(0);
    expect(blendedArpuCents(null)).toBe(0);
  });
});

describe('tierMixFromCounts', () => {
  it('converts live counts into proportions', () => {
    const mix = tierMixFromCounts({ starter: 2, pro: 2, enterprise: 0 });
    expect(mix.starter).toBeCloseTo(0.5);
    expect(mix.pro).toBeCloseTo(0.5);
    expect(mix.enterprise).toBe(0);
  });

  it('falls back to an even split before anyone has subscribed', () => {
    const mix = tierMixFromCounts({ starter: 0, pro: 0, enterprise: 0 });
    expect(mix.starter).toBeCloseTo(1 / 3);
    expect(mix.enterprise).toBeCloseTo(1 / 3);
  });
});

describe('forecastRevenue', () => {
  const series = [
    {
      month: '2026-06',
      subscriptionCents: 200000,
      adCents: 10000,
      revenueCents: 210000,
      expenseCents: 50000,
      netCents: 160000,
    },
    {
      month: '2026-07',
      subscriptionCents: 300000,
      adCents: 12000,
      revenueCents: 312000,
      expenseCents: 50000,
      netCents: 262000,
    },
    {
      month: '2026-08',
      subscriptionCents: 400000,
      adCents: 14000,
      revenueCents: 414000,
      expenseCents: 50000,
      netCents: 364000,
    },
  ];

  const base = {
    series,
    activeSubscriptions: 10,
    tierMix: { starter: 0, pro: 1, enterprise: 0 },
    consumerMrrCents: 0,
    recurringExpenseCents: 50000,
  };

  it('projects the requested horizon starting the month after the last actual', () => {
    const { rows } = forecastRevenue({
      ...base,
      assumptions: { horizonMonths: 6 },
    });
    expect(rows).toHaveLength(6);
    expect(rows[0].month).toBe('2026-09');
    expect(rows[5].month).toBe('2027-02');
    expect(rows.every((row) => row.projected)).toBe(true);
  });

  it('grows subscribers by signups net of churn', () => {
    const { rows } = forecastRevenue({
      ...base,
      assumptions: {
        horizonMonths: 1,
        newVenuesPerMonth: 5,
        monthlyChurnRate: 0.1,
      },
    });
    // 10 - 10% churn + 5 new = 14.
    expect(rows[0].subscribers).toBe(14);
    expect(rows[0].subscriptionCents).toBe(14 * 149700);
  });

  it('shrinks the book when churn outruns acquisition', () => {
    const { rows } = forecastRevenue({
      ...base,
      assumptions: {
        horizonMonths: 4,
        newVenuesPerMonth: 0,
        monthlyChurnRate: 0.2,
      },
    });
    expect(rows[3].subscribers).toBeLessThan(rows[0].subscribers);
    expect(rows[3].subscribers).toBeGreaterThanOrEqual(0);
  });

  it('compounds ads off the mean of the last three months, not the spike', () => {
    const { rows } = forecastRevenue({
      ...base,
      assumptions: { horizonMonths: 1, adGrowthRate: 0 },
    });
    // Mean of 10000, 12000, 14000 = 12000 — not the latest 14000.
    expect(rows[0].adCents).toBe(12000);
  });

  it('compounds consumer MRR at its own rate', () => {
    const { rows } = forecastRevenue({
      ...base,
      consumerMrrCents: 100000,
      assumptions: { horizonMonths: 2, consumerGrowthRate: 0.1 },
    });
    expect(rows[0].consumerCents).toBe(110000);
    expect(rows[1].consumerCents).toBe(121000);
  });

  it('finds the break-even month when starting at a loss', () => {
    const { breakEvenMonth } = forecastRevenue({
      ...base,
      activeSubscriptions: 0,
      recurringExpenseCents: 500000,
      assumptions: {
        horizonMonths: 24,
        newVenuesPerMonth: 1,
        monthlyChurnRate: 0,
        adGrowthRate: 0,
        expenseGrowthRate: 0,
      },
    });
    // R5,000/mo of costs at R1,497 per venue needs the 4th signup.
    expect(breakEvenMonth).toBe('2026-12');
  });

  it('reports no break-even when the model never gets there', () => {
    const { breakEvenMonth } = forecastRevenue({
      ...base,
      activeSubscriptions: 0,
      recurringExpenseCents: 10000000,
      assumptions: {
        horizonMonths: 6,
        newVenuesPerMonth: 0,
        monthlyChurnRate: 0,
      },
    });
    expect(breakEvenMonth).toBeNull();
  });

  it('accumulates cumulative net across the horizon', () => {
    const { rows } = forecastRevenue({
      ...base,
      assumptions: { horizonMonths: 3 },
    });
    expect(rows[2].cumulativeNetCents).toBe(
      rows[0].netCents + rows[1].netCents + rows[2].netCents
    );
  });

  it('brackets the base case with a band that widens over time', () => {
    const { rows } = forecastRevenue({
      ...base,
      assumptions: { horizonMonths: 6 },
    });
    rows.forEach((row) => {
      expect(row.lowCents).toBeLessThanOrEqual(row.revenueCents);
      expect(row.highCents).toBeGreaterThanOrEqual(row.revenueCents);
      expect(row.lowCents).toBeGreaterThanOrEqual(0);
    });
    const spread = (row) => row.highCents - row.lowCents;
    expect(spread(rows[5])).toBeGreaterThan(spread(rows[0]));
  });

  it('collapses the band to the base case when there is no history to judge spread', () => {
    const { rows, volatility } = forecastRevenue({
      series: [],
      activeSubscriptions: 5,
      tierMix: { pro: 1 },
      recurringExpenseCents: 0,
      assumptions: { horizonMonths: 3 },
    });
    expect(volatility).toBe(0);
    expect(rows[2].lowCents).toBe(rows[2].revenueCents);
    expect(rows[2].highCents).toBe(rows[2].revenueCents);
  });

  it('applies default assumptions when none are supplied', () => {
    const { rows } = forecastRevenue(base);
    expect(rows).toHaveLength(12);
  });

  it('exposes the blended ARPU and the trend fit it used', () => {
    const result = forecastRevenue(base);
    expect(result.arpuCents).toBe(149700);
    expect(result.trend.n).toBe(3);
    expect(result.trend.slope).toBeGreaterThan(0);
  });
});
