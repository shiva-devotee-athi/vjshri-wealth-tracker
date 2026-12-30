import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { notifications, users } from '../db/schema';
import { sendMail } from './mailer';

export type Notice = { type: string; title: string; body: string; key?: string };

/** Saves the in-app notification, then emails it. A repeated key does nothing. */
export async function notify(userId: string, { type, title, body, key }: Notice) {
  const [row] = await db.insert(notifications)
    .values({ recipientUserId: userId, type, title, body, dedupeKey: key })
    .onConflictDoNothing()
    .returning();
  if (!row) return;
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (user && (await sendMail(user.email, title, body))) {
    await db.update(notifications).set({ emailedAt: new Date() }).where(eq(notifications.id, row.id));
  }
}

export async function notifyAdmins(notice: Notice) {
  const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, 'ADMIN'), eq(users.status, 'ACTIVE')));
  for (const admin of admins) await notify(admin.id, notice);
}
