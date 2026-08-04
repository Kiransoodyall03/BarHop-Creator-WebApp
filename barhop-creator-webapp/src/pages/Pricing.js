import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckIcon } from '@heroicons/react/24/outline';
import {
  GradientLine,
  MarketingPage,
  MarketingSection,
  SegmentedRule,
  marketingButton,
} from '../components/ui/Marketing';
import { PLANS } from '../data/plans';
import { PLATFORM_LEGAL, SUPPORT_EMAIL } from '../data/platform';

// The PUBLIC pricing page at /pricing — no login, no verification gate.
//
// The subscriber-facing matrix lives in components/PricingMatrix.js: dark
// dashboard chrome, and its CTAs open a Paystack checkout. This page shares
// the PLANS data with it but not the component, because here the styling is
// light marketing chrome and every CTA points at /register instead.
//
// ECTA s43(1) requires the full price, inclusive of tax, to be available
// before a transaction. Since BarHop is not a VAT vendor, the VAT notice
// below is how we say so unambiguously (VAT Act s65) — corporate clients
// must not try to claim an input deduction that does not exist.

const FAQS = [
  {
    q: 'Can I change plans later?',
    a: 'Yes. Upgrades take effect immediately from your dashboard. Downgrades are handled by our support desk so we can time them to your billing date.',
  },
  {
    q: 'Is there a setup fee?',
    a: 'No. There are no setup fees, no per-seat charges and no hidden platform fees. Staff logins are unlimited on every tier.',
  },
  {
    q: 'How quickly does my venue go live?',
    a: 'Immediately. Your dashboard is provisioned and your venue card enters the consumer swipe stack the moment payment is authorised — and always within 24 hours.',
  },
  {
    q: 'What happens if I cancel?',
    a: 'You keep full access until the end of the period you have already paid for. Monthly plans can be cancelled from the billing portal at any time.',
  },
];

