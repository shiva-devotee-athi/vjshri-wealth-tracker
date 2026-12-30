import { desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db } from '../../db/client';
import { auditLogs, leads, leadStatus } from '../../db/schema';
import { conflict, notFound } from '../../lib/errors';
import { notifyAdmins } from '../../lib/notify';
import { requirePermission } from '../../plugins/auth-guard';
import { insertSubscriber, newSubscriber, planAmount, sendInvite } from '../subscribers/service';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });
const lead = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  preferredAmount: z.number().nullable(),
  message: z.string().nullable(),
  status: z.enum(leadStatus.enumValues),
  adminNotes: z.string().nullable(),
  convertedUserId: z.string().nullable(),
  createdAt: z.codec(z.iso.datetime(), z.date(), { decode: (s) => new Date(s), encode: (d) => d.toISOString() }),
});

/** Mounted at /api/public. No sign-in, strictly rate limited. */
export const publicLeadRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post('/leads', {
    config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
    schema: {
      body: z.object({
        name: newSubscriber.shape.name,
        email: newSubscriber.shape.email,
        phone: newSubscriber.shape.phone,
        preferredAmount: planAmount.optional(),
        message: z.string().trim().max(500).optional(),
        website: z.string().max(200).optional(), // honeypot: hidden in the UI, bots fill it
      }),
      response: { 202: z.object({ message: z.string() }) },
    },
  }, async (req, reply) => {
    const { website, ...input } = req.body;
    if (!website) {
      await db.insert(leads).values(input);
      await notifyAdmins({ type: 'JOIN_REQUEST', title: 'New joining request', body: `${input.name} (${input.phone}, ${input.email}) wants to join.` });
    }
    return reply.code(202).send({ message: 'Thank you. The admin will contact you about the next steps' });
  });
};

/** Mounted at /api/leads. Admin only. */
export const adminLeadRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requirePermission('leads:manage'));

  app.get('/', {
    schema: {
      security,
      querystring: z.object({
        status: z.enum(leadStatus.enumValues).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      }),
      response: { 200: z.array(lead) },
    },
  }, async (req) =>
    db.select().from(leads)
      .where(req.query.status ? eq(leads.status, req.query.status) : undefined)
      .orderBy(desc(leads.createdAt))
      .limit(req.query.limit).offset(req.query.offset));

  app.patch('/:id', {
    schema: {
      security,
      params: idParams,
      body: z.object({ status: z.enum(['CONTACTED', 'REJECTED']), adminNotes: z.string().max(1000).optional() }),
      response: { 200: lead },
    },
  }, async (req) =>
    db.transaction(async (tx) => {
      const [current] = await tx.select().from(leads).where(eq(leads.id, req.params.id)).for('update');
      if (!current) throw notFound('Lead');
      if (current.status === 'CONVERTED') throw conflict('This lead is already converted');
      const [updated] = await tx.update(leads).set(req.body).where(eq(leads.id, current.id)).returning();
      await tx.insert(auditLogs).values({
        actorId: req.user!.id, action: 'lead.updated', targetId: current.id, details: { status: req.body.status },
      });
      return updated;
    }));

  app.post('/:id/convert', {
    schema: {
      security,
      params: idParams,
      body: newSubscriber.pick({ weeklyPlanAmount: true, cycleStartDate: true }),
      response: { 201: z.object({ id: z.string(), inviteEmailSent: z.boolean() }) },
    },
  }, async (req, reply) => {
    const { id, email } = await db.transaction(async (tx) => {
      // Row lock: two admins clicking "convert" cannot create two accounts
      const [current] = await tx.select().from(leads).where(eq(leads.id, req.params.id)).for('update');
      if (!current) throw notFound('Lead');
      if (current.status === 'CONVERTED' || current.status === 'REJECTED') {
        throw conflict(`A ${current.status} lead cannot be converted`);
      }
      const { name, email, phone } = current;
      const id = await insertSubscriber(tx, req.user!.id, { name, email, phone, ...req.body });
      await tx.update(leads).set({ status: 'CONVERTED', convertedUserId: id }).where(eq(leads.id, current.id));
      return { id, email };
    });
    return reply.code(201).send({ id, inviteEmailSent: await sendInvite(id, email) });
  });
};
