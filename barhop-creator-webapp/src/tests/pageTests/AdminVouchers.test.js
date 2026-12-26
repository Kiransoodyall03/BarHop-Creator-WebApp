import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import AdminDashboard from '../../pages/AdminDashboard.js';
import { useError } from '../../context/ErrorContext.js';
import { onSnapshot } from 'firebase/firestore';
import {
  createVoucherCode,
  deleteVoucherCode,
  generateCode,
  setVoucherActive,
  subscribeToVoucherCodes,
} from '../../firebase/voucherService.js';

jest.mock(
  'react-router-dom',
  () => ({ useNavigate: () => jest.fn() }),
  { virtual: true }
);

jest.mock('../../context/ErrorContext');

jest.mock('firebase/firestore', () => ({
  __esModule: true,
  getFirestore: jest.fn(),
  collection: jest.fn(),
  doc: jest.fn(),
  limit: jest.fn(),
  onSnapshot: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
}));

jest.mock('../../firebase/adminService', () => ({ getAdminRevenue: jest.fn() }));
jest.mock('../../firebase/config', () => ({ db: {} }));
jest.mock('../../firebase/authService', () => ({ logout: jest.fn() }));

// Partial mock: the write paths are stubbed, but voucherStatus stays real so
// the status column is asserted against the shipping logic.
jest.mock('../../firebase/voucherService', () => ({
  ...jest.requireActual('../../firebase/voucherService'),
  subscribeToVoucherCodes: jest.fn(),
  createVoucherCode: jest.fn(),
  setVoucherActive: jest.fn(),
  deleteVoucherCode: jest.fn(),
  generateCode: jest.fn(),
}));

const FRESH = {
  code: 'LAUNCHWEEK',
  months: 3,
  maxRedemptions: 50,
  redemptionCount: 0,
  active: true,
  campaign: 'Instagram launch',
};

const USED = {
  code: 'SPENTCODE',
  months: 1,
  maxRedemptions: 5,
  redemptionCount: 5,
  active: true,
};

// months deliberately differs from USED so the redemption total (7) and the
// granted-months total (9) can't pass by coincidentally matching.
const PAUSED = {
  code: 'PAUSEDONE',
  months: 2,
  maxRedemptions: 10,
  redemptionCount: 2,
  active: false,
};

const openVouchersTab = () => {
  render(<AdminDashboard />);
  fireEvent.click(screen.getByRole('button', { name: 'Vouchers' }));
};

