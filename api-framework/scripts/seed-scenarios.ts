// DEVELOPMENT ONLY: five finished weeks of collections for @demo.local users. Re-running rebuilds their data.
import './guard';
import { and, eq, inArray, like } from 'drizzle-orm';
import { env } from '../src/config/env';
import { db } from '../src/db/client';
import { lateCharges, leads, ledgerEntries, notifications, subscribers, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';
import { notify, notifyAdmins, type Notice } from '../src/lib/notify';
import { unpaidFor } from '../src/modules/ledger/late';
import { DEV_PASSWORD } from './dev-credentials';

// Amounts are rupees: sub = subscription, inst = installment, loan = loan given.
type Money = Partial<Record<'sub' | 'inst' | 'loan' | 'credit' | 'debit' | 'interest' | 'late', number>>;
type Row = { week: number; day?: number; rev?: number; note?: string } & Money; // day > 6 means paid after the deadline
type Scenario = { name: string; plan: number; shows: string; status?: 'SUSPENDED'; rows: Row[] };

const DAY = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
/** One subscription payment per week 1..5, with per-week extras or overrides. */
const weeks = (plan: number, extra: Record<number, Partial<Row>> = {}): Row[] =>
  [1, 2, 3, 4, 5].map((week) => ({ week, sub: plan, ...extra[week] }));

const SCENARIOS: Scenario[] = [
  { name: 'Meena', plan: 100, shows: 'All 5 weeks on time', rows: weeks(100) },
  { name: 'Ravi', plan: 200, shows: 'Week 3 paid late, late interest collected', rows: weeks(200, { 3: { day: 9, late: 4, note: 'Paid late with late interest' } }) },
  { name: 'Sundar', plan: 100, shows: 'Part payment in week 4, still short', rows: weeks(100, { 4: { sub: 60, note: 'Part payment' } }) },
  { name: 'Kavitha', plan: 500, shows: 'Regular 8% loan, installments on time', rows: [
    ...weeks(500, { 2: { inst: 1000 }, 3: { inst: 1000 }, 4: { inst: 1000 }, 5: { inst: 1000 } }),
    { week: 1, day: 3, loan: 10000, note: 'Regular loan 8%: Rs. 800 deducted, Rs. 9,200 paid out' },
  ] },
  { name: 'Mani', plan: 300, shows: 'Special 6% loan, one installment missed', rows: [
    ...weeks(300, { 2: { inst: 500 }, 3: { inst: 500 }, 5: { inst: 500 } }),
    { week: 1, day: 3, loan: 5000, interest: 300, note: 'Special loan 6%: Rs. 4,700 paid out' },
  ] },
  { name: 'Latha', plan: 250, shows: 'Both special offers used (2 of 2)', rows: [
    ...weeks(250, { 2: { inst: 200 }, 3: { inst: 200 }, 4: { inst: 400 }, 5: { inst: 400 } }),
    { week: 1, day: 3, loan: 2000, interest: 120, note: 'Special offer 1 of 2' },
    { week: 3, day: 3, loan: 2000, interest: 120, note: 'Special offer 2 of 2' },
  ] },
  { name: 'Arun', plan: 100, shows: 'Loan closed early', rows: [
    ...weeks(100, { 2: { inst: 100 }, 3: { inst: 900, note: 'Loan closed early' } }),
    { week: 1, day: 3, loan: 1000, note: 'Regular loan 8%: Rs. 80 deducted' },
  ] },
  { name: 'Joseph', plan: 50, shows: 'Special credit and special debit', rows: weeks(50, {
    2: { credit: 500, note: 'Extra deposit' }, 4: { debit: 200, note: 'Amount returned on request' },
  }) },
  { name: 'Farida', plan: 150, shows: 'Paid 5 weeks in advance', rows: weeks(150).map((r) => ({ ...r, day: 2 - (r.week - 1) * 7, note: 'Advance payment' })) },
  { name: 'Divya', plan: 200, shows: 'Corrected entry', rows: weeks(200, { 2: { note: 'Corrected: first typed as Rs. 20' } }) },
  { name: 'Prakash', plan: 100, shows: 'Never paid, suspended', status: 'SUSPENDED', rows: [] },
];

export async function seedScenarios() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const start = addDays(today, -35); // weeks 1-5 are over, week 6 is running
  const passwordHash = await hashPassword(DEV_PASSWORD);
  const summary: object[] = [];
  const ids = new Map<string, string>();
  await db.delete(notifications).where(like(notifications.dedupeKey, 'demo:%'));

  for (const s of SCENARIOS) {
    const email = `${s.name.toLowerCase()}@demo.local`;
    await db.insert(users).values({ email, name: s.name, phone: `90000001${String(ids.size).padStart(2, '0')}`, status: s.status ?? 'ACTIVE', passwordHash }).onConflictDoNothing();
    const [{ id }] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    ids.set(s.name, id);
    await db.insert(subscribers).values({ userId: id, weeklyPlanAmount: s.plan, cycleStartDate: start })
      .onConflictDoUpdate({ target: subscribers.userId, set: { cycleStartDate: start, weeklyPlanAmount: s.plan } });
    await db.delete(ledgerEntries).where(eq(ledgerEntries.userId, id));
    await db.delete(lateCharges).where(eq(lateCharges.userId, id));
    await db.delete(notifications).where(eq(notifications.recipientUserId, id));

    const values = s.rows.map((r) => ({
      userId: id, weekNumber: r.week, notes: r.note,
      entryDate: addDays(start, (r.week - 1) * 7 + (r.day ?? 2)),
      subscriptionCredit: (r.sub ?? 0) * 100, installmentCredit: (r.inst ?? 0) * 100, installmentDebit: (r.loan ?? 0) * 100,
      specialCredit: (r.credit ?? 0) * 100, specialDebit: (r.debit ?? 0) * 100, specialInterest: (r.interest ?? 0) * 100,
      lateInterest: (r.late ?? 0) * 100,
    }));
    const entries = values.length ? await db.insert(ledgerEntries).values(values).returning() : [];

    let charged = 0;
    for (let week = 1; week <= 5; week++) {
      const deadline = addDays(start, week * 7 - 1 + env.LATE_GRACE_DAYS);
      const unpaid = unpaidFor(entries, week, s.plan * 100, deadline);
      const amount = Math.ceil((unpaid * env.LATE_INTEREST_PERCENT) / 10_000) * 100;
      if (deadline >= today || !amount) continue;
      await db.insert(lateCharges).values({ userId: id, weekNumber: week, deadline, unpaid, amount });
      charged += amount / 100;
      const body = `Week ${week}: Rs. ${unpaid / 100} was unpaid on ${deadline}. Late interest: Rs. ${amount / 100}.`;
      await notify(id, { type: 'LATE_INTEREST', key: `demo:late:${week}`, title: 'Late interest applied', body });
      await notifyAdmins({ type: 'LATE_INTEREST', key: `demo:late:${s.name}:${week}`, title: `Late payment: ${s.name}`, body });
    }
    summary.push({ login: email, scenario: s.shows, lateInterestRs: charged });
  }

  // One sample of every other notification type (in-app and email)
  const samples: [string, Notice][] = [
    ['Meena', { type: 'PAYMENT_RECORDED', title: 'Week 5 entry recorded', body: 'An entry was added to your ledger.' }],
    ['Meena', { type: 'PAYMENT_DUE', title: 'Week 6 payment due', body: `Rs. 100 is due by ${addDays(start, 41)}.` }],
    ['Ravi', { type: 'LATE_REMOVED', title: 'Week 2 late interest removed', body: 'Your payment was made by the deadline.' }],
    ['Prakash', { type: 'STATUS_CHANGED', title: 'Account status: suspended', body: 'Reason: missed weekly payments.' }],
    ['Latha', { type: 'SECURITY', title: 'Authenticator turned off', body: 'Sign-in now needs only your password.' }],
  ];
  for (const [name, notice] of samples) await notify(ids.get(name)!, { ...notice, key: `demo:${notice.type}` });
  await notifyAdmins({ type: 'JOIN_REQUEST', key: 'demo:join', title: 'New joining request', body: 'Gopi (9000000001) wants to join.' });
  // Show read and unread states
  await db.update(notifications).set({ isRead: true })
    .where(and(inArray(notifications.recipientUserId, [...ids.values()]), eq(notifications.type, 'PAYMENT_RECORDED')));

  await db.delete(leads).where(eq(leads.email, 'meena@demo.local'));
  await db.insert(leads).values({ name: 'Meena', email: 'meena@demo.local', phone: '9000000100', preferredAmount: 100, status: 'CONVERTED', convertedUserId: ids.get('Meena') });

  console.table(summary);
}
