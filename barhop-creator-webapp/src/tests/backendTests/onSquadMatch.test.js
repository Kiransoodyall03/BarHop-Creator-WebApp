// The squad-match trigger is a Cloud Function, so it lives in functions/ and
// runs on Node — but its match arithmetic is the whole reason it exists
// (a 5-person squad must produce ONE increment, not five), and that logic is
// worth pinning here where the suite actually runs.

const path = require('path');

// `mock`-prefixed: jest hoists mock factories above these declarations and
// only permits out-of-scope references whose names start with "mock".
const mockIncrement = jest.fn((n) => ({ __increment: n }));
const mockBatchSet = jest.fn();
const mockBatchCommit = jest.fn().mockResolvedValue();
const mockDocRef = jest.fn();

jest.mock(
  'firebase-functions/v2/firestore',
  () => ({
    // Capture the handler instead of registering it with the runtime.
    onDocumentUpdated: (_spec, handler) => handler,
  }),
  { virtual: true }
);

jest.mock('firebase-functions/v2', () => ({ logger: { info: jest.fn(), error: jest.fn() } }), {
  virtual: true,
});

jest.mock(
  'firebase-admin',
  () => ({
    firestore: Object.assign(
      () => ({
        batch: () => ({ set: mockBatchSet, commit: mockBatchCommit }),
        collection: () => ({
          doc: (id) => ({
            collection: () => ({ doc: (day) => mockDocRef(id, day) }),
          }),
        }),
      }),
      {
        Timestamp: { fromDate: (d) => ({ __ts: d.toISOString() }) },
        FieldValue: { increment: (n) => mockIncrement(n) },
      }
    ),
  }),
  { virtual: true }
);

const { onSquadMatch } = require(
  path.join(__dirname, '../../../functions/onSquadMatch.js')
);

const event = (before, after) => ({
  params: { squadId: 'squad-1' },
  data: {
    before: { data: () => before },
    after: { data: () => after },
  },
});

describe('onSquadMatch', () => {
  beforeEach(() => {
    mockBatchSet.mockClear();
    mockBatchCommit.mockClear();
    mockIncrement.mockClear();
    mockDocRef.mockClear();
    mockDocRef.mockImplementation((id, day) => ({ id, day }));
  });

  // THE case this function exists for. Five members all liking one venue is
  // one match; a client-written counter would record it five times.
  it('records exactly one increment when a 5-person squad matches', async () => {
    const members = ['a', 'b', 'c', 'd', 'e'];
    await onSquadMatch(
      event(
        { members, likes: { 'venue-1': ['a', 'b', 'c', 'd'] } },
        { members, likes: { 'venue-1': members } }
      )
    );

    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockIncrement).toHaveBeenCalledWith(1);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('does nothing while the squad is short of consensus', async () => {
    const members = ['a', 'b', 'c'];
    await onSquadMatch(
      event(
        { members, likes: { 'venue-1': ['a'] } },
        { members, likes: { 'venue-1': ['a', 'b'] } }
      )
    );

    expect(mockBatchSet).not.toHaveBeenCalled();
  });

  // Re-firing on an already-matched venue is the common case: every later
  // swipe in the session writes the squad doc again.
  it('does not re-count a venue that was already matched', async () => {
    const members = ['a', 'b'];
    await onSquadMatch(
      event(
        { members, likes: { 'venue-1': members } },
        { members, likes: { 'venue-1': members, 'venue-2': ['a'] } }
      )
    );

    expect(mockBatchSet).not.toHaveBeenCalled();
  });

  it('counts each newly matched venue once in a single write', async () => {
    const members = ['a', 'b'];
    await onSquadMatch(
      event(
        { members, likes: {} },
        { members, likes: { 'venue-1': members, 'venue-2': members } }
      )
    );

    expect(mockBatchSet).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  // A lone host in the lobby must not instantly match everything.
  it('ignores a one-member squad', async () => {
    await onSquadMatch(
      event({ members: ['a'], likes: {} }, { members: ['a'], likes: { v: ['a'] } })
    );

    expect(mockBatchSet).not.toHaveBeenCalled();
  });

  // Stubs have no venues/{id} parent, so writing their analytics would create
  // subcollections under documents that do not exist.
  it('skips auto-created district stubs', async () => {
    const members = ['a', 'b'];
    await onSquadMatch(
      event(
        { members, likes: {} },
        { members, likes: { 'stub:fsq-123': members, 'venue-1': members } }
      )
    );

    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockDocRef).toHaveBeenCalledWith('venue-1', expect.any(String));
  });

  it('does not count a duplicated uid as consensus', async () => {
    const members = ['a', 'b', 'c'];
    await onSquadMatch(
      event(
        { members, likes: {} },
        { members, likes: { 'venue-1': ['a', 'a', 'b'] } }
      )
    );

    expect(mockBatchSet).not.toHaveBeenCalled();
  });

  it('keys the analytics doc by day', async () => {
    const members = ['a', 'b'];
    await onSquadMatch(
      event({ members, likes: {} }, { members, likes: { 'venue-1': members } })
    );

    const [, day] = mockDocRef.mock.calls[0];
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
