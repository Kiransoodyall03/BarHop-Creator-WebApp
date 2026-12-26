import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PricingDashboard from '../../pages/PricingDashboard.js';
import { useError } from '../../context/ErrorContext.js';
import { initializeSubscription } from '../../firebase/subscriptionService.js';
import { TERMS_VERSION } from '../../data/platform.js';

let mockOutletContext = { activeVenue: { id: 'venue-1' } };
let mockSearchParams = new URLSearchParams();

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
    useOutletContext: () => mockOutletContext,
    useSearchParams: () => [mockSearchParams],
  }),
  { virtual: true }
);

jest.mock('../../context/ErrorContext');
// Factory mock so the real module (which initializes Firebase at import
// time) never loads inside Jest.
jest.mock('../../firebase/subscriptionService', () => ({
  initializeSubscription: jest.fn(),
}));

// The ECTA s43(2) review step sits between picking a plan and Paystack.
// Both boxes must be ticked before checkout can start.
const acceptConsent = () => {
  fireEvent.click(screen.getByTestId('consent-terms'));
  fireEvent.click(screen.getByTestId('consent-activation'));
};

const expectedConsent = {
  termsVersion: TERMS_VERSION,
  acceptedAt: expect.any(String),
  immediateActivation: true,
};

describe('PricingDashboard - 3-Tier Paystack Checkout', () => {
  const mockShowError = jest.fn();
  const originalLocation = window.location;

  beforeAll(() => {
    delete window.location;
    window.location = { href: '', origin: 'http://localhost' };
  });

  afterAll(() => {
    window.location = originalLocation;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    window.location.href = '';
    mockOutletContext = { activeVenue: { id: 'venue-1' } };
    mockSearchParams = new URLSearchParams();
    useError.mockReturnValue({ showError: mockShowError });
  });

  it('renders the plans on sale and defaults to annual billing', () => {
    render(<PricingDashboard />);

    expect(screen.getByTestId('plan-card-starter')).toBeInTheDocument();
    expect(screen.getByTestId('plan-card-pro')).toBeInTheDocument();
    expect(screen.queryByTestId('plan-card-enterprise')).toBeNull();

    expect(screen.getByTestId('billing-toggle-annual')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByTestId('billing-toggle-monthly')).toHaveAttribute(
      'aria-pressed',
      'false'
    );

    // Annual view shows monthly-equivalent heroes + annual totals
    expect(screen.getByText('R414')).toBeInTheDocument();
    expect(screen.getByText('R1,248')).toBeInTheDocument();
    expect(screen.getByText(/R4,970\/yr/)).toBeInTheDocument();
    expect(screen.getByText(/R14,970\/yr/)).toBeInTheDocument();
    expect(screen.getByText('2 Months Free')).toBeInTheDocument();
  });

  it('switches to monthly prices when the toggle is clicked', () => {
    render(<PricingDashboard />);

    fireEvent.click(screen.getByTestId('billing-toggle-monthly'));

    expect(screen.getByTestId('billing-toggle-monthly')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByText('R497')).toBeInTheDocument();
    expect(screen.getByText('R1,497')).toBeInTheDocument();
    expect(screen.getAllByText('Billed monthly')).toHaveLength(2);
  });

  it('highlights the Pro tier with the Most Popular badge', () => {
    render(<PricingDashboard />);

    const proCard = screen.getByTestId('plan-card-pro');
    expect(proCard).toHaveTextContent('Most Popular');
    expect(screen.getByTestId('plan-card-starter')).not.toHaveTextContent(
      'Most Popular'
    );
  });

  it('lists only features that exist', () => {
    render(<PricingDashboard />);

    [
      'Basic Venue Card (3 HD Images)',
      'Standard Swipe Injection',
      'Basic Marketing Analytics',
      'Premium Venue Card (7s Video)',
      'VIP Reservations & Guestlists',
      'Premium Card Borders',
    ].forEach((feature) => {
      expect(screen.getByText(feature)).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/staff|deposit|priority|heatmap|revpash/i)
    ).toBeNull();
  });

  it('opens the order review instead of redirecting straight to Paystack', () => {
    render(<PricingDashboard />);

    fireEvent.click(screen.getByTestId('plan-cta-pro'));

    expect(initializeSubscription).not.toHaveBeenCalled();
    expect(screen.getByTestId('checkout-review')).toBeInTheDocument();
    expect(screen.getByTestId('review-plan')).toHaveTextContent('Pro');
    expect(screen.getByTestId('review-interval')).toHaveTextContent('Annually');
    expect(screen.getByTestId('review-total')).toHaveTextContent('R14,970');
    // Matrix is replaced while reviewing, so the buyer cannot pick twice.
    expect(screen.queryByTestId('plan-card-pro')).not.toBeInTheDocument();
  });

  it('blocks checkout until both consent boxes are ticked', () => {
    render(<PricingDashboard />);
    fireEvent.click(screen.getByTestId('plan-cta-pro'));

    expect(screen.getByTestId('checkout-confirm')).toBeDisabled();

    // Terms alone is not enough — the immediate-activation consent is what
    // carries the ECTA s42(2)(d) cooling-off exclusion.
    fireEvent.click(screen.getByTestId('consent-terms'));
    expect(screen.getByTestId('checkout-confirm')).toBeDisabled();

    fireEvent.click(screen.getByTestId('consent-activation'));
    expect(screen.getByTestId('checkout-confirm')).not.toBeDisabled();

    // Un-ticking either one re-blocks it.
    fireEvent.click(screen.getByTestId('consent-terms'));
    expect(screen.getByTestId('checkout-confirm')).toBeDisabled();
    expect(initializeSubscription).not.toHaveBeenCalled();
  });

  it('returns to the matrix from the review step without charging', () => {
    render(<PricingDashboard />);

    fireEvent.click(screen.getByTestId('plan-cta-pro'));
    fireEvent.click(screen.getByTestId('checkout-review-back'));

    expect(screen.queryByTestId('checkout-review')).not.toBeInTheDocument();
    expect(screen.getByTestId('plan-card-pro')).toBeInTheDocument();
    expect(initializeSubscription).not.toHaveBeenCalled();
  });

  it('starts an annual Pro checkout with consent and redirects to Paystack', async () => {
    let resolveCheckout;
    initializeSubscription.mockReturnValue(
      new Promise((resolve) => {
        resolveCheckout = resolve;
      })
    );
    render(<PricingDashboard />);

    fireEvent.click(screen.getByTestId('plan-cta-pro'));
    acceptConsent();
    fireEvent.click(screen.getByTestId('checkout-confirm'));

    expect(initializeSubscription).toHaveBeenCalledWith({
      tier: 'pro',
      interval: 'annual',
      venueId: 'venue-1',
      consent: expectedConsent,
    });
    expect(screen.getByTestId('checkout-confirm')).toHaveTextContent(
      'Redirecting…'
    );
    expect(screen.getByTestId('checkout-confirm')).toBeDisabled();

    resolveCheckout({ success: true, url: 'https://paystack.test/checkout' });
    await waitFor(() =>
      expect(window.location.href).toBe('https://paystack.test/checkout')
    );
  });

  it('sends the monthly plan when the toggle is on monthly', async () => {
    initializeSubscription.mockResolvedValue({
      success: true,
      url: 'https://paystack.test/checkout',
    });
    render(<PricingDashboard />);

    fireEvent.click(screen.getByTestId('billing-toggle-monthly'));
    fireEvent.click(screen.getByTestId('plan-cta-starter'));

    expect(screen.getByTestId('review-total')).toHaveTextContent('R497');

    acceptConsent();
    fireEvent.click(screen.getByTestId('checkout-confirm'));

    await waitFor(() =>
      expect(initializeSubscription).toHaveBeenCalledWith({
        tier: 'starter',
        interval: 'monthly',
        venueId: 'venue-1',
        consent: expectedConsent,
      })
    );
  });

  it('disables checkout and shows a notice when the user has no venue', () => {
    mockOutletContext = { activeVenue: null };
    render(<PricingDashboard />);

    expect(screen.getByTestId('no-venue-notice')).toBeInTheDocument();
    expect(screen.getByTestId('plan-cta-starter')).toBeDisabled();
    expect(screen.getByTestId('plan-cta-pro')).toBeDisabled();
    expect(initializeSubscription).not.toHaveBeenCalled();
  });

  it('sells nothing for a suspended venue', () => {
    mockOutletContext = { activeVenue: { id: 'venue-1', suspended: true } };
    render(<PricingDashboard />);

    expect(screen.getByTestId('venue-suspended-notice')).toBeInTheDocument();
    expect(screen.getByTestId('plan-cta-pro')).toBeDisabled();
  });

  it('lets an owner buy a plan while their venue has Pro for free', () => {
    mockOutletContext = {
      activeVenue: {
        id: 'venue-1',
        subscriptionTier: 'pro',
        verified: true,
        compUntil: Date.now() + 86400000,
      },
      ownerTier: 'trial',
    };
    render(<PricingDashboard />);

    expect(screen.getByTestId('venue-free-notice')).toHaveTextContent(
      'Pro for free until'
    );
    expect(screen.getByTestId('plan-cta-pro')).not.toBeDisabled();
  });

  it('says before payment that an unapproved venue is not live yet', () => {
    render(<PricingDashboard />);
    expect(screen.getByTestId('venue-approval-notice')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('plan-cta-pro'));
    expect(screen.getByTestId('checkout-review')).toHaveTextContent(
      'goes live once BarHop has approved the venue'
    );
    expect(screen.queryByTestId('upgrade-notice')).toBeNull();
  });

  it('shows an error toast and re-enables confirm when checkout fails', async () => {
    initializeSubscription.mockRejectedValue(new Error('Paystack is down'));
    render(<PricingDashboard />);

    fireEvent.click(screen.getByTestId('plan-cta-pro'));
    acceptConsent();
    fireEvent.click(screen.getByTestId('checkout-confirm'));

    await waitFor(() =>
      expect(mockShowError).toHaveBeenCalledWith('Paystack is down')
    );
    // Stay on the review step with consent intact so the buyer can retry.
    expect(screen.getByTestId('checkout-review')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-confirm')).not.toBeDisabled();
    expect(screen.getByTestId('checkout-confirm')).toHaveTextContent(
      'Continue to payment'
    );
    expect(window.location.href).toBe('');
  });

  it('shows the success banner after returning from checkout', () => {
    mockSearchParams = new URLSearchParams('checkout=success');
    render(<PricingDashboard />);

    expect(screen.getByText(/Subscription activated/)).toBeInTheDocument();
  });

  describe('Active Subscription view', () => {
    it('still shows the pricing matrix for trial venues', () => {
      mockOutletContext = {
        activeVenue: { id: 'venue-1', subscriptionTier: 'trial' },
      };
      render(<PricingDashboard />);

      expect(
        screen.queryByTestId('active-subscription-view')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('plan-cta-pro')).toHaveTextContent(
        'Choose Pro'
      );
    });

    it('renders the active view instead of the matrix for a paid tier', () => {
      mockOutletContext = {
        activeVenue: { id: 'venue-1', subscriptionTier: 'pro' },
      };
      render(<PricingDashboard />);

      expect(
        screen.getByTestId('active-subscription-view')
      ).toBeInTheDocument();
      expect(screen.getByText('Pro Plan')).toBeInTheDocument();
      expect(screen.getByTestId('active-badge')).toHaveTextContent('Active');
      expect(
        screen.getByText('Premium Venue Card (7s Video)')
      ).toBeInTheDocument();
      expect(screen.getByTestId('upgrade-plan-button')).toHaveTextContent(
        'View All Plans'
      );
      expect(screen.getByTestId('manage-billing-button')).toHaveAttribute(
        'href',
        '/settings?tab=billing'
      );
      expect(screen.queryByTestId('plan-cta-pro')).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('billing-toggle-annual')
      ).not.toBeInTheDocument();
    });

    it('enters upgrade mode with tier-aware buttons and exits via back', () => {
      mockOutletContext = {
        activeVenue: { id: 'venue-1', subscriptionTier: 'starter' },
      };
      render(<PricingDashboard />);

      fireEvent.click(screen.getByTestId('upgrade-plan-button'));

      expect(screen.getByTestId('plan-cta-starter')).toBeDisabled();
      expect(screen.getByTestId('plan-cta-starter')).toHaveTextContent(
        'Current Plan'
      );
      expect(screen.getByTestId('plan-cta-pro')).not.toBeDisabled();
      expect(screen.getByTestId('plan-cta-pro')).toHaveTextContent(
        'Upgrade Now'
      );

      fireEvent.click(screen.getByTestId('back-to-dashboard-button'));
      expect(
        screen.getByTestId('active-subscription-view')
      ).toBeInTheDocument();
      expect(screen.queryByTestId('plan-cta-pro')).not.toBeInTheDocument();
    });

    it('starts checkout for a higher tier from upgrade mode', async () => {
      mockOutletContext = {
        activeVenue: { id: 'venue-1', subscriptionTier: 'starter' },
      };
      initializeSubscription.mockResolvedValue({
        success: true,
        url: 'https://paystack.test/upgrade',
      });
      render(<PricingDashboard />);

      fireEvent.click(screen.getByTestId('upgrade-plan-button'));
      fireEvent.click(screen.getByTestId('plan-cta-pro'));
      expect(screen.getByTestId('upgrade-notice')).toHaveTextContent(
        'your current plan stops'
      );
      acceptConsent();
      fireEvent.click(screen.getByTestId('checkout-confirm'));

      await waitFor(() =>
        expect(initializeSubscription).toHaveBeenCalledWith({
          tier: 'pro',
          interval: 'annual',
          venueId: 'venue-1',
          consent: expectedConsent,
        })
      );
      await waitFor(() =>
        expect(window.location.href).toBe('https://paystack.test/upgrade')
      );
    });

    it('labels the primary action View All Plans on the top tier', () => {
      mockOutletContext = {
        activeVenue: { id: 'venue-1', subscriptionTier: 'enterprise' },
      };
      render(<PricingDashboard />);

      expect(screen.getByTestId('upgrade-plan-button')).toHaveTextContent(
        'View All Plans'
      );

      fireEvent.click(screen.getByTestId('upgrade-plan-button'));
      expect(screen.getByTestId('plan-cta-enterprise')).toHaveTextContent(
        'Current Plan'
      );
      expect(screen.getByTestId('plan-cta-starter')).toHaveTextContent(
        'Downgrade'
      );
      expect(screen.getByTestId('plan-cta-pro')).toHaveTextContent('Downgrade');
      expect(screen.getByTestId('plan-cta-pro')).toBeDisabled();
    });
  });
});
