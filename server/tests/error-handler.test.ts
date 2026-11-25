import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import {
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  NotFoundError,
} from '../src/common/errors/app-error.js';
import type { EnvConfig } from '../src/config/env.js';

describe('Central Error Middleware & Error Shape', () => {
  const testEnv: EnvConfig = {
    NODE_ENV: 'test',
    PORT: 5000,
    MONGO_URI: 'mongodb://localhost:27017/dummy',
    CORS_ORIGIN: '*',
    LOG_LEVEL: 'fatal',
    RATE_LIMIT_WINDOW_MS: 60000,
    RATE_LIMIT_MAX: 1000,
    BODY_LIMIT: '100kb',
  };
  const logger = createLogger('silent');

  it('returns 404 for undefined routes with standard error shape', async () => {
    const container = createContainer({ env: testEnv, logger });
    const app = createApp(container);

    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'Route not found: GET /api/does-not-exist',
      requestId: expect.any(String),
    });
    expect(res.headers['x-request-id']).toBe(res.body.error.requestId);
  });

  it('formats custom AppError subclasses with correct statusCode and code', async () => {
    const container = createContainer({ env: testEnv, logger });
    const app = createApp(container, {
      routes: (router) => {
        router.get('/test/unauthorized', () => {
          throw new UnauthorizedError('Token is invalid');
        });

        router.get('/test/forbidden', () => {
          throw new ForbiddenError('Access denied');
        });

        router.get('/test/conflict', () => {
          throw new ConflictError('Donor already registered for request', { donorId: '123' });
        });

        router.get('/test/not-found', () => {
          throw new NotFoundError('Donor profile not found');
        });
      },
    });

    // Test Unauthorized
    const resAuth = await request(app).get('/test/unauthorized');
    expect(resAuth.status).toBe(401);
    expect(resAuth.body.error.code).toBe('UNAUTHORIZED');
    expect(resAuth.body.error.message).toBe('Token is invalid');

    // Test Forbidden
    const resForbid = await request(app).get('/test/forbidden');
    expect(resForbid.status).toBe(403);
    expect(resForbid.body.error.code).toBe('FORBIDDEN');

    // Test Conflict
    const resConflict = await request(app).get('/test/conflict');
    expect(resConflict.status).toBe(409);
    expect(resConflict.body.error.code).toBe('CONFLICT');
    expect(resConflict.body.error.details).toEqual({ donorId: '123' });

    // Test NotFound
    const resNotFound = await request(app).get('/test/not-found');
    expect(resNotFound.status).toBe(404);
    expect(resNotFound.body.error.code).toBe('NOT_FOUND');
  });

  it('handles unexpected errors with 500 and sanitized message', async () => {
    const container = createContainer({ env: testEnv, logger });
    const app = createApp(container, {
      routes: (router) => {
        router.get('/test/crash', () => {
          throw new Error('Database connection explosion with secrets');
        });
      },
    });

    const res = await request(app).get('/test/crash');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
        requestId: expect.any(String),
      },
    });
    // Ensure raw internal error is NOT leaked in the response body
    expect(JSON.stringify(res.body)).not.toContain('Database connection explosion');
  });

  it('propagates custom X-Request-Id header throughout response and error body', async () => {
    const container = createContainer({ env: testEnv, logger });
    const app = createApp(container);

    const customId = 'client-provided-request-id-456';
    const res = await request(app).get('/api/not-found').set('X-Request-Id', customId);

    expect(res.headers['x-request-id']).toBe(customId);
    expect(res.body.error.requestId).toBe(customId);
  });
});
