import React from 'react';
import { Link } from 'react-router-dom';
import { LEGAL_LINKS, LEGAL_LAST_UPDATED } from '../../data/platform';
import { MarketingPage } from './Marketing';

// The shared shell for the four public legal documents (/privacy, /terms,
// /refunds, /legal).
//
// The page sits inside the marketing chrome — white sticky nav with the
// Legal dropdown, full footer — so every document can be reached from
// every other document and from the landing page. The document BODY,
// however, is deliberately NOT wired to the brand tokens: a policy has to
// read as a plain, professional black-and-white document, so everything
// below the chrome uses explicit neutral gray/black/white classes only.
//
// Import from react-router-dom is limited to <Link> to match the
// constraint Marketing.js documents.

// A numbered document section. `id` anchors it from the contents list.
export function Section({ id, title, children }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="mt-12 text-xl font-semibold text-black">{title}</h2>
      <div className="mt-4 space-y-4 text-[15px] leading-7 text-gray-700">
        {children}
      </div>
    </section>
  );
}

// A subheading inside a Section.
export function SubHeading({ children }) {
  return (
    <h3 className="pt-2 text-base font-semibold text-black">{children}</h3>
  );
}

export function List({ children }) {
  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-gray-400">
      {children}
    </ul>
  );
}

// Bold lead-in for a list item: <Item term="Account data">…</Item>
export function Item({ term, children }) {
  return (
    <li>
      {term && <span className="font-medium text-gray-900">{term}</span>}
      {term && ' — '}
      {children}
    </li>
  );
}

// CPA s49 requires that any clause limiting our liability, transferring
// risk onto the customer, or requiring an indemnity be drawn to the
// customer's attention in a conspicuous manner. A bordered, bold-titled
// block is how we discharge that — never bury these in running prose.
export function Callout({ title, children, tone = 'notice' }) {
  const border = tone === 'risk' ? 'border-black' : 'border-gray-300';
  return (
    <div className={`my-6 border-l-4 ${border} bg-gray-50 p-5`}>
      {title && (
        <p className="text-xs font-bold uppercase tracking-[0.15em] text-black">
          {title}
        </p>
      )}
      <div className="mt-2 space-y-3 text-[15px] leading-7 text-gray-800">
        {children}
      </div>
    </div>
  );
}

// Plain definition table used for the ECTA s43 disclosure grid.
export function InfoRow({ label, value }) {
  return (
    <div className="grid gap-1 border-b border-gray-200 py-3 sm:grid-cols-[220px_1fr] sm:gap-4">
      <dt className="text-[15px] font-medium text-black">{label}</dt>
      <dd className="text-[15px] leading-7 text-gray-700">{value}</dd>
    </div>
  );
}

// Links to the other three legal documents plus the landing page. Rendered
// at both the top and the bottom of every document so a reader (or a
// Paystack reviewer) can always move sideways without scrolling back.
function CrossLinks({ current }) {
  const others = LEGAL_LINKS.filter((link) => link.to !== current);
  return (
    <nav
      aria-label="Other legal documents"
      data-testid="legal-crosslinks"
      className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-gray-200 py-4 text-sm"
    >
      {others.map((link) => (
        <Link
          key={link.to}
          to={link.to}
          data-testid={`legal-crosslink-${link.to.slice(1)}`}
          className="text-gray-600 underline-offset-4 transition hover:text-black hover:underline"
        >
          {link.label}
        </Link>
      ))}
      <Link
        to="/"
        data-testid="legal-crosslink-home"
        className="ml-auto font-medium text-black underline-offset-4 hover:underline"
      >
        Back to home
      </Link>
    </nav>
  );
}

// `sections` is [{ id, title }] — it drives the contents list. Render the
// matching <Section> elements as children, in the same order.
export function LegalPage({
  title,
  current,
  lastUpdated = LEGAL_LAST_UPDATED,
  intro,
  sections = [],
  children,
}) {
  return (
    <MarketingPage>
      <div className="bg-white text-gray-700">
        <main className="mx-auto max-w-3xl px-6 pb-24" data-testid="legal-page">
          <div className="border-b border-gray-200 py-12">
            <h1 className="text-3xl font-bold tracking-tight text-black sm:text-4xl">
              {title}
            </h1>
            <p className="mt-4 text-sm text-gray-500">
              Last updated: {lastUpdated}
            </p>
            {intro && (
              <div className="mt-6 space-y-4 text-[15px] leading-7 text-gray-700">
                {intro}
              </div>
            )}
          </div>

          <div className="pt-6">
            <CrossLinks current={current} />
          </div>

          {sections.length > 0 && (
            <nav aria-label="Table of contents" className="py-10">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-400">
                Contents
              </p>
              <ol className="mt-4 space-y-2 text-[15px]" data-testid="legal-toc">
                {sections.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="text-gray-600 underline-offset-4 transition hover:text-black hover:underline"
                    >
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          {children}

          <div className="mt-16">
            <CrossLinks current={current} />
          </div>
        </main>
      </div>
    </MarketingPage>
  );
}
