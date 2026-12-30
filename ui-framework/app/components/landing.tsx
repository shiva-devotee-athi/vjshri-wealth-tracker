import { BadgeCheck, BellRing, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { APP_NAME } from './logo';
import { PLANS, rupees } from './ui';

/**
 * Advertising a deposit or savings-return scheme without registration is banned in India.
 * Enter your registration number here to show return figures publicly.
 */
export const REGISTRATION = '';

const FEATURES = [
  [BadgeCheck, 'Every payment verified', 'Report cash or bank payments. Each one is checked by the admin before it is recorded.'],
  [LayoutDashboard, 'Your own dashboard', 'See your 52 weeks at a glance, with paid dates for every entry.'],
  [BellRing, 'Timely reminders', 'In-app and email alerts tell you when a week is due.'],
  [ShieldCheck, 'Private and protected', 'Accounts are invite only, with an optional authenticator code.'],
] as const;

const STEPS = [
  ['Send a request', 'Choose a weekly amount and leave your contact details.'],
  ['Talk to us', 'The admin calls you and explains the terms before you join.'],
  ['Follow your plan', 'Activate your account and track each week online.'],
];

const FAQ = [
  ['How long is one cycle?', 'A cycle is 52 weeks, with one payment each week.'],
  ['How do I pay?', 'By bank transfer, a payment app or cash. You then report it in your account with proof or a note.'],
  ['Can anyone create an account?', 'No. Send a joining request and the admin will contact you. Accounts are by invitation.'],
  ['What if I miss a week?', 'Late interest may apply under the plan terms, which are explained before you join.'],
];

const structured = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })),
});

export function Landing() {
  return (
    <>
      <section className="page" aria-labelledby="how">
        <h2 id="how">How membership works</h2>
        <ol className="cards">
          {STEPS.map(([title, text]) => <li key={title} className="card"><h3>{title}</h3><p>{text}</p></li>)}
        </ol>
        <h2>Why members choose us</h2>
        <div className="cards">
          {FEATURES.map(([Icon, title, text]) => (
            <article key={title} className="card"><Icon className="feature" aria-hidden /><h3>{title}</h3><p>{text}</p></article>
          ))}
        </div>
        <h2>Weekly plans</h2>
        <div className="table">
          <table>
            <thead><tr><th>Each week</th><th className="num">Paid in over 52 weeks</th></tr></thead>
            <tbody>
              {PLANS.map((p) => <tr key={p}><td>{rupees(p)}</td><td className="num">{rupees(p * 52)}</td></tr>)}
            </tbody>
          </table>
        </div>
        <h2>Common questions</h2>
        <div className="prose">
          {FAQ.map(([q, a]) => <details key={q} className="card faq"><summary>{q}</summary><p>{a}</p></details>)}
        </div>
        <p><a className="btn" href="#join">Ask to join</a></p>
      </section>
      <footer className="footer">
        <p><strong>{APP_NAME}</strong></p>
        <p>{REGISTRATION ? `Registration no. ${REGISTRATION}. ` : ''}Terms are confirmed by the admin before you join. This page is not an offer of returns or credit.</p>
      </footer>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structured }} />
    </>
  );
}
