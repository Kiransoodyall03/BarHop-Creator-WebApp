import React, { useEffect, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportsTab from '../../components/admin/ReportsTab';
import { runAdminAction } from '../../firebase/adminService';
import {
  groupReports,
  reasonMismatch,
  subscribeToReports,
} from '../../firebase/reportService';
import { useError } from '../../context/ErrorContext.js';
import { doc, getDoc, limit, onSnapshot, writeBatch } from 'firebase/firestore';

jest.mock('../../context/ErrorContext');
jest.mock('../../firebase/adminService', () => ({ runAdminAction: jest.fn() }));
jest.mock('../../firebase/config', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  __esModule: true,
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  limit: jest.fn(),
  orderBy: jest.fn(),
  query: jest.fn(),
  onSnapshot: jest.fn(),
  writeBatch: jest.fn(),
}));

const CHAT = 'chat~squad1~msg1';
const REPORTS = {
  photo1_a: { memoryId: 'photo1', reason: 'Nudity', at: 1 },
  photo1_b: { memoryId: 'photo1', reason: 'Nudity', at: 3 },
  [`${CHAT}_a`]: {
    memoryId: CHAT,
    reason: 'Chat message from u9: rude text',
    at: 2,
  },
};
const PHOTO = {
  ownerId: 'u7',
  ownerName: 'Thandi',
  venueName: 'Kitcheners',
  visibility: 'public',
  backUrl: 'https://x.test/back',
  frontUrl: 'https://x.test/front',
  hidden: true,
};

const openPerson = jest.fn();

// Stands in for the page, which owns the listener.
function Reports() {
  const [reports, setReports] = useState(null);
  const [capped, setCapped] = useState(false);
  useEffect(
    () =>
      subscribeToReports((next, more) => {
        setReports(next);
        setCapped(more);
      }),
    []
  );
  return (
    <ReportsTab reports={reports} capped={capped} onOpenPerson={openPerson} />
  );
}

