import React, { useState } from 'react';
import { ArrowLeftIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { useError } from '../context/ErrorContext';
import { initializeSubscription } from '../firebase/subscriptionService';
// Rank position in TIER_ORDER drives the Current Plan / Downgrade /
// Upgrade Now states when an existing subscriber views the matrix.
import { TIER_ORDER } from '../hooks/useSubscription';
import { PLANS, VISIBLE_PLANS } from '../data/plans';
import { SUPPORT_EMAIL, TERMS_VERSION } from '../data/platform';
import { brandButton } from './ui/Brand';

function BillingToggle({ billingInterval, onChange }) {
  const isAnnual = billingInterval === 'annual';
  const tab = (active) =>
    `flex items-center gap-2 rounded-full px-5 py-2 font-display text-sm font-bold transition ${
      active
        ? 'bg-brand-warm text-white'
        : 'text-white/60 hover:text-white'
    }`;

  return (
    <div className="inline-flex items-center rounded-full border border-white/20 bg-white/[0.06] p-1">
      <button
        type="button"
        data-testid="billing-toggle-annual"
        aria-pressed={isAnnual}
        onClick={() => onChange('annual')}
        className={tab(isAnnual)}
      >
        Annual
        <span className="rounded-full bg-brand-cool px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
          2 Months Free
        </span>
      </button>
      <button
        type="button"
        data-testid="billing-toggle-monthly"
        aria-pressed={!isAnnual}
        onClick={() => onChange('monthly')}
        className={tab(!isAnnual)}
      >
        Monthly
      </button>
    </div>
  );
}

function PricingCard({ plan, billingInterval, currentTier, isDisabled, onSelect }) {
  const isAnnual = billingInterval === 'annual';
  const currentRank = TIER_ORDER.indexOf(currentTier);
  const planRank = TIER_ORDER.indexOf(plan.key);
  const isCurrent = currentRank !== -1 && planRank === currentRank;
  // Downgrades are not self-serve: Paystack has no proration, so a
  // lower-tier checkout would open a second, overlapping subscription.
  const isDowngrade = currentRank !== -1 && planRank < currentRank;

  // Selecting a card opens the review step rather than redirecting, so
  // there is no loading state here — it lives on the confirm button.
  let ctaLabel = `Choose ${plan.name}`;
  if (isCurrent) {
    ctaLabel = 'Current Plan';
  } else if (isDowngrade) {
    ctaLabel = 'Downgrade';
  } else if (currentRank !== -1) {
    ctaLabel = 'Upgrade Now';
  }

  return (
    <div
      data-testid={`plan-card-${plan.key}`}
      className={`relative flex flex-col rounded-2xl border bg-white/[0.04] p-8 backdrop-blur-sm transition ${
        plan.highlight
          ? 'border-brand-orange/60 shadow-[0_20px_45px_rgba(0,0,0,0.35)] lg:z-10 lg:-translate-y-3 lg:scale-105'
          : 'border-white/10 hover:border-white/25'
      }`}
    >
      {plan.highlight && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-warm px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider text-white">
          Most Popular
        </span>
      )}

      <h2 className="font-display text-xl font-bold text-white">{plan.name}</h2>
      <p className="mt-1 font-mono text-sm text-white/60">{plan.tagline}</p>

      <div className="mt-6 flex items-baseline gap-1">
        <span className="font-display text-5xl font-bold tracking-tight text-white">
          {isAnnual ? plan.priceAnnualPerMonth : plan.priceMonthly}
        </span>
        <span className="font-mono text-sm text-white/60">/mo</span>
      </div>
      <p className="mt-1 font-mono text-xs text-white/50">
        {isAnnual
          ? `Billed annually · ${plan.priceAnnualTotal}/yr`
          : 'Billed monthly'}
      </p>

      <ul className="mt-8 flex-1 space-y-3 font-mono text-sm text-white/70">
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2">
            <SparklesIcon
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                plan.highlight ? 'text-brand-orange' : 'text-brand-blue'
              }`}
              aria-hidden="true"
            />
            {feature}
          </li>
        ))}
      </ul>

      <button
        type="button"
        data-testid={`plan-cta-${plan.key}`}
        onClick={() => onSelect(plan.key)}
        disabled={isDisabled || isCurrent || isDowngrade}
        className={brandButton(
          plan.highlight ? 'primary' : 'cool',
          'lg',
          'mt-8 w-full'
        )}
      >
        {ctaLabel}
      </button>
    </div>
  );
}

function ConsentCheckbox({ testId, checked, onChange, children }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 font-mono text-sm leading-relaxed text-white/70">
      <input
        type="checkbox"
        data-testid={testId}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-brand-orange"
      />
      <span>{children}</span>
    </label>
  );
}

// ECTA s43(2) requires that the buyer get a chance to review the whole
// transaction and correct or withdraw from it before the order is placed.
// This is that screen. Failing to provide it hands the buyer a 14-day
// cancellation right under s43(3).
//
// The second checkbox is doing separate work: ECTA s44 grants a 7-day
// cooling-off right, and s42(2)(d) removes it only for services that began
// *with the consumer's consent*. BarHop provisions instantly, so we have to
// obtain that consent explicitly here — a sentence buried in the refund
// policy that the buyer never opened would not stand up.
function CheckoutReview({
  plan,
  venue,
  currentTier,
  billingInterval,
  isLoading,
  onBack,
  onConfirm,
}) {
  const [acceptsTerms, setAcceptsTerms] = useState(false);
  const [acceptsActivation, setAcceptsActivation] = useState(false);
  const isAnnual = billingInterval === 'annual';
  const canConfirm = acceptsTerms && acceptsActivation && !isLoading;

  const legalLink =
    'font-bold text-brand-orange underline underline-offset-2 hover:text-brand-pink';

  return (
    <section
      data-testid="checkout-review"
      className="mx-auto w-full max-w-2xl rounded-2xl border border-white/15 bg-white/[0.04] p-8 backdrop-blur-sm"
    >
      <button
        type="button"
        data-testid="checkout-review-back"
        onClick={onBack}
        disabled={isLoading}
        className="inline-flex items-center gap-2 font-mono text-sm text-white/60 transition-colors hover:text-white disabled:opacity-50"
      >
        <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
        Back to plans
      </button>

      <h2 className="mt-6 font-display text-2xl font-bold text-white">
        Review your order
      </h2>
      <p className="mt-1 font-mono text-sm text-white/60">
        Check the details below before we send you to Paystack.
      </p>

      <dl className="mt-8 divide-y divide-white/10 font-mono text-sm">
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-white/60">Plan</dt>
          <dd className="font-bold text-white" data-testid="review-plan">
            {plan.name}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-white/60">Billing</dt>
          <dd className="text-white" data-testid="review-interval">
            {isAnnual ? 'Annually (2 months free)' : 'Monthly'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-white/60">
            {isAnnual ? 'Total today' : 'Charged monthly'}
          </dt>
          <dd
            className="font-display text-xl font-bold text-white"
            data-testid="review-total"
          >
            {isAnnual ? plan.priceAnnualTotal : plan.priceMonthly}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-white/60">VAT</dt>
          <dd className="text-white/70">Not applicable — not a VAT vendor</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-white/60">Renews</dt>
          <dd className="text-white/70">
            {isAnnual ? 'Every 12 months' : 'Every month'} until cancelled
          </dd>
        </div>
      </dl>

      <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.03] p-5">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.15em] text-white/50">
          What happens when you pay
        </p>
        <p className="mt-2 font-mono text-sm leading-relaxed text-white/70">
          Your plan features unlock right away, and always within 24 hours.{' '}
          {venue.verified === true
            ? 'Your venue card goes live in the app at the same time.'
            : 'Your venue card goes live once BarHop has approved the venue.'}
        </p>
      </div>

      {currentTier && (
        <p
          data-testid="upgrade-notice"
          className="mt-6 rounded-xl border border-brand-orange/40 p-5 font-mono text-sm leading-relaxed text-white/70"
        >
          Your new plan starts today at the full price shown, and your current
          plan stops. If you pay for your current plan yearly,{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
              'Upgrading a yearly plan'
            )}`}
            className={legalLink}
          >
            email support
          </a>{' '}
          before you upgrade.
        </p>
      )}

      <div className="mt-6 flex flex-col gap-4">
        <ConsentCheckbox
          testId="consent-terms"
          checked={acceptsTerms}
          onChange={setAcceptsTerms}
        >
          I have read and agree to the{' '}
          <a
            href="/terms"
            target="_blank"
            rel="noreferrer"
            className={legalLink}
          >
            Terms &amp; Conditions
          </a>
          ,{' '}
          <a
            href="/privacy"
            target="_blank"
            rel="noreferrer"
            className={legalLink}
          >
            Privacy Policy
          </a>{' '}
          and{' '}
          <a
            href="/refunds"
            target="_blank"
            rel="noreferrer"
            className={legalLink}
          >
            Refund Policy
          </a>
          .
        </ConsentCheckbox>

        <ConsentCheckbox
          testId="consent-activation"
          checked={acceptsActivation}
          onChange={setAcceptsActivation}
        >
          I request that BarHop activate my workspace immediately, and I
          understand that once it is active my 7-day cooling-off right under
          section 44 of the ECT Act no longer applies to this subscription.
        </ConsentCheckbox>
      </div>

      <button
        type="button"
        data-testid="checkout-confirm"
        onClick={() => onConfirm({ acceptsTerms, acceptsActivation })}
        disabled={!canConfirm}
        className={brandButton('primary', 'lg', 'mt-8 w-full')}
      >
        {isLoading ? 'Redirecting…' : 'Continue to payment'}
      </button>
      <p className="mt-3 text-center font-mono text-xs text-white/50">
        You will be redirected to Paystack. We never see your card number.
      </p>
    </section>
  );
}

