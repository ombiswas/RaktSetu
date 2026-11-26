import { describe, it, expect } from 'vitest';
import {
  computeAccessibility,
  computeHybridScore,
  computeRuleBasedFallbackScore,
} from '../src/modules/matching/domain/scoring.js';

describe('Pure Domain Scoring (scoring.ts)', () => {
  describe('computeAccessibility', () => {
    it('uses travel time when available with tauMinutes', () => {
      // travelMinutes = 0 => exp(0) = 1.0
      const acc0 = computeAccessibility(10000, 0);
      expect(acc0).toBe(1.0);

      // travelMinutes = 30, tau = 30 => exp(-1) ≈ 0.3679
      const acc30 = computeAccessibility(10000, 30);
      expect(acc30).toBeCloseTo(0.3679, 3);

      // Longer travel time yields lower accessibility
      const acc60 = computeAccessibility(10000, 60);
      expect(acc60).toBeLessThan(acc30);
    });

    it('falls back to distance in km when travel time is null or undefined with tauDistanceKm', () => {
      // distanceMetres = 0 => 0 km => exp(0) = 1.0
      const acc0 = computeAccessibility(0, null);
      expect(acc0).toBe(1.0);

      // distanceMetres = 15000 => 15 km, tau = 15 => exp(-1) ≈ 0.3679
      const acc15km = computeAccessibility(15000, undefined);
      expect(acc15km).toBeCloseTo(0.3679, 3);

      // 30 km => exp(-2) ≈ 0.1353
      const acc30km = computeAccessibility(30000, null);
      expect(acc30km).toBeCloseTo(0.1353, 3);
    });

    it('clamps accessibility score between 0.0 and 1.0', () => {
      const hugeDistance = computeAccessibility(10000000, null);
      expect(hugeDistance).toBeGreaterThanOrEqual(0.0);
      expect(hugeDistance).toBeLessThanOrEqual(1.0);

      const negativeDistance = computeAccessibility(-5000, null);
      expect(negativeDistance).toBe(1.0);
    });
  });

  describe('computeHybridScore', () => {
    it('computes priority = (1 - a(u)) * p + a(u) * accessibility for critical requests', () => {
      // Urgency = critical: a(critical) = 0.70 => priority = 0.30 * p + 0.70 * accessibility
      const p = 0.8;
      const travelMinutes = 15; // accessibility = exp(-15/30) = exp(-0.5) ≈ 0.6065
      const expectedAcc = Math.round(Math.exp(-15 / 30) * 10000) / 10000;
      const expectedScore = Math.round((0.30 * 0.8 + 0.70 * expectedAcc) * 10000) / 10000;

      const result = computeHybridScore({
        p,
        urgency: 'critical',
        distanceMetres: 5000,
        travelMinutes,
      });

      expect(result.p).toBe(0.8);
      expect(result.accessibility).toBe(expectedAcc);
      expect(result.finalScore).toBe(expectedScore);
    });

    it('computes priority for standard requests favoring response probability p', () => {
      // Urgency = standard: a(standard) = 0.30 => priority = 0.70 * p + 0.30 * accessibility
      const p = 0.9;
      const travelMinutes = 30; // accessibility ≈ 0.3679
      const result = computeHybridScore({
        p,
        urgency: 'standard',
        distanceMetres: 10000,
        travelMinutes,
      });

      // 0.70 * 0.9 + 0.30 * 0.3679 = 0.63 + 0.11037 = 0.7404
      expect(result.finalScore).toBeCloseTo(0.7404, 3);
    });

    it('clamps probabilities and outputs within [0, 1]', () => {
      const resultHigh = computeHybridScore({
        p: 2.5, // out of range input
        urgency: 'urgent',
        distanceMetres: 0,
        travelMinutes: 0,
      });
      expect(resultHigh.p).toBe(1.0);
      expect(resultHigh.finalScore).toBe(1.0);

      const resultLow = computeHybridScore({
        p: -0.5,
        urgency: 'urgent',
        distanceMetres: 100000,
        travelMinutes: 500,
      });
      expect(resultLow.p).toBe(0.0);
      expect(resultLow.finalScore).toBeGreaterThanOrEqual(0.0);
    });
  });

  describe('computeRuleBasedFallbackScore', () => {
    it('uses surrogate likelihood and accessibility for fallback scoring', () => {
      const fallback = computeRuleBasedFallbackScore(15000, 30, 'urgent');
      expect(fallback.p).toBe(0.35);
      expect(fallback.accessibility).toBeCloseTo(0.3679, 3);
      // urgent weight = 0.50 => 0.50 * 0.35 + 0.50 * 0.3679 = 0.175 + 0.18395 = 0.359
      expect(fallback.finalScore).toBeCloseTo(0.359, 2);
    });
  });
});
