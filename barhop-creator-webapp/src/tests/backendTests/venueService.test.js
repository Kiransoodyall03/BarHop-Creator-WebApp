import {
  createVenue,
  getVenuesByOwner,
  getTonightReservations,
  updateVenue,
  uploadVenueImages,
  uploadVenueVideo,
} from '../../firebase/venueService';
import { deleteField, setDoc, getDocs, updateDoc } from 'firebase/firestore';
import { doc } from 'firebase/firestore';

// Bulletproof ES6 mock for Firestore
jest.mock('firebase/firestore', () => ({
  __esModule: true,
  getFirestore: jest.fn(),
  collection: jest.fn(),
  doc: jest.fn(() => ({ id: 'mock-venue-id' })),
  setDoc: jest.fn().mockResolvedValue(),
  getDocs: jest.fn(),
  updateDoc: jest.fn().mockResolvedValue(),
  query: jest.fn(),
  where: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn(),
  deleteField: jest.fn(),
  Timestamp: { now: jest.fn(() => ({ toDate: () => new Date() })) },
}));

// Mock Cloudinary Config
jest.mock('../../config/cloudinary.js', () => ({
  CLOUDINARY_CONFIG: { uploadPreset: 'test_preset', cloudName: 'test_cloud' },
}));

describe('venueService B2B Operations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    doc.mockReturnValue({ id: 'mock-venue-id' });
  });

  describe('createVenue', () => {
    it('should create a venue with default B2B trial subscription tier', async () => {
      const mockVenueData = { name: 'Test Club', category: 'club' };
      const ownerId = 'user123';

      await createVenue(mockVenueData, ownerId);

      expect(setDoc).toHaveBeenCalledTimes(1);
      const passedData = setDoc.mock.calls[0][1];

      expect(passedData.name).toBe('Test Club');
      expect(passedData.ownerId).toBe('user123');
      expect(passedData.subscriptionTier).toBe('trial'); // Enforcing B2B default
      expect(passedData.published).toBe(false);
      // Only an admin approves a venue.
      expect(passedData.verified).toBe(false);
    });

    // This payload is an explicit allowlist, not a spread — anything the
    // consumer app reads has to be named in it or it is silently dropped at
    // creation and never reaches Firestore.
    it('persists the consumer-app discovery fields', async () => {
      await createVenue(
        {
          name: 'Test Club',
          latitude: -26.1076,
          longitude: 28.0567,
          dressCode: 'smart-casual',
          coverCharge: 100,
          musicGenres: ['amapiano', 'house'],
          dietaryOptions: ['halal'],
          offers: [{ id: 'o1', title: '2-for-1', active: true }],
        },
        'user123'
      );

      const passedData = setDoc.mock.calls[0][1];
      expect(passedData.latitude).toBe(-26.1076);
      expect(passedData.longitude).toBe(28.0567);
      expect(passedData.dressCode).toBe('smart-casual');
      expect(passedData.coverCharge).toBe(100);
      expect(passedData.musicGenres).toEqual(['amapiano', 'house']);
      expect(passedData.dietaryOptions).toEqual(['halal']);
      expect(passedData.offers).toHaveLength(1);
    });

    // The app's coordinate resolver and cover filter both test
    // `typeof === 'number'`, so a null would read as absent anyway — but it
    // would also look like real data to anything inspecting the document.
    it('omits coordinates and cover charge rather than writing null', async () => {
      await createVenue({ name: 'Test Club' }, 'user123');

      const passedData = setDoc.mock.calls[0][1];
      expect(passedData).not.toHaveProperty('latitude');
      expect(passedData).not.toHaveProperty('longitude');
      expect(passedData).not.toHaveProperty('coverCharge');
      // …but the list fields still get their empty defaults.
      expect(passedData.musicGenres).toEqual([]);
      expect(passedData.offers).toEqual([]);
    });

    it('keeps a zero cover charge, which means free entry', async () => {
      await createVenue({ name: 'Test Club', coverCharge: 0 }, 'user123');

      expect(setDoc.mock.calls[0][1].coverCharge).toBe(0);
    });
  });

  describe('updateVenue', () => {
    it('deletes a cleared cover charge and keeps a zero', async () => {
      deleteField.mockReturnValue('DELETE_FIELD');
      await updateVenue('v1', { coverCharge: null });
      expect(updateDoc.mock.calls[0][1].coverCharge).toBe('DELETE_FIELD');

      await updateVenue('v1', { coverCharge: 0 });
      expect(updateDoc.mock.calls[1][1].coverCharge).toBe(0);
    });
  });

  describe('media uploads', () => {
    it('stores phone-sized links', async () => {
      const reply = (secure_url) => ({
        ok: true,
        json: async () => ({ secure_url }),
      });
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(reply('https://res.test/c/image/upload/v1/a.heic'))
        .mockResolvedValueOnce(reply('https://res.test/c/video/upload/v1/b.mov'));

      expect(await uploadVenueImages([new Blob(['x'])], 'v1')).toEqual([
        'https://res.test/c/image/upload/f_auto,q_auto,c_limit,w_1080/v1/a.heic',
      ]);
      expect(await uploadVenueVideo(new Blob(['x']), 'v1')).toBe(
        'https://res.test/c/video/upload/du_7,q_auto,c_limit,w_720/v1/b.mp4'
      );
    });
  });

  describe('getVenuesByOwner', () => {
    it('should fetch and map venues correctly', async () => {
      const mockSnapshot = {
        docs: [
          {
            id: 'v1',
            data: () => ({ name: 'Venue 1', subscriptionTier: 'pro' }),
          },
          {
            id: 'v2',
            data: () => ({ name: 'Venue 2', subscriptionTier: 'trial' }),
          },
        ],
      };
      getDocs.mockResolvedValueOnce(mockSnapshot);

      const venues = await getVenuesByOwner('user123');

      expect(venues).toHaveLength(2);
      expect(venues[0].id).toBe('v1');
      expect(venues[0].name).toBe('Venue 1');
    });
  });

  describe('getTonightReservations', () => {
    it('should map Firestore timestamps to JS Dates', async () => {
      const mockSnapshot = {
        docs: [
          {
            id: 'res1',
            data: () => ({
              guestName: 'John Doe',
              reservationDate: { toDate: () => new Date('2023-10-27') },
            }),
          },
        ],
      };
      getDocs.mockResolvedValueOnce(mockSnapshot);

      const reservations = await getTonightReservations('venue123');

      expect(reservations).toHaveLength(1);
      expect(reservations[0].reservationDate).toBeInstanceOf(Date);
      expect(reservations[0].guestName).toBe('John Doe');
    });
  });
});
