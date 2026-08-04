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

// Public Terms & Conditions at /terms.
//
// Drafted in plain language on purpose (CPA s22): most BarHop customers
// are small independent venues, not enterprise legal departments. Every
// clause that limits our liability, shifts risk, or requires an indemnity
// sits inside a <Callout> rather than running prose, because CPA s49
// requires those to be drawn to the customer's attention conspicuously.

const SECTIONS = [
  { id: 'who-we-are', title: '1. Who We Are' },
  { id: 'acceptance', title: '2. Accepting These Terms' },
  { id: 'account', title: '3. Your Account and Verification' },
  { id: 'the-service', title: '4. The Service' },
  { id: 'billing', title: '5. Subscriptions, Billing and Renewal' },
  { id: 'activation', title: '6. Activation and Delivery' },
  { id: 'cancellation', title: '7. Cancellation and Fixed Terms' },
  { id: 'your-content', title: '8. Your Content and the Licence You Grant Us' },
  { id: 'alcohol', title: '9. Alcohol Advertising (ARB Code)' },
  { id: 'adult-content', title: '10. Adult Content and FPB Classification' },
  { id: 'acceptable-use', title: '11. Acceptable Use' },
  { id: 'availability', title: '12. Service Availability' },
  { id: 'liability', title: '13. Limitation of Liability' },
  { id: 'indemnity', title: '14. Indemnity' },
  { id: 'suspension', title: '15. Suspension and Termination' },
  { id: 'ip', title: '16. Our Intellectual Property' },
  { id: 'privacy', title: '17. Privacy and Data Protection' },
  { id: 'changes', title: '18. Changes to These Terms' },
  { id: 'law', title: '19. Governing Law and Disputes' },
  { id: 'contact', title: '20. How to Contact Us' },
];

const DOC_LINK =
  'font-medium text-black underline underline-offset-4 hover:text-gray-600';

