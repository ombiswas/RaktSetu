import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import { DonorModel } from '../src/modules/donors/donor.model.js';
import { BloodRequestModel } from '../src/modules/blood-requests/blood-request.model.js';
import { HospitalModel } from '../src/modules/hospitals/hospital.model.js';
import { UserModel } from '../src/modules/users/user.model.js';
import type { EnvConfig } from '../src/config/env.js';
import type {
  ResponsePredictorPort,
  PredictorBatchResponse,
} from '../src/modules/matching/ports/response-predictor.port.js';
import type { PreNotificationFeatureVector } from '../src/modules/matching/domain/features.builder.js';
import { HybridStrategy } from '../src/modules/matching/domain/ranking.js';
import { MATCHING_CONFIG } from '../src/modules/matching/matching.config.js';

class SpyFakePredictor implements ResponsePredictorPort {
  public recordedInstances: PreNotificationFeatureVector[] = [];
  public shouldFail: boolean = false;

  async predict(instances: PreNotificationFeatureVector[]): Promise<PredictorBatchResponse> {
    this.recordedInstances.push(...instances);

    if (this.shouldFail) {
      throw new Error('Predictor service connection refused');
    }

    return {
      model_version: 'response-v1.0.0',
      feature_schema_version: 'v1',
      predictions: instances.map((inst, idx) => ({
        donor_id: inst.donor_id,
        // High likelihood for first instance, moderate for others
        probability: idx === 0 ? 0.92 : 0.45,
        calibrated: true,
      })),
    };
  }
}

