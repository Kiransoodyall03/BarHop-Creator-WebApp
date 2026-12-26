import React from 'react';
import { Link } from 'react-router-dom';
import {
  Callout,
  Item,
  LegalPage,
  List,
  Section,
  SubHeading,
} from '../components/ui/Legal';
import { PLATFORM_LEGAL, SUPPORT_EMAIL } from '../data/platform';

// Public Refund & Cancellation Policy at /refunds.
//
// The load-bearing clause here is section 4: ECTA s44 gives a 7-day
// cooling-off right on electronic transactions, but s42(2)(d) removes it
// for services that began with the consumer's consent. BarHop provisions
// the workspace the instant Paystack clears, so the exclusion applies —
// but ONLY because we capture that consent explicitly at checkout. This
// page describes the right and the exclusion honestly; PricingMatrix.js
// is where the consent is actually obtained.

const SECTIONS = [
  { id: 'summary', title: '1. Summary' },
  { id: 'monthly', title: '2. Monthly Plans' },
  { id: 'annual', title: '3. Annual Plans and Fixed Terms' },
  { id: 'cooling-off', title: '4. Statutory Cooling-Off Rights' },
  { id: 'direct-marketing', title: '5. If You Signed Up After Direct Contact' },
  { id: 'defective', title: '6. If the Software Does Not Work' },
  { id: 'failed-delivery', title: '7. If We Fail to Activate Your Account' },
  { id: 'how-to-cancel', title: '8. How to Cancel' },
  { id: 'how-refunds-paid', title: '9. How Refunds Are Paid' },
  { id: 'disputes', title: '10. Disputes and Chargebacks' },
];

const DOC_LINK =
  'font-medium text-black underline underline-offset-4 hover:text-gray-600';

