// Integration tests. Needs `pnpm infra:up` and applied migrations. Removes the rows it creates.
import { eq, inArray, or } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';

process.loadEnvFile('../.env');
process.env.NODE_ENV = 'test';

const { buildApp } = await import('../src/app');
const { db, pool } = await import('../src/db/client');
const { users, subscribers, auditLogs } = await import('../src/db/schema');
const { hashPassword, encrypt, totpCode, randomToken } = await import('../src/lib/crypto');
const { redis } = await import('../src/lib/redis');

const app = await buildApp();
const created: string[] = [];
const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const password = 'Test-Password-123';
// A random source IP per run keeps rate-limit counters from earlier runs out of the way
const ip = () => `10.${Math.random() * 250 | 0}.${Math.random() * 250 | 0}.${Math.random() * 250 | 0}`;

async function makeUser(role: 'ADMIN' | 'SUBSCRIBER', mfa = true) {
  const [user] = await db.insert(users).values({
    email: `test-${randomToken(8).toLowerCase()}@test.local`, name: 'Test', role, status: 'ACTIVE',
    passwordHash: await hashPassword(password), mfaSecretEnc: mfa ? encrypt(secret) : null,
  }).returning();
  created.push(user.id);
  if (role === 'SUBSCRIBER') {
    await db.insert(subscribers).values({ userId: user.id, weeklyPlanAmount: 100, cycleStartDate: '2027-01-04' });
  }
  return user;
}

async function signIn(email: string) {
  const remoteAddress = ip();
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress, payload: { email, password } });
  const res = await app.inject({
    method: 'POST', url: '/api/auth/mfa/verify', remoteAddress,
    payload: { ticket: login.json().ticket, code: totpCode(secret) },
  });
  return { res, token: res.json().accessToken as string, cookie: res.cookies[0]?.value };
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

afterAll(async () => {
  if (created.length) {
    await db.delete(auditLogs).where(or(inArray(auditLogs.actorId, created), inArray(auditLogs.targetId, created)));
    await db.delete(subscribers).where(inArray(subscribers.userId, created));
    await db.delete(users).where(inArray(users.id, created));
  }
  await app.close();
  await Promise.all([pool.end(), redis.quit()]);
});

describe('auth and access control', () => {
  it('matches the RFC 6238 test vector', () => {
    expect(totpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1)).toBe('287082');
  });

  it('signs in with only a password when MFA is off', async () => {
    const user = await makeUser('SUBSCRIBER', false);
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', remoteAddress: ip(), payload: { email: user.email, password } });
    expect(res.json().accessToken).toBeTruthy();
    expect(res.cookies[0]?.name).toBe('refresh_token');
  });

  it('rotates refresh tokens and kills the session on reuse', async () => {
    const user = await makeUser('SUBSCRIBER');
    const { res, cookie, token } = await signIn(user.email);
    expect(res.statusCode).toBe(200);
    const refresh = (value: string) => app.inject({
      method: 'POST', url: '/api/auth/refresh', remoteAddress: ip(), cookies: { refresh_token: value },
    });
    const first = await refresh(cookie);
    expect(first.statusCode).toBe(200);
    expect((await refresh(cookie)).statusCode).toBe(401); // replayed
    expect((await refresh(first.cookies[0].value)).statusCode).toBe(401); // family revoked
    const me = await app.inject({ url: '/api/auth/me', headers: bearer(token) });
    expect(me.statusCode).toBe(401);
  });

  it('lets only admins manage subscribers, and suspension cuts access at once', async () => {
    const admin = await signIn((await makeUser('ADMIN')).email);
    const member = await makeUser('SUBSCRIBER');
    const memberSession = await signIn(member.email);

    const denied = await app.inject({ url: '/api/subscribers', headers: bearer(memberSession.token) });
    expect(denied.statusCode).toBe(403);
    expect((await app.inject({ url: '/api/subscribers' })).statusCode).toBe(401);

    const suspended = await app.inject({
      method: 'PATCH', url: `/api/subscribers/${member.id}/status`, headers: bearer(admin.token),
      payload: { status: 'SUSPENDED', reason: 'missed payments' },
    });
    expect(suspended.json().status).toBe('SUSPENDED');
    const after = await app.inject({ url: '/api/auth/me', headers: bearer(memberSession.token) });
    expect(after.statusCode).toBe(401);
    const [row] = await db.select().from(users).where(eq(users.id, member.id));
    expect(row.status).toBe('SUSPENDED');
  });

  it('rate limits the public lead form', async () => {
    const remoteAddress = ip();
    const send = () => app.inject({
      method: 'POST', url: '/api/public/leads', remoteAddress,
      payload: { name: 'Bot', email: 'bot@test.local', phone: '9000000000', website: 'spam' },
    });
    for (let i = 0; i < 3; i++) expect((await send()).statusCode).toBe(202);
    expect((await send()).statusCode).toBe(429);
  });
});
