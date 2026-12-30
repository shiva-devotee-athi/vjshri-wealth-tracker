import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { env } from '../../config/env';
import { db } from '../../db/client';
import { auditLogs, mfaRecoveryCodes, users } from '../../db/schema';
import { decrypt, encrypt, hashPassword, matchTotp, newTotpSecret, otpauthUrl, randomToken, sha256, verifyPassword } from '../../lib/crypto';
import { PlatformError, unauthorized } from '../../lib/errors';
import { notify } from '../../lib/notify';
import { newPassword } from '../../lib/password';
import { redis } from '../../lib/redis';
import { requirePermission } from '../../plugins/auth-guard';
import { createSession, revokeSession, rotateSession, SESSION_TTL_SECONDS } from './sessions';

const COOKIE = 'refresh_token';
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/api/auth',
  secure: env.NODE_ENV === 'production',
};
const setRefreshCookie = (reply: FastifyReply, token: string) =>
  reply.setCookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_TTL_SECONDS });

const LOCK_SECONDS = 15 * 60;
const locked = () => new PlatformError(429, 'ACCOUNT_LOCKED', 'Too many failed attempts. Try again in 15 minutes');
const assertNotLocked = async (key: string, max: number) => {
  if (Number(await redis.get(key)) >= max) throw locked();
};
const recordFailure = (key: string) => redis.multi().incr(key).expire(key, LOCK_SECONDS).exec();

// Verified when the email is unknown, so response time does not reveal which emails exist.
const dummyHash = await hashPassword(randomToken());

const tokenResponse = z.object({
  accessToken: z.string(),
  user: z.object({ id: z.string(), name: z.string(), role: z.enum(['ADMIN', 'SUBSCRIBER']) }),
  recoveryCodes: z.array(z.string()).optional(),
});

/** Changing MFA needs the password again, so a stolen access token cannot do it. */
async function confirmPassword(user: typeof users.$inferSelect, password: string) {
  const key = `pw-fail:${user.id}`;
  await assertNotLocked(key, 5);
  if (!(await verifyPassword(user.passwordHash!, password))) {
    await recordFailure(key);
    throw new PlatformError(400, 'WRONG_PASSWORD', 'Password is incorrect');
  }
}

