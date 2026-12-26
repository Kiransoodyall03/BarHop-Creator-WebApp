import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import Preview from '../../pages/Preview.js';
import { useAuth } from '../../context/AuthContext.js';
import { useError } from '../../context/ErrorContext.js';
import { getVenuesByOwner, updateVenue } from '../../firebase/venueService.js';

jest.mock('../../context/AuthContext');
jest.mock('../../context/ErrorContext');
// Factory mock so the real module (which initializes Firebase at import
// time) never loads inside Jest.
jest.mock('../../firebase/venueService', () => ({
  getVenuesByOwner: jest.fn(),
  updateVenue: jest.fn(),
}));
// Avoid the preview card's drag/drop DOM event handling in Jest.
jest.mock(
  '../../components/VenueCardPreview',
  () =>
    function MockVenueCardPreview() {
      return <div data-testid="mock-venue-preview">Card Preview</div>;
    }
);

const buildVenue = (overrides = {}) => ({
  id: 'venue-1',
  name: 'Neon Nights',
  address: '12 Long Street',
  category: 'club',
  description: 'A club',
  images: ['https://img/1.jpg'],
  published: false,
  verified: true,
  subscriptionTier: 'trial',
  ...overrides,
});

describe('Preview Page - tier-gated publish toggle', () => {
  const mockShowError = jest.fn();
  const mockShowSuccess = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    useAuth.mockReturnValue({ currentUser: { uid: 'user123' } });
    useError.mockReturnValue({
      showError: mockShowError,
      showSuccess: mockShowSuccess,
    });
    updateVenue.mockResolvedValue();
  });

  const renderWithVenue = async (venue) => {
    // New objects on each read, as Firestore gives.
    getVenuesByOwner.mockImplementation(async () => [{ ...venue }]);
    render(<Preview />);
    // Always present once a venue is selected, regardless of publish gate.
    await screen.findByText('Optimize Card');
  };

  it('gives a trial venue no publish control — only a route to plans', async () => {
    await renderWithVenue(buildVenue());

    // No working publish button exists for a non-subscriber.
    expect(
      screen.queryByTestId('publish-toggle-button')
    ).not.toBeInTheDocument();

    const upgrade = screen.getByTestId('publish-upgrade-link');
    expect(upgrade).toHaveTextContent('Subscribe to Publish');
    expect(upgrade).toHaveAttribute('href', '/plans');
    expect(updateVenue).not.toHaveBeenCalled();
  });

  it('still allows a trial venue to unpublish', async () => {
    await renderWithVenue(buildVenue({ published: true }));

    const button = screen.getByTestId('publish-toggle-button');
    expect(button).toHaveTextContent('Unpublish Card');
    fireEvent.click(button);

    await waitFor(() =>
      expect(updateVenue).toHaveBeenCalledWith('venue-1', { published: false })
    );
    expect(mockShowError).not.toHaveBeenCalled();
  });

  it('lets a starter venue publish', async () => {
    await renderWithVenue(buildVenue({ subscriptionTier: 'starter' }));

    const button = screen.getByTestId('publish-toggle-button');
    expect(button).toHaveAttribute('aria-disabled', 'false');
    expect(button).toHaveTextContent('Publish to App');
    fireEvent.click(button);

    await waitFor(() =>
      expect(updateVenue).toHaveBeenCalledWith('venue-1', { published: true })
    );
  });

  it('loads the venues once, not in a loop', async () => {
    await renderWithVenue(buildVenue());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(getVenuesByOwner).toHaveBeenCalledTimes(1);
  });

  it('holds a paid venue until BarHop approves it', async () => {
    await renderWithVenue(
      buildVenue({ subscriptionTier: 'pro', verified: false })
    );
    expect(screen.getByTestId('venue-approval-notice')).toHaveTextContent(
      'Waiting for BarHop to approve this venue.'
    );
    expect(
      screen.queryByTestId('publish-toggle-button')
    ).not.toBeInTheDocument();
  });

  it('shows a suspended venue a support contact and no publish control', async () => {
    await renderWithVenue(
      buildVenue({ subscriptionTier: 'pro', suspended: true })
    );
    expect(screen.getByText('email support')).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:')
    );
    expect(
      screen.queryByTestId('publish-toggle-button')
    ).not.toBeInTheDocument();
  });

  it('names what is missing instead of publishing an unfinished card', async () => {
    await renderWithVenue(
      buildVenue({ subscriptionTier: 'starter', images: [] })
    );
    fireEvent.click(screen.getByTestId('publish-toggle-button'));
    expect(mockShowError).toHaveBeenCalledWith(
      'Add at least one image before you publish.'
    );
    expect(updateVenue).not.toHaveBeenCalled();
  });

  it('lets an enterprise venue publish', async () => {
    await renderWithVenue(buildVenue({ subscriptionTier: 'enterprise' }));

    fireEvent.click(screen.getByTestId('publish-toggle-button'));

    await waitFor(() =>
      expect(updateVenue).toHaveBeenCalledWith('venue-1', { published: true })
    );
  });
});