describe('Admin Console — Vouchers tab', () => {
  const mockShowError = jest.fn();
  let emitCodes;

  beforeEach(() => {
    useError.mockReturnValue({ showError: mockShowError });

    // Satisfies both the collection listeners (.docs) and the single-doc ones
    // (.exists()) that the page mounts for its other tabs.
    onSnapshot.mockImplementation((_ref, cb) => {
      cb({ docs: [], exists: () => false });
      return () => {};
    });

    subscribeToVoucherCodes.mockImplementation((onNext) => {
      emitCodes = onNext;
      onNext([FRESH, USED, PAUSED]);
      return () => {};
    });

    createVoucherCode.mockResolvedValue('NEWCODE');
    setVoucherActive.mockResolvedValue();
    deleteVoucherCode.mockResolvedValue();
    generateCode.mockReturnValue('GENERATED');
  });

  it('lists every code with its derived status', () => {
    openVouchersTab();

    expect(screen.getByTestId('voucher-table')).toBeInTheDocument();
    expect(screen.getByText('LAUNCHWEEK')).toBeInTheDocument();
    expect(screen.getByText('Instagram launch')).toBeInTheDocument();
    expect(screen.getByText('3 months')).toBeInTheDocument();

    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Exhausted')).toBeInTheDocument();
    expect(screen.getByText('Paused')).toBeInTheDocument();
  });

  it('sums redemptions and granted months across codes', () => {
    openVouchersTab();

    // 0 + 5 + 2 redemptions; months granted = 0*3 + 5*1 + 2*2.
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('1 redeemable now')).toBeInTheDocument();
  });

  it('shows an empty state rather than a bare table when there are no codes', () => {
    subscribeToVoucherCodes.mockImplementation((onNext) => {
      onNext([]);
      return () => {};
    });
    openVouchersTab();

    expect(screen.queryByTestId('voucher-table')).not.toBeInTheDocument();
    expect(screen.getByText(/No voucher codes yet/)).toBeInTheDocument();
  });

  it('creates a code and confirms it is live', async () => {
    openVouchersTab();

    fireEvent.change(screen.getByTestId('voucher-code'), {
      target: { value: 'promo-2027' },
    });
    fireEvent.change(screen.getByTestId('voucher-months'), {
      target: { value: '6' },
    });
    fireEvent.change(screen.getByTestId('voucher-max'), {
      target: { value: '250' },
    });
    fireEvent.change(screen.getByTestId('voucher-campaign'), {
      target: { value: 'Winter push' },
    });
    fireEvent.click(screen.getByTestId('create-voucher'));

    await waitFor(() => expect(createVoucherCode).toHaveBeenCalledTimes(1));
    expect(createVoucherCode).toHaveBeenCalledWith({
      code: 'promo-2027',
      months: '6',
      maxRedemptions: '250',
      campaign: 'Winter push',
      expiresAt: null,
    });

    // Form resets so the next code can't inherit the last one's settings.
    expect(await screen.findByTestId('voucher-created')).toHaveTextContent(
      'NEWCODE is live.'
    );
    expect(screen.getByTestId('voucher-code')).toHaveValue('');
    expect(screen.getByTestId('voucher-months')).toHaveValue(1);
  });

  it('treats a cutoff date as redeemable through the end of that day', async () => {
    openVouchersTab();

    fireEvent.change(screen.getByTestId('voucher-code'), {
      target: { value: 'DATED' },
    });
    fireEvent.change(screen.getByTestId('voucher-expires'), {
      target: { value: '2027-03-15' },
    });
    fireEvent.click(screen.getByTestId('create-voucher'));

    await waitFor(() => expect(createVoucherCode).toHaveBeenCalledTimes(1));
    const { expiresAt } = createVoucherCode.mock.calls[0][0];
    expect(expiresAt).toEqual(new Date(2027, 2, 15, 23, 59, 59, 999));
  });

  it('surfaces a create failure and keeps what was typed', async () => {
    createVoucherCode.mockRejectedValue(new Error('LAUNCHWEEK already exists.'));
    openVouchersTab();

    fireEvent.change(screen.getByTestId('voucher-code'), {
      target: { value: 'LAUNCHWEEK' },
    });
    fireEvent.click(screen.getByTestId('create-voucher'));

    await waitFor(() =>
      expect(mockShowError).toHaveBeenCalledWith('LAUNCHWEEK already exists.')
    );
    expect(screen.queryByTestId('voucher-created')).not.toBeInTheDocument();
    expect(screen.getByTestId('voucher-code')).toHaveValue('LAUNCHWEEK');
  });

  it('fills the code field from the generator', () => {
    openVouchersTab();

    fireEvent.click(screen.getByTestId('generate-code'));

    expect(screen.getByTestId('voucher-code')).toHaveValue('GENERATED');
  });

  it('pauses an active code and resumes a paused one', async () => {
    openVouchersTab();

    fireEvent.click(screen.getByTestId('toggle-LAUNCHWEEK'));
    await waitFor(() =>
      expect(setVoucherActive).toHaveBeenCalledWith('LAUNCHWEEK', false)
    );

    fireEvent.click(screen.getByTestId('toggle-PAUSEDONE'));
    await waitFor(() =>
      expect(setVoucherActive).toHaveBeenCalledWith('PAUSEDONE', true)
    );
  });

  it('offers delete only for codes nobody has redeemed', () => {
    openVouchersTab();

    expect(screen.getByTestId('delete-LAUNCHWEEK')).toBeInTheDocument();
    // Deleting these would erase the record of Pro already handed out.
    expect(screen.queryByTestId('delete-SPENTCODE')).not.toBeInTheDocument();
    expect(screen.queryByTestId('delete-PAUSEDONE')).not.toBeInTheDocument();
  });

  it('deletes only after the confirmation is accepted', async () => {
    const confirmSpy = jest
      .spyOn(window, 'confirm')
      .mockReturnValue(false);
    openVouchersTab();

    fireEvent.click(screen.getByTestId('delete-LAUNCHWEEK'));
    expect(deleteVoucherCode).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByTestId('delete-LAUNCHWEEK'));
    await waitFor(() =>
      expect(deleteVoucherCode).toHaveBeenCalledWith('LAUNCHWEEK')
    );

    confirmSpy.mockRestore();
  });

  it('re-renders as the redemption ledger ticks up', () => {
    openVouchersTab();
    const table = () => within(screen.getByTestId('voucher-table'));
    expect(table().getByText('0')).toBeInTheDocument();

    // The listener fires outside React's event loop, so act() is what flushes
    // the resulting render.
    act(() => emitCodes([{ ...FRESH, redemptionCount: 12 }]));

    expect(table().getByText('12')).toBeInTheDocument();
  });

  it('reports a listener failure through the error surface', () => {
    subscribeToVoucherCodes.mockImplementation((_onNext, onError) => {
      onError(new Error('permission-denied'));
      return () => {};
    });
    openVouchersTab();

    expect(mockShowError).toHaveBeenCalledWith(
      'Could not load voucher codes. Check admin access.'
    );
  });
});
