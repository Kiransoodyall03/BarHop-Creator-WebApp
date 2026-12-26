import React from 'react';
import { PANEL } from './ui/Brand';
import { SUPPORT_EMAIL } from '../data/platform';
import { isFreePro } from '../hooks/useSubscription';

// What BarHop decided about a venue: suspended, waiting for approval, or free.
function VenueStatusNotice({ venue }) {
  if (!venue) return null;

  if (venue.suspended === true) {
    return (
      <p
        role="status"
        data-testid="venue-suspended-notice"
        className={`${PANEL} border-brand-pink/50 font-mono text-sm text-white/70`}
      >
        <strong className="text-white">
          BarHop has suspended this venue, so it is hidden from the app.
        </strong>{' '}
        If you have questions,{' '}
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
            `Suspended venue: ${venue.name || venue.id}`
          )}`}
          className="font-bold text-brand-orange hover:underline"
        >
          email support
        </a>
        .
      </p>
    );
  }

  const freePro = isFreePro(venue) && (
    <p
      role="status"
      data-testid="venue-free-notice"
      className={`${PANEL} font-mono text-sm text-white/70`}
    >
      <strong className="text-white">
        This venue has Pro for free until{' '}
        {new Date(venue.compUntil).toLocaleDateString('en-ZA', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
        .
      </strong>{' '}
      After that it needs a paid plan to stay on the app.
    </p>
  );

  if (venue.verified === true) return freePro || null;

  return (
    <>
      <p
        role="status"
        data-testid="venue-approval-notice"
        className={`${PANEL} border-brand-orange/40 font-mono text-sm text-white/70`}
      >
        <strong className="text-white">
          Waiting for BarHop to approve this venue.
        </strong>{' '}
        {freePro
          ? 'Your card goes live once it is approved.'
          : 'Your card goes live once it is approved and your plan is paid. You can pay before or after we approve it.'}
      </p>
      {freePro}
    </>
  );
}

export default VenueStatusNotice;
