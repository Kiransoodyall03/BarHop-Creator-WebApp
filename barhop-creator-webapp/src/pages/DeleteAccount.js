import React from 'react';
import { Link } from 'react-router-dom';
import { Item, LegalPage, List, Section } from '../components/ui/Legal';
import { SUPPORT_EMAIL } from '../data/platform';

// The web account-deletion page Google Play requires for the BarHop consumer
// app (Play Console > Data safety > account deletion URL). The in-app path
// calls the deleteMyAccount function; this page covers people without the app.

const SECTIONS = [
  { id: 'in-app', title: '1. Delete in the app' },
  { id: 'by-email', title: '2. Delete without the app' },
  { id: 'what-goes', title: '3. What is deleted' },
  { id: 'what-stays', title: '4. What is kept' },
];

const DOC_LINK =
  'font-medium text-black underline underline-offset-4 hover:text-gray-600';

const REQUEST_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
  'Delete my BarHop account'
)}&body=${encodeURIComponent(
  'Please delete my BarHop account.\n\nEmail address I sign in with: \n'
)}`;

function DeleteAccount() {
  return (
    <LegalPage
      title="Delete your BarHop account"
      current="/delete-account"
      intro={
        <p>
          You can delete your BarHop app account and its data at any time. See
          our{' '}
          <Link to="/privacy" className={DOC_LINK}>
            Privacy Policy
          </Link>{' '}
          for how we use your data.
        </p>
      }
      sections={SECTIONS}
    >
      <Section id="in-app" title="1. Delete in the app">
        <p>
          Open BarHop, go to <strong>Profile</strong>, then{' '}
          <strong>Account Settings</strong>, and tap{' '}
          <strong>Delete account</strong>. If your version has no Account
          Settings, scroll to the bottom of <strong>Profile</strong> and tap{' '}
          <strong>Delete account</strong> there. Your account is deleted
          straight away.
        </p>
        <p>
          If you pay for BarHop Pro, cancel it first. On Android: Play Store
          &gt; Payments &amp; subscriptions. On iPhone: Settings &gt; your name
          &gt; Subscriptions. Deleting your account does not stop the
          subscription.
        </p>
      </Section>

      <Section id="by-email" title="2. Delete without the app">
        <p>
          <a href={REQUEST_MAILTO} className={DOC_LINK}>
            Email {SUPPORT_EMAIL}
          </a>{' '}
          from the email address you sign in with, asking us to delete your
          account. We confirm it is you, delete the account within 30 days and
          tell you when it is done.
        </p>
      </Section>

      <Section id="what-goes" title="3. What is deleted">
        <List>
          <Item>Your login, profile, profile photo and date of birth.</Item>
          <Item>Your photos, the visits and nights BarHop recorded, and your Wrapped recaps.</Item>
          <Item>Your swipes, likes, taste profile, itineraries and friend code.</Item>
          <Item>Your friendships and night links. You leave every squad you were in.</Item>
        </List>
      </Section>

      <Section id="what-stays" title="4. What is kept">
        <List>
          <Item>
            Messages you sent in squad chats stay for the other members, shown
            as sent by &quot;Deleted user&quot;.
          </Item>
          <Item>
            Venue statistics that never named you (counts of swipes and
            matches).
          </Item>
          <Item>
            Likes and reports you gave on other people&apos;s photos, which
            hold only an anonymous account number.
          </Item>
          <Item>
            Purchase records Google Play, Apple and our payments provider must keep by
            law.
          </Item>
        </List>
      </Section>
    </LegalPage>
  );
}

export default DeleteAccount;
