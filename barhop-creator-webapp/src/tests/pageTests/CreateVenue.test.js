import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import CreateVenue from '../../pages/CreateVenue';
import { useAuth } from '../../context/AuthContext';
import { useError } from '../../context/ErrorContext';
import {
  createVenue,
  uploadVenueImages,
  uploadVenueVideo,
  updateVenue,
} from '../../firebase/venueService';
import { searchFoursquarePlaces } from '../../firebase/foursquareService';

// --- Mocks ---
jest.mock('../../context/AuthContext');
jest.mock('../../context/ErrorContext');
jest.mock('../../firebase/venueService');
jest.mock('../../firebase/foursquareService');

// 100% Manual Mock for React Router. useParams returns {} so the wizard
// starts in create mode (no venue to load).
const mockNavigate = jest.fn();
// CreateVenue reads the active venue's tier for feature gating. Defaults to no
// venue → trial → every Pro feature renders locked; individual tests reassign
// this to exercise the unlocked path.
let mockOutletContext = { activeVenue: null };
jest.mock(
  'react-router-dom',
  () => ({
    BrowserRouter: function MockBrowserRouter({ children }) {
      return <div>{children}</div>;
    },
    useNavigate: () => mockNavigate,
    useParams: () => ({}),
    useOutletContext: () => mockOutletContext,
    Link: function MockLink({ children, to }) {
      return <a href={to}>{children}</a>;
    },
  }),
  { virtual: true }
);

// Mock the VenueCardPreview to avoid complex drag/drop DOM event issues in Jest
jest.mock(
  '../../components/VenueCardPreview',
  () =>
    function MockVenueCardPreview() {
      return <div data-testid="mock-venue-preview">Card Preview</div>;
    }
);

// venueService is auto-mocked, but Jest still evaluates the real module to
// derive the mock shape — and its top-level `getFirestore()` throws without
// an initialized app. Stub the SDK so that evaluation is inert.
jest.mock('firebase/firestore', () => ({
  getFirestore: jest.fn(),
  doc: jest.fn(),
  collection: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  deleteDoc: jest.fn(),
  addDoc: jest.fn(),
  Timestamp: { now: jest.fn() },
}));

