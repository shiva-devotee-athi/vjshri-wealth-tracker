// DEVELOPMENT ONLY: sample users in every status, plus leads. Safe to run repeatedly.
import './guard';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/client';
import { leads, subscribers, users } from '../src/db/schema';
import { encrypt, hashPassword } from '../src/lib/crypto';
import { DEV_PASSWORD, DEV_TOTP_SECRET } from './dev-credentials';
import { seedScenarios } from './seed-scenarios';

const passwordHash = await hashPassword(DEV_PASSWORD);
const samples = [
  ['asha', 'ACTIVE', 100],
  ['bala', 'ACTIVE', 500],
  ['chitra', 'INVITED', 200],
  ['deepu', 'SUSPENDED', 50],
  ['elsa', 'DEACTIVATED', 300],
  ['faisal', 'DROPPED', 150],
] as const;

for (const [name, status, weeklyPlanAmount] of samples) {
  const invited = status === 'INVITED';
  const [user] = await db.insert(users).values({
    email: `${name}@dev.local`,
    name: name[0].toUpperCase() + name.slice(1),
    phone: '9000000000',
    status,
    passwordHash: invited ? null : passwordHash,
    mfaSecretEnc: name === 'bala' ? encrypt(DEV_TOTP_SECRET) : null, // bala demonstrates optional MFA
  }).onConflictDoNothing().returning({ id: users.id });
  if (user) await db.insert(subscribers).values({ userId: user.id, weeklyPlanAmount, cycleStartDate: '2027-01-04' });
}

for (const [name, status] of [['Gopi', 'NEW'], ['Hema', 'CONTACTED'], ['Irfan', 'REJECTED']] as const) {
  const email = `${name.toLowerCase()}@lead.local`;
  const [existing] = await db.select().from(leads).where(eq(leads.email, email));
  if (!existing) await db.insert(leads).values({ name, email, phone: '9000000001', preferredAmount: 100, status });
}

console.log(`Seeded. Password for all *@dev.local users: ${DEV_PASSWORD}`);
console.log('Only bala uses MFA: pnpm mfa:code bala@dev.local');
await seedScenarios();
await pool.end();
