import { boolean, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const userRole = pgEnum('user_role', ['ADMIN', 'SUBSCRIBER']);
export const userStatus = pgEnum('user_status', ['INVITED', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'DROPPED']);
export const leadStatus = pgEnum('lead_status', ['NEW', 'CONTACTED', 'CONVERTED', 'REJECTED']);

const createdAt = timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  phone: text('phone'),
  role: userRole('role').notNull().default('SUBSCRIBER'),
  status: userStatus('status').notNull().default('INVITED'),
  isMaster: boolean('is_master').notNull().default(false),
  passwordHash: text('password_hash'),
  mfaSecretEnc: text('mfa_secret_enc'),
  createdAt,
  updatedAt,
}, (t) => [
  uniqueIndex('users_email_unique').on(t.email),
  uniqueIndex('users_single_master').on(t.isMaster).where(sql`${t.isMaster}`),
]);

export const subscribers = pgTable('subscribers', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  weeklyPlanAmount: integer('weekly_plan_amount').notNull(), // rupees
  cycleStartDate: date('cycle_start_date').notNull(),
  createdAt,
}, (t) => [
  check('subscribers_plan_tier', sql`${t.weeklyPlanAmount} in (50,100,150,200,250,300,500)`),
]);

export const leads = pgTable('leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  preferredAmount: integer('preferred_amount'),
  message: text('message'),
  status: leadStatus('status').notNull().default('NEW'),
  adminNotes: text('admin_notes'),
  convertedUserId: uuid('converted_user_id').references(() => users.id),
  createdAt,
  updatedAt,
}, (t) => [index('leads_status_idx').on(t.status, t.createdAt)]);

export const mfaRecoveryCodes = pgTable('mfa_recovery_codes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
}, (t) => [index('mfa_recovery_user_idx').on(t.userId)]);

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  actorId: uuid('actor_id').references(() => users.id),
  action: text('action').notNull(),
  targetId: uuid('target_id'),
  details: jsonb('details'),
  createdAt,
});

const paise = (name: string) => integer(name).notNull().default(0);

export const ledgerEntries = pgTable('ledger_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => subscribers.userId),
  entryDate: date('entry_date').notNull(),
  weekNumber: integer('week_number').notNull(),
  subscriptionCredit: paise('subscription_credit'),
  installmentCredit: paise('installment_credit'),
  installmentDebit: paise('installment_debit'),
  specialCredit: paise('special_credit'),
  specialDebit: paise('special_debit'),
  specialInterest: paise('special_interest'),
  lateInterest: paise('late_interest'),
  notes: text('notes'),
  createdAt,
  updatedAt,
}, (t) => [
  index('ledger_user_idx').on(t.userId, t.entryDate),
  index('ledger_date_idx').on(t.entryDate),
  check('ledger_week_range', sql`${t.weekNumber} between 1 and 52`),
]);

export const paymentStatus = pgEnum('payment_status', ['SUBMITTED', 'ACKNOWLEDGED', 'REJECTED']);

/** A subscriber's claim of payment. It reaches the ledger only when an admin acknowledges it. */
export const paymentSubmissions = pgTable('payment_submissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => subscribers.userId, { onDelete: 'cascade' }),
  weekNumber: integer('week_number').notNull(),
  subscription: integer('subscription').notNull(),
  installment: integer('installment').notNull(),
  late: integer('late').notNull(),
  method: text('method').$type<'CASH' | 'ONLINE'>().notNull(),
  paidOn: date('paid_on').notNull(),
  note: text('note'),
  proofPath: text('proof_path'),
  status: paymentStatus('status').notNull().default('SUBMITTED'),
  adminNote: text('admin_note'),
  ledgerEntryId: uuid('ledger_entry_id').references(() => ledgerEntries.id),
  createdAt,
  updatedAt,
}, (t) => [index('payment_submissions_status_idx').on(t.status, t.createdAt)]);

export const requestStatus = pgEnum('request_status', ['REQUESTED', 'VERIFIED', 'PREPARED', 'SENT', 'RECEIVED', 'REJECTED']);

/** A subscriber's request to borrow. The ledger changes only when the money is sent. */
export const moneyRequests = pgTable('money_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => subscribers.userId, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(), // paise, before upfront interest
  reason: text('reason').notNull(),
  status: requestStatus('status').notNull().default('REQUESTED'),
  offer: text('offer').$type<'REGULAR' | 'SPECIAL'>(),
  interest: integer('interest').notNull().default(0),
  adminNote: text('admin_note'),
  sendDetails: text('send_details'),
  repayBy: date('repay_by'),
  history: jsonb('history').$type<{ status: string; at: string }[]>().notNull().default([]),
  createdAt,
  updatedAt,
}, (t) => [index('money_requests_status_idx').on(t.status, t.createdAt)]);

/** Late interest owed for a missed week. Money actually collected is recorded in the ledger. */
export const lateCharges = pgTable('late_charges', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => subscribers.userId, { onDelete: 'cascade' }),
  weekNumber: integer('week_number').notNull(),
  deadline: date('deadline').notNull(),
  unpaid: integer('unpaid').notNull(),
  amount: integer('amount').notNull(),
  createdAt,
}, (t) => [uniqueIndex('late_charges_user_week').on(t.userId, t.weekNumber)]);

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  recipientUserId: uuid('recipient_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  dedupeKey: text('dedupe_key'),
  emailedAt: timestamp('emailed_at', { withTimezone: true }),
  createdAt,
}, (t) => [
  index('notifications_recipient_idx').on(t.recipientUserId, t.createdAt),
  uniqueIndex('notifications_dedupe').on(t.recipientUserId, t.dedupeKey),
]);