describe('Matching Engine ML Integration & Audit Security', () => {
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
      ML_SERVICE_URL: 'http://localhost:7860',
      ML_SERVICE_API_KEY: 'test-ml-key',
      MATCHING_STRATEGY: 'hybrid',
    };
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('guarantees ineligible and incompatible donors are NEVER sent to the ML predictor', async () => {
    const fakePredictor = new SpyFakePredictor();
    const hybridStrategy = new HybridStrategy(fakePredictor, MATCHING_CONFIG);

    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
      responsePredictor: fakePredictor,
      rankingStrategy: hybridStrategy,
    });

    // 1. Create Hospital User & Profile
    const hospitalUser = await UserModel.create({
      email: 'hosp_ml@raktsetu.org',
      passwordHash: 'hashed_pw',
      role: 'hospital',
      isVerified: true,
    });

    const hospital = await HospitalModel.create({
      userId: hospitalUser._id,
      name: 'City Trauma Center',
      registrationNumber: 'HOSP-REG-ML-001',
      contactNumber: '+919876543210',
      emergencyPhone: '+919876543219',
      address: 'Central Square',
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
    });

    // 2. Create Candidate Donors:
    // Donor 1: Eligible, compatible O+ (weight 70kg, age 30, available)
    const donorUser1 = await UserModel.create({
      email: 'eligible1@donor.org',
      passwordHash: 'hashed_pw',
      role: 'donor',
      isVerified: true,
    });
    const eligibleDonor1 = await DonorModel.create({
      userId: donorUser1._id,
      fullName: 'Eligible Donor 1',
      phone: '+919999900001',
      bloodGroup: 'O+',
      dateOfBirth: new Date('1995-01-01'),
      sex: 'male',
      weightKg: 70,
      location: { type: 'Point', coordinates: [77.595, 12.972] }, // ~100m
      isAvailable: true,
    });

    // Donor 2: Eligible, compatible O- (universal donor, weight 65kg, age 28, available)
    const donorUser2 = await UserModel.create({
      email: 'eligible2@donor.org',
      passwordHash: 'hashed_pw',
      role: 'donor',
      isVerified: true,
    });
    const eligibleDonor2 = await DonorModel.create({
      userId: donorUser2._id,
      fullName: 'Eligible Donor 2',
      phone: '+919999900002',
      bloodGroup: 'O-',
      dateOfBirth: new Date('1998-05-10'),
      sex: 'female',
      weightKg: 65,
      location: { type: 'Point', coordinates: [77.60, 12.975] }, // ~700m
      isAvailable: true,
    });

    // Donor 3: INELIGIBLE (weight 40kg < 45kg medical threshold)
    const donorUser3 = await UserModel.create({
      email: 'ineligible_weight@donor.org',
      passwordHash: 'hashed_pw',
      role: 'donor',
      isVerified: true,
    });
    const ineligibleDonorWeight = await DonorModel.create({
      userId: donorUser3._id,
      fullName: 'Underweight Donor',
      phone: '+919999900003',
      bloodGroup: 'O+',
      dateOfBirth: new Date('1995-01-01'),
      sex: 'female',
      weightKg: 40, // Below minimum 45kg!
      location: { type: 'Point', coordinates: [77.5955, 12.9725] },
      isAvailable: true,
    });

    // Donor 4: INCOMPATIBLE blood group (AB+ donor cannot donate to O+ recipient)
    const donorUser4 = await UserModel.create({
      email: 'incompatible_bg@donor.org',
      passwordHash: 'hashed_pw',
      role: 'donor',
      isVerified: true,
    });
    const incompatibleDonor = await DonorModel.create({
      userId: donorUser4._id,
      fullName: 'Incompatible Donor',
      phone: '+919999900004',
      bloodGroup: 'AB+', // Incompatible!
      dateOfBirth: new Date('1992-01-01'),
      sex: 'male',
      weightKg: 75,
      location: { type: 'Point', coordinates: [77.5952, 12.9722] },
      isAvailable: true,
    });

    // 3. Create Blood Request for O+ recipient
    const bloodRequest = await BloodRequestModel.create({
      idempotencyKey: 'IDEM-REQ-ML-001',
      hospitalId: hospital._id,
      bloodGroup: 'O+',
      component: 'whole_blood',
      unitsNeeded: 2,
      urgency: 'critical',
      patientInfo: {
        caseReference: 'EMERG-2026-001',
        diagnosis: 'Severe acute hemorrhage',
      },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      neededBy: new Date(Date.now() + 2 * 3600 * 1000),
      status: 'created',
    });

    // 4. Run Matching Engine
    const matchRun = await container.matchingEngineService.executeMatching(bloodRequest);

    expect(matchRun).toBeDefined();
    expect(matchRun.strategy).toBe('hybrid');
    expect(matchRun.modelVersion).toBe('response-v1.0.0');
    expect(matchRun.fallbackUsed).toBe(false);

    // PROOF: Verify instances that were transmitted to fakePredictor
    const predictorReceivedDonorIds = fakePredictor.recordedInstances.map((inst) => inst.donor_id);

    // Assert eligible donors WERE sent
    expect(predictorReceivedDonorIds).toContain(eligibleDonor1._id.toString());
    expect(predictorReceivedDonorIds).toContain(eligibleDonor2._id.toString());

    // HARD CLINICAL SAFETY CONSTRAINT: Assert ineligible and incompatible donors were NEVER sent!
    expect(predictorReceivedDonorIds).not.toContain(ineligibleDonorWeight._id.toString());
    expect(predictorReceivedDonorIds).not.toContain(incompatibleDonor._id.toString());

    // Assert only 2 candidates were ranked
    expect(matchRun.candidates).toHaveLength(2);

    // 5. Verify Per-Candidate Explanation & Admin-Only Visibility:
    // As Admin: per-candidate explanations and ML audit versions are visible
    const adminRuns = await container.matchingEngineService.getMatchRunsForRequest(
      'admin-user-id',
      bloodRequest._id.toString(),
      'admin',
    );
    expect(adminRuns).toHaveLength(1);
    expect(adminRuns[0].modelVersion).toBe('response-v1.0.0');
    expect(adminRuns[0].fallbackUsed).toBe(false);
    expect(adminRuns[0].candidates[0].explanation).toBeDefined();
    expect(adminRuns[0].candidates[0].explanation?.p).toBeGreaterThan(0);
    expect(adminRuns[0].candidates[0].explanation?.finalScore).toBeGreaterThan(0);
    expect(adminRuns[0].candidates[0].explanation?.rank).toBe(1);

    // As Hospital: explanations and audit fields are stripped/omitted
    const hospitalRuns = await container.matchingEngineService.getMatchRunsForRequest(
      hospitalUser._id.toString(),
      bloodRequest._id.toString(),
      'hospital',
    );
    expect(hospitalRuns).toHaveLength(1);
    expect(hospitalRuns[0].modelVersion).toBeUndefined();
    expect(hospitalRuns[0].fallbackUsed).toBeUndefined();
    expect(hospitalRuns[0].candidates[0].explanation).toBeUndefined();
  });

  it('marks match run fallbackUsed = true with reason when predictor fails', async () => {
    const failingPredictor = new SpyFakePredictor();
    failingPredictor.shouldFail = true;
    const hybridStrategy = new HybridStrategy(failingPredictor, MATCHING_CONFIG);

    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
      responsePredictor: failingPredictor,
      rankingStrategy: hybridStrategy,
    });

    const hospital = await HospitalModel.findOne({ registrationNumber: 'HOSP-REG-ML-001' });
    expect(hospital).toBeDefined();

    const request = await BloodRequestModel.create({
      idempotencyKey: 'IDEM-REQ-ML-002',
      hospitalId: hospital!._id,
      bloodGroup: 'O+',
      component: 'whole_blood',
      unitsNeeded: 1,
      urgency: 'urgent',
      patientInfo: {
        caseReference: 'EMERG-FALLBACK-01',
        diagnosis: 'Surgical reserve',
      },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      neededBy: new Date(Date.now() + 4 * 3600 * 1000),
      status: 'created',
    });

    const matchRun = await container.matchingEngineService.executeMatching(request);

    expect(matchRun.fallbackUsed).toBe(true);
    expect(matchRun.fallbackReason).toContain('Predictor service connection refused');
    expect(matchRun.candidates.length).toBeGreaterThan(0);
    expect(matchRun.candidates[0].score).toBeGreaterThan(0);
  });
});
