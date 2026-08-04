import React from 'react';
import { Link } from 'react-router-dom';
import {
  Callout,
  Item,
  LegalPage,
  List,
  Section,
} from '../components/ui/Legal';
import { PLATFORM_LEGAL, SUPPORT_EMAIL } from '../data/platform';

// Public Privacy Policy at /privacy.
//
// BarHop sits on both sides of a two-sided marketplace, and this policy
// has to cover both:
//
//   * Consumers using the BarHop mobile app — profile, location, swipes,
//     bookings. We are the responsible party.
//   * Venue owners subscribing to BarHop Creator — ID numbers, CIPC
//     documents, banking details for Paystack subaccounts. Also us.
//
// Sections 2 through 4 are split along that line rather than merged,
// because the lawful basis and retention rules genuinely differ.

const DOC_LINK =
  'font-medium text-black underline underline-offset-4 hover:text-gray-600';

const SECTIONS = [
  { id: 'introduction', title: '1. Introduction' },
  { id: 'consumer-data', title: '2. Information We Collect — Consumers' },
  { id: 'business-data', title: '3. Information We Collect — Venue Businesses' },
  { id: 'automatic', title: '4. Information Collected Automatically' },
  { id: 'how-we-use', title: '5. How We Use Your Information' },
  { id: 'legal-basis', title: '6. Lawful Basis for Processing' },
  { id: 'sharing', title: '7. How We Share Information' },
  { id: 'operators', title: '8. Third-Party Operators' },
  { id: 'retention', title: '9. Data Retention' },
  { id: 'security', title: '10. Data Security' },
  { id: 'breach', title: '11. Data Breach Notification' },
  { id: 'your-rights', title: '12. Your Rights' },
  { id: 'children', title: '13. Children’s Privacy' },
  { id: 'international', title: '14. International Transfers' },
  { id: 'officer', title: '15. Information Officer' },
  { id: 'changes', title: '16. Changes to This Policy' },
  { id: 'contact', title: '17. Contact Us' },
];