function Refunds() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      current="/refunds"
      intro={
        <>
          <p>
            This policy explains how to cancel a BarHop subscription, when you
            are entitled to money back, and how quickly we pay it. It forms part
            of our{' '}
            <Link to="/terms" className={DOC_LINK}>
              Terms &amp; Conditions
            </Link>
            .
          </p>
          <p>
            We would rather fix a problem than process a refund. If something is
            not working, email{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={DOC_LINK}>
              {SUPPORT_EMAIL}
            </a>{' '}
            first — most issues are resolved the same day.
          </p>
        </>
      }
      sections={SECTIONS}
    >
      <Section id="summary" title="1. Summary">
        <p>The short version:</p>
        <List>
          <Item term="Cancel any time">
            you can switch off auto-renewal yourself from the billing portal in
            your dashboard. No phone call, no retention script.
          </Item>
          <Item term="You keep what you paid for">
            cancelling stops the next charge. Your plan stays active until the
            end of the period you have already paid for.
          </Item>
          <Item term="Part-periods are not refunded">
            because the service is delivered continuously, we do not pro-rata
            refund an unused part of a month you have already started.
          </Item>
          <Item term="Broken software gets refunded">
            if the platform fails to do what we advertised and we cannot fix it,
            you get your money back.
          </Item>
        </List>
      </Section>

      <Section id="monthly" title="2. Monthly Plans">
        <p>
          Monthly subscriptions renew on the same day each month until
          cancelled.
        </p>
        <List>
          <Item>
            Cancel at any time. Cancellation takes effect at the end of the
            current billing month.
          </Item>
          <Item>
            You keep full access to your plan until that date, and your venue
            card stays published until then.
          </Item>
          <Item>
            The month already in progress is not refunded or pro-rated, because
            the service was available to you for that period.
          </Item>
          <Item>
            No cancellation fee applies to a monthly plan, ever.
          </Item>
        </List>
      </Section>

      <Section id="annual" title="3. Annual Plans and Fixed Terms">
        <p>
          Annual plans are discounted — you pay for ten months and receive
          twelve — in exchange for committing to a 12-month term. What happens
          if you want out early depends on who the customer is.
        </p>

        <SubHeading>If you upgrade during the year</SubHeading>
        <p>
          Your new plan starts the day you pay for it, at its full price, and
          your old plan stops. If you pay yearly, email us before you upgrade.
        </p>

        <SubHeading>If you subscribe as a natural person</SubHeading>
        <p>
          If you trade in your own name as a sole proprietor, section 14 of the
          Consumer Protection Act 68 of 2008 (“CPA”) applies. You may cancel
          the fixed term early by giving us 20 business days’ written notice,
          without giving a reason.
        </p>
        <p>
          We may charge a reasonable cancellation penalty. We calculate it in a
          single, transparent way:
        </p>
        <Callout title="How we calculate the early-termination charge">
          <p>
            We re-price the months you actually used at the standard monthly
            rate for your tier — the undiscounted rate — and deduct that from
            what you paid up front. Whatever remains is refunded to you.
          </p>
          <p className="text-gray-600">
            Example: you paid R14,970 for a year of Pro (a discount on the
            R1,497 monthly rate) and cancel after 4 months. We charge 4 × R1,497
            = R5,988 and refund R8,982.
          </p>
          <p>
            We never charge more than the amount you already paid, and we never
            charge for months after the notice period ends.
          </p>
        </Callout>

        <SubHeading>
          If you subscribe through a company, close corporation or trust
        </SubHeading>
        <Callout tone="risk" title="Section 14 does not apply to juristic persons">
          <p>
            Section 14(1) of the CPA expressly excludes transactions between
            juristic persons, regardless of annual turnover or asset value. If
            your subscription is in the name of a registered entity rather than
            a natural person, the 20-business-day early-exit right above is not
            available to you, and your annual plan runs to the end of its term.
          </p>
          <p>
            You may still switch off auto-renewal at any time so the plan does
            not renew, and you keep full access for the term you paid for. If
            you need to exit early, contact us — we consider requests
            case-by-case, but there is no statutory entitlement.
          </p>
        </Callout>
      </Section>

      <Section id="cooling-off" title="4. Statutory Cooling-Off Rights">
        <p>
          Section 44 of the Electronic Communications and Transactions Act 25 of
          2002 (“ECTA”) normally gives a consumer 7 days to cancel a transaction
          concluded electronically, without reason and without penalty, with any
          refund paid within 30 days.
        </p>
        <p>
          Section 42(2)(d) of the same Act removes that right for services that
          began, with the customer’s consent, before the 7 days elapsed.
        </p>
        <Callout tone="risk" title="How this affects your BarHop subscription">
          <p>
            <strong>
              BarHop is provisioned instantly. The moment your payment is
              authorised we create your workspace and unlock your plan features
              — the service has begun. Your venue card goes live once we have
              approved the venue.
            </strong>
          </p>
          <p>
            <strong>
              At checkout we therefore ask you to confirm, by ticking a box,
              that you want immediate activation and that you understand your
              7-day cooling-off right falls away once the workspace is live.
              Once you have given that consent and we have activated your
              account, the ECTA section 44 cooling-off period no longer applies
              to your subscription.
            </strong>
          </p>
          <p>
            If you do not want to give up that right, do not tick the box — and
            contact us instead, so we can arrange a delayed activation.
          </p>
        </Callout>
        <p>
          This exclusion is limited to the cooling-off right. It does not affect
          your rights under sections 5 to 9 of this policy, or any other right
          you have under South African law.
        </p>
      </Section>

      <Section
        id="direct-marketing"
        title="5. If You Signed Up After Direct Contact"
      >
        <p>
          If you subscribed as a result of direct marketing — a call, visit or
          unsolicited approach from us rather than finding BarHop yourself —
          section 16 of the CPA gives you a 5-business-day cooling-off period,
          and you may cancel within it without reason or penalty.
        </p>
        <p>
          Where both that right and the ECTA right could apply, we apply
          whichever gives you longer. Tell us the approach came from us and we
          will honour the direct-marketing right regardless of the activation
          consent described in section 4.
        </p>
      </Section>

      <Section id="defective" title="6. If the Software Does Not Work">
        <p>
          Section 55 of the CPA entitles you to a service that is reasonably
          suitable for its purpose and of good quality. If BarHop is materially
          defective — it will not load, core features of your plan do not
          function, or it does not do what we advertised — this is what happens:
        </p>
        <List>
          <Item term="Report it">
            email{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={DOC_LINK}>
              {SUPPORT_EMAIL}
            </a>{' '}
            describing the fault. We acknowledge within 1 business day.
          </Item>
          <Item term="We investigate">
            we have 7 business days to reproduce and fix it.
          </Item>
          <Item term="If we cannot fix it">
            you may cancel immediately and we refund the unused portion of your
            current period, pro-rated to the day the fault was reported. For an
            annual plan, no early-termination charge applies in this case.
          </Item>
          <Item term="Service credits">
            for faults that reduce but do not remove the service, we credit your
            next invoice pro-rata for the affected period.
          </Item>
        </List>
      </Section>

      <Section
        id="failed-delivery"
        title="7. If We Fail to Activate Your Account"
      >
        <p>
          Activation is normally instant and always within 24 hours — see the{' '}
          <Link to="/legal#delivery" className={DOC_LINK}>
            delivery and fulfilment policy
          </Link>
          .
        </p>
        <p>
          If a technical failure prevents us from provisioning your account at
          all, section 46 of ECTA applies: we will tell you, and you may cancel
          for a full refund. In any event we refund in full within 30 days of
          the failed transaction.
        </p>
      </Section>

      <Section id="how-to-cancel" title="8. How to Cancel">
        <List>
          <Item term="Self-serve (fastest)">
            open your dashboard, go to Settings → Billing, and switch off
            auto-renewal. It takes effect immediately and you will receive
            confirmation by email.
          </Item>
          <Item term="By email">
            write to{' '}
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                'Subscription cancellation request'
              )}`}
              className={DOC_LINK}
            >
              {SUPPORT_EMAIL}
            </a>{' '}
            from the address on the account. For an annual plan where the CPA
            20-business-day notice applies, the notice period starts on the day
            we receive your email.
          </Item>
        </List>
        <p>
          Keep the confirmation we send you. If you do not receive one within 1
          business day, assume the cancellation did not register and contact us.
        </p>
      </Section>

      <Section id="how-refunds-paid" title="9. How Refunds Are Paid">
        <List>
          <Item term="Same method">
            refunds go back to the card or account used for the original
            payment. We cannot redirect a refund elsewhere.
          </Item>
          <Item term="Timing">
            we initiate refunds within 5 business days of approving them.
            Paystack and your bank then typically take a further 5 to 10
            business days to post it. Statutory refunds are always made within
            the 30 days ECTA requires.
          </Item>
          <Item term="Currency">
            all refunds are in South African Rand, for the Rand amount
            originally charged. We are not responsible for currency conversion
            differences or fees applied by a foreign card issuer.
          </Item>
          <Item term="No VAT adjustment">
            {PLATFORM_LEGAL.providerName} is not a registered VAT vendor, so no
            VAT was charged and none is refunded.
          </Item>
        </List>
      </Section>

      <Section id="disputes" title="10. Disputes and Chargebacks">
        <p>
          If you disagree with a charge, contact us before disputing it with
          your bank. Email{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
              'Billing dispute'
            )}`}
            className={DOC_LINK}
          >
            {SUPPORT_EMAIL}
          </a>{' '}
          with your account name and the transaction date. We will review and
          respond within 5 business days.
        </p>
        <p>{PLATFORM_LEGAL.disputeResolution}</p>
        <p>
          A chargeback raised without contacting us first costs us a fee and
          usually takes longer to resolve than a direct refund. We may suspend
          an account with an open chargeback until it is settled. Nothing here
          limits your right to approach your bank, the National Consumer
          Commission or the courts.
        </p>
      </Section>
    </LegalPage>
  );
}

export default Refunds;