describe('Admin Console — Reports tab', () => {
  const showError = jest.fn();
  const batch = { update: jest.fn(), delete: jest.fn(), commit: jest.fn() };

  beforeEach(() => {
    // CRA resets every mock between tests, so set them all up here.
    doc.mockImplementation((_db, ...path) => path.join('/'));
    useError.mockReturnValue({ showError, showSuccess: jest.fn() });
    writeBatch.mockReturnValue(batch);
    batch.commit.mockResolvedValue();
    getDoc.mockResolvedValue({ exists: () => true, data: () => PHOTO });
    onSnapshot.mockImplementation((_ref, onNext) => {
      onNext({
        docs: Object.entries(REPORTS).map(([id, { at, ...rest }]) => ({
          id,
          data: () => ({ ...rest, createdAt: { toMillis: () => at } }),
        })),
      });
      return () => {};
    });
  });

  it('groups reports, newest first, with the photo and the message text', async () => {
    render(<Reports />);

    expect(await screen.findByText(/Thandi at Kitcheners/)).toBeInTheDocument();
    const [photo, chat] = screen.getAllByTestId('report');
    expect(photo).toHaveTextContent('2 reports');
    expect(photo).toHaveTextContent('Hidden for now');
    expect(photo).toHaveTextContent('Account: u7');
    expect(chat).toHaveTextContent('Chat message from u9: rude text');
  });

  it('hides a photo and clears every report on it', async () => {
    render(<Reports />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide photo' }));

    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).toHaveBeenCalledWith('memories/photo1', {
      hidden: true,
    });
    expect(batch.delete.mock.calls).toEqual([
      ['reports/photo1_a'],
      ['reports/photo1_b'],
    ]);
  });

  it('unhides a photo that is kept', async () => {
    render(<Reports />);
    await screen.findByText(/Thandi/);
    fireEvent.click(screen.getAllByRole('button', { name: 'Keep' })[0]);

    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).toHaveBeenCalledWith('memories/photo1', {
      hidden: false,
    });
  });

  it('deletes a chat message', async () => {
    render(<Reports />);
    await screen.findByText(/Thandi/);
    fireEvent.click(screen.getByRole('button', { name: 'Delete message' }));

    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).not.toHaveBeenCalled();
    expect(batch.delete.mock.calls).toEqual([
      ['squads/squad1/messages/msg1'],
      [`reports/${CHAT}_a`],
    ]);
  });

  it('only clears the report when the photo is already gone', async () => {
    getDoc.mockResolvedValue({ exists: () => false });
    render(<Reports />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Clear report' })
    );

    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Hide photo' })).toBeNull();
  });

  it('says so when a decision could not be saved', async () => {
    batch.commit.mockRejectedValue(new Error('denied'));
    render(<Reports />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide photo' }));

    await waitFor(() => expect(showError).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Hide photo' })).toBeEnabled();
  });

  it('deletes a photo for good, with a reason, and clears its reports', async () => {
    runAdminAction.mockImplementation(async () => {
      getDoc.mockResolvedValue({ exists: () => false });
    });
    render(<Reports />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete photo from Thandi' })
    );
    fireEvent.change(screen.getByLabelText(/Reason/), {
      target: { value: 'Nudity' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm: Delete photo' })
    );

    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(runAdminAction).toHaveBeenCalledWith({
      action: 'deletePhoto',
      id: 'photo1',
      reason: 'Nudity',
    });
    // The photo is gone, so the batch must not touch it.
    expect(batch.update).not.toHaveBeenCalled();
    expect(batch.delete).toHaveBeenCalledTimes(2);
  });

  it('keeps the reports when the photo could not be deleted', async () => {
    runAdminAction.mockRejectedValue(new Error('No such photo.'));
    render(<Reports />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete photo from Thandi' })
    );
    fireEvent.change(screen.getByLabelText(/Reason/), {
      target: { value: 'Nudity' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm: Delete photo' })
    );

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        'Delete photo failed. No such photo.'
      )
    );
    expect(batch.commit).not.toHaveBeenCalled();
  });

  it.each([
    ['rude text', null],
    ['hello friends', /does not match what was reported/],
    [null, /The real message is gone/],
    [undefined, /has not been checked/],
  ])('compares the report with the real text %p', (actualText, note) => {
    const reports = groupReports([
      {
        id: 'r1',
        memoryId: CHAT,
        reason: 'Chat message from u9: rude text',
        actualText,
        actualSenderId: actualText ? 'u9' : actualText,
      },
    ]);
    render(<ReportsTab reports={reports} onOpenPerson={openPerson} />);
    if (note) expect(screen.getByText(note)).toBeInTheDocument();
    else expect(screen.queryByText(/does not match/)).toBeNull();

    // Only the server's sender can be suspended from here.
    const suspend = screen.queryByRole('button', { name: /^Suspend account/ });
    if (actualText) {
      expect(suspend).toHaveAccessibleName('Suspend account u9');
    } else {
      expect(suspend).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Look up sender' }));
      expect(openPerson).toHaveBeenCalledWith('u9');
    }
  });

  it('does not unhide a photo when its owner was just suspended', async () => {
    runAdminAction.mockResolvedValue({ ok: true });
    let suspended = false;
    // The server marks only photos it hid itself, so this one carries no mark.
    getDoc.mockImplementation(async (path) => ({
      exists: () => true,
      data: () => (path === 'users/u7' ? { suspended } : PHOTO),
    }));
    render(<Reports />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Suspend account Thandi' })
    );
    fireEvent.change(screen.getByLabelText(/Reason/), {
      target: { value: 'Nudity' },
    });
    suspended = true;
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm: Suspend account' })
    );
    await waitFor(() => expect(getDoc).toHaveBeenCalledTimes(2));
    await screen.findByRole('button', { name: 'Suspend account Thandi' });

    fireEvent.click(screen.getAllByRole('button', { name: 'Keep' })[0]);
    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).not.toHaveBeenCalled();
  });

  it('refuses to hide a photo that a restore would show again', async () => {
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ ...PHOTO, hiddenBySuspend: true }),
    });
    render(<Reports />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide photo' }));

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        expect.stringMatching(/Use Delete photo/)
      )
    );
    expect(batch.commit).not.toHaveBeenCalled();
  });

  it('shows a reported person, who can be suspended or cleared', async () => {
    runAdminAction.mockResolvedValue({ ok: true });
    const reason = 'Person u5, shown as: Rude Name';
    render(
      <ReportsTab
        reports={groupReports([{ id: 'r1', memoryId: 'user~u5', reason }])}
        onOpenPerson={openPerson}
      />
    );
    const card = screen.getByTestId('report');
    expect(card).toHaveTextContent('Account: u5');
    expect(card).toHaveTextContent(reason);
    expect(card).not.toHaveTextContent('already deleted this photo');
    fireEvent.click(screen.getByRole('button', { name: 'Look up person' }));
    expect(openPerson).toHaveBeenCalledWith('u5');

    fireEvent.click(screen.getByRole('button', { name: 'Suspend account u5' }));
    fireEvent.change(screen.getByLabelText(/Reason/), {
      target: { value: 'Abuse' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm: Suspend account' })
    );
    await waitFor(() =>
      expect(runAdminAction).toHaveBeenCalledWith({
        action: 'suspendUser',
        id: 'u5',
        reason: 'Abuse',
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear report' }));
    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).not.toHaveBeenCalled();
    expect(batch.delete.mock.calls).toEqual([['reports/r1']]);
  });

  it('flags a report that names the wrong sender', () => {
    const reason = 'Chat message from victim: rude text';
    expect(reasonMismatch(reason, 'u9', 'rude text')).toBe(true);
  });

  it('does not call a long message a mismatch because the app cut it', () => {
    const text = 'a'.repeat(500);
    const reason = `Chat message from u9: ${text}`.slice(0, 200);
    expect(reasonMismatch(reason, 'u9', text)).toBe(false);
  });

  it('reads the newest 200 only and says when there may be more', () => {
    onSnapshot.mockImplementation((_ref, onNext) => {
      onNext({
        docs: Array.from({ length: 200 }, (_, i) => ({
          id: `r${i}`,
          data: () => ({ memoryId: CHAT, reason: 'x' }),
        })),
      });
      return () => {};
    });
    render(<Reports />);
    expect(limit).toHaveBeenCalledWith(200);
    expect(screen.getByText(/newest 200 reports only/)).toBeInTheDocument();
  });
});
