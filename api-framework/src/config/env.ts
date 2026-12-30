import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().default(1025),
  MAIL_FROM: z.string().default('no-reply@subscribers.local'),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_PRIVATE_KEY_PATH: z.string().default('keys/jwt_private.pem'),
  JWT_PUBLIC_KEY_PATH: z.string().default('keys/jwt_public.pem'),
  MFA_ENC_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'must be 64 hex characters'),
  ADMIN_EMAIL: z.email(),
  // Late interest: percent of the unpaid amount, charged once per missed week.
  LATE_INTEREST_PERCENT: z.coerce.number().min(0).max(100).default(2),
  LATE_GRACE_DAYS: z.coerce.number().int().min(0).max(6).default(0),
  // Weeks with an earlier deadline are never charged (protects history not yet entered).
  LATE_CHARGE_FROM: z.iso.date().default('2026-12-28'),
});

export const env = schema.parse(process.env);
