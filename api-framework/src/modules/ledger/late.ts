// Weekly deadline rules. A cycle week's deadline is its 7th day (plus LATE_GRACE_DAYS), India time.
import { and, eq, inArray } from 'drizzle-orm';
import { env } from '../../config/env';
import { db } from '../../db/client';
import { lateCharges, ledgerEntries, subscribers, users } from '../../db/schema';
import { notify, notifyAdmins } from '../../lib/notify';

type Row = typeof ledgerEntries.$inferSelect;
const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
const rs = (paise: number) => `Rs. ${(paise / 100).toLocaleString('en-IN')}`;

/** Paise still unpaid for one week: subscription plus 10-week loan installments, counting payments made by the deadline. */
export function unpaidFor(entries: Row[], week: number, weekly: number, deadline: string) {
  const onTime = entries.filter((e) => e.weekNumber === week && e.entryDate <= deadline);
  const sum = (list: Row[], k: 'subscriptionCredit' | 'installmentCredit' | 'installmentDebit') => list.reduce((t, e) => t + e[k], 0);
  // Each loan is repaid as a tenth per week over the 10 weeks after it was given.
  const scheduled = entries
    .filter((e) => e.weekNumber < week && week <= e.weekNumber + 10)
    .reduce((t, e) => t + Math.ceil(e.installmentDebit / 10), 0);
  const owing = sum(entries, 'installmentDebit') - sum(entries.filter((e) => e.weekNumber !== week), 'installmentCredit');
  const installment = Math.max(0, Math.min(scheduled, owing));
  return Math.max(0, weekly - sum(onTime, 'subscriptionCredit')) + Math.max(0, installment - sum(onTime, 'installmentCredit'));
}

export async function runLateCheck(today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())) {
  const people = await db.select({ id: users.id, name: users.name, weekly: subscribers.weeklyPlanAmount, start: subscribers.cycleStartDate })
    .from(subscribers).innerJoin(users, eq(users.id, subscribers.userId))
    .where(inArray(users.status, ['ACTIVE', 'INVITED', 'SUSPENDED']));
  let charged = 0;

  for (const p of people) {
    const entries = await db.select().from(ledgerEntries).where(eq(ledgerEntries.userId, p.id));
    const charges = await db.select().from(lateCharges).where(eq(lateCharges.userId, p.id));

    for (let week = 1; week <= 52; week++) {
      const deadline = addDays(p.start, week * 7 - 1 + env.LATE_GRACE_DAYS);
      if (deadline < env.LATE_CHARGE_FROM) continue;
      if (today < addDays(deadline, -1)) break;
      const unpaid = unpaidFor(entries, week, p.weekly * 100, deadline);

      if (today <= deadline) {
        if (unpaid) await notify(p.id, { type: 'PAYMENT_DUE', key: `due:${week}`, title: `Week ${week} payment due`, body: `${rs(unpaid)} is due by ${deadline}.` });
        continue;
      }
      const amount = Math.ceil((unpaid * env.LATE_INTEREST_PERCENT) / 10_000) * 100; // rounded up to a rupee
      const existing = charges.find((c) => c.weekNumber === week);
      const sameWeek = and(eq(lateCharges.userId, p.id), eq(lateCharges.weekNumber, week));

      if (existing && !amount) {
        await db.delete(lateCharges).where(sameWeek);
        await notify(p.id, { type: 'LATE_REMOVED', key: `removed:${existing.id}`, title: `Week ${week} late interest removed`, body: 'Your payment was made by the deadline.' });
      } else if (existing && existing.amount !== amount) {
        await db.update(lateCharges).set({ unpaid, amount }).where(sameWeek);
      } else if (!existing && amount) {
        const [charge] = await db.insert(lateCharges).values({ userId: p.id, weekNumber: week, deadline, unpaid, amount }).onConflictDoNothing().returning();
        if (!charge) continue;
        charged++;
        const body = `Week ${week}: ${rs(unpaid)} was unpaid on ${deadline}. Late interest: ${rs(amount)}.`;
        await notify(p.id, { type: 'LATE_INTEREST', key: `late:${charge.id}`, title: 'Late interest applied', body });
        await notifyAdmins({ type: 'LATE_INTEREST', key: `late:${charge.id}`, title: `Late payment: ${p.name}`, body });
      }
    }
  }
  return { charged };
}
