import React from 'react';
import { Link } from 'react-router-dom';
import {
  Callout,
  InfoRow,
  Item,
  LegalPage,
  List,
  Section,
  SubHeading,
} from '../components/ui/Legal';
import { VISIBLE_PLANS } from '../data/plans';
import { PLATFORM_LEGAL, SUPPORT_EMAIL } from '../data/platform';

// Public Legal Information page at /legal.
//
// This is the ECTA s43 disclosure sheet. It previously lived only in
// Settings → Legal, behind the auth + verification gate, which meant no
// prospective customer (and no payment-provider reviewer) could see it
// before transacting — exactly the opposite of what s43 requires.
//
// It also carries the delivery/fulfilment policy (#delivery) and the PAIA
// manual (#paia). PLATFORM_LEGAL.paiaManualUrl points at that anchor.

const SECTIONS = [
  { id: 'provider', title: '1. Who You Are Contracting With' },
  { id: 'services', title: '2. Description of Services' },
  { id: 'pricing', title: '3. Price and Payment Terms' },
  { id: 'delivery', title: '4. Delivery and Fulfilment' },
  { id: 'cancellation', title: '5. Cancellation, Refunds and Cooling-Off' },
  { id: 'security', title: '6. Security and Privacy' },
  { id: 'complaints', title: '7. Complaints and Dispute Resolution' },
  { id: 'popia', title: '8. POPIA — Information Officer' },
  { id: 'paia', title: '9. PAIA Manual' },
  { id: 'regulatory', title: '10. Industry Codes We Operate Under' },
];

const DOC_LINK =
  'font-medium text-black underline underline-offset-4 hover:text-gray-600';

