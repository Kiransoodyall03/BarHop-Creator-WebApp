import React from 'react';
import { render, screen } from '@testing-library/react';
import DashboardLayout from '../../components/DashboardLayout';
import { useAuth } from '../../context/AuthContext';
import { useVerification } from '../../context/VerificationContext';
import { getVenuesByOwner } from '../../firebase/venueService';

let mockPathname = '/venue/create';

jest.mock(
  'react-router-dom',
  () => ({
    useLocation: () => ({ pathname: mockPathname }),
    Outlet: function MockOutlet({ context }) {
      const venue = context.activeVenue;
      return (
        <div data-testid="outlet">
          {venue ? `${venue.id}:${venue.subscriptionTier}` : 'none'}
        </div>
      );
    },
  }),
  { virtual: true }
);
jest.mock('../../components/TopNav', () => () => null);
jest.mock('../../context/AuthContext');
jest.mock('../../context/VerificationContext', () => ({
  useVerification: jest.fn(),
}));
jest.mock('../../firebase/venueService', () => ({
  getVenuesByOwner: jest.fn(),
}));

describe('DashboardLayout', () => {
  const currentUser = { uid: 'u1' };

  beforeEach(() => {
    mockPathname = '/venue/create';
    useAuth.mockReturnValue({ currentUser });
  });

  it('picks up a venue created in the wizard on the next page', async () => {
    useVerification.mockReturnValue({ subscriptionTier: null });
    getVenuesByOwner.mockResolvedValueOnce([]);
    const { rerender } = render(<DashboardLayout />);
    expect(await screen.findByText('none')).toBeInTheDocument();

    getVenuesByOwner.mockResolvedValueOnce([
      { id: 'v1', subscriptionTier: 'trial' },
    ]);
    mockPathname = '/plans';
    rerender(<DashboardLayout />);
    expect(await screen.findByText('v1:trial')).toBeInTheDocument();
  });

  it("uses the owner's plan when a second venue still says trial", async () => {
    useVerification.mockReturnValue({ subscriptionTier: 'pro' });
    getVenuesByOwner.mockResolvedValueOnce([
      { id: 'v2', subscriptionTier: 'trial' },
      { id: 'v1', subscriptionTier: 'pro' },
    ]);
    render(<DashboardLayout />);
    expect(await screen.findByText('v2:pro')).toBeInTheDocument();
  });

  it('skips a suspended venue when the owner has another', async () => {
    useVerification.mockReturnValue({ subscriptionTier: null });
    getVenuesByOwner.mockResolvedValueOnce([
      { id: 'v2', subscriptionTier: 'trial', suspended: true },
      { id: 'v1', subscriptionTier: 'trial' },
    ]);
    render(<DashboardLayout />);
    expect(await screen.findByText('v1:trial')).toBeInTheDocument();
  });
});
