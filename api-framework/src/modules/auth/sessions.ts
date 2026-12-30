import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { importPKCS8, importSPKI, jwtVerify, SignJWT } from 'jose';
import { env } from '../../config/env';
import { randomToken, sha256 } from '../../lib/crypto';
import { unauthorized } from '../../lib/errors';
import { redis } from '../../lib/redis';
import type { Role } from '../../lib/permissions';

const privateKey = await importPKCS8(readFileSync(env.JWT_PRIVATE_KEY_PATH, 'utf8'), 'RS256');
const publicKey = await importSPKI(readFileSync(env.JWT_PUBLIC_KEY_PATH, 'utf8'), 'RS256');

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // absolute lifetime, rotation does not extend it

const sessionKey = (sid: string) => `sess:${sid}`;
const userKey = (userId: string) => `user-sess:${userId}`;

const signAccess = (userId: string, role: Role, sid: string) =>
  new SignJWT({ role, sid })
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey);

export async function createSession(userId: string, role: Role) {
  const sid = randomUUID();
  const secret = randomToken();
  await redis
    .multi()
    .hset(sessionKey(sid), { userId, hash: sha256(secret) })
    .expire(sessionKey(sid), SESSION_TTL_SECONDS)
    .sadd(userKey(userId), sid)
    .expire(userKey(userId), SESSION_TTL_SECONDS)
    .exec();
  return { accessToken: await signAccess(userId, role, sid), refreshToken: `${sid}.${secret}` };
}

// Atomic compare-and-swap. A replayed (already rotated) token destroys the session.
const ROTATE = `
local s = redis.call('HMGET', KEYS[1], 'userId', 'hash')
if not s[1] then return false end
if s[2] ~= ARGV[1] then redis.call('DEL', KEYS[1]) return false end
redis.call('HSET', KEYS[1], 'hash', ARGV[2])
return s[1]`;

export async function rotateSession(token: string) {
  const [sid, secret] = token.split('.');
  if (!sid || !secret) throw unauthorized();
  const next = randomToken();
  const userId = (await redis.eval(ROTATE, 1, sessionKey(sid), sha256(secret), sha256(next))) as string | null;
  if (!userId) throw unauthorized('Session expired. Please sign in again');
  return { sid, userId, refreshToken: `${sid}.${next}`, sign: (role: Role) => signAccess(userId, role, sid) };
}

export async function revokeSession(token: string) {
  const [sid, secret] = token.split('.');
  if (!sid || !secret) return;
  if ((await redis.hget(sessionKey(sid), 'hash')) === sha256(secret)) await redis.del(sessionKey(sid));
}

export async function revokeAllSessions(userId: string) {
  const sids = await redis.smembers(userKey(userId));
  await redis.del(userKey(userId), ...sids.map(sessionKey));
}

export async function verifyAccess(token: string) {
  try {
    const { payload } = await jwtVerify(token, publicKey, { algorithms: ['RS256'] });
    const sid = payload.sid as string;
    if (!(await redis.exists(sessionKey(sid)))) throw unauthorized();
    return { userId: payload.sub!, sid };
  } catch {
    throw unauthorized();
  }
}