function Legal() {
  return (
    <LegalPage
      title="Legal Information"
      current="/legal"
      intro={
        <>
          <p>
            This page carries the disclosures that section 43 of the Electronic
            Communications and Transactions Act 25 of 2002 (“ECTA”) requires
            every South African online supplier to make available before you
            transact. It also sets out our delivery policy and our manual under
            the Promotion of Access to Information Act 2 of 2000 (“PAIA”).
          </p>
          <p>
            Nothing on this page is behind a login. You can read all of it
            before you spend anything.
          </p>
        </>
      }
      sections={SECTIONS}
    >
      <Section id="provider" title="1. Who You Are Contracting With">
        <dl className="mt-2">
          <InfoRow
            label="Registered name"
            value={PLATFORM_LEGAL.providerName}
          />
          <InfoRow label="Legal status" value={PLATFORM_LEGAL.legalStatus} />
          <InfoRow
            label="Registration number"
            value={PLATFORM_LEGAL.cipcRegistrationNumber}
          />
          <InfoRow
            label="Registered address"
            value={`${PLATFORM_LEGAL.physicalAddress}, South Africa`}
          />
          <InfoRow
            label="Email"
            value={
              <a href={`mailto:${SUPPORT_EMAIL}`} className={DOC_LINK}>
                {SUPPORT_EMAIL}
              </a>
            }
          />
          <InfoRow
            label="Telephone"
            value={
              <a
                href={`tel:${PLATFORM_LEGAL.phone.replace(/\s/g, '')}`}
                className={DOC_LINK}
              >
                {PLATFORM_LEGAL.phone}
              </a>
            }
          />
          <InfoRow label="Website" value={PLATFORM_LEGAL.websiteUrl} />
          <InfoRow
            label="VAT status"
            value="Not a registered VAT vendor. No VAT is charged on our services."
          />
        </dl>
        <p className="pt-4">
          The registered address above is the address at which legal documents
          and process may be served on us.
        </p>
      </Section>

      <Section id="services" title="2. Description of Services">
        <p>
          BarHop Creator is a subscription software service for hospitality
          venues. Subscribers get a hosted web dashboard from which they can:
        </p>
        <List>
          <Item term="Publish a venue card">
            images, video, description, opening hours and category, served into
            the BarHop consumer mobile app where users discover venues by
            swiping.
          </Item>
          <Item term="Manage reservations">
            VIP tables, guest lists and party bookings, on the Pro plan.
          </Item>
          <Item term="See analytics">
            impressions, swipe and match rates.
          </Item>
        </List>
        <p>
          The service is delivered entirely over the internet. There is no
          physical product, no installation media and nothing shipped to you.
        </p>
        <p>
          A full feature comparison by tier is on the{' '}
          <Link to="/pricing" className={DOC_LINK}>
            Pricing
          </Link>{' '}
          page.
        </p>
      </Section>

      <Section id="pricing" title="3. Price and Payment Terms">
        <p>
          Current subscription prices, in South African Rand, billed in advance:
        </p>
        <dl className="mt-2">
          {VISIBLE_PLANS.map((plan) => (
            <InfoRow
              key={plan.key}
              label={plan.name}
              value={`${plan.priceMonthly} per month, or ${plan.priceAnnualTotal} per year (${plan.priceAnnualPerMonth}/month equivalent).`}
            />
          ))}
        </dl>
        <Callout title="VAT">
          <p>
            {PLATFORM_LEGAL.providerName} is not a registered VAT vendor. The
            prices above are the total amount payable — no VAT is added at
            checkout, and no input tax may be claimed on them.
          </p>
        </Callout>
        <List>
          <Item term="Payment methods">
            card and instant EFT, processed by Paystack Payments South Africa.
            We never receive or store your full card number.
          </Item>
          <Item term="Billing cycle">
            monthly subscriptions recur on the same day each month; annual
            subscriptions on the same date each year. Both renew automatically
            until cancelled.
          </Item>
          <Item term="Currency">
            all amounts are in South African Rand (ZAR).
          </Item>
          <Item term="Additional costs">
            there are no setup fees, per-seat charges or hidden platform fees.
          </Item>
        </List>
      </Section>

      <Section id="delivery" title="4. Delivery and Fulfilment">
        <p>
          BarHop is a digital service. “Delivery” means the provisioning of your
          account, not the shipping of goods.
        </p>

        <SubHeading>What delivery consists of</SubHeading>
        <List>
          <Item>your business dashboard is provisioned and accessible;</Item>
          <Item>
            the features of your chosen tier are unlocked on your account;
          </Item>
          <Item>
            your venue card is published into the BarHop consumer app once we
            have approved the venue; and
          </Item>
          <Item>
            an invoice is emailed to the billing address on your account.
          </Item>
        </List>

        <SubHeading>When it happens</SubHeading>
        <p>
          Immediately. Provisioning is triggered the moment Paystack authorises
          your payment and typically completes within seconds. We check each new
          venue ourselves, so its card goes live only after we approve it.
        </p>
        <Callout title="Our delivery guarantee">
          <p>
            If a webhook is delayed, a third-party API is unavailable, or any
            other technical issue interrupts provisioning, your account will be
            fully activated <strong>within 24 hours</strong> of successful
            payment. You do not need to do anything — our team is alerted
            automatically.
          </p>
        </Callout>

        <SubHeading>If we cannot deliver</SubHeading>
        <p>
          Section 46 of ECTA requires a supplier to execute an order within 30
          days unless otherwise agreed. If a technical failure prevents us from
          provisioning your account at all, we will contact you, and you may
          cancel the transaction for a full refund. In any event, we refund the
          full amount within 30 days of the failed transaction, without you
          having to ask.
        </p>
        <p>
          Geographic scope: the dashboard is available anywhere with an internet
          connection. Venue cards are served to consumers in the regions BarHop
          currently operates in.
        </p>
      </Section>

      <Section
        id="cancellation"
        title="5. Cancellation, Refunds and Cooling-Off"
      >
        <p>
          Full terms are in our{' '}
          <Link to="/refunds" className={DOC_LINK}>
            Refund &amp; Cancellation Policy
          </Link>
          . In summary: you may cancel auto-renewal yourself at any time from
          the billing portal; access continues to the end of the period you have
          paid for; part-periods are not refunded.
        </p>
        <p>
          Your statutory cooling-off rights under ECTA section 44 and the
          circumstances in which section 42(2)(d) removes them — because we
          activate your workspace immediately, with your consent, at checkout —
          are explained in full in{' '}
          <Link to="/refunds#cooling-off" className={DOC_LINK}>
            section 4 of that policy
          </Link>
          .
        </p>
      </Section>

      <Section id="security" title="6. Security and Privacy">
        <List>
          <Item term="Payment security">
            card details are captured and tokenised by Paystack on their own
            PCI-DSS compliant infrastructure. They never touch our servers.
          </Item>
          <Item term="Transport security">
            all traffic to and from the platform is encrypted with TLS.
          </Item>
          <Item term="Access control">
            data is held in Google Cloud Platform (Firebase) and protected by
            per-account security rules, so one subscriber cannot read another’s
            records.
          </Item>
          <Item term="Personal information">
            how we collect, use and protect personal information is set out in
            our{' '}
            <Link to="/privacy" className={DOC_LINK}>
              Privacy Policy
            </Link>
            .
          </Item>
        </List>
      </Section>

      <Section id="complaints" title="7. Complaints and Dispute Resolution">
        <p>
          Raise any complaint with us first. Email{' '}
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
              'Formal complaint'
            )}`}
            className={DOC_LINK}
          >
            {SUPPORT_EMAIL}
          </a>
          . We acknowledge within 1 business day and respond substantively
          within 5 business days.
        </p>
        <p>{PLATFORM_LEGAL.disputeResolution}</p>
        <p>
          Where the Consumer Protection Act applies to your transaction, you may
          also refer a complaint to the National Consumer Commission, or
          approach the National Consumer Tribunal or a court of competent
          jurisdiction. We are not currently a member of any industry
          self-regulatory body with its own accredited ombud scheme for software
          services.
        </p>
      </Section>

      <Section id="popia" title="8. POPIA — Information Officer">
        <p>
          Under the Protection of Personal Information Act 4 of 2013 (“POPIA”),
          our Information Officer is responsible for how we handle personal
          information, for dealing with requests from data subjects, and for
          liaising with the Information Regulator.
        </p>
        <dl className="mt-2">
          <InfoRow
            label="Information Officer"
            value={PLATFORM_LEGAL.informationOfficer.name}
          />
          <InfoRow
            label="Email"
            value={
              <a
                href={`mailto:${PLATFORM_LEGAL.informationOfficer.email}`}
                className={DOC_LINK}
              >
                {PLATFORM_LEGAL.informationOfficer.email}
              </a>
            }
          />
          <InfoRow
            label="Postal address"
            value={PLATFORM_LEGAL.physicalAddress}
          />
        </dl>
        <p className="pt-4">
          You may also complain directly to the Information Regulator (South
          Africa), JD House, 27 Stiemens Street, Braamfontein, Johannesburg,
          2001.
        </p>
      </Section>

      <Section id="paia" title="9. PAIA Manual">
        <p>
          This section is our manual under section 51 of the Promotion of Access
          to Information Act 2 of 2000. It tells you what records we hold and
          how to ask for them.
        </p>

        <SubHeading>Contact for access requests</SubHeading>
        <p>
          {PLATFORM_LEGAL.informationOfficer.name},{' '}
          {PLATFORM_LEGAL.providerName}, {PLATFORM_LEGAL.physicalAddress}.
          Email{' '}
          <a
            href={`mailto:${PLATFORM_LEGAL.informationOfficer.email}?subject=${encodeURIComponent(
              '[PAIA] Request for access to records'
            )}`}
            className={DOC_LINK}
          >
            {PLATFORM_LEGAL.informationOfficer.email}
          </a>
          .
        </p>

        <SubHeading>Categories of records we hold</SubHeading>
        <List>
          <Item term="Company records">
            founding documents, CIPC filings, share register, board and
            shareholder records.
          </Item>
          <Item term="Financial records">
            accounting records, bank statements, tax returns, invoices, payment
            processor settlements and audit files.
          </Item>
          <Item term="Customer records">
            subscriber accounts, business profiles, verification and FICA
            documents, subscription and billing history, support correspondence.
          </Item>
          <Item term="Consumer records">
            end-user accounts of the BarHop consumer app, bookings, and
            interaction data.
          </Item>
          <Item term="Employee records">
            contracts of employment, payroll, leave and disciplinary records.
          </Item>
          <Item term="Operational records">
            platform source code, system and access logs, security records,
            supplier and service-provider agreements.
          </Item>
        </List>

        <SubHeading>Why we process personal information</SubHeading>
        <p>
          To run accounts and the service, take subscription payments, verify
          businesses, keep the platform safe and meet legal duties. The full
          list is in{' '}
          <Link to="/privacy#how-we-use" className={DOC_LINK}>
            section 5 of our Privacy Policy
          </Link>
          .
        </p>

        <SubHeading>Whose information we hold</SubHeading>
        <List>
          <Item term="App users">
            account, profile, location, activity, photo and message data
            (Privacy Policy section 2).
          </Item>
          <Item term="Venue owners and their businesses">
            identity, contact, banking and billing data (Privacy Policy section
            3).
          </Item>
        </List>

        <SubHeading>Who receives it</SubHeading>
        <p>
          Other users and venues as each person&apos;s settings and bookings
          allow, the operators who process data for us, and authorities where
          the law requires it. See{' '}
          <Link to="/privacy#sharing" className={DOC_LINK}>
            section 7
          </Link>{' '}
          and{' '}
          <Link to="/privacy#operators" className={DOC_LINK}>
            section 8
          </Link>{' '}
          of our Privacy Policy.
        </p>

        <SubHeading>Transfers outside South Africa</SubHeading>
        <p>
          Some of our operators process data on servers outside South Africa.
          See{' '}
          <Link to="/privacy#international" className={DOC_LINK}>
            section 14 of our Privacy Policy
          </Link>
          .
        </p>

        <SubHeading>Security measures</SubHeading>
        <p>
          Encryption in transit and at rest, access rules per account, and
          sensitive operations run only on our servers. See{' '}
          <Link to="/privacy#security" className={DOC_LINK}>
            section 10 of our Privacy Policy
          </Link>
          .
        </p>

        <SubHeading>The Information Regulator&apos;s PAIA guide</SubHeading>
        <p>
          The Information Regulator publishes a guide on how to use PAIA. You
          can get it from{' '}
          <a
            href="https://inforegulator.org.za"
            target="_blank"
            rel="noreferrer"
            className={DOC_LINK}
          >
            inforegulator.org.za
          </a>
          .
        </p>

        <SubHeading>Records available without a formal request</SubHeading>
        <p>
          Our Terms &amp; Conditions, Privacy Policy, Refund Policy, pricing and
          these legal disclosures are published on this website and may be read,
          downloaded and printed freely.
        </p>

        <SubHeading>How to request a record</SubHeading>
        <List>
          <Item>
            Submit a written request using Form 2 prescribed under PAIA, sent to
            the Information Officer at the address above.
          </Item>
          <Item>
            Give enough detail for us to identify the record, identify yourself,
            state the form of access you want, and give a contact address.
          </Item>
          <Item>
            If you are requesting the record to exercise or protect a right, say
            which right and how the record helps.
          </Item>
          <Item>
            We respond within 30 days. That period may be extended by a further
            30 days where the request covers a large volume of records; we will
            tell you if it is.
          </Item>
          <Item>
            The prescribed request and access fees under PAIA apply. We will
            quote you before doing any work that attracts a fee. Requests by a
            data subject for their own personal information carry no request
            fee.
          </Item>
        </List>

        <SubHeading>Grounds for refusal</SubHeading>
        <p>
          We may refuse access on the grounds set out in Chapter 4 of Part 3 of
          PAIA — most commonly to protect another person’s privacy, third-party
          commercial information, our own confidential commercial information,
          or records subject to legal privilege. If we refuse, we tell you why
          and explain how to appeal. You may lodge a complaint with the
          Information Regulator or apply to court.
        </p>
      </Section>

      <Section id="regulatory" title="10. Industry Codes We Operate Under">
        <List>
          <Item term="Advertising Regulatory Board (ARB)">
            promotional content published through BarHop must comply with the
            ARB Code of Advertising Practice, including its alcohol appendix.
            Venues must include the required responsible-drinking message in
            their own media.
          </Item>
          <Item term="Film and Publication Board (FPB)">
            content from adult-entertainment venues is subject to classification
            under the Films and Publications Act. We age-gate and restrict such
            content, and require FPB distributor documentation before enabling
            video for those venues.
          </Item>
          <Item term="Provincial liquor authorities">
            we may require sight of a valid liquor licence as proof that a
            licensed venue is trading lawfully before publishing it.
          </Item>
        </List>
        <p>
          The obligations these codes place on venue operators are set out in
          our{' '}
          <Link to="/terms" className={DOC_LINK}>
            Terms &amp; Conditions
          </Link>
          .
        </p>
      </Section>
    </LegalPage>
  );
}

export default Legal;
