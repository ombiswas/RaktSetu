import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import type { EnvConfig } from '../src/config/env.js';

describe('Health and Readiness Endpoints', () => {
  let mongod: MongoMemoryServer;
  let testEnv: EnvConfig;
  const logger = createLogger('silent');

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);

    testEnv = {
      NODE_ENV: 'test',
      PORT: 5000,
      MONGO_URI: uri,
      CORS_ORIGIN: 'http://localhost:5173',
      LOG_LEVEL: 'fatal',
      RATE_LIMIT_WINDOW_MS: 60000,
      RATE_LIMIT_MAX: 1000,
      BODY_LIMIT: '100kb',
    };
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('GET /health returns 200 with liveness payload', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('GET /ready returns 200 when MongoDB is connected', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    const res = await request(app).get('/ready');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ready',
      mongo: 'connected',
    });
  });

  it('GET /ready returns 503 when MongoDB is disconnected', async () => {
    // Mock connection with readyState 0 (disconnected)
    const disconnectedMock = {
      readyState: 0,
    } as unknown as mongoose.Connection;

    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: disconnectedMock,
    });
    const app = createApp(container);

    const res = await request(app).get('/ready');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'not_ready',
      mongo: 'disconnected',
    });
  });

  it('GET /docs and /docs/openapi.json return 200 in non-production', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    const openApiRes = await request(app).get('/docs/openapi.json');
    expect(openApiRes.status).toBe(200);
    expect(openApiRes.body).toHaveProperty('openapi', '3.1.0');
    expect(openApiRes.body.info).toHaveProperty('title');

    const htmlRes = await request(app).get('/docs');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.text).toContain('SwaggerUIBundle');
  });
});
