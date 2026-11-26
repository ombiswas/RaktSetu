import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import { DonorModel } from '../src/modules/donors/donor.model.js';
import { HospitalModel } from '../src/modules/hospitals/hospital.model.js';
import { BloodRequestModel } from '../src/modules/blood-requests/blood-request.model.js';
import { AuditLogModel } from '../src/modules/audit/audit.model.js';
import type { EnvConfig } from '../src/config/env.js';

describe('E2E Main Story: Hospital creates request -> Donor notified -> Accept -> Fulfilled', () => {
  let mongod: MongoMemoryServer;
  let testEnv: EnvConfig;
  const logger = createLogger('silent');

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);

    await DonorModel.createIndexes();
    await BloodRequestModel.createIndexes();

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
      VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
      VAPID_SUBJECT: 'mailto:admin@raktsetu.org',
    };
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('runs complete lifecycle from registration to fulfillment and contact reveal', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    // 1. Hospital registers
    const hospRegRes = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'apollo_e2e@raktsetu.org',
        password: 'HospitalPassword123!',
        role: 'hospital',
      })
      .expect(201);

    const hospUserId = hospRegRes.body.user.id;

    // Admin approves hospital user & hospital creates verified profile
    await mongoose.connection.collection('users').updateOne(
      { _id: new mongoose.Types.ObjectId(hospUserId) },
      { $set: { status: 'active' } },
    );

    // Refresh token with active status
    const activeHospToken = container.tokenService.generateAccessToken({
      id: hospUserId,
      email: 'apollo_e2e@raktsetu.org',
      role: 'hospital',
      status: 'active',
    });

    await HospitalModel.create({
      userId: hospUserId,
      name: 'Apollo Indraprastha',
      registrationNumber: 'HOSP-DEL-2024-001',
      contactNumber: '+911126925858',
      emergencyPhone: '+911126925859',
      address: 'Sarita Vihar, Delhi Mathura Road, New Delhi',
      location: {
        type: 'Point',
        coordinates: [77.2838, 28.5398], // Delhi Sarita Vihar
      },
    });

    // 2. Donor registers & creates profile with compatible blood group
    const donorRegRes = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'donor_e2e@raktsetu.org',
        password: 'DonorPassword123!',
        role: 'donor',
      })
      .expect(201);

    const donorUserId = donorRegRes.body.user.id;
    const donorToken = donorRegRes.body.accessToken;

    // Donor profile: O- (universal donor) located 2km away from hospital
    const donor = await DonorModel.create({
      userId: donorUserId,
      fullName: 'Vikramaditya Roy',
      phone: '+919811223344',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1995-04-12'),
      sex: 'male',
      weightKg: 72,
      location: {
        type: 'Point',
        coordinates: [77.285, 28.545], // ~1 km from Apollo
      },
      isAvailable: true,
      donationHistory: [],
    });

    // 3. Hospital creates emergency blood request
    const createReqRes = await request(app)
      .post('/api/blood-requests')
      .set('Authorization', `Bearer ${activeHospToken}`)
      .set('Idempotency-Key', 'req-idemp-e2e-001')
      .send({
        bloodGroup: 'O-',
        component: 'whole_blood',
        unitsNeeded: 1,
        urgency: 'critical',
        neededBy: new Date(Date.now() + 3 * 3600 * 1000).toISOString(),
        location: {
          type: 'Point',
          coordinates: [77.2838, 28.5398],
        },
      })
      .expect(201);

    const bloodRequestId = createReqRes.body.request._id;
    expect(bloodRequestId).toBeDefined();

    // 4. Ensure notification batch is sent for the request
    await container.notificationWorkflowService.sendTopKBatch(bloodRequestId);

    // 5. Donor checks inbox via API
    const inboxRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${donorToken}`)
      .expect(200);

    expect(inboxRes.body.data.length).toBeGreaterThanOrEqual(1);
    const notification = inboxRes.body.data[0];
    expect(notification.response).toBe('pending');

    // 6. Donor accepts the notification
    const acceptRes = await request(app)
      .post(`/api/notifications/${notification._id}/accept`)
      .set('Authorization', `Bearer ${donorToken}`)
      .expect(200);

    expect(acceptRes.body.message).toMatch(/accepted/i);
    expect(acceptRes.body.data).toBeDefined();

    // 7. Verify blood request transitioned to fulfilled
    const updatedRequest = await BloodRequestModel.findById(bloodRequestId);
    expect(updatedRequest).not.toBeNull();
    expect(updatedRequest!.unitsConfirmed).toBe(1);
    expect(updatedRequest!.status).toBe('fulfilled');

    // 8. Hospital views live status: revealed contacts must contain donor's identity
    const liveStatusRes = await request(app)
      .get(`/api/blood-requests/${bloodRequestId}/live-status`)
      .set('Authorization', `Bearer ${activeHospToken}`)
      .expect(200);

    const liveData = liveStatusRes.body.data;
    expect(liveData.status).toBe('fulfilled');
    expect(liveData.unitsConfirmed).toBe(1);
    expect(liveData.counts.accepted).toBe(1);
    expect(liveData.revealedContacts.length).toBe(1);
    expect(liveData.revealedContacts[0].fullName).toBe('Vikramaditya Roy');
    expect(liveData.revealedContacts[0].phone).toBe('+919811223344');

    // 9. Verify privacy audit: contact reveal event is recorded
    const auditLogs = await AuditLogModel.find({
      action: 'DONOR_CONTACT_REVEALED',
      targetId: donor._id.toString(),
    });
    expect(auditLogs.length).toBe(1);
    expect(auditLogs[0].details?.requestId).toBe(bloodRequestId.toString());
  });
});