const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const limit = (max: number) => ({ rateLimit: { max, timeWindow: '1 minute' } });

  app.post('/activate', {
    config: limit(5),
    schema: {
      body: z.object({ token: z.string().min(20).max(100), password: newPassword }),
      response: { 200: z.object({ message: z.string() }) },
    },
  }, async (req) => {
    const invalid = () => new PlatformError(400, 'INVALID_INVITE', 'This invite is invalid or has expired');
    const userId = await redis.getdel(`invite:${sha256(req.body.token)}`);
    if (!userId) throw invalid();
    const updated = await db
      .update(users)
      .set({ passwordHash: await hashPassword(req.body.password), status: 'ACTIVE' })
      .where(and(eq(users.id, userId), eq(users.status, 'INVITED')))
      .returning({ id: users.id });
    if (!updated.length) throw invalid();
    await db.insert(auditLogs).values({ actorId: userId, action: 'user.activated', targetId: userId });
    return { message: 'Account activated. You can sign in now' };
  });

  // Password is enough unless the user turned on MFA; then a ticket is returned for step 2.
  app.post('/login', {
    config: limit(5),
    schema: {
      body: z.object({ email: z.email().toLowerCase(), password: z.string().max(128) }),
      response: {
        200: z.union([z.object({ ticket: z.string(), mfa: z.literal('REQUIRED') }), tokenResponse]),
      },
    },
  }, async (req, reply) => {
    const { email, password } = req.body;
    const failKey = `login-fail:${email}:${req.ip}`;
    await assertNotLocked(failKey, 5);

    const [user] = await db.select().from(users).where(eq(users.email, email));
    const ok = await verifyPassword(user?.passwordHash ?? dummyHash, password);
    if (!user || !ok || user.status !== 'ACTIVE') {
      await recordFailure(failKey);
      throw unauthorized('Invalid email or password');
    }

    if (!user.mfaSecretEnc) {
      await redis.del(failKey);
      await db.insert(auditLogs).values({ actorId: user.id, action: 'auth.login', targetId: user.id });
      const { accessToken, refreshToken } = await createSession(user.id, user.role);
      setRefreshCookie(reply, refreshToken);
      return { accessToken, user: { id: user.id, name: user.name, role: user.role } };
    }

    const ticket = randomToken();
    await redis.set(`mfa:${sha256(ticket)}`, JSON.stringify({ userId: user.id, failKey }), 'EX', 300);
    return { ticket, mfa: 'REQUIRED' as const };
  });

  // Step 2: authenticator code (or a one-time recovery code).
  app.post('/mfa/verify', {
    config: limit(10),
    schema: {
      body: z.object({ ticket: z.string().max(100), code: z.string().max(10).optional(), recoveryCode: z.string().max(40).optional() }),
      response: { 200: tokenResponse },
    },
  }, async (req, reply) => {
    const ticketKey = `mfa:${sha256(req.body.ticket)}`;
    const raw = await redis.get(ticketKey);
    if (!raw) throw unauthorized('Sign-in expired. Start again');
    const { userId, failKey } = JSON.parse(raw) as { userId: string; failKey: string };

    const mfaFailKey = `mfa-fail:${userId}`;
    await assertNotLocked(mfaFailKey, 5);

    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user || user.status !== 'ACTIVE' || !user.mfaSecretEnc) throw unauthorized();

    const secretEnc = user.mfaSecretEnc;
    let valid = false;
    if (req.body.code) {
      const step = matchTotp(decrypt(secretEnc), req.body.code);
      // NX makes each time step usable once (replay protection)
      valid = step !== null && (await redis.set(`totp-used:${userId}:${step}`, '1', 'EX', 90, 'NX')) === 'OK';
    } else if (req.body.recoveryCode) {
      const used = await db
        .update(mfaRecoveryCodes)
        .set({ usedAt: new Date() })
        .where(and(
          eq(mfaRecoveryCodes.userId, userId),
          eq(mfaRecoveryCodes.codeHash, sha256(req.body.recoveryCode)),
          isNull(mfaRecoveryCodes.usedAt),
        ))
        .returning({ id: mfaRecoveryCodes.id });
      valid = used.length === 1;
    }
    if (!valid) {
      await recordFailure(mfaFailKey);
      throw unauthorized('Invalid code');
    }
    if (!(await redis.del(ticketKey))) throw unauthorized('Sign-in expired. Start again');

    await redis.del(mfaFailKey, failKey);
    await db.insert(auditLogs).values({ actorId: userId, action: 'auth.login', targetId: userId });
    const { accessToken, refreshToken } = await createSession(userId, user.role);
    setRefreshCookie(reply, refreshToken);
    return { accessToken, user: { id: user.id, name: user.name, role: user.role } };
  });

  app.post('/refresh', { config: limit(20), schema: { response: { 200: tokenResponse } } }, async (req, reply) => {
    const session = await rotateSession(req.cookies[COOKIE] ?? '');
    const [user] = await db.select().from(users).where(eq(users.id, session.userId));
    if (!user || user.status !== 'ACTIVE') throw unauthorized();
    setRefreshCookie(reply, session.refreshToken);
    return { accessToken: await session.sign(user.role), user: { id: user.id, name: user.name, role: user.role } };
  });

  app.post('/logout', { config: limit(20) }, async (req, reply) => {
    await revokeSession(req.cookies[COOKIE] ?? '');
    reply.clearCookie(COOKIE, cookieOptions);
    return reply.code(204).send();
  });

  app.get('/me', {
    preHandler: requirePermission('profile:read'),
    schema: {
      security: [{ bearer: [] }],
      response: { 200: z.object({ id: z.string(), email: z.string(), name: z.string(), role: z.string(), status: z.string(), mfaEnabled: z.boolean() }) },
    },
  }, async (req) => ({ ...req.user!, mfaEnabled: !!req.user!.mfaSecretEnc }));

  const signedIn = { preHandler: requirePermission('profile:read'), config: limit(5) };
  const security = [{ bearer: [] }];

  app.post('/mfa/setup', { ...signedIn, schema: { security, body: z.object({ password: z.string().max(128) }) } }, async (req) => {
    const user = req.user!;
    if (user.mfaSecretEnc) throw new PlatformError(409, 'CONFLICT', 'MFA is already on');
    await confirmPassword(user, req.body.password);
    const secret = newTotpSecret();
    await redis.set(`mfa-setup:${user.id}`, encrypt(secret), 'EX', 600);
    return { secret, otpauthUrl: otpauthUrl(user.email, secret) };
  });

  app.post('/mfa/enable', { ...signedIn, schema: { security, body: z.object({ code: z.string().max(10) }) } }, async (req) => {
    const userId = req.user!.id;
    const secretEnc = await redis.get(`mfa-setup:${userId}`);
    if (!secretEnc || matchTotp(decrypt(secretEnc), req.body.code) === null) {
      throw new PlatformError(400, 'INVALID_CODE', 'Code is wrong or setup expired');
    }
    const recoveryCodes = Array.from({ length: 8 }, () => randomToken(9));
    await db.transaction(async (tx) => {
      await tx.update(users).set({ mfaSecretEnc: secretEnc }).where(eq(users.id, userId));
      await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, userId));
      await tx.insert(mfaRecoveryCodes).values(recoveryCodes.map((c) => ({ userId, codeHash: sha256(c) })));
    });
    await redis.del(`mfa-setup:${userId}`);
    await notify(userId, { type: 'SECURITY', title: 'Authenticator turned on', body: 'Sign-in now asks for a code. If this was not you, contact the admin.' });
    return { recoveryCodes };
  });

  app.post('/mfa/disable', { ...signedIn, schema: { security, body: z.object({ password: z.string().max(128) }) } }, async (req, reply) => {
    const user = req.user!;
    await confirmPassword(user, req.body.password);
    await db.transaction(async (tx) => {
      await tx.update(users).set({ mfaSecretEnc: null }).where(eq(users.id, user.id));
      await tx.delete(mfaRecoveryCodes).where(eq(mfaRecoveryCodes.userId, user.id));
    });
    await notify(user.id, { type: 'SECURITY', title: 'Authenticator turned off', body: 'Sign-in now needs only your password. If this was not you, contact the admin.' });
    return reply.code(204).send();
  });
};

export default authRoutes;