function Terms() {
  return (
    <LegalPage
      title="Terms & Conditions"
      current="/terms"
      intro={
        <>
          <p>
            These terms are the agreement between you — the venue, business or
            promoter subscribing to BarHop — and{' '}
            {PLATFORM_LEGAL.providerName}. They govern your use of the BarHop
            Creator platform, the business dashboard, and everything you publish
            through them to the BarHop consumer app.
          </p>
          <p>
            We have written them in plain language deliberately. If any part is
            unclear, email us at{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={DOC_LINK}>
              {SUPPORT_EMAIL}
            </a>{' '}
            before you subscribe and we will explain it.
          </p>
        </>
      }
      sections={SECTIONS}
    >
      <Section id="who-we-are" title="1. Who We Are">
        <p>
          The BarHop Creator platform is operated by{' '}
          {PLATFORM_LEGAL.providerName} ({PLATFORM_LEGAL.legalStatus}),
          registration number {PLATFORM_LEGAL.cipcRegistrationNumber},
          registered at {PLATFORM_LEGAL.physicalAddress}, South Africa.
        </p>
        <p>
          Our full statutory disclosures under section 43 of the Electronic
          Communications and Transactions Act 25 of 2002 (“ECTA”) — including
          our contact details, service description, payment terms and delivery
          policy — are published on our{' '}
          <Link to="/legal" className={DOC_LINK}>
            Legal Information
          </Link>{' '}
          page.
        </p>
      </Section>

      <Section id="acceptance" title="2. Accepting These Terms">
        <p>
          You accept these terms when you create a BarHop Creator account, and
          again each time you subscribe to a paid plan — the checkout screen
          asks you to confirm that you have read them before payment is taken.
        </p>
        <p>
          If you are agreeing on behalf of a company, close corporation, trust
          or partnership, you confirm that you are authorised to bind that
          entity. In these terms, “you” then means that entity.
        </p>
      </Section>

      <Section id="account" title="3. Your Account and Verification">
        <p>
          You must give us accurate, current and complete information when you
          register, and keep it up to date. You are responsible for everything
          done under your account, including by your staff.
        </p>
        <p>
          Before your account can transact, we verify your business. This
          typically involves:
        </p>
        <List>
          <Item term="Business identity">
            your registered name and CIPC registration number, matched against
            the public register.
          </Item>
          <Item term="Director or owner identity">
            South African ID or passport details for the responsible person, as
            required by the Financial Intelligence Centre Act 38 of 2001
            (“FICA”).
          </Item>
          <Item term="Banking details">
            verified through our payment partner, Paystack, so that payouts and
            deposit captures can be routed correctly.
          </Item>
          <Item term="Trading legitimacy">
            for licensed premises, we may ask to see a valid provincial liquor
            licence.
          </Item>
        </List>
        <p>
          We may refuse, suspend or close an account where verification cannot
          be completed, where the information given is inaccurate, or where we
          reasonably suspect fraud.
        </p>
      </Section>

      <Section id="the-service" title="4. The Service">
        <p>
          BarHop is a software subscription. We give you a hosted dashboard from
          which you can publish a venue card into the BarHop consumer app,
          manage reservations and guest lists, and see analytics on how
          consumers interact with your venue. Which of those features you get
          depends on your plan — the full breakdown is on our{' '}
          <Link to="/pricing" className={DOC_LINK}>
            Pricing
          </Link>{' '}
          page.
        </p>
        <Callout tone="risk" title="What we do not promise">
          <p>
            BarHop is an advertising and operations platform, not a guarantee of
            business results. We do not promise any particular number of
            impressions, matches, bookings, walk-ins or revenue. Consumer
            behaviour is outside our control.
          </p>
        </Callout>
        <p>
          We improve the platform continuously. We may add, change or remove
          features, but we will not materially reduce the features of a plan you
          have already paid for during that paid period without telling you
          first and offering you a pro-rata refund of the affected period.
        </p>
      </Section>

      <Section id="billing" title="5. Subscriptions, Billing and Renewal">
        <List>
          <Item term="Prices">
            all prices are in South African Rand and are the prices shown on our{' '}
            <Link to="/pricing" className={DOC_LINK}>
              Pricing
            </Link>{' '}
            page at the time you subscribe.
          </Item>
          <Item term="VAT">
            {PLATFORM_LEGAL.providerName} is not a registered VAT vendor. No VAT
            is charged on your subscription and no input tax may be claimed on
            it.
          </Item>
          <Item term="Billing in advance">
            subscriptions are billed in advance — monthly on the same day each
            month, or annually on the same date each year.
          </Item>
          <Item term="Automatic renewal">
            subscriptions renew automatically until you cancel. You can cancel
            auto-renewal yourself at any time from the billing portal in your
            dashboard.
          </Item>
          <Item term="Payments">
            all payments are processed by Paystack. We never see or store your
            full card number.
          </Item>
          <Item term="Failed payments">
            if a payment fails we will retry and notify you. Your account enters
            a 7-day grace period; if payment is still outstanding after that, we
            suspend the account and stop serving your venue into the consumer
            swipe stack until the balance is settled.
          </Item>
          <Item term="Price changes">
            we will give you at least 30 days’ written notice before any price
            increase. It takes effect at your next renewal, and you may cancel
            before then if you do not accept it.
          </Item>
        </List>
      </Section>

      <Section id="activation" title="6. Activation and Delivery">
        <p>
          Your subscription is delivered digitally. The moment your payment is
          authorised by Paystack, we provision your dashboard, unlock the
          features of your plan, publish your venue card, and email your
          invoice. Full details of the delivery timeline and what happens if
          provisioning fails are set out in the{' '}
          <Link to="/legal#delivery" className={DOC_LINK}>
            delivery and fulfilment policy
          </Link>
          .
        </p>
      </Section>

      <Section id="cancellation" title="7. Cancellation and Fixed Terms">
        <p>
          Our full cancellation and refund terms — including your statutory
          cooling-off rights and how we calculate any early-termination charge —
          are set out in the{' '}
          <Link to="/refunds" className={DOC_LINK}>
            Refund &amp; Cancellation Policy
          </Link>
          , which forms part of these terms. In summary:
        </p>
        <List>
          <Item term="Monthly plans">
            cancel any time. Cancellation takes effect at the end of the billing
            month you have already paid for. Part-months are not refunded.
          </Item>
          <Item term="Annual plans">
            run for the 12-month term you paid for. If you are a natural person
            (a sole proprietor trading in your own name), section 14 of the
            Consumer Protection Act 68 of 2008 (“CPA”) lets you cancel early on
            20 business days’ written notice, subject to a reasonable
            cancellation charge.
          </Item>
        </List>
        <Callout title="If you are a registered company, close corporation or trust">
          <p>
            Section 14 of the CPA does not apply to transactions between
            juristic persons, regardless of turnover. If you subscribe through a
            registered entity rather than in your own name, the early-exit right
            described above is not available to you and your annual plan runs to
            the end of its term. You can still cancel auto-renewal at any time
            so that it does not renew.
          </p>
        </Callout>
      </Section>

      <Section
        id="your-content"
        title="8. Your Content and the Licence You Grant Us"
      >
        <p>
          Your logos, photographs, videos, menus, event listings and venue
          descriptions remain yours. We claim no ownership of them.
        </p>
        <p>
          To display them, we need your permission. You grant us a
          non-exclusive, worldwide, royalty-free licence to host, reproduce,
          resize, crop, transcode, compress and display your content within the
          BarHop apps and in our own marketing of the platform, for as long as
          your content is published. This licence exists so that we can operate
          the service — we cannot show your venue card without it.
        </p>
        <p>
          You confirm that you own or have licensed everything you upload,
          including rights to any music, photography and the likeness of any
          identifiable person appearing in it.
        </p>
        <p>
          When you delete content or close your account, we stop displaying it.
          Cached and backup copies may persist for a short period before being
          purged.
        </p>
      </Section>

      <Section id="alcohol" title="9. Alcohol Advertising (ARB Code)">
        <p>
          Any promotion of alcohol you publish through BarHop must comply with
          the Advertising Regulatory Board (“ARB”) Code of Advertising Practice
          and its alcohol-specific appendix, and with any conditions attached to
          your liquor licence.
        </p>
        <p>In practice this means your creative must not:</p>
        <List>
          <Item>target or appeal to people under the age of 18;</Item>
          <Item>
            suggest that alcohol contributes to social, sexual or professional
            success;
          </Item>
          <Item>
            encourage excessive, rapid or irresponsible consumption, including
            unlimited-drink promotions; or
          </Item>
          <Item>associate drinking with driving or operating machinery.</Item>
        </List>
        <p>
          BarHop automatically overlays the required responsible-drinking
          message on media uploaded through the dashboard. Creative you produce
          or distribute elsewhere remains your responsibility.
        </p>
        <Callout tone="risk" title="Responsibility for your advertising">
          <p>
            You are solely responsible for the legality of the promotional
            content you publish. If the ARB, a provincial liquor authority or
            any regulator takes action over content you supplied, that action —
            and any resulting cost — is yours, not ours.
          </p>
        </Callout>
      </Section>

      <Section
        id="adult-content"
        title="10. Adult Content and FPB Classification"
      >
        <p>
          If your venue is categorised as adult entertainment, additional rules
          apply. You warrant that any media you upload complies with the Films
          and Publications Act 65 of 1996 as amended, and that you hold any
          distributor registration the Film and Publication Board (“FPB”)
          requires for the content concerned.
        </p>
        <p>
          We may age-gate, classify, restrict or remove such content, and we
          restrict video uploads for adult-category venues until the necessary
          FPB documentation has been verified by our compliance desk.
        </p>
        <Callout tone="risk" title="Prohibited content">
          <p>
            Content depicting child sexual abuse, non-consensual sexual conduct,
            or explicit sexual conduct that degrades or incites harm is
            prohibited absolutely. We will remove it, terminate the account
            immediately without refund, and report it to the South African
            Police Service and the FPB as the law requires.
          </p>
        </Callout>
      </Section>

      <Section id="acceptable-use" title="11. Acceptable Use">
        <p>You agree not to:</p>
        <List>
          <Item>
            publish anything false, misleading, defamatory, discriminatory or
            unlawful, including events, prices or capacity you cannot honour;
          </Item>
          <Item>
            impersonate another venue, brand or person, or misrepresent your
            relationship with one;
          </Item>
          <Item>
            upload malware, or attempt to gain unauthorised access to the
            platform, another customer’s account, or consumer data;
          </Item>
          <Item>
            scrape, crawl, harvest or bulk-export data from the platform, or use
            automated means to interact with it other than through interfaces we
            provide;
          </Item>
          <Item>
            reverse-engineer, decompile or attempt to derive the source code of
            the platform, except to the extent that South African law expressly
            permits it;
          </Item>
          <Item>
            resell, sublicense or white-label the service without our written
            agreement; or
          </Item>
          <Item>
            use consumer data obtained through BarHop for any purpose other than
            fulfilling that consumer’s booking or visit — in particular, you may
            not add BarHop consumers to marketing lists without their separate
            consent.
          </Item>
        </List>
      </Section>

      <Section id="availability" title="12. Service Availability">
        <p>
          We target 99.5% monthly uptime for the dashboard and the consumer
          serving layer, measured excluding scheduled maintenance (which we
          announce in advance and schedule outside peak nightlife hours where
          possible) and outages caused by third parties outside our control.
        </p>
        <Callout tone="risk" title="Your remedy for downtime">
          <p>
            If we miss the 99.5% target in a calendar month, your sole and
            exclusive remedy is a service credit against your next invoice,
            calculated pro-rata for the period of unavailability. We are not
            liable for lost trade, missed bookings, cancelled events, wasted
            marketing spend or reputational harm arising from downtime.
          </p>
        </Callout>
      </Section>

      <Section id="liability" title="13. Limitation of Liability">
        <Callout tone="risk" title="Please read this clause carefully">
          <p>
            <strong>
              To the fullest extent the law allows, we are not liable to you for
              any indirect, incidental, special or consequential loss, or for
              loss of profits, revenue, goodwill, business opportunity,
              anticipated savings or data, however it arises.
            </strong>
          </p>
          <p>
            <strong>
              Our total liability to you for all claims arising in any 12-month
              period is limited to the total subscription fees you actually paid
              us in that period.
            </strong>
          </p>
          <p>
            Nothing in these terms excludes or limits liability that cannot
            lawfully be excluded — including liability for death or personal
            injury caused by our negligence, for fraud, or under section 61 of
            the Consumer Protection Act.
          </p>
        </Callout>
      </Section>

      <Section id="indemnity" title="14. Indemnity">
        <Callout tone="risk" title="You agree to cover certain third-party claims">
          <p>
            <strong>
              You indemnify us against any claim, penalty, fine or reasonable
              legal cost brought by a third party — including a regulator —
              arising from content you published through BarHop, from your
              breach of these terms, from your handling of consumer personal
              information, or from what actually happens at your venue.
            </strong>
          </p>
          <p>
            We will tell you promptly about any such claim, will not settle it
            without consulting you, and will give you reasonable assistance in
            defending it at your cost.
          </p>
        </Callout>
      </Section>

      <Section id="suspension" title="15. Suspension and Termination">
        <p>We may suspend or terminate your account if:</p>
        <List>
          <Item>your subscription is unpaid after the 7-day grace period;</Item>
          <Item>
            you materially breach these terms and, where the breach can be
            fixed, do not fix it within 7 days of us asking you to;
          </Item>
          <Item>
            verification or FICA checks fail, or we reasonably suspect fraud or
            money laundering; or
          </Item>
          <Item>
            we are required to do so by law, a regulator or our payment
            provider.
          </Item>
        </List>
        <p>
          For serious breaches — prohibited content, fraud, or attacks on the
          platform — we may suspend immediately and without notice.
        </p>
        <p>
          You may close your account at any time. On termination your venue card
          is unpublished, your licence to use the platform ends, and you may
          export your reservation data for 30 days before we delete it.
        </p>
      </Section>

      <Section id="ip" title="16. Our Intellectual Property">
        <p>
          The BarHop platform, its software, design, brand, logo and the
          matching algorithm behind the consumer swipe stack are ours and remain
          ours. Your subscription is a licence to use the service, not a
          transfer of any ownership in it.
        </p>
        <p>
          Aggregated, de-identified statistics derived from platform usage — the
          kind that cannot identify you, your venue or any consumer — may be
          used by us to operate, benchmark and improve the service.
        </p>
      </Section>

      <Section id="privacy" title="17. Privacy and Data Protection">
        <p>
          How we handle personal information is set out in our{' '}
          <Link to="/privacy" className={DOC_LINK}>
            Privacy Policy
          </Link>
          , which forms part of these terms.
        </p>
        <p>
          Where we share consumer personal information with you to fulfil a
          booking, you act as an independent responsible party under the
          Protection of Personal Information Act 4 of 2013 (“POPIA”) in respect
          of that information. You must process it lawfully, keep it secure, use
          it only to serve that guest, and not retain it longer than you need
          it.
        </p>
        <SubHeading>Information Officer</SubHeading>
        <p>
          POPIA requires you to have a registered Information Officer for your
          own business. That obligation is yours, not ours. Our Information
          Officer’s details appear on the{' '}
          <Link to="/legal#popia" className={DOC_LINK}>
            Legal Information
          </Link>{' '}
          page.
        </p>
      </Section>

      <Section id="changes" title="18. Changes to These Terms">
        <p>
          We may update these terms. For material changes we will give you at
          least 30 days’ notice by email and by notice in the dashboard, and the
          change takes effect at your next renewal. If you do not accept it, you
          may cancel before it takes effect and we will refund any unused
          prepaid period.
        </p>
        <p>
          Minor changes — clarifications, corrections and updates to our contact
          details — take effect when published here.
        </p>
      </Section>

      <Section id="law" title="19. Governing Law and Disputes">
        <p>
          These terms are governed by the law of the Republic of South Africa,
          and the South African courts have jurisdiction.
        </p>
        <p>
          Before going to court, please raise the dispute with us. Email{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className={DOC_LINK}>
            {SUPPORT_EMAIL}
          </a>{' '}
          and we will respond within 5 business days. {PLATFORM_LEGAL.disputeResolution}
        </p>
        <p>
          If the CPA applies to your transaction, nothing here takes away your
          right to refer a complaint to the National Consumer Commission or to
          approach the National Consumer Tribunal.
        </p>
      </Section>

      <Section id="contact" title="20. How to Contact Us">
        <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-6 text-[15px] leading-7">
          <p className="font-medium text-black">
            {PLATFORM_LEGAL.providerName}
          </p>
          <p>{PLATFORM_LEGAL.physicalAddress}</p>
          <p>
            Email:{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={DOC_LINK}>
              {SUPPORT_EMAIL}
            </a>
          </p>
          <p>
            Telephone:{' '}
            <a
              href={`tel:${PLATFORM_LEGAL.phone.replace(/\s/g, '')}`}
              className={DOC_LINK}
            >
              {PLATFORM_LEGAL.phone}
            </a>
          </p>
          <p className="text-gray-500">
            Registration No: {PLATFORM_LEGAL.cipcRegistrationNumber}
          </p>
        </div>
      </Section>
    </LegalPage>
  );
}

export default Terms;
