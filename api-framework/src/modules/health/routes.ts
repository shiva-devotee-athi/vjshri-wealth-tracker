import { sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { db } from '../../db/client';
import { redis } from '../../lib/redis';

const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/health', async () => {
    await Promise.all([db.execute(sql`select 1`), redis.ping()]);
    return { status: 'ok' };
  });
};

export default healthRoutes;
