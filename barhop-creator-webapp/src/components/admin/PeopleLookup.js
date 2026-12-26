import React, { useCallback, useEffect, useState } from 'react';
import { findPeople } from '../../firebase/adminService';
import { useError } from '../../context/ErrorContext';
import {
  BrandButton,
  BrandInput,
  BrandLabel,
  chipClasses,
  PANEL,
  WELL,
} from '../ui/Brand';
import AdminActionButton, { SUSPEND_NOTE } from './AdminActionButton';

// People can edit the email on their profile, so a searched email goes to the
// server as typed, which finds the login that really owns it.
function PersonCard({ person, searched, onChanged }) {
  const target = searched.includes('@') ? searched : person.id;
  const name = person.email || person.id;
  return (
    <li className={`${WELL} flex flex-col gap-3`} data-testid="person">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-lg font-bold text-white">
          {person.displayName || '(no name)'}
        </span>
        {person.suspended === true && (
          <span className={chipClasses('danger')}>Suspended</span>
        )}
        {person.businessRole && (
          <span className={chipClasses('cool')}>Venue owner</span>
        )}
      </div>
      <div className="break-all font-mono text-sm text-white/60">
        <p>{person.email || 'No email'}</p>
        <p className="text-xs text-white/45">{person.id}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        {/* Keyed so one button's busy state never carries over to the other. */}
        {person.suspended === true ? (
          <AdminActionButton
            key="restore"
            action="restoreUser"
            id={target}
            label="Restore"
            name={name}
            onDone={onChanged}
          />
        ) : (
          <AdminActionButton
            key="suspend"
            action="suspendUser"
            id={target}
            label="Suspend"
            name={name}
            variant="danger"
            note={SUSPEND_NOTE}
            onDone={onChanged}
          />
        )}
        <AdminActionButton
          action="deleteUser"
          id={target}
          label="Delete"
          name={name}
          variant="danger"
          note="This deletes the account and its data for good. It cannot be undone."
          confirmText={name}
          onDone={onChanged}
        />
      </div>
    </li>
  );
}

/** Finds one account by exact email or ID. `initial` is searched straight away. */
function PeopleLookup({ initial = '' }) {
  const { showError } = useError();
  const [text, setText] = useState(initial);
  const [people, setPeople] = useState(null);
  const [searched, setSearched] = useState('');
  const [busy, setBusy] = useState(Boolean(initial));

  const search = useCallback(
    (key) =>
      findPeople(key)
        .then((found) => {
          setPeople(found);
          setSearched(key);
        })
        .catch((error) => {
          setPeople(null);
          showError(`Could not search. ${error.message}`);
        })
        .finally(() => setBusy(false)),
    [showError]
  );

  useEffect(() => {
    if (initial) search(initial);
  }, [initial, search]);

  return (
    <div className={`${PANEL} flex flex-col gap-5`}>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setBusy(true);
          search(text.trim());
        }}
      >
        <div className="min-w-[14rem] flex-1">
          <BrandLabel htmlFor="person-search">
            Exact email or account ID
          </BrandLabel>
          <BrandInput
            id="person-search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck="false"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <BrandButton type="submit" disabled={busy || !text.trim()}>
          {busy ? 'Searching…' : 'Find'}
        </BrandButton>
      </form>
      {people?.length === 0 && (
        <p className="break-all font-mono text-sm text-white/55">
          No account found for {searched}.
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {people?.map((person) => (
          <PersonCard
            key={person.id}
            person={person}
            searched={searched}
            onChanged={() => search(searched)}
          />
        ))}
      </ul>
    </div>
  );
}

export default PeopleLookup;
