import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PrivacyPolicy from '../../pages/PrivacyPolicy.js';
import Terms from '../../pages/Terms.js';
import Refunds from '../../pages/Refunds.js';
import Legal from '../../pages/Legal.js';
import Pricing from '../../pages/Pricing.js';
import { LEGAL_LINKS, PLATFORM_LEGAL } from '../../data/platform.js';

// These five pages are the ONLY thing a signed-out visitor — or a Paystack
// compliance reviewer — can see before transacting. Everything asserted
// here is a statutory disclosure requirement, not a cosmetic preference.

jest.mock(
  'react-router-dom',
  () => ({
    Link: function MockLink({ children, to, ...rest }) {
      return (
        <a href={to} {...rest}>
          {children}
        </a>
      );
    },
  }),
  { virtual: true }
);

const PAGES = [
  { name: 'Privacy Policy', route: '/privacy', Component: PrivacyPolicy },
  { name: 'Terms & Conditions', route: '/terms', Component: Terms },
  { name: 'Refund & Cancellation Policy', route: '/refunds', Component: Refunds },
  { name: 'Legal Information', route: '/legal', Component: Legal },
];

describe('Public legal documents', () => {
  it.each(PAGES)('$route renders its heading and contents list', ({
    name,
    Component,
  }) => {
    render(<Component />);

    expect(
      screen.getByRole('heading', { level: 1, name })
    ).toBeInTheDocument();
    expect(screen.getByTestId('legal-page')).toBeInTheDocument();
    expect(screen.getByTestId('legal-toc')).toBeInTheDocument();
    expect(screen.getByText(/Last updated:/)).toBeInTheDocument();
  });

  it.each(PAGES)(
    '$route cross-links to the other three documents and home',
    ({ route, Component }) => {
      render(<Component />);

      // Rendered at the top and bottom of every document.
      const rails = screen.getAllByTestId('legal-crosslinks');
      expect(rails).toHaveLength(2);

      LEGAL_LINKS.filter((link) => link.to !== route).forEach((link) => {
        const anchors = within(rails[0]).getAllByRole('link', {
          name: link.label,
        });
        expect(anchors[0]).toHaveAttribute('href', link.to);
      });

      // A document must never link to itself in the rail.
      expect(
        within(rails[0]).queryByTestId(`legal-crosslink-${route.slice(1)}`)
      ).not.toBeInTheDocument();

      expect(
        within(rails[0]).getByTestId('legal-crosslink-home')
      ).toHaveAttribute('href', '/');
    }
  );

  it.each(PAGES)('$route renders the footer legal column', ({ Component }) => {
    render(<Component />);

    const footerLinks = screen.getByTestId('footer-legal-links');
    LEGAL_LINKS.forEach((link) => {
      expect(
        within(footerLinks).getByRole('link', { name: link.label })
      ).toHaveAttribute('href', link.to);
    });
  });
});

describe('ECTA section 43 disclosures on /legal', () => {
  it('publishes the identity, contact and service-provider details', () => {
    render(<Legal />);

    // Several of these appear more than once (provider block, PAIA contact,
    // footer), so assert presence rather than uniqueness.
    expect(
      screen.getAllByText(PLATFORM_LEGAL.providerName).length
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(PLATFORM_LEGAL.cipcRegistrationNumber)
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(new RegExp(PLATFORM_LEGAL.physicalAddress)).length
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: PLATFORM_LEGAL.contactEmail }).length
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: PLATFORM_LEGAL.phone }).length
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Not a registered VAT vendor/)).toBeInTheDocument();
  });

  it('states the delivery timeline and the 30-day failure remedy', () => {
    render(<Legal />);

    expect(
      screen.getByRole('heading', { name: '4. Delivery and Fulfilment' })
    ).toBeInTheDocument();
    expect(screen.getByText(/within 24 hours/)).toBeInTheDocument();
    // ECTA s46 — quoted in both the delivery section and the refund summary.
    expect(screen.getAllByText(/within 30 days/).length).toBeGreaterThan(0);
  });

  it('carries the PAIA manual that paiaManualUrl points at', () => {
    render(<Legal />);

    // Settings links to PLATFORM_LEGAL.paiaManualUrl — the anchor it names
    // has to exist on this page, or that link 404s the way the old PDF did.
    expect(PLATFORM_LEGAL.paiaManualUrl).toBe('/legal#paia');
    expect(document.querySelector('#paia')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '9. PAIA Manual' })
    ).toBeInTheDocument();
    expect(screen.getByText(/Categories of records we hold/)).toBeInTheDocument();
  });
});

