// How much cash the fund holds, what is promised, and whether it can carry one more loan. Amounts in paise.
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client';
import { ledgerEntries, moneyRequests, subscribers, users } from '../../db/schema';

export const RATE = { REGULAR: 0.08, SPECIAL: 0.06 } as const;
export const RESERVE_PERCENT = 20; // share of members' savings to keep back (working assumption)
export const netOf = (amount: number, offer: keyof typeof RATE) => amount - Math.round(amount * RATE[offer]);

export async function fundPosition(today = Date.now()) {
  const entries = await db.select().from(ledgerEntries);
  const loans = await db.select().from(moneyRequests).where(inArray(moneyRequests.status, ['VERIFIED', 'PREPARED', 'SENT', 'RECEIVED']));
  const members = await db.select({ id: subscribers.userId, weekly: subscribers.weeklyPlanAmount, start: subscribers.cycleStartDate, status: users.status })
    .from(subscribers).innerJoin(users, eq(users.id, subscribers.userId));
  const sum = <T>(list: T[], pick: (row: T) => number) => list.reduce((t, row) => t + pick(row), 0);

  const collected = sum(entries, (e) => e.subscriptionCredit + e.installmentCredit + e.specialCredit + e.lateInterest);
  const lent = sum(entries, (e) => e.installmentDebit);
  const paidOut = lent + sum(entries, (e) => e.specialDebit);
  // Upfront interest stays in the fund: special is in the ledger, regular is on the request
  const withheld = sum(entries, (e) => e.specialInterest)
    + sum(loans.filter((l) => l.offer === 'REGULAR' && (l.status === 'SENT' || l.status === 'RECEIVED')), (l) => l.interest);
  const inHand = collected - paidOut + withheld;
  const committed = sum(loans.filter((l) => l.status === 'VERIFIED' || l.status === 'PREPARED'), (l) => l.amount - l.interest);
  const outstanding = Math.max(0, lent - sum(entries, (e) => e.installmentCredit));
  const memberSavings = sum(entries, (e) => e.subscriptionCredit);

  // Next 10 weeks: expected collections against cycles that mature (savings + 6%)
  const paying = members.filter((m) => m.status === 'ACTIVE' || m.status === 'INVITED');
  const horizon = today + 70 * 86_400_000;
  const expectedIn = sum(paying, (m) => m.weekly * 1000) + outstanding;
  const maturing = sum(
    paying.filter((m) => Date.parse(m.start) + 364 * 86_400_000 <= horizon),
    (m) => m.weekly * 100 * 52 * 1.06,
  );
  return { inHand, committed, available: inHand - committed, outstanding, memberSavings, expectedIn, maturing: Math.round(maturing) };
}

export type Fund = Awaited<ReturnType<typeof fundPosition>>;

/** Verdict for sending `net` more. `alreadyCommitted` avoids counting an approved request twice. */
export function assess(fund: Fund, net: number, alreadyCommitted = 0) {
  const after = fund.available + alreadyCommitted - net;
  const reserve = Math.round((fund.memberSavings * RESERVE_PERCENT) / 100);
  const verdict = after < 0 ? 'SHORT' : after < reserve || after + fund.expectedIn - fund.maturing < 0 ? 'TIGHT' : 'SAFE';
  return { net, after, reserve, verdict };
}
