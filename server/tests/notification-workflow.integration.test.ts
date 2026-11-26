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
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import type { EnvConfig } from '../src/config/env.js';

describe('Notification Workflow (Atomic Accept, Concurrency, Scheduler & Expiry)', () => {
  let mongod: MongoMemoryServer;
  let testEnv: EnvConfig;
  const logger = createLogger('silent');

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);

    await DonorModel.createIndexes();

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

  it('prevents double-processing via atomic scheduler lock', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });

    // Create a request due for workflow processing
    const hospitalUser = await mongoose.connection.collection('users').insertOne({
      email: 'sched_hosp@raktsetu.org',
      role: 'hospital',
      status: 'active',
      createdAt: new Date(),
    });

    const hospital = await mongoose.connection.collection('hospitals').insertOne({
      userId: hospitalUser.insertedId,
      name: 'City Care General',
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: { phone: '+919876543210', emergencyPhone: '+919876543211', email: 'sched_hosp@raktsetu.org' },
    });

    const bloodReq = await BloodRequestModel.create({
      hospitalId: hospital.insertedId,
      bloodGroup: 'O+',
      component: 'whole_blood',
      unitsNeeded: 2,
      urgency: 'urgent',
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      neededBy: new Date(Date.now() + 86400000),
      status: 'notifying',
      idempotencyKey: 'sched-key-1',
      workflow: {
        batchNo: 1,
        nextActionAt: new Date(Date.now() - 5000), // Due in past
        lockedUntil: null,
        lockedBy: null,
        waitWindowSeconds: 600,
        currentRadiusKm: 5,
        notifiedDonorIds: [],
      },
    });

    // Worker 1 and Worker 2 try to process due requests concurrently
    const [processed1, processed2] = await Promise.all([
      container.notificationWorkflowService.processDueRequests('worker-alpha'),
      container.notificationWorkflowService.processDueRequests('worker-beta'),
    ]);

    // Exactly one worker claims and handles the due request
    expect(processed1 + processed2).toBe(1);

    const refetched = await BloodRequestModel.findById(bloodReq._id);
    expect(refetched?.workflow?.lockedUntil).toBeNull();
  });

  it('handles concurrent donor accepts for the last unit atomically and returns 409 to runner-up', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    // 1. Setup hospital and request needing exactly 1 unit
    const hospUser = await mongoose.connection.collection('users').insertOne({
      email: 'concur_hosp@raktsetu.org',
      role: 'hospital',
      status: 'active',
      createdAt: new Date(),
    });

    const hosp = await HospitalModel.create({
      userId: hospUser.insertedId,
      name: 'Apollo Lifeline',
      registrationNumber: 'REG-12345',
      contactNumber: '+919988776655',
      emergencyPhone: '+919988776654',
      address: 'Central Avenue',
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
    });

    const bloodReq = await BloodRequestModel.create({
      hospitalId: hosp._id,
      bloodGroup: 'B+',
      component: 'whole_blood',
      unitsNeeded: 1, // Only 1 unit needed
      unitsConfirmed: 0,
      urgency: 'critical',
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      neededBy: new Date(Date.now() + 86400000),
      status: 'notifying',
      idempotencyKey: 'concur-key-1',
    });

    // 2. Register Donor A and Donor B
    const donorAReg = await request(app).post('/api/auth/register').send({
      email: 'donor_concur_a@raktsetu.org',
      password: 'DonorPassword123!',
      role: 'donor',
    });
    const donorAToken = donorAReg.body.accessToken;

    const donorBReg = await request(app).post('/api/auth/register').send({
      email: 'donor_concur_b@raktsetu.org',
      password: 'DonorPassword123!',
      role: 'donor',
    });
    const donorBToken = donorBReg.body.accessToken;

    // Create donor profiles
    const donorAProfile = await request(app)
      .post('/api/donors/profile')
      .set('Authorization', `Bearer ${donorAToken}`)
      .send({
        fullName: 'Donor Alpha',
        phone: '+919876543201',
        bloodGroup: 'B+',
        dateOfBirth: '1995-01-01',
        sex: 'male',
        weightKg: 70,
        location: { type: 'Point', coordinates: [77.595, 12.972] },
        isAvailable: true,
      });

    const donorBProfile = await request(app)
      .post('/api/donors/profile')
      .set('Authorization', `Bearer ${donorBToken}`)
      .send({
        fullName: 'Donor Beta',
        phone: '+919876543202',
        bloodGroup: 'B+',
        dateOfBirth: '1996-01-01',
        sex: 'female',
        weightKg: 60,
        location: { type: 'Point', coordinates: [77.596, 12.973] },
        isAvailable: true,
      });

    // 3. Create notifications for both donors
    const notifA = await NotificationModel.create({
      requestId: bloodReq._id,
      donorId: donorAProfile.body.profile.id,
      batchNo: 1,
      channelStatuses: [{ channel: 'in_app', status: 'sent', sentAt: new Date() }],
      expiresAt: new Date(Date.now() + 600000),
      response: 'pending',
    });

    const notifB = await NotificationModel.create({
      requestId: bloodReq._id,
      donorId: donorBProfile.body.profile.id,
      batchNo: 1,
      channelStatuses: [{ channel: 'in_app', status: 'sent', sentAt: new Date() }],
      expiresAt: new Date(Date.now() + 600000),
      response: 'pending',
    });

    // 4. Concurrently attempt to accept the only 1 unit
    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/notifications/${notifA._id}/accept`)
        .set('Authorization', `Bearer ${donorAToken}`),
      request(app)
        .post(`/api/notifications/${notifB._id}/accept`)
        .set('Authorization', `Bearer ${donorBToken}`),
    ]);

    const statuses = [resA.status, resB.status];
    expect(statuses).toContain(200);
    expect(statuses).toContain(409); // Late accept after fulfillment receives 409

    // Recheck blood request counts
    const updatedReq = await BloodRequestModel.findById(bloodReq._id);
    expect(updatedReq?.unitsConfirmed).toBe(1);
    expect(updatedReq?.status).toBe('fulfilled');
    expect(updatedReq?.revealedContacts?.length).toBe(1);

    // Generate token for hospital user
    const hospToken = container.tokenService.generateAccessToken({
      id: hospUser.insertedId.toString(),
      email: 'concur_hosp@raktsetu.org',
      role: 'hospital',
      status: 'active',
    });

    const liveRes = await request(app)
      .get(`/api/blood-requests/${bloodReq._id}/live-status`)
      .set('Authorization', `Bearer ${hospToken}`);

    expect(liveRes.status).toBe(200);
    expect(liveRes.body.data.unitsConfirmed).toBe(1);
    expect(liveRes.body.data.status).toBe('fulfilled');
    expect(liveRes.body.data.counts.accepted).toBe(1);
    expect(liveRes.body.data.revealedContacts.length).toBe(1);
    expect(liveRes.body.data.revealedContacts[0].phone).toBeDefined();
  });

  it('expires pending notifications when expiresAt has elapsed', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });

    const expiredDate = new Date(Date.now() - 1000);
    const mockRequestId = new mongoose.Types.ObjectId();
    const mockDonorId = new mongoose.Types.ObjectId();

    await NotificationModel.create({
      requestId: mockRequestId,
      donorId: mockDonorId,
      batchNo: 1,
      channelStatuses: [{ channel: 'in_app', status: 'sent', sentAt: new Date() }],
      expiresAt: expiredDate,
      response: 'pending',
    });

    const count = await container.notificationRepository.markExpiredBefore(new Date());
    expect(count).toBeGreaterThanOrEqual(1);

    const refetched = await NotificationModel.findOne({ requestId: mockRequestId, donorId: mockDonorId });
    expect(refetched?.response).toBe('expired');
  });
});
