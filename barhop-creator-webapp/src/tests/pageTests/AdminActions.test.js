import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminDashboard from '../../pages/AdminDashboard.js';
import { useError } from '../../context/ErrorContext.js';
import { getDoc, getDocs, onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }), {
  virtual: true,
});
jest.mock('../../context/ErrorContext');
jest.mock('../../firebase/config', () => ({ db: {} }));
jest.mock('../../firebase/authService', () => ({ logout: jest.fn() }));
jest.mock('firebase/functions', () => ({
  getFunctions: jest.fn(),
  httpsCallable: jest.fn(),
}));
// Refs are plain objects here, so a test can see what each read asked for.
jest.mock('firebase/firestore', () => ({
  __esModule: true,
  getFirestore: () => ({}),
  collection: (_db, path) => ({ path, clauses: [] }),
  doc: (_db, ...parts) => ({ path: parts.join('/') }),
  query: (ref, ...clauses) => ({ ...ref, clauses }),
  where: (...args) => ['where', ...args],
  orderBy: (...args) => ['orderBy', ...args],
  limit: (n) => ['limit', n],
  getDoc: jest.fn(),
  getDocs: jest.fn(),
  onSnapshot: jest.fn(),
}));

const VENUES = {
  v1: {
    name: 'New Bar',
    address: '1 Long Street',
    ownerId: 'u1',
    verified: false,
    subscriptionTier: 'pro',
    // eslint-disable-next-line no-script-url
    images: ['https://x.test/a.jpg', 'javascript:alert(1)'],
  },
  v2: { name: 'Old Bar', ownerId: 'u1', verified: true, published: true },
  v3: { name: 'Bad Bar', ownerId: 'u2', verified: true, suspended: true },
};
const PERSON = {
  email: 'Sam@x.test',
  displayName: 'Sam',
  businessRole: 'owner',
};
const LOG = {
  action: 'suspendVenue',
  targetId: 'v3',
  reason: 'Not their bar',
  adminEmail: 'admin@x.test',
  ok: false,
  error: 'Venue not found.',
};

const snap = (docs) => ({
  docs: Object.entries(docs).map(([id, data]) => ({ id, data: () => data })),
  exists: () => false,
});

