import { describe, it, expect } from 'vitest';
import {
  GeoOnlyStrategy,
  MlOnlyStrategy,
  HybridStrategy,
  ProximityBaselineStrategy,
  StrategyRegistry,
  type CandidateDonor,
  type MatchingRequestInput,
  type MatchingConfig,
} from '../src/modules/matching/domain/ranking.js';
import type { ResponsePredictorPort, PredictorBatchResponse } from '../src/modules/matching/ports/response-predictor.port.js';
import type { PreNotificationFeatureVector } from '../src/modules/matching/domain/features.builder.js';
import { PredictorTimeoutError } from '../src/modules/matching/domain/predictor-errors.js';
import { DEFAULT_ELIGIBILITY_POLICY } from '../src/modules/matching/domain/eligibility.js';

class FakePredictor implements ResponsePredictorPort {
  constructor(
    public cannedPredictions: Map<string, number> = new Map(),
    public shouldFail: boolean = false,
  ) {}

  async predict(instances: PreNotificationFeatureVector[]): Promise<PredictorBatchResponse> {
    if (this.shouldFail) {
      throw new PredictorTimeoutError(1500);
    }

    return {
      model_version: '1.0.0',
      feature_schema_version: 'v1',
      predictions: instances.map((inst) => ({
        donor_id: inst.donor_id,
        probability: this.cannedPredictions.get(inst.donor_id) ?? 0.5,
        calibrated: true,
      })),
    };
  }
}

