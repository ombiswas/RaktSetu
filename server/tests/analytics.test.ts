import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoAnalyticsRepository } from '../src/modules/analytics/analytics.repository.js';
import { AnalyticsService } from '../src/modules/analytics/analytics.service.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { BloodRequestModel } from '../src/modules/blood-requests/blood-request.model.js';
import { MatchRunModel } from '../src/modules/matching/match-run.model.js';
import { DonorModel } from '../src/modules/donors/donor.model.js';
import { HospitalModel } from '../src/modules/hospitals/hospital.model.js';

describe('Analytics Module (Aggregation Pipelines on Seeded Data)', () => {
  let mongod: MongoMemoryServer;
  let repository: MongoAnalyticsRepository;
  let service: AnalyticsService;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    repository = new MongoAnalyticsRepository();
    service = new AnalyticsService(repository);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  beforeEach(async () => {
    await NotificationModel.deleteMany({});
    await BloodRequestModel.deleteMany({});
    await MatchRunModel.deleteMany({});
    await DonorModel.deleteMany({});
    await HospitalModel.deleteMany({});
  });

  it('aggregates response rates, time to first positive, and fulfilment metrics on seeded records', async () => {
    const hospitalId = new mongoose.Types.ObjectId();
    const req1Id = new mongoose.Types.ObjectId();
    const req2Id = new mongoose.Types.ObjectId();

    // 1. Seed Blood Requests (1 fulfilled, 1 matching)
    await BloodRequestModel.create([
      {
        _id: req1Id,
        idempotencyKey: 'IDEM-ANALYTICS-01',
        hospitalId,
        bloodGroup: 'O+',
        component: 'whole_blood',
        unitsNeeded: 2,
        urgency: 'critical',
        status: 'fulfilled',
        patientInfo: { diagnosis: 'Trauma' },
        location: { type: 'Point', coordinates: [77.5946, 12.9716] },
        neededBy: new Date(),
      },
      {
        _id: req2Id,
        idempotencyKey: 'IDEM-ANALYTICS-02',
        hospitalId,
        bloodGroup: 'A+',
        component: 'prbc',
        unitsNeeded: 1,
        urgency: 'standard',
        status: 'matching',
        patientInfo: { diagnosis: 'Elective' },
        location: { type: 'Point', coordinates: [77.60, 12.98] },
        neededBy: new Date(),
      },
    ]);

    // 2. Seed Notifications for req1:
    // Donor A: accepted after 120 seconds (2 mins)
    // Donor B: declined after 180 seconds (3 mins)
    // Donor C: pending
    const baseTime = new Date('2026-06-01T10:00:00Z');
    await NotificationModel.create([
      {
        requestId: req1Id,
        donorId: new mongoose.Types.ObjectId(),
        batchNo: 1,
        response: 'accepted',
        createdAt: baseTime,
        respondedAt: new Date(baseTime.getTime() + 120 * 1000), // +120s
        expiresAt: new Date(baseTime.getTime() + 3600 * 1000),
      },
      {
        requestId: req1Id,
        donorId: new mongoose.Types.ObjectId(),
        batchNo: 1,
        response: 'declined',
        createdAt: baseTime,
        respondedAt: new Date(baseTime.getTime() + 180 * 1000), // +180s
        expiresAt: new Date(baseTime.getTime() + 3600 * 1000),
      },
      {
        requestId: req1Id,
        donorId: new mongoose.Types.ObjectId(),
        batchNo: 2,
        response: 'pending',
        createdAt: baseTime,
        expiresAt: new Date(baseTime.getTime() + 3600 * 1000),
      },
    ]);

    // 3. Seed Match Run with Radius Steps (Max Step 3 reached)
    await MatchRunModel.create({
      requestId: req1Id,
      hospitalId,
      strategy: 'hybrid',
      algorithmVersion: '1.0.0',
      radiusSteps: [
        { step: 1, radiusMetres: 5000, candidatesFound: 1 },
        { step: 2, radiusMetres: 10000, candidatesFound: 3 },
        { step: 3, radiusMetres: 25000, candidatesFound: 6 },
      ],
      candidates: [],
      config: { minCandidates: 5, radiusStepsMetres: [5000, 10000, 25000], policySnapshot: {} },
      timings: { startedAt: baseTime, completedAt: baseTime, durationMs: 40 },
    });

    // 4. Seed Donors with specific blood groups and locations
    await DonorModel.create([
      {
        userId: new mongoose.Types.ObjectId(),
        fullName: 'Donor Alpha',
        phone: '+919999900010',
        bloodGroup: 'O+',
        dateOfBirth: new Date('1990-01-01'),
        sex: 'male',
        weightKg: 70,
        location: { type: 'Point', coordinates: [77.59, 12.97] },
        isAvailable: true,
      },
      {
        userId: new mongoose.Types.ObjectId(),
        fullName: 'Donor Beta',
        phone: '+919999900020',
        bloodGroup: 'O+',
        dateOfBirth: new Date('1992-01-01'),
        sex: 'female',
        weightKg: 60,
        location: { type: 'Point', coordinates: [77.59, 12.97] },
        isAvailable: true,
      },
      {
        userId: new mongoose.Types.ObjectId(),
        fullName: 'Donor Gamma',
        phone: '+919999900030',
        bloodGroup: 'B-',
        dateOfBirth: new Date('1995-01-01'),
        sex: 'male',
        weightKg: 80,
        location: { type: 'Point', coordinates: [77.65, 13.02] },
        isAvailable: true,
      },
    ]);

    // 5. Seed Hospital
    await HospitalModel.create({
      userId: new mongoose.Types.ObjectId(),
      name: 'Central Transfusion Unit',
      registrationNumber: 'HOSP-ANALYTICS-01',
      contactNumber: '+919876543210',
      emergencyPhone: '+919876543219',
      address: 'Main Road',
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
    });

    // --- PIPELINE ASSERTIONS ---

    // A. Response Rate: 2 responded (1 accepted + 1 declined) out of 3 dispatched = 66.67%
    const responseRate = await service.getResponseRate({});
    expect(responseRate.totalDispatched).toBe(3);
    expect(responseRate.acceptedCount).toBe(1);
    expect(responseRate.declinedCount).toBe(1);
    expect(responseRate.responseRate).toBeCloseTo(0.6667, 3);
    expect(responseRate.acceptanceRate).toBeCloseTo(0.3333, 3);

    // B. Time to First Positive: 120 seconds
    const timeToPositive = await service.getTimeToFirstPositive({});
    expect(timeToPositive.avgSeconds).toBe(120);
    expect(timeToPositive.minSeconds).toBe(120);
    expect(timeToPositive.sampleSize).toBe(1);

    // C. Candidates Contacted per Fulfilment: req1 is fulfilled with 3 notifications
    const fulfilmentContacts = await service.getCandidatesContactedPerFulfilment({});
    expect(fulfilmentContacts.totalFulfilledRequests).toBe(1);
    expect(fulfilmentContacts.avgCandidatesContacted).toBe(3);

    // D. Radius Expansion Frequency: Max step was 3
    const radiusSteps = await service.getRadiusExpansion({});
    const step3 = radiusSteps.find((s) => s.step === 3);
    expect(step3?.frequency).toBe(1);
    expect(step3?.percentage).toBe(100);

    // E. Requests Breakdown
    const requestsBreakdown = await service.getRequestsBreakdown({});
    expect(requestsBreakdown.totalRequests).toBe(2);
    expect(requestsBreakdown.byStatus['fulfilled']).toBe(1);
    expect(requestsBreakdown.byStatus['matching']).toBe(1);
    expect(requestsBreakdown.byUrgency['critical']).toBe(1);
    expect(requestsBreakdown.byUrgency['standard']).toBe(1);

    // F. Donor Distribution by Blood Group
    const donorDist = await service.getDonorDistribution();
    expect(donorDist).toHaveLength(8);
    const oPos = donorDist.find((d) => d.bloodGroup === 'O+');
    const bNeg = donorDist.find((d) => d.bloodGroup === 'B-');
    expect(oPos?.count).toBe(2);
    expect(bNeg?.count).toBe(1);
    expect(oPos?.percentage).toBeCloseTo(66.67, 1);

    // G. Geographic Coverage
    const coverage = await service.getGeographicCoverage();
    expect(coverage.totalDonorsWithLocation).toBe(3);
    expect(coverage.totalHospitals).toBe(1);
    expect(coverage.donorClusters.length).toBeGreaterThanOrEqual(1);

    // H. Unified Dashboard Analytics
    const dashboard = await service.getDashboardAnalytics({});
    expect(dashboard.kpis.responseRate).toBeCloseTo(66.7, 0);
    expect(dashboard.kpis.avgTimeToFirstPositiveMinutes).toBe(2); // 120s / 60
    expect(dashboard.kpis.totalFulfilledRequests).toBe(1);
    expect(dashboard.kpis.totalRegisteredDonors).toBe(3);
  });
});
