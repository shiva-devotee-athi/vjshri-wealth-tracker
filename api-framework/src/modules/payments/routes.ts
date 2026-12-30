import multipart from '@fastify/multipart';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { z } from 'zod';
import { db } from '../../db/client';
import { auditLogs, lateCharges, ledgerEntries, paymentSubmissions as P, subscribers, users } from '../../db/schema';
import { conflict, forbidden, notFound, PlatformError } from '../../lib/errors';
import { notify, notifyAdmins } from '../../lib/notify';
import { can } from '../../lib/permissions';
import { requirePermission } from '../../plugins/auth-guard';
import { unpaidFor } from '../ledger/late';

const ROOT = 'storage/media/payment-proofs';
const TYPES = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg' };
const security = [{ bearer: [] }];
const params = z.object({ id: z.uuid() });
const paise = z.coerce.number().int().min(0).max(100_000_000);
const form = z.object({
  weekNumber: z.coerce.number().int().min(1).max(52),
  subscription: paise, installment: paise, late: paise,
  method: z.enum(['CASH', 'ONLINE']),
  paidOn: z.iso.date(),
  note: z.string().trim().max(300).optional(),
}).refine((v) => v.subscription + v.installment + v.late > 0, 'Enter an amount');

/** File type from its first bytes, never from the name the browser sent. */
function sniff(b: Buffer): keyof typeof TYPES | null {
  if (b.subarray(0, 4).toString() === '%PDF') return '.pdf';
  if (b.subarray(0, 4).toString('hex') === '89504e47') return '.png';
  if (b.subarray(0, 3).toString('hex') === 'ffd8ff') return '.jpg';
  return null;
}
const bad = (message: string) => new PlatformError(400, 'INVALID_PAYMENT', message);

