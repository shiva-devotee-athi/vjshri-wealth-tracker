import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db } from '../../db/client';
import { userStatus } from '../../db/schema';
import { requirePermission } from '../../plugins/auth-guard';
import { changeStatus, getSubscriber, insertSubscriber, listSubscribers, newSubscriber, resetAccess, sendInvite } from './service';

const subscriber = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
  status: z.enum(userStatus.enumValues),
  weeklyPlanAmount: z.number(),
  cycleStartDate: z.string(),
});
const idParams = z.object({ id: z.uuid() });
const security = [{ bearer: [] }];

/** Mounted at /api/subscribers. Admin only. */
const subscriberRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requirePermission('subscribers:manage'));

  app.get('/', {
    schema: {
      security,
      querystring: z.object({
        status: z.enum(userStatus.enumValues).optional(),
        limit: z.coerce.number().int().min(1).max(1000).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      }),
      response: { 200: z.array(subscriber) },
    },
  }, async (req) => listSubscribers(req.query.status, req.query.limit, req.query.offset));

  app.post('/', {
    schema: { security, body: newSubscriber, response: { 201: z.object({ id: z.string(), inviteEmailSent: z.boolean() }) } },
  }, async (req, reply) => {
    const id = await db.transaction((tx) => insertSubscriber(tx, req.user!.id, req.body));
    return reply.code(201).send({ id, inviteEmailSent: await sendInvite(id, req.body.email) });
  });

  app.get('/:id', { schema: { security, params: idParams, response: { 200: subscriber } } },
    async (req) => getSubscriber(req.params.id));

  app.patch('/:id/status', {
    schema: {
      security,
      params: idParams,
      body: z.object({ status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'DROPPED']), reason: z.string().trim().min(3).max(300) }),
      response: { 200: subscriber },
    },
  }, async (req) => {
    await changeStatus(req.user!.id, req.params.id, req.body.status, req.body.reason);
    return getSubscriber(req.params.id);
  });

  app.post('/:id/reset-access', {
    schema: { security, params: idParams, response: { 200: z.object({ inviteEmailSent: z.boolean() }) } },
  }, async (req) => ({ inviteEmailSent: await resetAccess(req.user!.id, req.params.id) }));
};

export default subscriberRoutes;