describe('Admin Console — actions', () => {
  const showError = jest.fn();
  const adminAction = jest.fn();

  beforeEach(() => {
    useError.mockReturnValue({ showError, showSuccess: jest.fn() });
    httpsCallable.mockReturnValue(adminAction);
    adminAction.mockResolvedValue({ data: { ok: true } });
    getDoc.mockResolvedValue({
      id: 'u1',
      exists: () => true,
      data: () => PERSON,
    });
    getDocs.mockResolvedValue(snap({ u1: PERSON }));
    onSnapshot.mockImplementation((ref, cb) => {
      cb(
        snap(
          {
            venues: VENUES,
            adminLog: { a1: LOG },
            reports: {
              r1: { memoryId: 'p1', reason: 'Nudity' },
            },
          }[ref.path] || {}
        )
      );
      return () => {};
    });
  });

  const open = (name) => {
    render(<AdminDashboard />);
    if (name) fireEvent.click(screen.getByRole('button', { name }));
  };
  const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

  it('lists a venue waiting for approval and approves it', async () => {
    open();
    const card = await screen.findByTestId('approval');
    await waitFor(() => expect(card).toHaveTextContent('Sam@x.test'));
    expect(card).toHaveTextContent('New Bar');
    expect(card).toHaveTextContent('1 Long Street');
    expect(card).toHaveTextContent('Paid: pro');
    // The owner wrote these links, so only https ones may be clickable.
    expect(screen.getAllByRole('link')).toHaveLength(1);

    click('Approve New Bar');
    await waitFor(() =>
      expect(adminAction).toHaveBeenCalledWith({
        action: 'approveVenue',
        id: 'v1',
      })
    );
    expect(httpsCallable).toHaveBeenCalledWith(undefined, 'adminAction', {
      timeout: 300000,
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Approve New Bar' })
      ).toBeEnabled()
    );
  });

  it('does not call a free plan paid', () => {
    const free = { ...VENUES.v1, compUntil: Date.now() + 86400000 };
    onSnapshot.mockImplementation((ref, cb) => {
      cb(snap(ref.path === 'venues' ? { v1: free } : {}));
      return () => {};
    });
    open();
    expect(screen.getByTestId('approval')).toHaveTextContent('Free: pro');
  });

  it('hides a venue only with a reason, and shows the real error', async () => {
    adminAction.mockRejectedValue(new Error('Venue not found.'));
    open('Venues & Owners');
    expect(
      screen.getByRole('button', { name: 'Restore Bad Bar' })
    ).toBeInTheDocument();

    click('Hide Old Bar');
    expect(
      screen.getByRole('button', { name: 'Confirm: Hide' })
    ).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Reason/), {
      target: { value: ' Fake listing ' },
    });
    click('Confirm: Hide');

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith('Hide failed. Venue not found.')
    );
    expect(adminAction).toHaveBeenCalledWith({
      action: 'suspendVenue',
      id: 'v2',
      reason: 'Fake listing',
    });
    // What was typed survives the failure.
    expect(screen.getByLabelText(/Reason/)).toHaveValue(' Fake listing ');
  });

  it('gives 1 to 12 whole free months', async () => {
    open('Venues & Owners');
    click('Give free months Old Bar');
    fireEvent.change(screen.getByLabelText(/Reason/), {
      target: { value: 'Launch offer' },
    });
    const months = screen.getByLabelText(/Months/);
    fireEvent.change(months, { target: { value: '13' } });
    expect(
      screen.getByRole('button', { name: 'Confirm: Give free months' })
    ).toBeDisabled();
    fireEvent.change(months, { target: { value: '3' } });
    click('Confirm: Give free months');

    await waitFor(() =>
      expect(adminAction).toHaveBeenCalledWith({
        action: 'compVenue',
        id: 'v2',
        reason: 'Launch offer',
        months: 3,
      })
    );
    await waitFor(() => expect(screen.queryByLabelText(/Months/)).toBeNull());
  });

  it('deletes a person only after their email is typed', async () => {
    open('Venues & Owners');
    click('people');
    fireEvent.change(screen.getByLabelText(/Exact email/), {
      target: { value: 'Sam@x.test' },
    });
    click('Find');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete Sam@x.test' })
    );
    fireEvent.change(screen.getByLabelText(/Reason/), {
      target: { value: 'Asked by email' },
    });
    const confirm = screen.getByRole('button', { name: 'Confirm: Delete' });
    const typed = screen.getByLabelText(/to confirm/);
    fireEvent.change(typed, { target: { value: 'sam@x' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(typed, { target: { value: 'sam@x.test' } });
    getDocs.mockResolvedValue(snap({}));
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(adminAction).toHaveBeenCalledWith({
        action: 'deleteUser',
        // The email as typed: the one on the profile can be edited by its owner.
        id: 'Sam@x.test',
        reason: 'Asked by email',
      })
    );
    expect(await screen.findByText(/No account found/)).toBeInTheDocument();
  });

  it('never reads the whole users collection', async () => {
    open('Venues & Owners');
    click('owners');
    await screen.findByText('Sam@x.test');
    click('people');
    fireEvent.change(screen.getByLabelText(/Exact email/), {
      target: { value: 'sam@x.test' },
    });
    click('Find');
    await screen.findByTestId('person');

    expect(onSnapshot.mock.calls.some(([ref]) => ref.path === 'users')).toBe(
      false
    );
    const reads = getDocs.mock.calls.map(([ref]) => ref);
    expect(reads).toHaveLength(2);
    reads.forEach((ref) => {
      expect(ref.path).toBe('users');
      expect(ref.clauses.map(([kind]) => kind)).toEqual(['where', 'limit']);
    });
  });

  it('counts open reports on the tab and shows the history', () => {
    open('Reports (1)');
    click('History');
    expect(screen.getByText('Not their bar')).toBeInTheDocument();
    expect(screen.getByText('Venue not found.')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
  });

  it('opens the owner of a venue in the people search', async () => {
    open('Venues & Owners');
    click('Open owner of Old Bar');
    expect(await screen.findByTestId('person')).toHaveTextContent('Sam');
    expect(getDoc).toHaveBeenLastCalledWith({ path: 'users/u1' });
  });
});