/** Mounted at /api/payments. No payment gateway: subscribers report, admins verify. */
const paymentRoutes: FastifyPluginAsyncZod = async (app) => {
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 } });
  const member = requirePermission('profile:read');
  const admin = requirePermission('ledger:manage');

  app.get('/due', { preHandler: member, schema: { security } }, async (req) => {
    const id = req.user!.id;
    const [plan] = await db.select().from(subscribers).where(eq(subscribers.userId, id));
    if (!plan) return { weeks: [], lateOwed: 0 };
    const entries = await db.select().from(ledgerEntries).where(eq(ledgerEntries.userId, id));
    const charges = await db.select().from(lateCharges).where(eq(lateCharges.userId, id));
    const current = Math.min(52, Math.max(1, Math.floor((Date.now() - Date.parse(plan.cycleStartDate)) / 604_800_000) + 1));
    const weekly = plan.weeklyPlanAmount * 100;
    const weeks = [];
    for (let week = 1; week <= current; week++) {
      const total = unpaidFor(entries, week, weekly, '9999-12-31');
      const paid = entries.filter((e) => e.weekNumber === week).reduce((t, e) => t + e.subscriptionCredit, 0);
      const subscription = Math.max(0, weekly - paid);
      if (total) weeks.push({ week, subscription, installment: total - subscription });
    }
    const lateOwed = charges.reduce((t, c) => t + c.amount, 0) - entries.reduce((t, e) => t + e.lateInterest, 0);
    return { weeks, lateOwed: Math.max(0, lateOwed) };
  });

  app.post('/', { preHandler: member, bodyLimit: 6 * 1024 * 1024, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
    const userId = req.user!.id;
    const [plan] = await db.select().from(subscribers).where(eq(subscribers.userId, userId));
    if (!plan) throw forbidden();
    const fields: Record<string, unknown> = {};
    let file: Buffer | undefined;
    for await (const part of req.parts()) {
      if (part.type === 'file') file = await part.toBuffer();
      else fields[part.fieldname] = part.value;
    }
    const parsed = form.safeParse(fields);
    if (!parsed.success) throw bad(parsed.error.issues[0].message);
    const data = parsed.data;
    const type = file?.length ? sniff(file) : null;
    if (file?.length && !type) throw bad('Attach a PDF, PNG or JPG file');
    if (data.method === 'ONLINE' && !type) throw bad('Attach the payment proof');
    const [open] = await db.select().from(P).where(and(eq(P.userId, userId), eq(P.weekNumber, data.weekNumber), eq(P.status, 'SUBMITTED')));
    if (open) throw conflict('A payment for this week is already waiting for the admin');

    let proofPath: string | undefined;
    if (type) {
      proofPath = join(userId, `${randomUUID()}${type}`);
      await mkdir(dirname(join(ROOT, proofPath)), { recursive: true });
      await writeFile(join(ROOT, proofPath), file!);
    }
    const [row] = await db.insert(P).values({ ...data, userId, proofPath }).returning({ id: P.id });
    await notifyAdmins({ type: 'PAYMENT_SUBMITTED', key: `pay:${row.id}`, title: `Payment to verify: ${req.user!.name}`, body: `Week ${data.weekNumber}, ${data.method.toLowerCase()} payment.` });
    return reply.code(201).send(row);
  });

  app.get('/mine', { preHandler: member, schema: { security } }, async (req) =>
    db.select().from(P).where(eq(P.userId, req.user!.id)).orderBy(desc(P.createdAt)).limit(500));

  app.get('/', { preHandler: admin, schema: { security } }, async () => {
    const rows = await db.select({ row: P, payer: users.name, phone: users.phone }).from(P)
      .innerJoin(users, eq(users.id, P.userId)).orderBy(desc(P.createdAt)).limit(2000);
    return rows.map((r) => ({ ...r.row, payer: r.payer, phone: r.phone }));
  });

  app.get('/:id/proof', { preHandler: member, schema: { security, params } }, async (req, reply) => {
    const [row] = await db.select().from(P).where(eq(P.id, req.params.id));
    // Same answer for "missing" and "not yours"
    if (!row?.proofPath || (row.userId !== req.user!.id && !can(req.user!.role, 'ledger:manage'))) throw notFound('Proof');
    const ext = extname(row.proofPath) as keyof typeof TYPES;
    return reply.type(TYPES[ext]).header('content-disposition', `attachment; filename="proof${ext}"`)
      .header('x-content-type-options', 'nosniff').send(await readFile(join(ROOT, row.proofPath)));
  });

  app.post('/:id/review', {
    preHandler: admin,
    schema: { security, params, body: z.object({ decision: z.enum(['ACKNOWLEDGE', 'REJECT']), adminNote: z.string().trim().max(300).optional() }) },
  }, async (req, reply) => {
    const { decision, adminNote } = req.body;
    if (decision === 'REJECT' && !adminNote) throw bad('Give a reason for rejecting');
    const done = await db.transaction(async (tx) => {
      // Row lock: a double click cannot add the money twice
      const [p] = await tx.select().from(P).where(eq(P.id, req.params.id)).for('update');
      if (!p) throw notFound('Payment');
      if (p.status !== 'SUBMITTED') throw conflict('This payment was already reviewed');
      let ledgerEntryId: string | undefined;
      if (decision === 'ACKNOWLEDGE') {
        const [entry] = await tx.insert(ledgerEntries).values({
          userId: p.userId, weekNumber: p.weekNumber, entryDate: p.paidOn,
          subscriptionCredit: p.subscription, installmentCredit: p.installment, lateInterest: p.late,
          notes: `${p.method === 'CASH' ? 'Cash' : 'Online'} payment verified`,
        }).returning({ id: ledgerEntries.id });
        ledgerEntryId = entry.id;
      }
      const status = decision === 'ACKNOWLEDGE' ? 'ACKNOWLEDGED' as const : 'REJECTED' as const;
      await tx.update(P).set({ status, adminNote, ledgerEntryId }).where(eq(P.id, p.id));
      await tx.insert(auditLogs).values({ actorId: req.user!.id, action: `payment.${status.toLowerCase()}`, targetId: p.id });
      return { ...p, status };
    });
    await notify(done.userId, {
      type: done.status === 'ACKNOWLEDGED' ? 'PAYMENT_RECORDED' : 'PAYMENT_REJECTED',
      key: `review:${done.id}`,
      title: `Week ${done.weekNumber} payment ${done.status.toLowerCase()}`,
      body: adminNote || 'Your payment was verified and added to your ledger.',
    });
    return reply.code(204).send();
  });
};

export default paymentRoutes;
