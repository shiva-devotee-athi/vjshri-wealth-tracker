// DEVELOPMENT ONLY: prints the current authenticator code for a user (seeded or local).
import './guard';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/client';
import { users } from '../src/db/schema';
import { decrypt, totpCode } from '../src/lib/crypto';

const email = process.argv[2]?.toLowerCase();
const [user] = email ? await db.select().from(users).where(eq(users.email, email)) : [];
if (!user?.mfaSecretEnc) console.log('Usage: pnpm mfa:code <email>  (the user must have MFA set up)');
else console.log(totpCode(decrypt(user.mfaSecretEnc)));
await pool.end();
