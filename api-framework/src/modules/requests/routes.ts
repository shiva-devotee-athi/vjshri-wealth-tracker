import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db, type Tx } from '../../db/client';
import { auditLogs, ledgerEntries, moneyRequests as R, subscribers, users } from '../../db/schema';
import { conflict, forbidden, notFound, PlatformError } from '../../lib/errors';
import { notify, notifyAdmins } from '../../lib/notify';
import { requirePermission } from '../../plugins/auth-guard';
import { assess, fundPosition, netOf, RATE } from './fund';

const security = [{ bearer: [] }];
const params = z.object({ id: z.uuid() });
const OPEN = ['REQUESTED', 'VERIFIED', 'PREPARED', 'SENT'] as const;
const NEXT: Record<string, string[]> = { REQUESTED: ['VERIFIED', 'REJECTED'], VERIFIED: ['PREPARED', 'REJECTED'], PREPARED: ['SENT', 'REJECTED'] };
const bad = (message: string) => new PlatformError(400, 'INVALID_REQUEST', message);
const rs = (p: number) => `Rs. ${(p / 100).toLocaleString('en-IN')}`;
const step = (status: string) => ({ status, at: new Date().toISOString() });

/** Borrowing room: cap is twice the 52-week subscription, against what is owed or approved now. */
async function limits(tx: Tx | typeof db, userId: string, excludeId?: string) {
  // Row lock (inside a transaction) stops two approvals from both passing the cap
  const [plan] = await tx.select().from(subscribers).where(eq(subscribers.userId, userId)).for('update');
  if (!plan) throw forbidden();
  const entries = await tx.select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId));
  const approved = await tx.select().from(R).where(and(
    eq(R.userId, userId), inArray(R.status, ['VERIFIED', 'PREPARED']), excludeId ? ne(R.id, excludeId) : undefined,
  ));
  const owed = Math.max(0, entries.reduce((t, e) => t + e.installmentDebit - e.installmentCredit, 0));
  const cap = plan.weeklyPlanAmount * 100 * 52 * 2;
  const outstanding = owed + approved.reduce((t, r) => t + r.amount, 0);
  const specialUsed = entries.filter((e) => e.specialInterest > 0).length + approved.filter((r) => r.offer === 'SPECIAL').length;
  return { plan, cap, outstanding, available: Math.max(0, cap - outstanding), specialUsed };
}

