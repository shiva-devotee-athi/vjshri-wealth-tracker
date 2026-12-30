// DEVELOPMENT ONLY: readable tables of users and leads (never prints secrets).
import './guard';
import { db, pool } from '../src/db/client';
import { auditLogs, leads, users } from '../src/db/schema';
import { desc } from 'drizzle-orm';

console.log('\nUsers');
console.table(await db.select({
  email: users.email, role: users.role, status: users.status, master: users.isMaster, id: users.id,
}).from(users).orderBy(users.createdAt));

console.log('Leads');
console.table(await db.select({ name: leads.name, email: leads.email, status: leads.status, id: leads.id }).from(leads));

console.log('Last 10 audit entries');
console.table(await db.select({ action: auditLogs.action, target: auditLogs.targetId, at: auditLogs.createdAt })
  .from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10));
await pool.end();
