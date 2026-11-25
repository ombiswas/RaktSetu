import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import { validate } from '../src/common/middleware/validate.middleware.js';
import type { EnvConfig } from '../src/config/env.js';

describe('Validation Middleware', () => {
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

  const donorRequestSchema = {
    body: z.object({
      bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
      units: z.number().int().positive(),
      urgency: z.enum(['CRITICAL', 'HIGH', 'MEDIUM']),
    }),
  };

  it('accepts valid input and proceeds', async () => {
    const container = createContainer({ env: testEnv, logger });
    const app = createApp(container, {
      routes: (router) => {
        router.post('/api/requests', validate(donorRequestSchema), (req, res) => {
          res.status(201).json({ success: true, data: req.body });
        });
      },
    });

    const res = await request(app).post('/api/requests').send({
      bloodGroup: 'O+',
      units: 2,
      urgency: 'CRITICAL',
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      success: true,
      data: {
        bloodGroup: 'O+',
        units: 2,
        urgency: 'CRITICAL',
      },
    });
  });

  it('rejects invalid inputs with 400 and structured validation details', async () => {
    const container = createContainer({ env: testEnv, logger });
    const app = createApp(container, {
      routes: (router) => {
        router.post('/api/requests', validate(donorRequestSchema), (req, res) => {
          res.status(201).json({ success: true, data: req.body });
        });
      },
    });

    const res = await request(app).post('/api/requests').send({
      bloodGroup: 'INVALID_GROUP',
      units: -1,
    });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toBe('Validation failed');
    expect(Array.isArray(res.body.error.details)).toBe(true);

    const fields = res.body.error.details.map((issue: { field: string }) => issue.field);
    expect(fields).toContain('bloodGroup');
    expect(fields).toContain('units');
    expect(fields).toContain('urgency');
  });

  it('sanitizes potential MongoDB query operator injections in body', async () => {
    const container = createContainer({ env: testEnv, logger });
    const app = createApp(container, {
      routes: (router) => {
        router.post('/api/sanitize-test', (req, res) => {
          res.status(200).json({ received: req.body });
        });
      },
    });

    const res = await request(app).post('/api/sanitize-test').send({
      $gt: '',
      'nested.field': 'evil',
      safeField: 'validValue',
    });

    expect(res.status).toBe(200);
    expect(res.body.received).toEqual({
      safeField: 'validValue',
    });
    expect(res.body.received).not.toHaveProperty('$gt');
    expect(res.body.received).not.toHaveProperty('nested.field');
  });
});
