import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import type { EnvConfig } from '../src/config/env.js';
import type { RequestCreatedEvent } from '../src/modules/blood-requests/domain/events.js';

describe('Blood Requests Module (Integration, Idempotency, Authorisation & Pagination)', () => {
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
      CORS_ORIGIN: '*',
      LOG_LEVEL: 'fatal',
      RATE_LIMIT_WINDOW_MS: 60000,
      RATE_LIMIT_MAX: 1000,
      BODY_LIMIT: '100kb',
      JWT_SECRET: 'test-jwt-super-secret-key-32-chars-long',
      JWT_EXPIRES_IN: '15m',
      REFRESH_TOKEN_EXPIRES_IN_DAYS: 7,
      PASSWORD_RESET_EXPIRES_IN_HOURS: 1,
      EMAIL_FROM: 'noreply@raktsetu.org',
      APP_URL: 'http://localhost:5173',
    };
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('validates idempotency, authorisation, pagination caps, and state transitions', async () => {
    const emittedEvents: RequestCreatedEvent[] = [];

    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });

    // Subscribe to domain event bus to track emitted events
    container.eventBus.subscribe<RequestCreatedEvent>('RequestCreated', (event) => {
      emittedEvents.push(event);
    });

    const app = createApp(container);

    // 1. Setup Admin to approve hospitals
    const _adminReg = await request(app).post('/api/auth/register').send({
      email: 'superadmin@raktsetu.org',
      password: 'AdminPassword123!',
      role: 'hospital',
    });
    // Manually escalate to active admin in DB
    await mongoose.connection.collection('users').updateOne(
      { email: 'superadmin@raktsetu.org' },
      { $set: { role: 'admin', status: 'active' } },
    );
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'superadmin@raktsetu.org',
      password: 'AdminPassword123!',
    });
    const adminToken = adminLogin.body.accessToken;

    // 2. Register Hospital A & Hospital B
    const hospAReg = await request(app).post('/api/auth/register').send({
      email: 'aiims@raktsetu.org',
      password: 'Password123!',
      role: 'hospital',
    });
    const hospAId = hospAReg.body.user.id;

    const hospBReg = await request(app).post('/api/auth/register').send({
      email: 'safdarjung@raktsetu.org',
      password: 'Password123!',
      role: 'hospital',
    });
    const hospBId = hospBReg.body.user.id;

    // Register a Donor
    const donorReg = await request(app).post('/api/auth/register').send({
      email: 'donor_charlie@raktsetu.org',
      password: 'Password123!',
      role: 'donor',
    });
    const donorToken = donorReg.body.accessToken;

    // Approve both hospitals
    await request(app)
      .post(`/api/admin/organisations/${hospAId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(app)
      .post(`/api/admin/organisations/${hospBId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    // Login Hospital A and create profile
    const hospALogin = await request(app).post('/api/auth/login').send({
      email: 'aiims@raktsetu.org',
      password: 'Password123!',
    });
    const hospAToken = hospALogin.body.accessToken;

    await request(app)
      .post('/api/hospitals/profile')
      .set('Authorization', `Bearer ${hospAToken}`)
      .send({
        name: 'AIIMS New Delhi',
        registrationNumber: 'HOSP-AIIMS-01',
        contactNumber: '+91 11 26588500',
        emergencyPhone: '+91 11 26588700',
        address: 'Ansari Nagar, New Delhi',
        location: {
          type: 'Point',
          coordinates: [77.209, 28.5672],
        },
      });

    // Login Hospital B and create profile
    const hospBLogin = await request(app).post('/api/auth/login').send({
      email: 'safdarjung@raktsetu.org',
      password: 'Password123!',
    });
    const hospBToken = hospBLogin.body.accessToken;

    await request(app)
      .post('/api/hospitals/profile')
      .set('Authorization', `Bearer ${hospBToken}`)
      .send({
        name: 'Safdarjung Hospital',
        registrationNumber: 'HOSP-SAFD-02',
        contactNumber: '+91 11 26165060',
        emergencyPhone: '+91 11 26165080',
        address: 'Ring Road, New Delhi',
        location: {
          type: 'Point',
          coordinates: [77.2075, 28.5701],
        },
      });

    // -------------------------------------------------------------
    // Test A: Idempotency-Key Header Requirement
    // -------------------------------------------------------------
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const missingKeyRes = await request(app)
      .post('/api/blood-requests')
      .set('Authorization', `Bearer ${hospAToken}`)
      .send({
        bloodGroup: 'O-',
        component: 'whole_blood',
        unitsNeeded: 2,
        urgency: 'critical',
        neededBy: futureDate,
      });

    expect(missingKeyRes.status).toBe(400);
    expect(missingKeyRes.body.error.code).toBe('VALIDATION_ERROR');

    // -------------------------------------------------------------
    // Test B: Idempotency Behavior & Event Publishing
    // -------------------------------------------------------------
    const idempotencyKey = 'req-key-emergency-001';

    const createRes1 = await request(app)
      .post('/api/blood-requests')
      .set('Authorization', `Bearer ${hospAToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({
        bloodGroup: 'O-',
        component: 'whole_blood',
        unitsNeeded: 3,
        urgency: 'critical',
        neededBy: futureDate,
      });

    expect(createRes1.status).toBe(201);
    const createdRequestId = createRes1.body.request._id;
    expect(createdRequestId).toBeDefined();
    expect(createRes1.body.request.status).toBe('created');
    expect(createRes1.body.request.bloodGroup).toBe('O-');
    expect(emittedEvents).toHaveLength(1);
    expect(emittedEvents[0].requestId).toBe(createdRequestId);
    expect(emittedEvents[0].bloodGroup).toBe('O-');

    // Send duplicate request with identical idempotency key
    const createRes2 = await request(app)
      .post('/api/blood-requests')
      .set('Authorization', `Bearer ${hospAToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({
        bloodGroup: 'O-',
        component: 'whole_blood',
        unitsNeeded: 3,
        urgency: 'critical',
        neededBy: futureDate,
      });

    // Idempotent hit: returns matching record, does NOT create duplicate, does NOT emit duplicate event
    expect([200, 201]).toContain(createRes2.status);
    expect(createRes2.body.request._id).toBe(createdRequestId);
    expect(emittedEvents).toHaveLength(1); // Still 1! No duplicate event fired

    // -------------------------------------------------------------
    // Test C: Authorisation & Ownership Isolation
    // -------------------------------------------------------------
    // 1. Donor cannot create blood request (403 Forbidden)
    const donorCreateRes = await request(app)
      .post('/api/blood-requests')
      .set('Authorization', `Bearer ${donorToken}`)
      .set('Idempotency-Key', 'donor-attempt-01')
      .send({
        bloodGroup: 'O-',
        component: 'whole_blood',
        unitsNeeded: 1,
        urgency: 'standard',
        neededBy: futureDate,
      });
    expect(donorCreateRes.status).toBe(403);

    // 2. Hospital B cannot see Hospital A's request
    const hospBViewA = await request(app)
      .get(`/api/blood-requests/${createdRequestId}`)
      .set('Authorization', `Bearer ${hospBToken}`);
    expect(hospBViewA.status).toBe(404);

    // 3. Hospital B cannot cancel Hospital A's request
    const hospBCancelA = await request(app)
      .post(`/api/blood-requests/${createdRequestId}/cancel`)
      .set('Authorization', `Bearer ${hospBToken}`);
    expect(hospBCancelA.status).toBe(404);

    // 4. Hospital A CAN view their own request
    const hospAViewOwn = await request(app)
      .get(`/api/blood-requests/${createdRequestId}`)
      .set('Authorization', `Bearer ${hospAToken}`);
    expect(hospAViewOwn.status).toBe(200);
    expect(hospAViewOwn.body.request._id).toBe(createdRequestId);

    // -------------------------------------------------------------
    // Test D: Pagination Caps & List Isolation
    // -------------------------------------------------------------
    // Create 4 more requests for Hospital A (total 5)
    for (let i = 2; i <= 5; i++) {
      await request(app)
        .post('/api/blood-requests')
        .set('Authorization', `Bearer ${hospAToken}`)
        .set('Idempotency-Key', `hospA-req-00${i}`)
        .send({
          bloodGroup: i % 2 === 0 ? 'B+' : 'A+',
          component: 'prbc',
          unitsNeeded: i,
          urgency: i === 2 ? 'urgent' : 'standard',
          neededBy: futureDate,
        });
    }

    // Hospital B has 0 requests
    const hospBList = await request(app)
      .get('/api/blood-requests')
      .set('Authorization', `Bearer ${hospBToken}`);
    expect(hospBList.status).toBe(200);
    expect(hospBList.body.total).toBe(0);
    expect(hospBList.body.items).toHaveLength(0);

    // Hospital A list with pagination cap check
    const hospAPaginated = await request(app)
      .get('/api/blood-requests?page=1&limit=2')
      .set('Authorization', `Bearer ${hospAToken}`);
    expect(hospAPaginated.status).toBe(200);
    expect(hospAPaginated.body.total).toBe(5);
    expect(hospAPaginated.body.items).toHaveLength(2);
    expect(hospAPaginated.body.totalPages).toBe(3);

    // Requesting excessive limit (limit=500) must be capped at 50
    const hospACapped = await request(app)
      .get('/api/blood-requests?limit=500')
      .set('Authorization', `Bearer ${hospAToken}`);
    expect(hospACapped.status).toBe(200);
    expect(hospACapped.body.limit).toBe(50); // Capped at max 50
    expect(hospACapped.body.total).toBe(5);

    // -------------------------------------------------------------
    // Test E: Cancel & Close Transitions
    // -------------------------------------------------------------
    // Cancel request
    const cancelRes = await request(app)
      .post(`/api/blood-requests/${createdRequestId}/cancel`)
      .set('Authorization', `Bearer ${hospAToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.request.status).toBe('cancelled');

    // Attempting to cancel an already cancelled request throws invalid state transition
    const cancelAgainRes = await request(app)
      .post(`/api/blood-requests/${createdRequestId}/cancel`)
      .set('Authorization', `Bearer ${hospAToken}`);
    expect(cancelAgainRes.status).toBe(400);
    expect(cancelAgainRes.body.error.code).toBe('INVALID_STATE_TRANSITION');
  });
});
