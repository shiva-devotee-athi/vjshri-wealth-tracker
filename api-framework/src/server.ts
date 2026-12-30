import { buildApp } from './app';
import { env } from './config/env';
import { pool } from './db/client';
import { redis } from './lib/redis';
import { runLateCheck } from './modules/ledger/late';

const app = await buildApp();
await app.listen({ port: env.PORT, host: env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1' });

// Deadline reminders and late interest: at start, then hourly. Safe to repeat.
const lateCheck = () => runLateCheck().catch((err) => app.log.error(err));
void lateCheck();
setInterval(lateCheck, 3_600_000).unref();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await app.close();
    await Promise.all([pool.end(), redis.quit()]);
    process.exit(0);
  });
}