/** Mounted at /api/requests. */
const requestRoutes: FastifyPluginAsyncZod = async (app) => {
  const member = requirePermission('profile:read');
  const admin = requirePermission('ledger:manage');

  app.get('/mine', { preHandler: member, schema: { security } }, async (req) => {
    const { cap, outstanding, available, specialUsed } = await limits(db, req.user!.id);
    const requests = await db.select().from(R).where(eq(R.userId, req.user!.id)).orderBy(desc(R.createdAt));
    return { requests, cap, outstanding, available, specialUsed };
  });

  app.post('/', {
    preHandler: member,
    config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    schema: { security, body: z.object({ amount: z.number().int().min(10_000).max(100_000_000), reason: z.string().trim().min(5).max(300) }) },
  }, async (req, reply) => {
    const userId = req.user!.id;
    const row = await db.transaction(async (tx) => {
      const { available } = await limits(tx, userId);
      const [open] = await tx.select().from(R).where(and(eq(R.userId, userId), inArray(R.status, [...OPEN])));
      if (open) throw conflict('You already have a request in progress');
      if (req.body.amount > available) throw bad(`You can request up to ${rs(available)}`);
      const [created] = await tx.insert(R).values({ ...req.body, userId, history: [step('REQUESTED')] }).returning();
      return created;
    });
    await notifyAdmins({ type: 'MONEY_REQUEST', key: `req:${row.id}`, title: `Money request: ${req.user!.name}`, body: `${rs(row.amount)}: ${row.reason}` });
    return reply.code(201).send(row);
  });

  app.post('/:id/received', { preHandler: member, schema: { security, params } }, async (req, reply) => {
    const [row] = await db.select().from(R).where(and(eq(R.id, req.params.id), eq(R.userId, req.user!.id)));
    if (!row) throw notFound('Request');
    const updated = await db.update(R).set({ status: 'RECEIVED', history: [...row.history, step('RECEIVED')] })
      .where(and(eq(R.id, row.id), eq(R.status, 'SENT'))).returning({ id: R.id });
    if (!updated.length) throw conflict('This request is not waiting for your confirmation');
    await notifyAdmins({ type: 'MONEY_REQUEST', key: `received:${row.id}`, title: `Money received: ${req.user!.name}`, body: rs(row.amount - row.interest) });
    return reply.code(204).send();
  });

  app.get('/', { preHandler: admin, schema: { security } }, async () => {
    const rows = await db.select({ row: R, name: users.name, phone: users.phone }).from(R)
      .innerJoin(users, eq(users.id, R.userId)).orderBy(desc(R.createdAt)).limit(2000);
    return rows.map((r) => ({ ...r.row, name: r.name, phone: r.phone }));
  });

  app.get('/fund', { preHandler: admin, schema: { security } }, async () => fundPosition());

  app.get('/:id/analysis', { preHandler: admin, schema: { security, params } }, async (req) => {
    const [row] = await db.select().from(R).where(eq(R.id, req.params.id));
    if (!row) throw notFound('Request');
    const fund = await fundPosition();
    // Approved requests are already in "committed"; do not subtract them twice
    const counted = row.status === 'VERIFIED' || row.status === 'PREPARED' ? row.amount - row.interest : 0;
    const offers = (['REGULAR', 'SPECIAL'] as const).map((offer) => ({ offer, ...assess(fund, netOf(row.amount, offer), counted) }));
    const { cap, outstanding, specialUsed } = await limits(db, row.userId, row.id);
    return { offers, cap, outstanding, specialUsed, withinCap: outstanding + row.amount <= cap };
  });

  app.post('/:id/advance', {
    preHandler: admin,
    schema: {
      security, params,
      body: z.object({
        status: z.enum(['VERIFIED', 'PREPARED', 'SENT', 'REJECTED']),
        offer: z.enum(['REGULAR', 'SPECIAL']).optional(),
        note: z.string().trim().max(300).optional(),
        sendDetails: z.string().trim().max(300).optional(),
      }),
    },
  }, async (req, reply) => {
    const { status, offer, note, sendDetails } = req.body;
    if (status === 'REJECTED' && !note) throw bad('Give a reason for rejecting');
    if (status === 'VERIFIED' && !offer) throw bad('Choose the interest offer');
    if (status === 'SENT' && !sendDetails) throw bad('Enter how the money was sent');

    const done = await db.transaction(async (tx) => {
      const [row] = await tx.select().from(R).where(eq(R.id, req.params.id)).for('update');
      if (!row) throw notFound('Request');
      if (!NEXT[row.status]?.includes(status)) throw conflict(`Cannot move from ${row.status} to ${status}`);
      const chosen = offer && status === 'VERIFIED' ? offer : row.offer;
      const change: Partial<typeof R.$inferInsert> = { status, history: [...row.history, step(status)] };
      if (note) change.adminNote = note;

      if (status === 'VERIFIED' || status === 'SENT') {
        const room = await limits(tx, row.userId, row.id);
        if (row.amount > room.available) throw conflict(`Over the borrowing limit. Available: ${rs(room.available)}`);
        if (chosen === 'SPECIAL' && room.specialUsed >= 2) throw conflict('Both special offers are already used');
        if (status === 'VERIFIED') Object.assign(change, { offer: chosen, interest: Math.round(row.amount * RATE[chosen!]) });
        else {
          const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
          const start = Date.parse(room.plan.cycleStartDate);
          const week = Math.min(52, Math.max(1, Math.floor((Date.parse(today) - start) / 604_800_000) + 1));
          const repayBy = new Date(start + ((week + 10) * 7 - 1) * 86_400_000).toISOString().slice(0, 10);
          Object.assign(change, { sendDetails, repayBy });
          await tx.insert(ledgerEntries).values({
            userId: row.userId, weekNumber: week, entryDate: today, installmentDebit: row.amount,
            specialInterest: row.offer === 'SPECIAL' ? row.interest : 0,
            notes: `${row.offer === 'SPECIAL' ? 'Special 6%' : 'Regular 8%'} loan, ${rs(row.amount - row.interest)} paid out`,
          });
        }
      }
      const [updated] = await tx.update(R).set(change).where(eq(R.id, row.id)).returning();
      await tx.insert(auditLogs).values({ actorId: req.user!.id, action: `request.${status.toLowerCase()}`, targetId: row.id });
      return updated;
    });

    const body = {
      VERIFIED: `Approved. You will get ${rs(done.amount - done.interest)} after ${rs(done.interest)} upfront interest.`,
      PREPARED: 'Your money is being arranged.',
      SENT: `${rs(done.amount - done.interest)} sent: ${done.sendDetails}. Repay by ${done.repayBy}. Mark it received once you have it.`,
      REJECTED: `Not approved: ${done.adminNote}`,
    }[status];
    await notify(done.userId, { type: 'MONEY_REQUEST', key: `req:${done.id}:${status}`, title: `Money request ${status.toLowerCase()}`, body });
    return reply.code(204).send();
  });
};

export default requestRoutes;