describe('Refund policy', () => {
  it('explains the ECTA cooling-off right and its activation exclusion', () => {
    render(<Refunds />);

    expect(screen.getAllByText(/section 44/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/42\(2\)\(d\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/no longer applies to your subscription/i)
    ).toBeInTheDocument();
    // The exclusion only stands up because consent is captured at checkout,
    // so the policy has to describe that box rather than assert the result.
    expect(screen.getByText(/by ticking a box/i)).toBeInTheDocument();
  });

  it('distinguishes natural persons from juristic persons on fixed terms', () => {
    render(<Refunds />);

    // CPA s14(1) excludes juristic-to-juristic transactions regardless of
    // turnover — getting this backwards would over-promise an exit right.
    expect(
      screen.getByText(/20 business days’ written notice/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Section 14 does not apply to juristic persons/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/regardless of annual turnover or asset value/i)
    ).toBeInTheDocument();
  });
});

describe('Public pricing page', () => {
  it('shows all three tiers with ZAR prices as text', () => {
    render(<Pricing />);

    expect(screen.getByTestId('public-plan-starter')).toBeInTheDocument();
    expect(screen.getByTestId('public-plan-pro')).toBeInTheDocument();
    expect(screen.getByTestId('public-plan-enterprise')).toBeInTheDocument();

    // Annual is the default view.
    expect(screen.getByTestId('public-billing-annual')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByTestId('public-price-starter')).toHaveTextContent('R414');
    expect(screen.getByTestId('public-price-pro')).toHaveTextContent('R1,248');
    expect(screen.getByTestId('public-price-enterprise')).toHaveTextContent(
      'R2,914'
    );
    expect(screen.getByText(/R4,970\/yr/)).toBeInTheDocument();
  });

  it('switches to monthly prices', () => {
    render(<Pricing />);

    fireEvent.click(screen.getByTestId('public-billing-monthly'));

    expect(screen.getByTestId('public-price-starter')).toHaveTextContent('R497');
    expect(screen.getByTestId('public-price-pro')).toHaveTextContent('R1,497');
    expect(screen.getByTestId('public-price-enterprise')).toHaveTextContent(
      'R3,497'
    );
  });

  it('states that BarHop is not a VAT vendor', () => {
    render(<Pricing />);

    const notice = screen.getByTestId('vat-notice');
    expect(notice).toHaveTextContent('is not a registered VAT vendor');
    expect(notice).toHaveTextContent('no input tax may be claimed');
  });

  it('points every tier CTA at registration', () => {
    render(<Pricing />);

    ['starter', 'pro', 'enterprise'].forEach((tier) => {
      expect(screen.getByTestId(`public-plan-cta-${tier}`)).toHaveAttribute(
        'href',
        '/register'
      );
    });
  });
});

describe('Legal dropdown in the marketing nav', () => {
  it('opens on click, lists every legal page, and closes on Escape', () => {
    render(<Pricing />);

    const toggle = screen.getByTestId('nav-dropdown-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('nav-dropdown-panel')).not.toBeInTheDocument();

    fireEvent.click(toggle);

    const panel = screen.getByTestId('nav-dropdown-panel');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    LEGAL_LINKS.forEach((link) => {
      expect(
        within(panel).getByRole('link', { name: link.label })
      ).toHaveAttribute('href', link.to);
    });

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('nav-dropdown-panel')).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes when a link inside it is chosen', () => {
    render(<Pricing />);

    fireEvent.click(screen.getByTestId('nav-dropdown-toggle'));
    const panel = screen.getByTestId('nav-dropdown-panel');
    fireEvent.click(within(panel).getByRole('link', { name: 'Refunds' }));

    expect(screen.queryByTestId('nav-dropdown-panel')).not.toBeInTheDocument();
  });
});
