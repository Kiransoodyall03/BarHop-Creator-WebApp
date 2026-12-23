// Platform-level constants surfaced in the public legal pages, the
// marketing chrome and the billing UI.
//
// ============================================================================
// TODO — BEFORE PAYSTACK SUBMISSION, REPLACE THE PLACEHOLDERS LISTED BELOW.
// The company name, number and address match its CoR14.3 (23 December 2026).
//
// Paystack's onboarding audit matches these against your CIPC record under
// FICA. A mismatched registration number or address FAILS verification, and
// these values render publicly on /legal, /terms, /refunds and /privacy.
//
//   * SUPPORT_EMAIL          — a barhop.co.za address, not a personal Gmail
//   * phone                  — the real support line
//   * informationOfficer     — registered with the Information Regulator
// ============================================================================

export const SUPPORT_EMAIL = 'kiransoodyall03@gmail.com';

// Bumped whenever the Terms or Refund policy change materially. Stored
// alongside every checkout consent so we can prove which version a
// subscriber actually accepted.
export const TERMS_VERSION = '2026-12-23';

// Shown as "Last updated" across all four legal documents.
export const LEGAL_LAST_UPDATED = 'December 23, 2026';

export const PLATFORM_LEGAL = {
  // The company. BarHop is its product and keeps its own name.
  providerName: 'KISO (Pty) Ltd',
  legalStatus: 'Private Company (Pty) Ltd',
  cipcRegistrationNumber: '2026/019090/07',
  physicalAddress: '47 Galway Road, Parkview, Johannesburg, 2193',
  contactEmail: SUPPORT_EMAIL,
  // TODO: replace with BarHop's real support number before launch.
  phone: '+27 61 424 7839',
  // barhop.netlify.app belongs to an unrelated business. Swap in BarHop's own domain once bought.
  websiteUrl: 'https://barhopcreator.netlify.app',

  // BarHop is NOT a registered VAT vendor. SARS registration is compulsory
  // only above R1m taxable turnover in any 12 months. Until that changes,
  // VAT Act s65 requires us to be unambiguous that no VAT is charged, so
  // corporate clients don't claim an invalid input tax deduction.
  vatRegistered: false,
  vatNumber: null,

  informationOfficer: {
    // TODO: register this person with the Information Regulator (POPIA s55)
    // via https://inforegulator.org.za before launch.
    name: 'Kiran Soodyall',
    email: SUPPORT_EMAIL,
  },

  disputeResolution:
    'Billing and service disputes are handled by our support desk within ' +
    '5 business days, per our Terms of Service. Unresolved disputes may be ' +
    'referred to the National Consumer Commission (NCC).',

  // The PAIA manual is served as a section of the public /legal page rather
  // than a PDF download — same statutory content, nothing to keep in sync.
  paiaManualUrl: '/legal#paia',
};

// The canonical public legal routes. Single source of truth: the nav
// dropdown, the footer column and each document's cross-link rail all map
// over this, so they can never drift apart.
//
// Deliberately lives here rather than in components/ui/Legal.js —
// Marketing.js needs it, and Legal.js imports MarketingPage FROM
// Marketing.js, so the other placement would be an import cycle.
export const LEGAL_LINKS = [
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Terms & Conditions', to: '/terms' },
  { label: 'Refunds', to: '/refunds' },
  { label: 'Legal', to: '/legal' },
];
