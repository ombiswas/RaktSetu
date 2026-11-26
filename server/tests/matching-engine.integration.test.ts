import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import { DonorModel } from '../src/modules/donors/donor.model.js';
import type { EnvConfig } from '../src/config/env.js';
import { DEFAULT_ELIGIBILITY_POLICY } from '../src/modules/matching/domain/eligibility.js';

describe('Matching Engine (Adaptive Radius, Ranking, and Second-Guard Eligibility)', () => {
  let mongod: MongoMemoryServer;
  let testEnv: EnvConfig;
  const logger = createLogger('silent');

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);

    // Create 2dsphere index on donors collection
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
    };
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('correctly executes adaptive expansion, strict ordering, and guarantees ineligible exclusion', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    // 1. Setup Hospital Account & Hospital Facility Profile
    const _adminReg = await request(app).post('/api/auth/register').send({
      email: 'admin_matching@raktsetu.org',
      password: 'AdminPassword123!',
      role: 'hospital',
    });
    await mongoose.connection
      .collection('users')
      .updateOne({ email: 'admin_matching@raktsetu.org' }, { $set: { role: 'admin', status: 'active' } });

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin_matching@raktsetu.org',
      password: 'AdminPassword123!',
    });
    const adminToken = adminLogin.body.accessToken;

    const hospReg = await request(app).post('/api/auth/register').send({
      email: 'aiims_trauma@raktsetu.org',
      password: 'Password123!',
      role: 'hospital',
    });
    const hospUserId = hospReg.body.user.id;

    await request(app)
      .post(`/api/admin/organisations/${hospUserId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const hospLogin = await request(app).post('/api/auth/login').send({
      email: 'aiims_trauma@raktsetu.org',
      password: 'Password123!',
    });
    const hospToken = hospLogin.body.accessToken;

    const hospitalCoords: [number, number] = [77.209, 28.5672]; // AIIMS New Delhi

    await request(app)
      .post('/api/hospitals/profile')
      .set('Authorization', `Bearer ${hospToken}`)
      .send({
        name: 'AIIMS Apex Trauma Center',
        registrationNumber: 'ATC-ND-001',
        contactNumber: '+91 11 26588500',
        emergencyPhone: '+91 11 26588700',
        address: 'Ring Road, New Delhi',
        location: {
          type: 'Point',
          coordinates: hospitalCoords,
        },
      });

    // 2. Seed Donor Population on a Known Geographical Map
    const now = new Date();
    const pastEligibleDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const futureIneligibleDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    // Donor 1: 3km away, O-, eligible
    const d1 = await DonorModel.create({
      userId: new mongoose.Types.ObjectId(),
      fullName: 'Alice Walker',
      phone: '+91 9811111111',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1995-05-15'),
      sex: 'female',
      weightKg: 62,
      location: {
        type: 'Point',
        coordinates: [77.209, 28.5672 + 0.027], // ~3.0 km north
      },
      isAvailable: true,
      lastDonationDate: new Date('2025-01-01'),
      nextEligibleAt: pastEligibleDate,
      donationHistory: [],
    });

    // Donor 2: 7km away, O-, eligible
    const d2 = await DonorModel.create({
      userId: new mongoose.Types.ObjectId(),
      fullName: 'Bob Smith',
      phone: '+91 9822222222',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1990-08-20'),
      sex: 'male',
      weightKg: 74,
      location: {
        type: 'Point',
        coordinates: [77.209, 28.5672 + 0.063], // ~7.0 km north
      },
      isAvailable: true,
      lastDonationDate: new Date('2025-02-01'),
      nextEligibleAt: pastEligibleDate,
      donationHistory: [],
    });

    // Donor 3: 18km away, O-, eligible
    const d3 = await DonorModel.create({
      userId: new mongoose.Types.ObjectId(),
      fullName: 'Charlie Davis',
      phone: '+91 9833333333',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1988-12-10'),
      sex: 'male',
      weightKg: 68,
      location: {
        type: 'Point',
        coordinates: [77.209, 28.5672 + 0.162], // ~18.0 km north
      },
      isAvailable: true,
      lastDonationDate: new Date('2025-01-15'),
      nextEligibleAt: pastEligibleDate,
      donationHistory: [],
    });

    // Donor 4: Incompatible Blood Group (AB+ cannot donate to O-) ~2km away
    const d4Incompatible = await DonorModel.create({
      userId: new mongoose.Types.ObjectId(),
      fullName: 'David Incompatible',
      phone: '+91 9844444444',
      bloodGroup: 'AB+',
      dateOfBirth: new Date('1992-03-25'),
      sex: 'male',
      weightKg: 80,
      location: {
        type: 'Point',
        coordinates: [77.209, 28.5672 + 0.018], // ~2.0 km north
      },
      isAvailable: true,
      lastDonationDate: new Date('2025-01-01'),
      nextEligibleAt: pastEligibleDate,
      donationHistory: [],
    });

    // Donor 5: Ineligible (Unavailable / quiet hours) ~1km away
    const d5Unavailable = await DonorModel.create({
      userId: new mongoose.Types.ObjectId(),
      fullName: 'Eve Paused',
      phone: '+91 9855555555',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1994-07-04'),
      sex: 'female',
      weightKg: 60,
      location: {
        type: 'Point',
        coordinates: [77.209, 28.5672 + 0.009], // ~1.0 km north
      },
      isAvailable: false, // Paused!
      lastDonationDate: new Date('2025-01-01'),
      nextEligibleAt: pastEligibleDate,
      donationHistory: [],
    });

    // Donor 6: Ineligible (Recent donation deferral active) ~1.5km away
    const d6Deferred = await DonorModel.create({
      userId: new mongoose.Types.ObjectId(),
      fullName: 'Frank Deferred',
      phone: '+91 9866666666',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1991-09-12'),
      sex: 'male',
      weightKg: 72,
      location: {
        type: 'Point',
        coordinates: [77.209, 28.5672 + 0.013], // ~1.5 km north
      },
      isAvailable: true,
      lastDonationDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      nextEligibleAt: futureIneligibleDate, // Deferred!
      donationHistory: [],
    });

    // Donor 7: Ineligible (Weight < 50kg) ~2.5km away
    const d7Underweight = await DonorModel.create({
      userId: new mongoose.Types.ObjectId(),
      fullName: 'Grace Underweight',
      phone: '+91 9877777777',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1996-11-03'),
      sex: 'female',
      weightKg: 42, // Underweight per clinical policy!
      location: {
        type: 'Point',
        coordinates: [77.209, 28.5672 + 0.022], // ~2.5 km north
      },
      isAvailable: true,
      lastDonationDate: new Date('2025-01-01'),
      nextEligibleAt: pastEligibleDate,
      donationHistory: [],
    });

    // -------------------------------------------------------------
    // Test A: Direct CandidateRepository Guard Testing
    // -------------------------------------------------------------
    const candidatesWithin10km = await container.candidateRepository.findWithinRadius(
      hospitalCoords,
      10000, // 10 km
      'O-',
      now,
      DEFAULT_ELIGIBILITY_POLICY,
    );

    const foundIds = candidatesWithin10km.map((c) => c.donorId);

    // 1. Must include eligible donors 1 and 2
    expect(foundIds).toContain(d1._id.toString());
    expect(foundIds).toContain(d2._id.toString());
    // 2. Must NOT include donor 3 (at 18km, outside 10km radius)
    expect(foundIds).not.toContain(d3._id.toString());
    // 3. Must NEVER include incompatible donor 4 (AB+)
    expect(foundIds).not.toContain(d4Incompatible._id.toString());
    // 4. Must NEVER include unavailable donor 5
    expect(foundIds).not.toContain(d5Unavailable._id.toString());
    // 5. Must NEVER include medically deferred donor 6
    expect(foundIds).not.toContain(d6Deferred._id.toString());
    // 6. Must NEVER include underweight donor 7 (< 50kg)
    expect(foundIds).not.toContain(d7Underweight._id.toString());

    // -------------------------------------------------------------
    // Test B: Adaptive Radius Expansion Testing
    // -------------------------------------------------------------
    // Target minCandidates = 2 with steps [5000, 10000, 25000, 50000]:
    // Step 1: 5km -> finds 1 donor (d1). 1 < 2 -> expands to step 2!
    // Step 2: 10km -> finds 2 donors (d1, d2). 2 >= 2 -> STOPS! Step 3 (25km) is never evaluated.
    const createReqRes = await request(app)
      .post('/api/blood-requests')
      .set('Authorization', `Bearer ${hospToken}`)
      .set('Idempotency-Key', 'adaptive-expansion-test-key')
      .send({
        bloodGroup: 'O-',
        component: 'whole_blood',
        unitsNeeded: 2,
        urgency: 'critical',
        neededBy: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
        location: {
          type: 'Point',
          coordinates: hospitalCoords,
        },
      });

    expect(createReqRes.status).toBe(201);
    const requestId = createReqRes.body.request._id;

    // Execute matching engine service directly with controlled minCandidates = 2
    const bloodRequestDoc = await container.bloodRequestRepository.findById(requestId);
    const matchRun = await container.matchingEngineService.executeMatching(bloodRequestDoc!, {
      minCandidates: 2,
      radiusStepsMetres: [5000, 10000, 25000, 50000],
    });

    // Verify adaptive expansion stopped at step 2
    expect(matchRun.radiusSteps).toHaveLength(2);
    expect(matchRun.radiusSteps[0].step).toBe(1);
    expect(matchRun.radiusSteps[0].radiusMetres).toBe(5000);
    expect(matchRun.radiusSteps[0].candidatesFound).toBe(1);

    expect(matchRun.radiusSteps[1].step).toBe(2);
    expect(matchRun.radiusSteps[1].radiusMetres).toBe(10000);
    expect(matchRun.radiusSteps[1].candidatesFound).toBe(2);

    // Verify exact ranking order: closest donor first (d1 ~3km before d2 ~7km)
    expect(matchRun.candidates).toHaveLength(2);
    expect(matchRun.candidates[0].donorId.toString()).toBe(d1._id.toString());
    expect(matchRun.candidates[1].donorId.toString()).toBe(d2._id.toString());
    expect(matchRun.candidates[0].distanceMetres).toBeLessThan(
      matchRun.candidates[1].distanceMetres,
    );
    expect(matchRun.candidates[0].score).toBeGreaterThan(matchRun.candidates[1].score);

    // -------------------------------------------------------------
    // Test C: RequestCreated Event -> Status Move to 'matching'
    // -------------------------------------------------------------
    // Verify the request moved to 'matching' (or progressed to 'notifying' if auto-dispatch ran)
    const updatedRequest = await container.bloodRequestRepository.findById(requestId);
    expect(['matching', 'notifying']).toContain(updatedRequest!.status);

    // -------------------------------------------------------------
    // Test D: GET /requests/:id/match-runs Endpoint & Privacy Anonymity
    // -------------------------------------------------------------
    const getMatchRunsRes = await request(app)
      .get(`/requests/${requestId}/match-runs`)
      .set('Authorization', `Bearer ${hospToken}`);

    expect(getMatchRunsRes.status).toBe(200);
    expect(getMatchRunsRes.body.matchRuns).toBeInstanceOf(Array);
    expect(getMatchRunsRes.body.matchRuns.length).toBeGreaterThanOrEqual(1);

    const latestRun = getMatchRunsRes.body.matchRuns[0];
    expect(latestRun.candidates).toHaveLength(2);

    const c1 = latestRun.candidates[0];
    // 1. Anonymized ID format DONOR-XXXX
    expect(c1.anonymizedDonorId).toMatch(/^DONOR-[A-F0-9]{6}$/);
    // 2. Coarse location is rounded (privacy preserved)
    expect(c1.coarseLocation.coordinates[0]).toBe(
      Math.round(c1.coarseLocation.coordinates[0] * 100) / 100,
    );
    expect(c1.coarseLocation.coordinates[1]).toBe(
      Math.round(c1.coarseLocation.coordinates[1] * 100) / 100,
    );
    // 3. No sensitive PII (phone, full name) exposed in payload
    const rawC1 = c1 as unknown as Record<string, unknown>;
    expect(rawC1.phone).toBeUndefined();
    expect(rawC1.fullName).toBeUndefined();
    expect(rawC1.donorId).toBeUndefined();
  });
});
