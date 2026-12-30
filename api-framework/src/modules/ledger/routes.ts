import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db } from '../../db/client';
import { auditLogs, lateCharges, ledgerEntries as L, subscribers, users } from '../../db/schema';
import { notFound, PlatformError } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { requirePermission } from '../../plugins/auth-guard';
import { runLateCheck } from './late';

const security = [{ bearer: [] }];
const money = z.number().int().min(0).max(100_000_000).default(0); // paise
const fields = z.object({
  entryDate: z.iso.date(),
  weekNumber: z.number().int().min(1).max(52).optional(),
  subscriptionCredit: money, installmentCredit: money, installmentDebit: money,
  specialCredit: money, specialDebit: money, specialInterest: money, lateInterest: money,
  notes: z.string().trim().max(500).optional(),
});

async function weekFor(userId: string, entryDate: string, given?: number) {
  const [sub] = await db.select().from(subscribers).where(eq(subscribers.userId, userId));
  if (!sub) throw notFound('Subscriber');
  if (given) return given;
  const week = Math.floor((Date.parse(entryDate) - Date.parse(sub.cycleStartDate)) / 604_800_000) + 1;
  if (week < 1 || week > 52) throw new PlatformError(400, 'OUTSIDE_CYCLE', 'Date is outside this 52-week cycle. Enter the week number');
  return week;
}

const incoming = sql<number>`sum(${L.subscriptionCredit} + ${L.installmentCredit} + ${L.specialCredit} + ${L.lateInterest})`.mapWith(Number);
const outgoing = sql<number>`sum(${L.installmentDebit} + ${L.specialDebit})`.mapWith(Number);

/** Mounted at /api/ledger. Amounts are integer paise. */
const ledgerRoutes: FastifyPluginAsyncZod = async (app) => {
  // A subscriber can only ever read their own rows: the id comes from the session.
  app.get('/me', { preHandler: requirePermission('profile:read'), schema: { security } }, async (req) => {
    const [plan] = await db.select().from(subscribers).where(eq(subscribers.userId, req.user!.id));
    const entries = await db.select().from(L).where(eq(L.userId, req.user!.id)).orderBy(desc(L.entryDate), desc(L.createdAt));
    const charges = await db.select().from(lateCharges).where(eq(lateCharges.userId, req.user!.id));
    return { plan: plan ?? null, entries, charges };
  });

  const admin = requirePermission('ledger:manage');

  app.get('/entries', {
    preHandler: admin,
    schema: {
      security,
      querystring: z.object({
        year: z.coerce.number().int().min(2000).max(2100).optional(),
        week: z.coerce.number().int().min(1).max(52).optional(),
        q: z.string().trim().max(100).optional(),
      }),
    },
  }, async (req) => {
    const { year, week, q } = req.query;
    const like = q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : undefined;
    const rows = await db.select({ entry: L, payer: users.name, phone: users.phone })
      .from(L).innerJoin(users, eq(users.id, L.userId))
      .where(and(
        year ? sql`extract(year from ${L.entryDate}) = ${year}` : undefined,
        week ? eq(L.weekNumber, week) : undefined,
        like ? or(ilike(users.name, like), ilike(users.phone, like)) : undefined,
      ))
      .orderBy(desc(L.entryDate), desc(L.createdAt))
      .limit(5000);
    return rows.map((r) => ({ ...r.entry, payer: r.payer, phone: r.phone }));
  });

  app.post('/entries', { preHandler: admin, schema: { security, body: fields.extend({ userId: z.uuid() }) } }, async (req, reply) => {
    const weekNumber = await weekFor(req.body.userId, req.body.entryDate, req.body.weekNumber);
    const row = await db.transaction(async (tx) => {
      const [created] = await tx.insert(L).values({ ...req.body, weekNumber }).returning();
      await tx.insert(auditLogs).values({ actorId: req.user!.id, action: 'ledger.created', targetId: created.id });
      return created;
    });
    await notify(req.body.userId, {
      type: 'PAYMENT_RECORDED', key: `entry:${row.id}`, title: `Week ${weekNumber} entry recorded`,
      body: `An entry dated ${req.body.entryDate} was added to your ledger. Sign in to see the amounts.`,
    });
    return reply.code(201).send(row);
  });

  // Correction: replaces the values, keeps the previous row in the audit log.
  app.patch('/entries/:id', { preHandler: admin, schema: { security, params: z.object({ id: z.uuid() }), body: fields } }, async (req) => {
    const [old] = await db.select().from(L).where(eq(L.id, req.params.id));
    if (!old) throw notFound('Entry');
    const weekNumber = await weekFor(old.userId, req.body.entryDate, req.body.weekNumber);
    return db.transaction(async (tx) => {
      // Row lock, so the audit log records exactly what was replaced
      const [previous] = await tx.select().from(L).where(eq(L.id, old.id)).for('update');
      const [updated] = await tx.update(L).set({ ...req.body, weekNumber }).where(eq(L.id, old.id)).returning();
      await tx.insert(auditLogs).values({ actorId: req.user!.id, action: 'ledger.corrected', targetId: old.id, details: { previous } });
      return updated;
    });
  });

  app.post('/late-check', { preHandler: admin, schema: { security } }, async () => runLateCheck());

  app.get('/summary', {
    preHandler: admin,
    schema: { security, querystring: z.object({ year: z.coerce.number().int().min(2000).max(2100) }) },
  }, async (req) => {
    const isoWeek = sql<number>`extract(week from ${L.entryDate})`.mapWith(Number);
    const calendarYear = sql<number>`extract(year from ${L.entryDate})`.mapWith(Number);
    const weeks = await db.select({ period: isoWeek, moneyIn: incoming, moneyOut: outgoing }).from(L)
      .where(sql`extract(isoyear from ${L.entryDate}) = ${req.query.year}`)
      .groupBy(sql`1`).orderBy(asc(sql`1`));
    const years = await db.select({ period: calendarYear, moneyIn: incoming, moneyOut: outgoing }).from(L)
      .groupBy(sql`1`).orderBy(asc(sql`1`));
    return { weeks, years };
  });
};

export default ledgerRoutes;
