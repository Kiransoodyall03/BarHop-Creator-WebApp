import {
  createVoucherCode,
  generateCode,
  MAX_CODE_LENGTH,
  normalizeCode,
  setVoucherActive,
  voucherStatus,
} from '../../firebase/voucherService';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';

jest.mock('firebase/firestore', () => ({
  __esModule: true,
  collection: jest.fn(),
  deleteDoc: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  onSnapshot: jest.fn(),
  serverTimestamp: jest.fn(),
  setDoc: jest.fn(),
  updateDoc: jest.fn(),
  Timestamp: { fromDate: jest.fn() },
}));

// The real module initializes Firebase at import time.
jest.mock('../../firebase/config', () => ({ db: {} }));

const ts = (ms) => ({ toMillis: () => ms });

// jsdom ships no getRandomValues. Fill the buffer with real randomness so the
// alphabet assertions below still exercise the full character range.
beforeAll(() => {
  if (!globalThis.crypto?.getRandomValues) {
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: (buf) => {
          for (let i = 0; i < buf.length; i += 1) {
            buf[i] = Math.floor(Math.random() * 2 ** 32);
          }
          return buf;
        },
      },
    });
  }
});

describe('voucherService', () => {
  // react-scripts runs Jest with resetMocks, which strips implementations (not
  // just calls) between tests — so every one has to be re-armed here.
  beforeEach(() => {
    doc.mockImplementation((_db, _path, id) => ({ id }));
    getDoc.mockResolvedValue({ exists: () => false });
    setDoc.mockResolvedValue();
    updateDoc.mockResolvedValue();
    serverTimestamp.mockReturnValue('server-time');
    Timestamp.fromDate.mockImplementation((d) => ({
      toMillis: () => d.getTime(),
    }));
  });

  describe('normalizeCode', () => {
    // The callable normalizes redemption input the same way; if these two ever
    // disagree, codes created here become unredeemable.
    it('uppercases and strips spaces and dashes', () => {
      expect(normalizeCode('  launch-week 24 ')).toBe('LAUNCHWEEK24');
    });

    it('returns an empty string for blank or nullish input', () => {
      expect(normalizeCode('   ')).toBe('');
      expect(normalizeCode(null)).toBe('');
      expect(normalizeCode(undefined)).toBe('');
    });
  });

  describe('generateCode', () => {
    it('produces an already-normalized code and honours a prefix', () => {
      const code = generateCode('LAUNCH-');
      expect(code).toBe(normalizeCode(code));
      expect(code.startsWith('LAUNCH')).toBe(true);
      expect(code.length).toBeLessThanOrEqual(MAX_CODE_LENGTH);
    });

    it('avoids glyphs that are easy to mistype for one another', () => {
      const codes = Array.from({ length: 40 }, () => generateCode());
      expect(codes.join('')).not.toMatch(/[OIL01U5BSV]/);
    });
  });

  describe('createVoucherCode', () => {
    const valid = { code: 'launch-week', months: '3', maxRedemptions: '50' };

    it('writes a normalized doc id and a zeroed redemption ledger', async () => {
      const created = await createVoucherCode(valid);

      expect(created).toBe('LAUNCHWEEK');
      expect(doc).toHaveBeenCalledWith({}, 'voucherCodes', 'LAUNCHWEEK');

      const written = setDoc.mock.calls[0][1];
      expect(written).toMatchObject({
        months: 3,
        maxRedemptions: 50,
        redemptionCount: 0,
        active: true,
      });
      // Absent rather than null — the callable reads `voucher.expiresAt &&`,
      // so an explicit null would be fine, but a stray field would not.
      expect(written).not.toHaveProperty('expiresAt');
    });

    it('rejects a code that already exists instead of resetting its count', async () => {
      getDoc.mockResolvedValue({ exists: () => true });

      await expect(createVoucherCode(valid)).rejects.toThrow(
        'LAUNCHWEEK already exists.'
      );
      expect(setDoc).not.toHaveBeenCalled();
    });

    it.each([
      ['an empty code', { ...valid, code: '  ' }, 'Enter a code.'],
      ['zero months', { ...valid, months: '0' }, 'Months must be'],
      ['fractional months', { ...valid, months: '1.5' }, 'Months must be'],
      [
        'zero redemptions',
        { ...valid, maxRedemptions: '0' },
        'Max redemptions must be',
      ],
    ])('rejects %s', async (_label, params, message) => {
      await expect(createVoucherCode(params)).rejects.toThrow(message);
      expect(setDoc).not.toHaveBeenCalled();
    });

    it('rejects a code longer than the callable will accept', async () => {
      await expect(
        createVoucherCode({ ...valid, code: 'A'.repeat(MAX_CODE_LENGTH + 1) })
      ).rejects.toThrow('at most 32 characters');
      expect(setDoc).not.toHaveBeenCalled();
    });

    it('rejects a campaign cutoff in the past', async () => {
      await expect(
        createVoucherCode({ ...valid, expiresAt: new Date(Date.now() - 1000) })
      ).rejects.toThrow('must be in the future');
      expect(setDoc).not.toHaveBeenCalled();
    });

    it('stores a future cutoff as a Timestamp', async () => {
      const future = new Date(Date.now() + 86400000);
      await createVoucherCode({ ...valid, expiresAt: future });

      expect(setDoc.mock.calls[0][1].expiresAt.toMillis()).toBe(
        future.getTime()
      );
    });
  });

  describe('setVoucherActive', () => {
    it('writes only the active flag, never the ledger', async () => {
      await setVoucherActive('LAUNCHWEEK', false);

      expect(updateDoc).toHaveBeenCalledWith(
        { id: 'LAUNCHWEEK' },
        { active: false }
      );
    });
  });

  describe('voucherStatus', () => {
    it('reports Active while a code has uses left', () => {
      expect(
        voucherStatus({ active: true, redemptionCount: 2, maxRedemptions: 5 })
      ).toEqual({ label: 'Active', tone: 'success' });
    });

    it('reports Exhausted once the cap is reached', () => {
      expect(
        voucherStatus({ active: true, redemptionCount: 5, maxRedemptions: 5 })
      ).toEqual({ label: 'Exhausted', tone: 'warn' });
    });

    it('reports Expired past the campaign cutoff', () => {
      expect(
        voucherStatus({ active: true, expiresAt: ts(Date.now() - 1000) })
      ).toEqual({ label: 'Expired', tone: 'danger' });
    });

    // Un-pausing is the next action either way, so Paused wins over the
    // states an admin cannot act on directly.
    it('reports Paused ahead of Exhausted and Expired', () => {
      expect(
        voucherStatus({
          active: false,
          redemptionCount: 9,
          maxRedemptions: 5,
          expiresAt: ts(Date.now() - 1000),
        })
      ).toEqual({ label: 'Paused', tone: 'neutral' });
    });

    it('treats a bare code as a single-use active one', () => {
      expect(voucherStatus({})).toEqual({ label: 'Active', tone: 'success' });
      expect(voucherStatus({ redemptionCount: 1 })).toEqual({
        label: 'Exhausted',
        tone: 'warn',
      });
    });
  });
});