function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy Policy"
      current="/privacy"
      intro={
        <>
          <p>
            This Privacy Policy explains how {PLATFORM_LEGAL.providerName}{' '}
            (“BarHop”, “we”, “us”, or “our”) collects, uses, and protects
            personal information across the BarHop consumer mobile application
            and the BarHop Creator business platform (together, the “Service”).
          </p>
          <p>
            We process personal information in accordance with the Protection of
            Personal Information Act 4 of 2013 (“POPIA”) and other applicable
            data-protection laws.
          </p>
        </>
      }
      sections={SECTIONS}
    >
      <Section id="introduction" title="1. Introduction">
        <p>
          We are committed to protecting your privacy and handling your personal
          information responsibly and transparently. By downloading, accessing,
          or using the Service, you acknowledge that you have read and
          understood this Privacy Policy.
        </p>
        <p>
          BarHop serves two distinct groups, and we act as the responsible party
          for both:
        </p>
        <List>
          <Item term="Consumers">
            people who use the BarHop mobile app to discover venues, match with
            friends and make bookings.
          </Item>
          <Item term="Venue businesses">
            bars, clubs, restaurants and promoters who subscribe to BarHop
            Creator to publish and manage their venue.
          </Item>
        </List>
        <p>
          Where the information we handle differs between the two, this policy
          says so explicitly.
        </p>
      </Section>

      <Section id="consumer-data" title="2. Information We Collect — Consumers">
        <List>
          <Item term="Account data">
            name, email address, phone number, and password when you create an
            account.
          </Item>
          <Item term="Profile data">
            optional details such as a profile photo, date of birth, and
            preferences.
          </Item>
          <Item term="Discovery activity">
            the venues you swipe on, match with, save or skip. We use this to
            rank what we show you next.
          </Item>
          <Item term="Squad and group data">
            the friends you group with for a night out, and group matches formed
            between you.
          </Item>
          <Item term="Bookings and reservations">
            venues, tables, events, and party details you reserve or interact
            with.
          </Item>
          <Item term="Payment information">
            processed securely by our third-party payment provider. We do not
            store full card numbers on our servers.
          </Item>
          <Item term="Communications">
            messages, feedback, and support requests you send us.
          </Item>
        </List>
      </Section>

      <Section
        id="business-data"
        title="3. Information We Collect — Venue Businesses"
      >
        <p>
          If you subscribe to BarHop Creator, we collect more than we do from
          consumers. Financial regulation requires it.
        </p>
        <List>
          <Item term="Business identity">
            registered and trading name, CIPC registration number, registered
            address, and business contact details.
          </Item>
          <Item term="Director and owner identity">
            full name, South African ID number or passport number, and date of
            birth for the responsible person — collected to satisfy verification
            obligations under the Financial Intelligence Centre Act 38 of 2001
            (“FICA”).
          </Item>
          <Item term="Verification documents">
            CIPC registration certificates, proof of address, liquor licences
            and, for adult-entertainment venues, Film and Publication Board
            distributor documentation.
          </Item>
          <Item term="Banking and payout data">
            bank name, branch code and account number, submitted to Paystack to
            create the subaccount that receives your payouts. These are
            transmitted to Paystack and are not retained in full on our own
            systems.
          </Item>
          <Item term="Tax details">
            VAT number where you supply one, held on your business record for
            your own accounting purposes.
          </Item>
          <Item term="Subscription and billing records">
            plan, billing interval, transaction history, invoices, and the
            record of your acceptance of our Terms at checkout.
          </Item>
          <Item term="Information Officer details">
            the name and contact details of your own POPIA Information Officer,
            where you provide them.
          </Item>
          <Item term="Venue content and location">
            venue address, geographic coordinates, photographs, video and
            descriptions you publish, and — where you link it — your Foursquare
            place identifier.
          </Item>
        </List>
        <Callout title="Venue location data">
          <p>
            We maintain a cached directory of venues by district, built partly
            from the Foursquare Places API. Where you link your venue to a
            Foursquare place, your owner-managed listing replaces the
            automatically generated entry. This concerns business premises, not
            individuals.
          </p>
        </Callout>
      </Section>

      <Section id="automatic" title="4. Information Collected Automatically">
        <List>
          <Item term="Device data">
            device model, operating system, unique device identifiers, browser
            and app version.
          </Item>
          <Item term="Usage data">
            features used, pages viewed, and interactions within the app or
            dashboard.
          </Item>
          <Item term="Location data">
            with your permission, approximate or precise location to help
            consumers discover nearby venues. You can disable this at any time
            in your device settings.
          </Item>
          <Item term="Log data">
            IP address, access times, and diagnostic information.
          </Item>
        </List>
      </Section>

      <Section id="how-we-use" title="5. How We Use Your Information">
        <p>We use personal information to:</p>
        <List>
          <Item>provide, operate, and maintain the Service;</Item>
          <Item>
            run the discovery and matching algorithm that decides which venues a
            consumer sees;
          </Item>
          <Item>
            process bookings, reservations, deposits and subscription payments,
            and send related confirmations and invoices;
          </Item>
          <Item>
            verify business identity and satisfy our FICA and anti-money
            laundering obligations before enabling payouts;
          </Item>
          <Item>
            produce aggregated, de-identified footfall and demographic analytics
            for venue dashboards — these show patterns, never individual
            consumers;
          </Item>
          <Item>
            communicate with you about your account, updates, and support
            enquiries;
          </Item>
          <Item>
            send marketing communications where you have consented (you may opt
            out at any time);
          </Item>
          <Item>detect, prevent, and address fraud, abuse, and security issues; and</Item>
          <Item>comply with legal obligations and enforce our terms.</Item>
        </List>
        <p>
          We do not sell personal information, and we do not use consumer
          discovery activity for any purpose other than operating and improving
          the Service.
        </p>
      </Section>

      <Section id="legal-basis" title="6. Lawful Basis for Processing">
        <p>
          POPIA requires a lawful justification for every processing activity.
          Ours are:
        </p>
        <List>
          <Item term="Consent">
            location access, marketing communications, and optional profile
            details. You may withdraw consent at any time.
          </Item>
          <Item term="Performance of a contract">
            operating your account, processing bookings, and billing your
            subscription.
          </Item>
          <Item term="Legal obligation">
            FICA identity verification, tax record-keeping, and responding to
            lawful requests from regulators.
          </Item>
          <Item term="Legitimate interests">
            fraud prevention, platform security, and product improvement —
            balanced against your rights and interests in each case.
          </Item>
        </List>
      </Section>

      <Section id="sharing" title="7. How We Share Information">
        <p>
          We do not sell your personal information. We share it only in the
          following circumstances:
        </p>
        <List>
          <Item term="Venues">
            when a consumer makes a booking, we share the details necessary to
            fulfil that reservation with the relevant venue. The venue then acts
            as an independent responsible party for that information and is
            contractually required to use it only to serve that guest.
          </Item>
          <Item term="Service providers">
            trusted operators who process data on our behalf under
            confidentiality obligations — see section 8.
          </Item>
          <Item term="Legal and safety">
            where required by law, regulation, legal process, or to protect the
            rights, property, or safety of BarHop, our users, or others.
          </Item>
          <Item term="Business transfers">
            in connection with a merger, acquisition, or sale of assets, subject
            to this policy.
          </Item>
        </List>
      </Section>

      <Section id="operators" title="8. Third-Party Operators">
        <p>
          POPIA calls a party that processes personal information on our behalf
          an “operator”. Each of ours is bound by a written agreement to process
          data only on our instructions and to keep it secure.
        </p>
        <List>
          <Item term="Google Cloud Platform / Firebase">
            application hosting, database, authentication, file storage and
            serverless functions.
          </Item>
          <Item term="Paystack Payments South Africa">
            payment processing, card tokenisation, subscription billing,
            subaccount creation and payouts. Card data is captured directly by
            Paystack on their PCI-DSS compliant infrastructure.
          </Item>
          <Item term="Cloudinary">
            storage, transformation and delivery of venue images and video.
          </Item>
          <Item term="Foursquare">
            venue place data used to build the district directory. We query
            their Places API for business premises information; we do not send
            them consumer personal information.
          </Item>
          <Item term="RevenueCat">
            management of consumer in-app subscription entitlements.
          </Item>
        </List>
      </Section>

      <Section id="retention" title="9. Data Retention">
        <p>
          We keep personal information only as long as we need it, then delete
          or anonymise it.
        </p>
        <List>
          <Item term="Account data">
            for as long as your account is active, and 30 days after you close
            it, to allow for accidental deletion and export.
          </Item>
          <Item term="FICA verification records">
            five years after the business relationship ends, as the Financial
            Intelligence Centre Act requires.
          </Item>
          <Item term="Financial and tax records">
            five years, as required by the Tax Administration Act and the
            Companies Act.
          </Item>
          <Item term="Consumer discovery activity">
            retained in identifiable form for 12 months, then aggregated and
            de-identified.
          </Item>
          <Item term="Support correspondence">
            three years from the date of last contact.
          </Item>
        </List>
        <p>
          Where a retention period is imposed on us by law, we cannot delete the
          record early even if you ask us to. We will tell you if that applies
          to your request.
        </p>
      </Section>

      <Section id="security" title="10. Data Security">
        <p>
          We apply technical and organisational measures appropriate to the
          sensitivity of what we hold:
        </p>
        <List>
          <Item term="Encryption">
            all traffic is encrypted in transit with TLS, and data at rest in
            Google Cloud is encrypted with AES-256.
          </Item>
          <Item term="Access control">
            role-based access, enforced by Firebase security rules, so one
            account cannot read another’s records and administrative functions
            are restricted to an explicit allowlist.
          </Item>
          <Item term="Payment isolation">
            we never receive, process or store full card numbers — Paystack
            tokenises them on their own systems.
          </Item>
          <Item term="Server-side enforcement">
            sensitive operations such as voucher redemption, subscription
            provisioning and payout routing run only in server-side functions,
            never in the browser.
          </Item>
          <Item term="Least privilege">
            staff access to production data is limited to those who need it and
            is logged.
          </Item>
        </List>
        <p>
          No method of transmission or storage is completely secure, and we
          cannot guarantee absolute security.
        </p>
      </Section>

      <Section id="breach" title="11. Data Breach Notification">
        <p>
          Section 22 of POPIA requires us to report a compromise of personal
          information. If we discover a breach that creates a real risk to you:
        </p>
        <List>
          <Item>
            we notify the Information Regulator as soon as reasonably possible,
            and in any event within 72 hours of becoming aware of it;
          </Item>
          <Item>
            we notify affected data subjects directly, in writing, without undue
            delay;
          </Item>
          <Item>
            the notice describes what happened, what information was involved,
            what we are doing about it, and what you can do to protect yourself;
            and
          </Item>
          <Item>
            we may delay notifying you only if a law enforcement agency tells us
            that notification would impede a criminal investigation.
          </Item>
        </List>
      </Section>

      <Section id="your-rights" title="12. Your Rights">
        <p>Subject to applicable law, you have the right to:</p>
        <List>
          <Item>access the personal information we hold about you;</Item>
          <Item>request correction of inaccurate or incomplete information;</Item>
          <Item>request deletion of your personal information;</Item>
          <Item>object to or restrict certain processing;</Item>
          <Item>withdraw consent where processing is based on consent;</Item>
          <Item>
            receive your information in a portable, machine-readable format; and
          </Item>
          <Item>lodge a complaint with a supervisory authority.</Item>
        </List>
        <p>
          To exercise any of these rights, contact us at{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className={DOC_LINK}>
            {SUPPORT_EMAIL}
          </a>
          . Business subscribers can also raise a deletion request directly from
          Settings → Legal in the dashboard. We respond within 30 days and may
          ask you to verify your identity first.
        </p>
        <p>
          In South Africa, you may also complain to the Information Regulator,
          JD House, 27 Stiemens Street, Braamfontein, Johannesburg, 2001.
        </p>
      </Section>

      <Section id="children" title="13. Children’s Privacy">
        <p>
          The Service is intended for users who are of legal age to access
          licensed venues in their jurisdiction — 18 or older in South Africa.
          We do not knowingly collect personal information from children. If you
          believe a child has provided us with personal information, please
          contact us so we can delete it.
        </p>
      </Section>

      <Section id="international" title="14. International Transfers">
        <p>
          Our infrastructure runs on Google Cloud Platform, and some of our
          operators process data on servers outside South Africa.
        </p>
        <p>
          Section 72 of POPIA permits a cross-border transfer where the
          recipient is bound by rules providing an adequate level of protection,
          where the transfer is necessary to perform our contract with you, or
          where you consent. We rely on written operator agreements imposing
          protections substantially similar to POPIA, and on the adequacy of the
          data-protection regimes in the destination jurisdictions.
        </p>
        <p>
          You may ask us which jurisdictions your information is processed in by
          writing to our Information Officer.
        </p>
      </Section>

      <Section id="officer" title="15. Information Officer">
        <p>
          Our Information Officer is responsible for our compliance with POPIA
          and handles all data subject requests:
        </p>
        <div className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-6 text-[15px] leading-7">
          <p className="font-medium text-black">
            {PLATFORM_LEGAL.informationOfficer.name}
          </p>
          <p>Information Officer, {PLATFORM_LEGAL.providerName}</p>
          <p>
            Email:{' '}
            <a
              href={`mailto:${PLATFORM_LEGAL.informationOfficer.email}`}
              className={DOC_LINK}
            >
              {PLATFORM_LEGAL.informationOfficer.email}
            </a>
          </p>
        </div>
        <p className="pt-4">
          Details of the records we hold and how to request access to them are
          in the{' '}
          <Link to="/legal#paia" className={DOC_LINK}>
            PAIA manual
          </Link>{' '}
          on our Legal Information page.
        </p>
      </Section>

      <Section id="changes" title="16. Changes to This Policy">
        <p>
          We may update this Privacy Policy from time to time. When we make
          material changes, we will update the “Last updated” date above and,
          where appropriate, notify you within the app or by email. Your
          continued use of the Service after changes take effect constitutes
          acceptance of the revised policy.
        </p>
      </Section>

      <Section id="contact" title="17. Contact Us">
        <p>
          If you have questions or concerns about this Privacy Policy or how we
          handle your personal information, please contact us:
        </p>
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

export default PrivacyPolicy;
