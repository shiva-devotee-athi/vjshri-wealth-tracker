import { eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { db } from '../db/client';
import { users } from '../db/schema';
import { forbidden, unauthorized } from '../lib/errors';
import { can, type Permission } from '../lib/permissions';
import { verifyAccess } from '../modules/auth/sessions';

declare module 'fastify' {
  interface FastifyRequest {
    user?: typeof users.$inferSelect;
  }
}

/** preHandler: valid token + live session + user still ACTIVE + permission. */
export const requirePermission = (permission: Permission) => async (req: FastifyRequest) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw unauthorized('Sign in required');
  const { userId } = await verifyAccess(token);
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user || user.status !== 'ACTIVE') throw unauthorized();
  if (!can(user.role, permission)) throw forbidden();
  req.user = user;
};
