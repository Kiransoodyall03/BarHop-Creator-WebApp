import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportsTab from '../../components/admin/ReportsTab';
import { useError } from '../../context/ErrorContext.js';
import { doc, getDoc, onSnapshot, writeBatch } from 'firebase/firestore';

jest.mock('../../context/ErrorContext');
jest.mock('../../firebase/config', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  __esModule: true,
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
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

describe('Admin Console — Reports tab', () => {
  const showError = jest.fn();
  const batch = { update: jest.fn(), delete: jest.fn(), commit: jest.fn() };

  beforeEach(() => {
    // CRA resets every mock between tests, so set them all up here.
    doc.mockImplementation((_db, ...path) => path.join('/'));
    useError.mockReturnValue({ showError });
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
    render(<ReportsTab />);

    expect(await screen.findByText(/Thandi at Kitcheners/)).toBeInTheDocument();
    const [photo, chat] = screen.getAllByTestId('report');
    expect(photo).toHaveTextContent('2 reports');
    expect(photo).toHaveTextContent('Hidden for now');
    expect(photo).toHaveTextContent('Account: u7');
    expect(chat).toHaveTextContent('Chat message from u9: rude text');
  });

  it('hides a photo and clears every report on it', async () => {
    render(<ReportsTab />);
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
    render(<ReportsTab />);
    await screen.findByText(/Thandi/);
    fireEvent.click(screen.getAllByRole('button', { name: 'Keep' })[0]);

    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).toHaveBeenCalledWith('memories/photo1', {
      hidden: false,
    });
  });

  it('deletes a chat message', async () => {
    render(<ReportsTab />);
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
    render(<ReportsTab />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Clear report' })
    );

    await waitFor(() => expect(batch.commit).toHaveBeenCalled());
    expect(batch.update).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Hide photo' })).toBeNull();
  });

  it('says so when a decision could not be saved', async () => {
    batch.commit.mockRejectedValue(new Error('denied'));
    render(<ReportsTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide photo' }));

    await waitFor(() => expect(showError).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Hide photo' })).toBeEnabled();
  });
});
