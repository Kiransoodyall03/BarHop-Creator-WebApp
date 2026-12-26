// The 3-tier subscription matrix. The Paystack plan CODES live server-side
// in functions/index.js (TIER_PLANS); tier gating lives in
// hooks/useSubscription.js.
//
// `price*` are display strings. `priceMonthlyCents` / `priceAnnualTotalCents`
// are the same figures as integers, mirroring TIER_PLANS.amountCents — the
// revenue forecast needs to do arithmetic on them, and parsing "R1,497"
// back into a number is a bug waiting to happen. Keep all three in sync.
//
// `hidden` plans are no longer sold but stay here so existing owners' billing
// and the revenue forecast still find them.
export const PLANS = [
  {
    key: 'starter',
    name: 'Starter',
    tagline: 'Get your venue on the map.',
    priceMonthly: 'R497',
    priceMonthlyCents: 49700,
    priceAnnualPerMonth: 'R414',
    priceAnnualTotal: 'R4,970',
    priceAnnualTotalCents: 497000,
    features: [
      'Basic Venue Card (3 HD Images)',
      'Standard Swipe Injection',
      'Basic Marketing Analytics',
    ],
  },
  {
    key: 'pro',
    name: 'Pro',
    tagline: 'Turn foot traffic into regulars.',
    highlight: true,
    priceMonthly: 'R1,497',
    priceMonthlyCents: 149700,
    priceAnnualPerMonth: 'R1,248',
    priceAnnualTotal: 'R14,970',
    priceAnnualTotalCents: 1497000,
    features: [
      'Premium Venue Card (7s Video)',
      'VIP Reservations & Guestlists',
      'Premium Card Borders',
    ],
  },
  {
    key: 'enterprise',
    name: 'Enterprise',
    tagline: 'Everything in Pro, with exclusive borders.',
    hidden: true,
    priceMonthly: 'R3,497',
    priceMonthlyCents: 349700,
    priceAnnualPerMonth: 'R2,914',
    priceAnnualTotal: 'R34,970',
    priceAnnualTotalCents: 3497000,
    features: [
      'Everything in Pro',
      'Exclusive Card Borders',
    ],
  },
];

// The plans on sale today.
export const VISIBLE_PLANS = PLANS.filter((plan) => !plan.hidden);
