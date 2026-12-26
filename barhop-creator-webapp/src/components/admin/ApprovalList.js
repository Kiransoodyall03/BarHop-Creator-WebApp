import React, { useEffect, useMemo, useState } from 'react';
import { findPeople } from '../../firebase/adminService';
import { chipClasses, PANEL, PanelTitle, WELL } from '../ui/Brand';
import AdminActionButton from './AdminActionButton';

const SHOWN = 50;
const isFuture = (ms) => ms > Date.now();
const PAID_TIERS = ['starter', 'pro', 'enterprise'];

function ApprovalCard({ venue }) {
  const { ownerId } = venue;
  const [owner, setOwner] = useState('Loading…');

  useEffect(() => {
    let current = true;
    findPeople(ownerId || '')
      .then(([person]) => {
        if (!current) return;
        setOwner(
          person
            ? [person.displayName, person.email].filter(Boolean).join(' · ')
            : 'No profile found'
        );
      })
      .catch(() => current && setOwner('Could not load the owner'));
    return () => {
      current = false;
    };
  }, [ownerId]);

  // Owners write these links, so only plain web addresses become clickable.
  const photos = (Array.isArray(venue.images) ? venue.images : []).filter(
    (url) => typeof url === 'string' && url.startsWith('https://')
  );
  const paid = PAID_TIERS.includes(venue.subscriptionTier);
  const free = isFuture(venue.compUntil);
  const name = venue.name || '(unnamed)';

  return (
    <li className={`${WELL} flex flex-col gap-3`} data-testid="approval">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-lg font-bold text-white">
          {name}
        </span>
        <span className={chipClasses(paid ? 'success' : 'neutral')}>
          {paid ? `${free ? 'Free' : 'Paid'}: ${venue.subscriptionTier}` : 'Not paid'}
        </span>
      </div>
      <div className="break-words font-mono text-sm text-white/60">
        <p>{venue.address || 'No address'}</p>
        <p>Owner: {owner}</p>
        <p className="break-all text-xs text-white/45">{ownerId}</p>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
          {photos.length === 0
            ? 'No photos'
            : photos.map((url, i) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white underline"
                >
                  Photo {i + 1}
                </a>
              ))}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <AdminActionButton
          action="approveVenue"
          id={venue.id}
          label="Approve"
          name={name}
          variant="primary"
        />
        <AdminActionButton
          action="suspendVenue"
          id={venue.id}
          label="Refuse"
          name={name}
          variant="danger"
          note="The venue stays off the app until you restore it under Venues & Owners. A Paystack plan keeps charging until you cancel it in Paystack."
        />
      </div>
    </li>
  );
}

/** Venues nobody has checked yet, longest wait first. */
function ApprovalList({ venues }) {
  const waiting = useMemo(
    () =>
      venues
        .filter((v) => v.verified !== true && v.suspended !== true)
        .sort(
          (a, b) =>
            (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0)
        ),
    [venues]
  );

  return (
    <div className={PANEL}>
      <PanelTitle
        title={`Waiting for approval (${waiting.length})`}
        subtitle="An approved venue goes live once it is paid for."
      />
      {waiting.length === 0 ? (
        <p className="mt-4 font-mono text-sm text-white/50">
          No venues are waiting.
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-4">
          {waiting.slice(0, SHOWN).map((v) => (
            <ApprovalCard key={v.id} venue={v} />
          ))}
        </ul>
      )}
      {waiting.length > SHOWN && (
        <p className="mt-4 font-mono text-sm text-white/60">
          Showing the {SHOWN} that have waited longest.
        </p>
      )}
    </div>
  );
}

export default ApprovalList;