function PriceCard({ plan, isAnnual }) {
  return (
    <div
      data-testid={`public-plan-${plan.key}`}
      className={`relative flex flex-col rounded-2xl border bg-white p-8 transition ${
        plan.highlight
          ? 'border-brand-orange shadow-[0_20px_45px_rgba(0,0,0,0.18)] lg:z-10 lg:-translate-y-3 lg:scale-105'
          : 'border-brand-hairline hover:border-brand-pink'
      }`}
    >
      {plan.highlight && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-warm px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider text-white">
          Most Popular
        </span>
      )}

      <h3 className="font-display text-xl font-bold text-black">{plan.name}</h3>
      <p className="mt-1 font-mono text-sm text-brand-muted">{plan.tagline}</p>

      <div className="mt-6 flex items-baseline gap-1">
        <span
          data-testid={`public-price-${plan.key}`}
          className="font-display text-5xl font-bold tracking-tight text-black"
        >
          {isAnnual ? plan.priceAnnualPerMonth : plan.priceMonthly}
        </span>
        <span className="font-mono text-sm text-brand-muted">/mo</span>
      </div>
      <p className="mt-1 font-mono text-xs text-brand-muted">
        {isAnnual
          ? `Billed annually · ${plan.priceAnnualTotal}/yr`
          : `Billed monthly · ${plan.priceMonthly}/mo`}
      </p>
      <p className="mt-1 font-mono text-xs text-brand-muted">
        No VAT charged
      </p>

      <ul className="mt-8 flex-1 space-y-3 font-mono text-sm text-brand-muted">
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2">
            <CheckIcon
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                plan.highlight ? 'text-brand-orange' : 'text-brand-blue'
              }`}
              aria-hidden="true"
            />
            {feature}
          </li>
        ))}
      </ul>

      <Link
        to="/register"
        data-testid={`public-plan-cta-${plan.key}`}
        className={marketingButton(
          plan.highlight ? 'warm' : 'cool',
          'lg',
          'mt-8 w-full justify-center'
        )}
      >
        Get Started
      </Link>
    </div>
  );
}

function Pricing() {
  const [isAnnual, setIsAnnual] = useState(true);

  const tab = (active) =>
    `rounded-full px-5 py-2 font-display text-sm font-bold transition ${
      active ? 'bg-brand-warm text-white' : 'text-brand-muted hover:text-black'
    }`;

  return (
    <MarketingPage>
      <MarketingSection tone="light">
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center sm:gap-8">
          <SegmentedRule variant="cool" />
          <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-tight sm:text-4xl md:text-5xl lg:text-[3.5rem]">
            Own the night.
            <br />
            <GradientLine variant="warm">Grow your venue.</GradientLine>
          </h1>
          <p className="font-mono text-base leading-relaxed text-brand-muted sm:text-lg">
            Three tiers, in South African Rand, that scale with your venue.
            Cancel whenever you like — no lock-in, no loopholes.
          </p>
          <SegmentedRule variant="cool" />
        </div>

        <div className="mt-12 flex justify-center">
          <div className="inline-flex items-center rounded-full border border-brand-hairline bg-white p-1">
            <button
              type="button"
              data-testid="public-billing-annual"
              aria-pressed={isAnnual}
              onClick={() => setIsAnnual(true)}
              className={`${tab(isAnnual)} flex items-center gap-2`}
            >
              Annual
              <span className="rounded-full bg-brand-cool px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                2 Months Free
              </span>
            </button>
            <button
              type="button"
              data-testid="public-billing-monthly"
              aria-pressed={!isAnnual}
              onClick={() => setIsAnnual(false)}
              className={tab(!isAnnual)}
            >
              Monthly
            </button>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 pt-4 lg:grid-cols-3 lg:items-center">
          {PLANS.map((plan) => (
            <PriceCard key={plan.key} plan={plan} isAnnual={isAnnual} />
          ))}
        </div>

        {/* VAT Act s65: a price quoted to the public must be the full price
            payable. We are not a vendor, so we say so rather than leaving
            buyers to assume VAT is added at checkout. */}
        <div
          data-testid="vat-notice"
          className="mx-auto mt-12 max-w-3xl border-l-4 border-black bg-white p-6"
        >
          <p className="font-mono text-sm leading-relaxed text-brand-muted">
            <span className="font-bold text-black">
              {PLATFORM_LEGAL.providerName} is not a registered VAT vendor.
            </span>{' '}
            No VAT is charged on these prices and no input tax may be claimed on
            them. The amounts shown are the total amount payable, in South
            African Rand, billed in advance. There are no setup fees or hidden
            charges.
          </p>
        </div>

        <p className="mt-8 text-center font-mono text-sm text-brand-muted">
          Subscribing means accepting our{' '}
          <Link
            to="/terms"
            className="font-bold text-black underline underline-offset-4 hover:text-brand-pink"
          >
            Terms &amp; Conditions
          </Link>
          ,{' '}
          <Link
            to="/privacy"
            className="font-bold text-black underline underline-offset-4 hover:text-brand-pink"
          >
            Privacy Policy
          </Link>{' '}
          and{' '}
          <Link
            to="/refunds"
            className="font-bold text-black underline underline-offset-4 hover:text-brand-pink"
          >
            Refund Policy
          </Link>
          . Payments are secured by Paystack.
        </p>
      </MarketingSection>

      <MarketingSection tone="dark">
        <div className="mx-auto max-w-3xl">
          <SegmentedRule variant="warm" />
          <h2 className="mt-6 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Questions, answered
          </h2>
          <dl className="mt-10 space-y-8">
            {FAQS.map((faq) => (
              <div key={faq.q}>
                <dt className="font-display text-lg font-bold text-white">
                  {faq.q}
                </dt>
                <dd className="mt-2 font-mono text-base leading-relaxed text-white/70">
                  {faq.a}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-10 font-mono text-base text-white/70">
            Something we have not covered? Email{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-bold text-brand-orange hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>{' '}
            and a human will reply.
          </p>
        </div>
      </MarketingSection>
    </MarketingPage>
  );
}

export default Pricing;