describe('CreateVenue Component - B2B Wizard', () => {
  const mockShowError = jest.fn();
  const mockShowSuccess = jest.fn();

  beforeAll(() => {
    // Mock URL.createObjectURL which is used for image previews
    global.URL.createObjectURL = jest.fn(() => 'mock-url');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    useAuth.mockReturnValue({ currentUser: { uid: 'user123' } });
    useError.mockReturnValue({
      showError: mockShowError,
      showSuccess: mockShowSuccess,
    });
    // Every advance past Step 1 requires a confirmed Foursquare place, so
    // the search always returns one match to select. The proxy normalizes
    // Foursquare's two geometry paths server-side, so a result always
    // carries flat latitude/longitude when the place has them.
    searchFoursquarePlaces.mockResolvedValue([
      {
        placeId: 'fsq-1',
        name: 'Test Club',
        address: '123 Main St',
        latitude: -26.1076,
        longitude: 28.0567,
      },
    ]);
  });

  const renderComponent = () =>
    render(
      <BrowserRouter>
        <CreateVenue />
      </BrowserRouter>
    );

  // Confirms ownership on Foursquare — sets placeId (required to leave
  // Step 1) and prefills the venue name + address from the match.
  const confirmFoursquarePlace = async () => {
    fireEvent.change(screen.getByPlaceholderText(/Search by name/i), {
      target: { value: 'Test Club' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Search Foursquare/i }));
    const result = await screen.findByText('Test Club');
    fireEvent.click(result.closest('button'));
  };

  it('renders Step 1 (Identity) initially', () => {
    renderComponent();
    expect(screen.getByText(/Venue Identity & Contact/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Venue Name/i)).toBeInTheDocument();
    expect(screen.getByTestId('mock-venue-preview')).toBeInTheDocument();
  });

  it('allows navigation between steps using Next and Back buttons', async () => {
    renderComponent();
    await confirmFoursquarePlace();

    // Step 1 -> Step 2
    fireEvent.click(screen.getByText(/Next/i));
    expect(screen.getByText(/Venue Categories/i)).toBeInTheDocument();

    // Step 2 -> Step 3
    fireEvent.click(screen.getByText(/Next/i));
    expect(screen.getByText(/High-Resolution Media/i)).toBeInTheDocument();

    // Step 3 -> back to Step 2
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText(/Venue Categories/i)).toBeInTheDocument();
  });

  it('blocks leaving Step 1 until a Foursquare place is confirmed', () => {
    renderComponent();

    fireEvent.click(screen.getByText(/Next/i));

    expect(mockShowError).toHaveBeenCalledWith(
      'Find and select your venue on Foursquare to confirm ownership.'
    );
    // Still on Step 1.
    expect(screen.getByText(/Venue Identity & Contact/i)).toBeInTheDocument();
  });

  it('triggers validation error if required fields are missing on submit', async () => {
    renderComponent();
    await confirmFoursquarePlace();

    // Advance to Step 4 without a category, phone, or image.
    fireEvent.click(screen.getByText(/Next/i)); // -> Step 2
    fireEvent.click(screen.getByText(/Next/i)); // -> Step 3
    fireEvent.click(screen.getByText(/Next/i)); // -> Step 4

    fireEvent.click(screen.getByText(/Launch Venue/i));

    expect(mockShowError).toHaveBeenCalledWith(
      'Please fill in Title, Address, Phone, and at least one Category.'
    );
    expect(createVenue).not.toHaveBeenCalled();
  });

  it('allows multiple categories, caps at 3, and sends the first as primary', async () => {
    createVenue.mockResolvedValueOnce('new-venue-id');
    uploadVenueImages.mockResolvedValueOnce(['https://mock-image.com/1.jpg']);

    renderComponent();
    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));

    // Select three categories; the rest become disabled at the cap.
    fireEvent.click(screen.getByTestId('category-club'));
    fireEvent.click(screen.getByTestId('category-bar'));
    fireEvent.click(screen.getByTestId('category-rooftop'));
    expect(screen.getByTestId('category-lounge')).toBeDisabled();

    // Deselecting re-enables the rest.
    fireEvent.click(screen.getByTestId('category-rooftop'));
    expect(screen.getByTestId('category-lounge')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('category-lounge'));

    fireEvent.click(screen.getByText(/Next/i));
    const file = new File(['dummy'], 'test.png', { type: 'image/png' });
    fireEvent.change(document.getElementById('image-upload-0'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText(/Launch Venue/i));

    await waitFor(() => {
      expect(createVenue).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'club',
          categories: ['club', 'bar', 'lounge'],
        }),
        'user123'
      );
    });
  });

  it('triggers validation error if no images are uploaded', async () => {
    renderComponent();
    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));

    // Fill Step 2
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));

    // Skip Step 3 (Images)
    fireEvent.click(screen.getByText(/Next/i));

    // Submit at Step 4
    fireEvent.click(screen.getByText(/Launch Venue/i));

    expect(mockShowError).toHaveBeenCalledWith(
      'Please upload at least one image.'
    );
    expect(createVenue).not.toHaveBeenCalled();
  });

  // Without these the consumer app falls back to a deterministic dummy pin
  // ~3 km around the JHB CBD, and its distance filter then filters on that
  // fiction — for exactly the venues whose owners pay.
  it('persists the coordinates that came with the Foursquare match', async () => {
    createVenue.mockResolvedValueOnce('new-venue-id');
    uploadVenueImages.mockResolvedValueOnce(['https://img/1.jpg']);

    renderComponent();

    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));
    const file = new File(['x'], 'test.png', { type: 'image/png' });
    fireEvent.change(document.getElementById('image-upload-0'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText(/Launch Venue/i));

    await waitFor(() => {
      expect(createVenue).toHaveBeenCalledWith(
        expect.objectContaining({ latitude: -26.1076, longitude: 28.0567 }),
        'user123'
      );
    });
  });

  it('omits coordinates when the match carries none', async () => {
    searchFoursquarePlaces.mockResolvedValue([
      { placeId: 'fsq-1', name: 'Test Club', address: '123 Main St' },
    ]);
    createVenue.mockResolvedValueOnce('new-venue-id');
    uploadVenueImages.mockResolvedValueOnce(['https://img/1.jpg']);

    renderComponent();

    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));
    const file = new File(['x'], 'test.png', { type: 'image/png' });
    fireEvent.change(document.getElementById('image-upload-0'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText(/Launch Venue/i));

    await waitFor(() => expect(createVenue).toHaveBeenCalled());
    const payload = createVenue.mock.calls[0][0];
    expect(payload).not.toHaveProperty('latitude');
    expect(payload).not.toHaveProperty('longitude');
  });

  it('offers the four newly reconciled categories', async () => {
    renderComponent();
    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));

    // These four exist in the consumer app's vocabulary but had no way to be
    // set here, so selecting them in the app excluded every owner venue.
    expect(screen.getByTestId('category-pub')).toBeInTheDocument();
    expect(screen.getByTestId('category-cocktail-bar')).toBeInTheDocument();
    expect(screen.getByTestId('category-wine-bar')).toBeInTheDocument();
    expect(screen.getByTestId('category-live-music')).toBeInTheDocument();
  });

  it('captures the discovery filter fields on step 4', async () => {
    createVenue.mockResolvedValueOnce('new-venue-id');
    uploadVenueImages.mockResolvedValueOnce(['https://img/1.jpg']);

    renderComponent();

    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));
    const file = new File(['x'], 'test.png', { type: 'image/png' });
    fireEvent.change(document.getElementById('image-upload-0'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByText(/Next/i));

    fireEvent.change(screen.getByTestId('venue-dress-code'), {
      target: { value: 'smart-casual' },
    });
    fireEvent.change(screen.getByTestId('venue-cover-charge'), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByTestId('genre-amapiano'));
    fireEvent.click(screen.getByTestId('dietary-halal'));

    fireEvent.click(screen.getByText(/Launch Venue/i));

    await waitFor(() => {
      expect(createVenue).toHaveBeenCalledWith(
        expect.objectContaining({
          dressCode: 'smart-casual',
          // 0 must survive as a number — it means free entry, not "unset".
          coverCharge: 0,
          musicGenres: ['amapiano'],
          dietaryOptions: ['halal'],
        }),
        'user123'
      );
    });
  });

  // activeVenue is null in these tests → trial tier → Pro features locked.
  it('locks the offers editor below Pro', async () => {
    renderComponent();
    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));
    const file = new File(['x'], 'test.png', { type: 'image/png' });
    fireEvent.change(document.getElementById('image-upload-0'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByText(/Next/i));

    // Step 4 now carries two compact locks — offers and premium styling — so
    // identify this one by its own upsell line.
    expect(screen.getByText(/Unlock Venue Offers/)).toBeInTheDocument();

    // The compact lock leaves the editor visible but swallows clicks, so an
    // added offer must never reach form state.
    fireEvent.change(screen.getByTestId('offer-title-input'), {
      target: { value: 'Free shots' },
    });
    fireEvent.click(screen.getByTestId('offer-add'));
    expect(screen.queryByTestId('offers-list')).not.toBeInTheDocument();
  });

  // The Pro plan sells "Premium Venue Card (7s Video)", so the uploader is
  // gated to match rather than left open.
  it('locks the video uploader below Pro', async () => {
    renderComponent();
    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));

    expect(screen.getByText(/Unlock Venue Video/)).toBeInTheDocument();

    // The compact lock swallows clicks, so a picked clip never reaches state.
    const clip = new File(['v'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(screen.getByTestId('venue-video-input'), {
      target: { files: [clip] },
    });
    expect(screen.queryByTestId('venue-video-preview')).not.toBeInTheDocument();
  });

  it('uploads a picked clip and stores its url on the venue', async () => {
    // Pro venue in the outlet context unlocks the uploader.
    mockOutletContext = { activeVenue: { subscriptionTier: 'pro' } };
    createVenue.mockResolvedValueOnce('new-venue-id');
    uploadVenueImages.mockResolvedValueOnce(['https://img/1.jpg']);
    uploadVenueVideo.mockResolvedValueOnce('https://cdn/clip.mp4');

    renderComponent();

    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));

    const img = new File(['i'], 'a.png', { type: 'image/png' });
    fireEvent.change(document.getElementById('image-upload-0'), {
      target: { files: [img] },
    });
    const clip = new File(['v'], 'clip.mp4', { type: 'video/mp4' });
    fireEvent.change(screen.getByTestId('venue-video-input'), {
      target: { files: [clip] },
    });
    expect(screen.getByTestId('venue-video-preview')).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Next/i));
    fireEvent.click(screen.getByText(/Launch Venue/i));

    await waitFor(() => expect(uploadVenueVideo).toHaveBeenCalled());
    expect(updateVenue).toHaveBeenCalledWith(
      'new-venue-id',
      expect.objectContaining({ video: 'https://cdn/clip.mp4' })
    );

    mockOutletContext = { activeVenue: null };
  });

  it('successfully creates a venue and navigates to dashboard', async () => {
    createVenue.mockResolvedValueOnce('new-venue-id');
    uploadVenueImages.mockResolvedValueOnce([
      'https://mock-image-url.com/1.jpg',
    ]);

    renderComponent();

    // --- STEP 1 --- (name + address come from the Foursquare match)
    await confirmFoursquarePlace();
    fireEvent.change(screen.getByPlaceholderText(/Public Phone Number/i), {
      target: { value: '555-0000' },
    });
    fireEvent.click(screen.getByText(/Next/i));

    // --- STEP 2 ---
    fireEvent.click(screen.getByText('Club'));
    fireEvent.click(screen.getByText(/Next/i));

    // --- STEP 3 ---
    const file = new File(['dummy content'], 'test.png', { type: 'image/png' });
    const fileInput = document.getElementById('image-upload-0');
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByText(/Next/i));

    // --- STEP 4 ---
    fireEvent.change(screen.getByPlaceholderText(/Instagram URL/i), {
      target: { value: 'https://ig.com/test' },
    });

    fireEvent.click(screen.getByText(/Launch Venue/i));

    await waitFor(() => {
      // 1. Venue document created with the right core payload.
      expect(createVenue).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Test Club',
          address: '123 Main St',
          phone: '555-0000',
          category: 'club',
          categories: ['club'],
          socialLinks: expect.objectContaining({
            instagram: 'https://ig.com/test',
          }),
        }),
        'user123'
      );
    });

    // 2. Images were uploaded.
    expect(uploadVenueImages).toHaveBeenCalled();

    // 3. Success toast and routing.
    expect(mockShowSuccess).toHaveBeenCalledWith('Venue created successfully!');
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });
});
