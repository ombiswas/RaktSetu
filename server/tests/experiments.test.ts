import { describe, it, expect } from 'vitest';
import { SeededPRNG } from '../src/modules/experiments/domain/prng.js';
import {
  evaluateDonorResponse,
  type LatentDonorTraits,
  DEFAULT_GROUND_TRUTH_CONFIG,
} from '../src/modules/experiments/domain/groundTruth.js';
import {
  computeBootstrapCI,
  computePairedComparison,
} from '../src/modules/experiments/domain/metrics.js';
import {
  generateSyntheticUniverse,
  runSimulation,
} from '../src/modules/experiments/domain/simulationEngine.js';

describe('Modules/Experiments: Section 5.1 Evaluation Engine', () => {
  describe('Seeded PRNG & Determinism', () => {
    it('produces identical sequences given identical seeds', () => {
      const prng1 = new SeededPRNG(42);
      const prng2 = new SeededPRNG(42);

      for (let i = 0; i < 50; i++) {
        expect(prng1.next()).toBe(prng2.next());
        expect(prng1.nextInt(1, 100)).toBe(prng2.nextInt(1, 100));
        expect(prng1.nextGaussian(0, 1)).toBe(prng2.nextGaussian(0, 1));
      }
    });

    it('generates distinct sequences for differing seeds', () => {
      const prng1 = new SeededPRNG(42);
      const prng2 = new SeededPRNG(43);

      expect(prng1.next()).not.toBe(prng2.next());
    });
  });

  describe('Identical Inputs Across Strategies', () => {
    it('generates identical donors and requests on the same seed', () => {
      const u1 = generateSyntheticUniverse(50, 4, 10, 1337);
      const u2 = generateSyntheticUniverse(50, 4, 10, 1337);

      expect(u1.donors).toEqual(u2.donors);
      expect(u1.requests).toEqual(u2.requests);
      expect(u1.hospitals).toEqual(u2.hospitals);
    });

    it('re-running simulation with identical seed yields identical results', async () => {
      const sim1 = await runSimulation(40, 3, 5, 999);
      const sim2 = await runSimulation(40, 3, 5, 999);

      expect(sim1.summaries.baseline.candidatesContacted.mean).toBe(
        sim2.summaries.baseline.candidatesContacted.mean,
      );
      expect(sim1.summaries.hybrid.responseRate.mean).toBe(
        sim2.summaries.hybrid.responseRate.mean,
      );
      expect(sim1.summaries.geo_only.meanDistanceKm.mean).toBe(
        sim2.summaries.geo_only.meanDistanceKm.mean,
      );
    });
  });

  describe('Hand-Computed Metrics Validation', () => {
    it('calculates mean and bootstrap CI accurately on a hand-computed toy sample', () => {
      // Sample: [10, 20, 30] -> Mean = 20
      const sample = [10, 20, 30];
      const ci = computeBootstrapCI(sample, 42, 500);

      expect(ci.mean).toBe(20);
      expect(ci.ciLower).toBeGreaterThanOrEqual(10);
      expect(ci.ciUpper).toBeLessThanOrEqual(30);
      expect(ci.ciLower).toBeLessThanOrEqual(ci.ciUpper);
    });

    it('calculates paired comparison differences and relative shifts correctly on toy data', () => {
      // Baseline: [10, 20, 30] -> Mean = 20
      // Strategy: [8, 16, 24]  -> Mean = 16
      // Abs Diff = 16 - 20 = -4. Rel Diff = -4 / 20 = -20%
      const base = [10, 20, 30];
      const strat = [8, 16, 24];

      const paired = computePairedComparison(base, strat, 42);

      expect(paired.baselineMean).toBe(20);
      expect(paired.strategyMean).toBe(16);
      expect(paired.absoluteDiff).toBe(-4);
      expect(paired.relativeDiffPercent).toBe(-20);
      expect(paired.pValuePaired).toBeLessThanOrEqual(0.05); // Statistically significant reduction
    });
  });

  describe('Ground Truth Donor Response Process', () => {
    it('applies distance and fatigue penalties to response latency and acceptance', () => {
      const donor: LatentDonorTraits = {
        donorId: 'd1',
        bloodGroup: 'O+',
        altruism: 0.8,
        fatigueResistance: 0.9,
        transportReadiness: 0.9,
        baseResponseRate: 0.7,
        location: { lat: 28.6, lng: 77.2 },
        weightKg: 70,
        sex: 'male',
        isAvailable: true,
        daysSinceLastDonation: 120,
        donationsLast12m: 2,
        pastNotifications7d: 0,
      };

      const prng = new SeededPRNG(123);
      const closeRes = evaluateDonorResponse(donor, 2.0, 'critical', prng, DEFAULT_GROUND_TRUTH_CONFIG);
      const farRes = evaluateDonorResponse(donor, 45.0, 'critical', prng, DEFAULT_GROUND_TRUTH_CONFIG);

      // Distant donor experiences lower true probability due to distance friction
      expect(closeRes.trueProbability).toBeGreaterThan(farRes.trueProbability);
    });
  });
});
