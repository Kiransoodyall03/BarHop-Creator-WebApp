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
            friends and plan nights out.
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
        <p>This section covers the BarHop mobile app.</p>
        <List>
          <Item term="Account data">
            your email address and name, and your password if you sign up with
            email (stored by Google Firebase Authentication, not readable by
            us). On Android you can also sign in with Google instead.
          </Item>
          <Item term="Date of birth">
            used to confirm you are 18 or older. You cannot use the app if you
            are under 18.
          </Item>
          <Item term="Profile photo">
            optional. Any signed-in BarHop user can see it, the same way they
            can see your name.
          </Item>
          <Item term="Gender and dietary choices">
            optional. If you add them, we save them to your profile. We use your
            dietary choices to filter venues. Choices such as halal or kosher can
            suggest a religious belief, so add them only if you are happy for us
            to store them.
          </Item>
          <Item term="Swipes and likes">
            the venues you like or pass on, plus how you use each card (for
            example how long you look at it, or whether you open its details).
            We use this to learn your taste and rank what we show you next.
            This is automated profiling; it only affects which venues you see.
            You can clear your taste data and stop learning in the app.
          </Item>
          <Item term="LGBTQ+ venue interest">
            the app can infer from your swipes that you are interested in
            LGBTQ+ venues. POPIA treats this as special personal information
            (sexual life). It stays on your phone unless you explicitly agree
            to sync it to your account. You can withdraw that consent and
            delete it at any time in the app. It is never sent to our crash
            reporting, logs or swipe records.
          </Item>
          <Item term="Location">
            see “Location” below.
          </Item>
          <Item term="Visits and Wrapped">
            the venues you visit on a night out, with the night, the time you
            arrived and the time the visit was confirmed. Visits are recorded when you check in,
            or automatically if you turn on automatic nights (see below). We
            never store your raw coordinates in a visit. Our servers use your
            visits to build monthly and annual “Wrapped” recaps. Your recaps
            are private to you unless you choose to share a card.
          </Item>
          <Item term="Photos (memories)">
            photos you take in the app at a venue. You choose who sees each
            one: public, friends, squad, or only you. A public photo shows your
            name, profile photo, the venue and the night to any signed-in user.
            Other users can like or report photos. Photos reported by several
            users are hidden and reviewed by us. You can delete your photos.
          </Item>
          <Item term="Friends">
            your friend code, friend requests and accepted friends. If you turn
            on friend sharing, your accepted friends can see the venues you
            liked. It is off unless you turn it on.
          </Item>
          <Item term="Squads">
            the squads you create or join. Squad members can see each other’s
            names, profile photos, live location (see below), liked venues and
            chat messages. Members’ push tokens are stored on the squad so the
            app can notify the squad of new messages.
          </Item>
          <Item term="Night links">
            when you scan a friend’s QR code, the two of you are linked for
            that night so you can see each other’s night photos.
          </Item>
          <Item term="Leaderboard">
            if you post public photos, your name and profile photo may appear
            on the leaderboard of top posters.
          </Item>
          <Item term="Notifications">
            your Expo push token, so we can send you notifications. You can
            turn categories on or off in Profile, or turn notifications off in
            your phone settings.
          </Item>
          <Item term="Subscriptions">
            whether you have BarHop Pro and when it renews or ends. Payments are
            handled by Google Play on Android and by Apple on iPhone. We never
            see your card details.
          </Item>
          <Item term="Identity verification (when available)">
            if you choose to verify your identity, your ID document and a
            liveness check (a short face scan) are processed by our operator
            Didit. BarHop keeps only a yes/no result and when you were
            verified. We do not keep your ID images or face scan.
          </Item>
          <Item term="Communications">
            messages, feedback, and support requests you send us.
          </Item>
        </List>
        <Callout title="Location">
          <p>
            <strong>While the app is open.</strong> With your permission, the
            app uses your precise location while the Map, Itinerary or Profile
            screen is open. It saves your latest location on your profile and,
            if you are in an active squad, shares it live with your squad
            members. This stops when you leave those screens or close the app.
          </p>
          <p>
            <strong>Automatic nights (optional, background).</strong> Only if
            you turn on automatic nights and allow location “all the time”, your
            phone watches for when you arrive at listed venues, even when the
            app is closed. After about 15 minutes at a venue, it records a visit
            (the venue, the night and the times, never your coordinates). LGBTQ+
            and adult venues are never recorded automatically. You can turn
            automatic nights off at any time in your phone’s location settings
            for BarHop.
          </p>
          <p>Check-ins are always manual.</p>
        </Callout>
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
            with your permission, as described under “Location” in section 2.
            You can disable this at any time in your device settings.
          </Item>
          <Item term="Advertising">
            if you use the free version of the app, Google AdMob shows the ads.
            It receives device identifiers, your approximate location, the ads
            you see and tap, and crash and performance data. On Android this
            includes your device’s advertising ID, which you can reset or delete
            in your phone’s settings. On iPhone we do not track you across other
            companies’ apps and websites, we do not ask for permission to do so,
            and we ask Google for non-personalised ads only.
          </Item>
          <Item term="Crash reports">
            when the app crashes, a report with device and app details goes to
            Sentry. We have turned off Sentry’s default collection of personal
            information.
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
            run social features: squads, live squad location, chat, friends,
            night links, photos and the leaderboard;
          </Item>
          <Item>
            record visits and build your monthly and annual Wrapped recaps;
          </Item>
          <Item>send the push notifications you have left turned on;</Item>
          <Item>show ads in the free version of the app;</Item>
          <Item>
            process bookings, reservations and subscription payments,
            and send related confirmations and invoices;
          </Item>
          <Item>
            verify business identity and satisfy our FICA and anti-money
            laundering obligations before enabling payouts;
          </Item>
          <Item>
            count how often a venue’s card is seen, opened and liked, for venue
            dashboards — these show totals, never individual consumers;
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
            location access (including background location for automatic
            nights), push notifications, friend sharing, marketing
            communications, identity verification, and optional profile
            details, including gender and dietary choices. You may withdraw consent at any time.
          </Item>
          <Item term="Explicit consent (special personal information)">
            syncing your inferred LGBTQ+ venue interest, under section 27 of
            POPIA. Without your consent it never leaves your phone. You can
            withdraw consent and delete it in the app at any time.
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
          <Item term="Other BarHop users">
            only as section 2 describes and as your settings allow: your name
            and profile photo; your public photos; your live location, likes
            and chat messages with your squad; your likes with friends if you
            turn on friend sharing; and your night photos with people you link
            with by QR code. A Wrapped card is shared only if you share it.
          </Item>
          <Item term="Anonymous venue popularity">
            we show banded, anonymous popularity scores for venues. These are
            built from counts that cannot identify you.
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
            application hosting, database (Firestore), authentication (Firebase
            Auth, including Google sign-in), file storage for photos (Storage)
            and server functions (Cloud Functions). Some of this processing
            happens outside South Africa.
          </Item>
          <Item term="Google AdMob">
            ads in the free version of the mobile app. See “Advertising” in
            section 4 for what it receives.
          </Item>
          <Item term="Google Play Billing">
            payment for consumer subscriptions on Android. Google handles your card
            details; we never see them.
          </Item>
          <Item term="Apple In-App Purchase">
            payment for consumer subscriptions on iPhone. Apple handles your card
            details; we never see them.
          </Item>
          <Item term="Expo">
            delivery of push notifications to your phone, using your push
            token.
          </Item>
          <Item term="Sentry">
            crash and error reports, with default personal-information
            collection turned off.
          </Item>
          <Item term="Didit (when available)">
            identity verification, if you choose to verify. Didit checks your ID
            and a liveness scan and tells us only whether you passed.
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
            management of consumer in-app subscription entitlements. It
            receives your purchase status, not your card details.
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
            for as long as your account is active. Section 12 explains what
            happens when you delete it.
          </Item>
          <Item term="FICA verification records">
            five years after the business relationship ends, as the Financial
            Intelligence Centre Act requires.
          </Item>
          <Item term="Financial and tax records">
            five years, as required by the Tax Administration Act and the
            Companies Act.
          </Item>
          <Item term="Swipes">
            venues you passed on are deleted automatically 18 months after your
            last swipe on them. Likes, and venues you passed on three times or
            more, are kept until you delete your account.
          </Item>
          <Item term="Taste profile">
            deleted automatically 12 months after it was last updated, or
            straight away if you delete your taste data in the app.
          </Item>
          <Item term="Squad “seen” lists">
            the venues your squad has already seen are deleted after 30 days.
          </Item>
          <Item term="Venue popularity">
            the hashed, anonymous data behind popularity scores is deleted 48
            to 72 hours after the night starts.
          </Item>
          <Item term="Night-link QR codes">
            expire after 10 minutes and work only once.
          </Item>
          <Item term="Visits, Wrapped recaps, photos, friends and profile">
            kept until you delete them or delete your account.
          </Item>
          <Item term="Identity verification">
            BarHop keeps only the yes/no result until you delete your account.
            We ask Didit to delete your ID images and face scan once the check
            is finished.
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
        <Callout title="Deleting your BarHop app account">
          <p>
            You can delete your account in the app (Profile → Account Settings
            → Delete account, or Profile → Delete account in older versions) or
            on the web at{' '}
            <Link to="/delete-account" className={DOC_LINK}>
              /delete-account
            </Link>
            . This deletes your account and the app data described in section
            2: your profile, profile photo, swipes and likes, taste profile,
            visits, Wrapped recaps, photos, friends, and your place in any
            squad.
          </p>
          <p>Some things may remain:</p>
          <List>
            <Item>
              anonymous, aggregated venue counts that cannot identify you;
            </Item>
            <Item>
              squad chat messages you sent, shown as from “Deleted user”;
            </Item>
            <Item>
              copies in our provider’s backups until they are overwritten; and
            </Item>
            <Item>records we must keep by law (see section 9).</Item>
          </List>
          <p>
            You can also stop specific processing without deleting your
            account: turn off location, automatic nights, friend sharing or
            notifications, delete your taste data, withdraw LGBTQ+ consent, or
            delete individual photos.
          </p>
        </Callout>
      </Section>

      <Section id="children" title="13. Children’s Privacy">
        <p>
          The Service is intended for users who are of legal age to access
          licensed venues in their jurisdiction — 18 or older in South Africa.
          The mobile app asks for your date of birth and blocks anyone under
          18. We do not knowingly collect personal information from children. If you
          believe a child has provided us with personal information, please
          contact us so we can delete it.
        </p>
      </Section>

      <Section id="international" title="14. International Transfers">
        <p>
          Our infrastructure runs on Google Cloud Platform, and some of our
          operators process data on servers outside South Africa. For app
          users this includes Google (Firebase, AdMob and Play Billing), Apple
          (In-App Purchase), RevenueCat, Expo, Sentry and, when available, Didit.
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
