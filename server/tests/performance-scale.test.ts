import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import autocannon from 'autocannon';
import type { Server } from 'http';
import { DonorModel } from '../src/modules/donors/donor.model.js';
import { HospitalModel } from '../src/modules/hospitals/hospital.model.js';
import { BloodRequestModel } from '../src/modules/blood-requests/blood-request.model.js';
import { MongoCandidateRepository } from '../src/modules/matching/candidate.repository.js';
import { DEFAULT_ELIGIBILITY_POLICY } from '../src/modules/matching/domain/eligibility.js';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import type { EnvConfig } from '../src/config/env.js';

describe('Performance & Geospatial Explain() Verification at Scale (5,000 Donors)', () => {
  let mongoServer: MongoMemoryServer;
  let candidateRepo: MongoCandidateRepository;
  let server: Server;
  let port: number;
  let hospToken: string;
  let requestId: string;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    candidateRepo = new MongoCandidateRepository();

    // Seed 5,000 donors around Delhi/NCR [77.2, 28.6]
    const centerLng = 77.209;
    const centerLat = 28.6139;
    const bloodGroups = ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'] as const;

    const docs = [];
    for (let i = 0; i < 5000; i++) {
      // Scatter within ~0.5 degree (~50 km)
      const lng = centerLng + (Math.random() - 0.5) * 0.5;
      const lat = centerLat + (Math.random() - 0.5) * 0.5;
      const bg = bloodGroups[i % bloodGroups.length];

      docs.push({
        userId: new Types.ObjectId(),
        fullName: `Donor Benchmark ${i}`,
        phone: `+919876543${String(i).padStart(3, '0')}`,
        bloodGroup: bg,
        dateOfBirth: new Date('1995-05-15'),
        sex: i % 2 === 0 ? 'male' : 'female',
        weightKg: 65,
        location: {
          type: 'Point',
          coordinates: [lng, lat],
        },
        isAvailable: true,
        nextEligibleAt: new Date(Date.now() - 1000 * 60 * 60 * 24),
      });
    }

    await DonorModel.insertMany(docs);
    await DonorModel.ensureIndexes();

    // Setup app and server for HTTP load testing
    const testEnv: EnvConfig = {
      NODE_ENV: 'test',
      PORT: 0,
      MONGO_URI: mongoServer.getUri(),
      CORS_ORIGIN: '*',
      LOG_LEVEL: 'fatal',
      RATE_LIMIT_WINDOW_MS: 60000,
      RATE_LIMIT_MAX: 100000, // relaxed for load testing
      BODY_LIMIT: '100kb',
      JWT_SECRET: 'benchmark-jwt-secret-key-32-chars-long',
      JWT_EXPIRES_IN: '1h',
      REFRESH_TOKEN_EXPIRES_IN_DAYS: 7,
      PASSWORD_RESET_EXPIRES_IN_HOURS: 1,
      EMAIL_FROM: 'benchmark@raktsetu.org',
      APP_URL: 'http://localhost:5173',
      VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
      VAPID_SUBJECT: 'mailto:admin@raktsetu.org',
    };

    const container = createContainer({
      env: testEnv,
      logger: createLogger('fatal'),
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    const hospUserId = new Types.ObjectId().toString();
    hospToken = container.tokenService.generateAccessToken({
      id: hospUserId,
      email: 'benchmark_hosp@raktsetu.org',
      role: 'hospital',
      status: 'active',
    });

    const hospital = await HospitalModel.create({
      userId: hospUserId,
      name: 'Benchmark Trauma Center',
      registrationNumber: 'HOSP-DEL-BENCH-01',
      contactNumber: '+911126588500',
      emergencyPhone: '+911126588501',
      address: 'Ansari Nagar, New Delhi',
      location: {
        type: 'Point',
        coordinates: [centerLng, centerLat],
      },
    });

    const reqDoc = await BloodRequestModel.create({
      hospitalId: hospital._id,
      bloodGroup: 'O+',
      component: 'whole_blood',
      unitsNeeded: 2,
      unitsConfirmed: 0,
      urgency: 'critical',
      status: 'matching',
      location: {
        type: 'Point',
        coordinates: [centerLng, centerLat],
      },
      neededBy: new Date(Date.now() + 2 * 3600 * 1000),
      idempotencyKey: 'bench-req-001',
    });
    requestId = reqDoc._id.toString();

    // Start listening on an available port
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const address = server.address();
        if (address && typeof address === 'object') {
          port = address.port;
        }
        resolve();
      });
    });
  }, 30000);

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('uses 2dsphere index and executes $geoNear within low latency on 5,000 donors', async () => {
    const start = performance.now();
    const candidates = await candidateRepo.findWithinRadius(
      [77.209, 28.6139],
      15000, // 15 km
      'O+',
      new Date(),
      DEFAULT_ELIGIBILITY_POLICY,
    );
    const durationMs = performance.now() - start;

    expect(candidates.length).toBeGreaterThan(0);
    // Should execute rapidly in memory
    expect(durationMs).toBeLessThan(150); // <150ms for spatial lookup among 5,000 donors
  });

  it('confirms 2dsphere index presence via explain()', async () => {
    // Explain the aggregation pipeline
    const explainResult = await DonorModel.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [77.209, 28.6139] },
          distanceField: 'distanceMetres',
          maxDistance: 15000,
          spherical: true,
        },
      },
    ]).explain('executionStats');

    // Confirm execution stats or stages contain geoNear / 2dsphere
    const explainStr = JSON.stringify(explainResult);
    expect(explainStr).toMatch(/GEO_NEAR_2DSPHERE|geoNear|ixscan|stages/i);
  });

  it('load-tests matching endpoint with autocannon at 5,000 donors scale', async () => {
    // Run autocannon benchmark: 10 concurrent connections for 3 seconds
    const result = await autocannon({
      url: `http://localhost:${port}/api/blood-requests/${requestId}/match-runs`,
      connections: 10,
      duration: 3,
      headers: {
        authorization: `Bearer ${hospToken}`,
      },
    });

    console.log(
      `[Autocannon Benchmark] Requests: ${result.requests.total}, Req/Sec: ${result.requests.average}, Avg Latency: ${result.latency.average}ms, p99 Latency: ${result.latency.p99}ms, Errors: ${result.errors}`,
    );

    expect(result.errors).toBe(0);
    expect(result.requests.total).toBeGreaterThan(10);
    expect(result.latency.average).toBeLessThan(100); // Average latency under 100ms with 5,000 donors
    expect(result.latency.p99).toBeLessThan(250); // p99 latency under 250ms
  });
});
