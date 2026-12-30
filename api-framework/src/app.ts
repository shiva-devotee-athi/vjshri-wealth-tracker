import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyError } from 'fastify';
import { hasZodFastifySchemaValidationErrors, jsonSchemaTransform, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { env } from './config/env';
import { PlatformError } from './lib/errors';
import { redis } from './lib/redis';
import authRoutes from './modules/auth/routes';
import healthRoutes from './modules/health/routes';
import ledgerRoutes from './modules/ledger/routes';
import notificationRoutes from './modules/notifications/routes';
import paymentRoutes from './modules/payments/routes';
import requestRoutes from './modules/requests/routes';
import { adminLeadRoutes, publicLeadRoutes } from './modules/leads/routes';
import subscriberRoutes from './modules/subscribers/routes';

export async function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV === 'test' ? false : { redact: ['req.headers.authorization', 'req.headers.cookie'] },
    bodyLimit: 64 * 1024,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((err: FastifyError, req, reply) => {
    let error: PlatformError;
    if (err instanceof PlatformError) error = err;
    else if (hasZodFastifySchemaValidationErrors(err)) {
      error = new PlatformError(400, 'VALIDATION_ERROR', 'Check the submitted fields',
        err.validation.map((v) => ({ field: v.instancePath.slice(1), message: v.message })));
    } else if (err.statusCode && err.statusCode < 500) {
      error = new PlatformError(err.statusCode, 'BAD_REQUEST', err.message);
    } else {
      req.log.error(err);
      error = new PlatformError(500, 'INTERNAL_ERROR', 'Something went wrong');
    }
    const { code, message, statusCode, details } = error;
    return reply.code(statusCode).send({ code, message, statusCode, details, requestId: req.id });
  });

  await app.register(cors, { origin: env.WEB_ORIGIN, credentials: true, methods: ['GET', 'POST', 'PATCH'] });
  await app.register(cookie);
  await app.register(rateLimit, {
    redis,
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: () => new PlatformError(429, 'RATE_LIMITED', 'Too many requests. Please try again later'),
  });

  app.setNotFoundHandler({ preHandler: app.rateLimit() }, (req, reply) =>
    reply.code(404).send({ code: 'NOT_FOUND', message: 'Route not found', statusCode: 404, requestId: req.id }));

  // Browsers always send Origin on cross-site writes; refuse any that is not our web app (CSRF).
  app.addHook('onRequest', async (req) => {
    const { origin } = req.headers;
    const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (isWrite && origin && origin !== env.WEB_ORIGIN && origin !== `http://localhost:${env.PORT}`) {
      throw new PlatformError(403, 'BAD_ORIGIN', 'Request origin is not allowed');
    }
  });

  if (env.NODE_ENV !== 'production') {
    await app.register(swagger, {
      openapi: {
        info: { title: 'Subscribers API', version: '0.1.0' },
        components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
      },
      transform: jsonSchemaTransform,
    });
    await app.register(swaggerUi, { routePrefix: '/docs' });
  }

  await app.register(healthRoutes, { prefix: '/api' });
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(publicLeadRoutes, { prefix: '/api/public' });
  await app.register(adminLeadRoutes, { prefix: '/api/leads' });
  await app.register(subscriberRoutes, { prefix: '/api/subscribers' });
  await app.register(ledgerRoutes, { prefix: '/api/ledger' });
  await app.register(notificationRoutes, { prefix: '/api/notifications' });
  await app.register(paymentRoutes, { prefix: '/api/payments' });
  await app.register(requestRoutes, { prefix: '/api/requests' });
  return app;
}
