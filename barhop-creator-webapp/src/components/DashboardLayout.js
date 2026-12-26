import React, { useState, useEffect, useCallback } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import TopNav from './TopNav';
import { BrandSpinner } from './ui/Brand';
import { useAuth } from '../context/AuthContext';
import { useVerification } from '../context/VerificationContext';
import { higherTier } from '../hooks/useSubscription';
import { getVenuesByOwner } from '../firebase/venueService';

function DashboardLayout() {
  const { currentUser } = useAuth();
  const { pathname } = useLocation();
  const { subscriptionTier: ownerTier } = useVerification();
  const [venue, setVenue] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchVenueForNav = useCallback(async () => {
    if (!currentUser?.uid) return;
    try {
      const userVenues = await getVenuesByOwner(currentUser.uid);
      // The plan covers every venue, so one suspended venue must not stop the
      // owner paying for the others.
      setVenue(
        userVenues.find((v) => v.suspended !== true) || userVenues[0] || null
      );
    } catch (error) {
      console.error('Error fetching venue layout data:', error);
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchVenueForNav();
    // Reload per page, so a venue created in the wizard shows up here.
  }, [fetchVenueForNav, pathname]);

  // One plan covers all of an owner's venues, so the newest venue's own tier
  // must not hide the plan they already pay for.
  const activeVenue = venue && {
    ...venue,
    subscriptionTier: higherTier(ownerTier, venue.subscriptionTier),
  };

  return (
    // The whole authenticated shell sits on the Landing page's dark band,
    // so the canvas matches before any route has painted.
    <div className="flex min-h-screen flex-col bg-brand-ink">
      {/* 1. Sticky top navigation */}
      <TopNav activeVenue={activeVenue} />

      {/* 2. Main content area */}
      <main className="flex flex-1 flex-col">
        {loading ? (
          <div className="flex flex-1 items-center justify-center">
            <BrandSpinner />
          </div>
        ) : (
          <Outlet context={{ activeVenue, ownerTier }} />
        )}
      </main>
    </div>
  );
}

export default DashboardLayout;