describe('Ranking Strategies & StrategyRegistry', () => {
  const dummyRequest: MatchingRequestInput = {
    requestId: 'REQ-1',
    hospitalId: 'HOSP-1',
    bloodGroup: 'O+',
    component: 'whole_blood',
    unitsNeeded: 2,
    urgency: 'standard',
    location: { type: 'Point', coordinates: [77.5946, 12.9716] },
    neededBy: new Date(),
  };

  const dummyConfig: MatchingConfig = {
    minCandidates: 5,
    radiusStepsMetres: [5000, 10000],
    policySnapshot: DEFAULT_ELIGIBILITY_POLICY,
  };

  const candidateA: CandidateDonor = {
    donorId: 'DONOR-A',
    bloodGroup: 'O+',
    location: { type: 'Point', coordinates: [77.595, 12.972] },
    distanceMetres: 2000, // 2 km (close)
    estimatedTravelMinutes: 6,
    dateOfBirth: new Date('1990-01-01'),
    sex: 'male',
    weightKg: 70,
    isAvailable: true,
  };

  const candidateB: CandidateDonor = {
    donorId: 'DONOR-B',
    bloodGroup: 'O+',
    location: { type: 'Point', coordinates: [77.62, 12.98] },
    distanceMetres: 10000, // 10 km (farther)
    estimatedTravelMinutes: 25,
    dateOfBirth: new Date('1992-05-10'),
    sex: 'female',
    weightKg: 62,
    isAvailable: true,
  };

  describe('GeoOnlyStrategy', () => {
    it('ranks purely by geographic accessibility without ML dependencies', async () => {
      const geoStrategy = new GeoOnlyStrategy();
      const result = await geoStrategy.rank([candidateB, candidateA], dummyRequest, dummyConfig);

      expect(result.strategy).toBe('geo_only');
      expect(result.fallbackUsed).toBe(false);
      // Candidate A is closer (6 mins vs 25 mins) => higher accessibility => rank 1
      expect(result.rankedCandidates[0].donorId).toBe('DONOR-A');
      expect(result.rankedCandidates[1].donorId).toBe('DONOR-B');
      expect(result.rankedCandidates[0].explanation?.rank).toBe(1);
    });
  });

  describe('MlOnlyStrategy', () => {
    it('ranks strictly by response probability p', async () => {
      // Candidate B (farther) has high response likelihood (0.95), Candidate A has low (0.20)
      const canned = new Map([
        ['DONOR-A', 0.20],
        ['DONOR-B', 0.95],
      ]);
      const fakePredictor = new FakePredictor(canned);
      const mlStrategy = new MlOnlyStrategy(fakePredictor);

      const result = await mlStrategy.rank([candidateA, candidateB], dummyRequest, dummyConfig);

      expect(result.fallbackUsed).toBe(false);
      expect(result.modelVersion).toBe('1.0.0');
      // In ML-only, Candidate B wins due to 0.95 > 0.20
      expect(result.rankedCandidates[0].donorId).toBe('DONOR-B');
      expect(result.rankedCandidates[0].score).toBe(0.95);
    });

    it('falls back to rule-based ranking and marks fallbackUsed = true on predictor error', async () => {
      const failingPredictor = new FakePredictor(new Map(), true);
      const mlStrategy = new MlOnlyStrategy(failingPredictor);

      const result = await mlStrategy.rank([candidateB, candidateA], dummyRequest, dummyConfig);

      expect(result.fallbackUsed).toBe(true);
      expect(result.fallbackReason).toContain('timed out');
      // On fallback, Candidate A (closer) takes top rank
      expect(result.rankedCandidates[0].donorId).toBe('DONOR-A');
    });
  });

  describe('HybridStrategy', () => {
    it('demonstrates urgency shifts priority balance between response likelihood and proximity', async () => {
      // Candidate A: 2 km, 6 mins (high accessibility ≈ 0.8187), but lower p (0.40)
      // Candidate B: 10 km, 25 mins (low accessibility ≈ 0.4346), but high p (0.90)
      const canned = new Map([
        ['DONOR-A', 0.40],
        ['DONOR-B', 0.90],
      ]);
      const fakePredictor = new FakePredictor(canned);
      const hybridStrategy = new HybridStrategy(fakePredictor);

      // 1. Standard Urgency: a(standard) = 0.30 -> favors likelihood p (0.70 weight on p)
      const standardReq: MatchingRequestInput = { ...dummyRequest, urgency: 'standard' };
      const standardResult = await hybridStrategy.rank([candidateA, candidateB], standardReq, dummyConfig);
      // Candidate B: 0.70 * 0.90 + 0.30 * 0.4346 ≈ 0.63 + 0.1304 = 0.7604
      // Candidate A: 0.70 * 0.40 + 0.30 * 0.8187 ≈ 0.28 + 0.2456 = 0.5256
      // Under standard urgency, Candidate B wins!
      expect(standardResult.rankedCandidates[0].donorId).toBe('DONOR-B');

      // 2. Critical Urgency: a(critical) = 0.70 -> favors accessibility (0.70 weight on accessibility)
      const criticalReq: MatchingRequestInput = { ...dummyRequest, urgency: 'critical' };
      const criticalResult = await hybridStrategy.rank([candidateA, candidateB], criticalReq, dummyConfig);
      // Candidate A: 0.30 * 0.40 + 0.70 * 0.8187 ≈ 0.12 + 0.5731 = 0.6931
      // Candidate B: 0.30 * 0.90 + 0.70 * 0.4346 ≈ 0.27 + 0.3042 = 0.5742
      // Under critical emergency urgency, Candidate A wins due to immediate proximity!
      expect(criticalResult.rankedCandidates[0].donorId).toBe('DONOR-A');
    });

    it('falls back seamlessly and marks fallbackUsed = true when predictor fails', async () => {
      const failingPredictor = new FakePredictor(new Map(), true);
      const hybridStrategy = new HybridStrategy(failingPredictor);

      const result = await hybridStrategy.rank([candidateB, candidateA], dummyRequest, dummyConfig);

      expect(result.fallbackUsed).toBe(true);
      expect(result.fallbackReason).toContain('timed out');
      expect(result.rankedCandidates).toHaveLength(2);
      expect(result.rankedCandidates[0].donorId).toBe('DONOR-A');
      expect(result.rankedCandidates[0].explanation?.finalScore).toBeGreaterThan(0);
    });
  });

  describe('StrategyRegistry', () => {
    it('registers, selects, and configures default strategies', () => {
      const registry = new StrategyRegistry();
      const fakePredictor = new FakePredictor();

      const baseline = new ProximityBaselineStrategy();
      const geo = new GeoOnlyStrategy();
      const ml = new MlOnlyStrategy(fakePredictor);
      const hybrid = new HybridStrategy(fakePredictor);

      registry.register(baseline).register(geo).register(ml).register(hybrid);

      expect(registry.list()).toEqual(['proximity_baseline', 'geo_only', 'ml_only', 'hybrid']);
      expect(registry.get('geo_only').name).toBe('geo_only');
      expect(registry.get('hybrid').name).toBe('hybrid');

      registry.setDefault('geo_only');
      expect(registry.get().name).toBe('geo_only');
    });
  });
});
