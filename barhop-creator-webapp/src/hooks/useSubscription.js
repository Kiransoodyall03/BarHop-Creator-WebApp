import { useMemo } from 'react';

// Paid tiers in ascending order. Rank position drives every access
// decision: a tier unlocks a feature when its rank >= the feature's
// minimum tier rank. 'trial', null, undefined and unknown values rank
// -1 and unlock nothing.
export const TIER_ORDER = ['starter', 'pro', 'enterprise'];

export const TIER_LABELS = {
  starter: 'Starter',
  pro: 'Pro',
  enterprise: 'Enterprise',
};

const tierRank = (tier) =>
  TIER_ORDER.indexOf(typeof tier === 'string' ? tier.toLowerCase() : tier);

// True when currentTier meets or exceeds requiredTier. Case-insensitive
// ('Pro' and 'pro' both work); an unknown requiredTier locks the gate.
export const hasTierAccess = (currentTier, requiredTier) => {
  const requiredRank = tierRank(requiredTier);
  if (requiredRank === -1) return false;
  return tierRank(currentTier) >= requiredRank;
};

// The higher of two tiers, for a venue whose own tier can differ from its
// owner's plan (a free Pro venue, or a new one the server has not caught up).
export const higherTier = (a, b) => (tierRank(b) > tierRank(a) ? b : a || b);

// BarHop gave this venue Pro for free until compUntil (ms, server-written).
export const isFreePro = (venue) => venue?.compUntil > Date.now();

// The plan the owner pays for. A free venue's own tier is not one, or they
// could not buy a plan before the free time ends.
export const payingTier = (venue, ownerTier) =>
  isFreePro(venue) ? ownerTier : venue?.subscriptionTier;

// Minimum tier per feature flag. The cumulative hierarchy (enterprise ⊇
// pro ⊇ starter) falls out of the rank comparison — never hand-write
// per-tier flag sets.
export const FEATURE_MIN_TIER = {
  canPublish: 'starter',
  basicAnalytics: 'starter',
  digitalGuestlist: 'starter',
  customBorders: 'pro',
  videoUploads: 'pro',
  vipReservations: 'pro',
};

// Central gating hook: pass venue.subscriptionTier, get boolean access
// flags for every gated feature (plus the normalized tier itself).
export const useSubscription = (subscriptionTier) => {
  return useMemo(() => {
    const tier =
      typeof subscriptionTier === 'string'
        ? subscriptionTier.toLowerCase()
        : null;
    const flags = {};
    for (const [feature, minTier] of Object.entries(FEATURE_MIN_TIER)) {
      flags[feature] = hasTierAccess(tier, minTier);
    }
    return { tier, ...flags };
  }, [subscriptionTier]);
};