// The checkout matrix (annual-default toggle + cards + footnote),
// followed by the ECTA s43(2) review-and-consent step.
//
// `venue` is the venue the subscription activates/publishes (CTAs are
// disabled without one); `currentTier` (a paid tier key or null) turns
// the matrix into upgrade mode: current plan disabled, lower tiers shown
// as non-self-serve downgrades, higher tiers as "Upgrade Now".
function PricingMatrix({ venue, currentTier = null }) {
  const [billingInterval, setBillingInterval] = useState('annual');
  const [pendingTier, setPendingTier] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const { showError } = useError();
  // Never take money for a venue that is suspended.
  const canBuy = Boolean(venue) && venue.suspended !== true;
  // A hidden plan still shows to an owner who is on it.
  const plans = PLANS.filter(
    (plan) =>
      VISIBLE_PLANS.includes(plan) || plan.key === venue?.subscriptionTier
  );

  // Selecting a plan no longer starts checkout — it opens the review step.
  const handleSelect = (tierKey) => {
    if (!canBuy) return;
    setPendingTier(tierKey);
  };

  const handleConfirm = async ({ acceptsTerms, acceptsActivation }) => {
    // Belt-and-braces: the button is already disabled without both ticks,
    // but never send a checkout we cannot evidence consent for.
    if (!canBuy || !pendingTier || !acceptsTerms || !acceptsActivation) return;
    setIsLoading(true);
    try {
      const { url } = await initializeSubscription({
        tier: pendingTier,
        interval: billingInterval,
        venueId: venue.id,
        consent: {
          termsVersion: TERMS_VERSION,
          acceptedAt: new Date().toISOString(),
          immediateActivation: true,
        },
      });
      if (!url) throw new Error('Could not start checkout. Please try again.');
      window.location.href = url;
    } catch (err) {
      showError(err.message || 'Could not start checkout. Please try again.');
      setIsLoading(false);
    }
  };

  const pendingPlan = PLANS.find((plan) => plan.key === pendingTier);

  if (pendingPlan) {
    return (
      <CheckoutReview
        plan={pendingPlan}
        venue={venue}
        currentTier={currentTier}
        billingInterval={billingInterval}
        isLoading={isLoading}
        onBack={() => setPendingTier(null)}
        onConfirm={handleConfirm}
      />
    );
  }

  return (
    <div>
      <div className="mb-10 text-center">
        <BillingToggle
          billingInterval={billingInterval}
          onChange={setBillingInterval}
        />
      </div>

      <div
        className={`grid grid-cols-1 gap-6 pt-4 lg:items-center ${
          plans.length > 2 ? 'lg:grid-cols-3' : 'mx-auto max-w-4xl lg:grid-cols-2'
        }`}
      >
        {plans.map((plan) => (
          <PricingCard
            key={plan.key}
            plan={plan}
            billingInterval={billingInterval}
            currentTier={currentTier}
            isDisabled={!canBuy}
            onSelect={handleSelect}
          />
        ))}
      </div>

      <p className="mt-10 text-center font-mono text-xs text-white/50">
        Prices in ZAR. No VAT charged. Cancel anytime. Payments secured by
        Paystack.
        {currentTier && (
          <>
            {' '}
            Downgrades aren&apos;t self-serve yet —{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=BarHop%20Downgrade%20Request`}
              className="font-bold text-brand-orange hover:underline"
            >
              email support
            </a>{' '}
            and we&apos;ll switch you over.
          </>
        )}
      </p>
    </div>
  );
}

export default PricingMatrix;
