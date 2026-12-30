import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db } from '../../db/client';
import { notifications as N } from '../../db/schema';
import { notFound } from '../../lib/errors';
import { requirePermission } from '../../plugins/auth-guard';

const security = [{ bearer: [] }];

/** Mounted at /api/notifications. Everyone sees only their own. */
const notificationRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', requirePermission('profile:read'));

  app.get('/', { schema: { security } }, async (req) => {
    const mine = eq(N.recipientUserId, req.user!.id);
    const items = await db.select().from(N).where(mine).orderBy(desc(N.createdAt)).limit(100);
    const [{ unread }] = await db.select({ unread: sql<number>`count(*)`.mapWith(Number) }).from(N).where(and(mine, eq(N.isRead, false)));
    return { items, unread };
  });

  app.patch('/read-all', { schema: { security } }, async (req, reply) => {
    await db.update(N).set({ isRead: true }).where(eq(N.recipientUserId, req.user!.id));
    return reply.code(204).send();
  });

  app.patch('/:id/read', { schema: { security, params: z.object({ id: z.uuid() }) } }, async (req, reply) => {
    const updated = await db.update(N).set({ isRead: true })
      .where(and(eq(N.id, req.params.id), eq(N.recipientUserId, req.user!.id))).returning({ id: N.id });
    if (!updated.length) throw notFound('Notification');
    return reply.code(204).send();
  });
};

export default notificationRoutes;
