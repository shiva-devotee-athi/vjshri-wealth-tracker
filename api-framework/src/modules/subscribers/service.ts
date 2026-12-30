import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../config/env';
import { db, type Tx } from '../../db/client';
import { auditLogs, subscribers, users } from '../../db/schema';
import { randomToken, sha256 } from '../../lib/crypto';
import { conflict, isUniqueViolation, notFound } from '../../lib/errors';
import { sendMail } from '../../lib/mailer';
import { notify } from '../../lib/notify';
import { redis } from '../../lib/redis';
import { revokeAllSessions } from '../auth/sessions';

export type UserStatus = typeof users.$inferSelect.status;

const INVITE_TTL = 48 * 60 * 60;

export const planAmount = z.union([50, 100, 150, 200, 250, 300, 500].map((n) => z.literal(n)));
export const newSubscriber = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().toLowerCase(),
  phone: z.string().trim().regex(/^\+?[0-9 -]{7,16}$/),
  weeklyPlanAmount: planAmount,
  cycleStartDate: z.iso.date(),
});

// INVITED -> ACTIVE happens only through /api/auth/activate. DROPPED is final.
const TRANSITIONS: Record<UserStatus, UserStatus[]> = {
  INVITED: ['DEACTIVATED', 'DROPPED'],
  ACTIVE: ['SUSPENDED', 'DEACTIVATED', 'DROPPED'],
  SUSPENDED: ['ACTIVE', 'DEACTIVATED', 'DROPPED'],
  DEACTIVATED: ['ACTIVE', 'DROPPED'],
  DROPPED: [],
};

export const subscriberView = {
  id: users.id,
  name: users.name,
  email: users.email,
  phone: users.phone,
  status: users.status,
  weeklyPlanAmount: subscribers.weeklyPlanAmount,
  cycleStartDate: subscribers.cycleStartDate,
};

export async function insertSubscriber(tx: Tx, actorId: string, input: z.infer<typeof newSubscriber>) {
  try {
    const { weeklyPlanAmount, cycleStartDate, ...account } = input;
    const [user] = await tx.insert(users).values(account).returning({ id: users.id });
    await tx.insert(subscribers).values({ userId: user.id, weeklyPlanAmount, cycleStartDate });
    await tx.insert(auditLogs).values({ actorId, action: 'subscriber.created', targetId: user.id });
    return user.id;
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict('A user with this email already exists');
    throw err;
  }
}

export async function sendInvite(userId: string, email: string) {
  const token = randomToken();
  const previous = await redis.getset(`invite-user:${userId}`, sha256(token));
  if (previous) await redis.del(`invite:${previous}`);
  await redis.expire(`invite-user:${userId}`, INVITE_TTL);
  await redis.set(`invite:${sha256(token)}`, userId, 'EX', INVITE_TTL);
  return sendMail(
    email,
    'Activate your subscriber account',
    `Set your password within 48 hours:\n${env.WEB_ORIGIN}/activate?token=${token}\n\nToken: ${token}`,
  );
}

export const listSubscribers = (status?: UserStatus, limit = 50, offset = 0) =>
  db.select(subscriberView).from(users)
    .innerJoin(subscribers, eq(subscribers.userId, users.id))
    .where(status ? eq(users.status, status) : undefined)
    .orderBy(desc(users.createdAt))
    .limit(limit).offset(offset);

export async function getSubscriber(id: string) {
  const [row] = await db.select({ ...subscriberView, passwordHash: users.passwordHash })
    .from(users).innerJoin(subscribers, eq(subscribers.userId, users.id))
    .where(and(eq(users.id, id), eq(users.role, 'SUBSCRIBER')));
  if (!row) throw notFound('Subscriber');
  return row;
}

export async function changeStatus(actorId: string, id: string, status: UserStatus, reason: string) {
  const current = await getSubscriber(id);
  if (!TRANSITIONS[current.status].includes(status)) {
    throw conflict(`Cannot change status from ${current.status} to ${status}`);
  }
  if (status === 'ACTIVE' && !current.passwordHash) {
    throw conflict('This user never activated. Use reset-access to send a new invite');
  }
  await db.transaction(async (tx) => {
    const updated = await tx.update(users).set({ status })
      .where(and(eq(users.id, id), eq(users.status, current.status))).returning({ id: users.id });
    if (!updated.length) throw conflict('Status changed meanwhile. Reload and retry');
    await tx.insert(auditLogs).values({
      actorId, action: 'user.status_changed', targetId: id,
      details: { from: current.status, to: status, reason },
    });
  });
  if (status !== 'ACTIVE') await revokeAllSessions(id);
  await notify(id, { type: 'STATUS_CHANGED', title: `Account status: ${status.toLowerCase()}`, body: `Your account is now ${status.toLowerCase()}. Reason: ${reason}` });
}

/** Lost password or phone: wipe credentials and send a fresh invite. */
export async function resetAccess(actorId: string, id: string) {
  const current = await getSubscriber(id);
  if (current.status === 'SUSPENDED' || current.status === 'DROPPED') {
    throw conflict(`Cannot reset access while ${current.status}`);
  }
  await db.transaction(async (tx) => {
    await tx.update(users).set({ status: 'INVITED', passwordHash: null, mfaSecretEnc: null }).where(eq(users.id, id));
    await tx.insert(auditLogs).values({ actorId, action: 'user.access_reset', targetId: id });
  });
  await revokeAllSessions(id);
  return sendInvite(id, current.email);
}
