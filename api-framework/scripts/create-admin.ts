// Creates the master admin from ADMIN_* in .env. With --reset, sets a new password and clears MFA.
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/client';
import { auditLogs, users } from '../src/db/schema';
import { env } from '../src/config/env';
import { hashPassword } from '../src/lib/crypto';
import { newPassword } from '../src/lib/password';
import { redis } from '../src/lib/redis';
import { revokeAllSessions } from '../src/modules/auth/sessions';

const password = process.env.ADMIN_PASSWORD ?? '';
const [master] = await db.select().from(users).where(eq(users.isMaster, true));
// Checked only when the password is about to be used, so older installs still bootstrap
if ((!master || process.argv.includes('--reset')) && !newPassword.safeParse(password).success) {
  throw new Error('ADMIN_PASSWORD needs 8+ characters with upper, lower, number, special character and no spaces');
}
if (!master) {
  const [admin] = await db.insert(users).values({
    email: env.ADMIN_EMAIL.toLowerCase(),
    name: process.env.ADMIN_NAME || 'Master Admin',
    role: 'ADMIN',
    status: 'ACTIVE',
    isMaster: true,
    passwordHash: await hashPassword(password),
  }).returning();
  await db.insert(auditLogs).values({ actorId: admin.id, action: 'admin.bootstrapped', targetId: admin.id });
  console.log(`Master admin created: ${admin.email}. Sign in with email and password.`);
} else if (process.argv.includes('--reset')) {
  await db.update(users).set({ passwordHash: await hashPassword(password), mfaSecretEnc: null, status: 'ACTIVE' })
    .where(eq(users.id, master.id));
  await revokeAllSessions(master.id);
  await db.insert(auditLogs).values({ actorId: master.id, action: 'admin.access_reset', targetId: master.id });
  console.log(`Master admin reset: ${master.email}`);
} else {
  console.log(`Master admin already exists: ${master.email}`);
}

await Promise.all([pool.end(), redis.quit()]);
