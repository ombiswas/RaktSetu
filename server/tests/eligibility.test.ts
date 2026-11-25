import { describe, it, expect } from 'vitest';
import {
  isEligible,
  calculateNextEligibleAt,
  calculateAge,
  isWithinQuietHours,
  parseTimeToMinutes,
  type DonorEligibilityInput,
} from '../src/modules/matching/domain/eligibility.js';

describe('Donor Eligibility & Deferral Rules (Pure Domain)', () => {
  const baseNow = new Date('2026-06-15T12:00:00.000Z');

  const createValidDonor = (
    overrides: Partial<DonorEligibilityInput> = {},
  ): DonorEligibilityInput => ({
    dateOfBirth: new Date('1996-06-15T00:00:00.000Z'), // Exactly 30 years old
    sex: 'male',
    weightKg: 70,
    isAvailable: true,
    lastDonationDate: new Date('2026-01-01T00:00:00.000Z'), // > 90 days ago
    ...overrides,
  });

  describe('isEligible', () => {
    it('returns eligible: true when all criteria are satisfied', () => {
      const donor = createValidDonor();
      const result = isEligible(donor, baseNow);

      expect(result.eligible).toBe(true);
      expect(result.reasons).toEqual([]);
    });

    it('flags unavailable donors', () => {
      const donor = createValidDonor({ isAvailable: false });
      const result = isEligible(donor, baseNow);

      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('Donor has set their availability status to inactive');
    });

    it('evaluates age constraints accurately', () => {
      // Underage: 17 years old
      const underageDonor = createValidDonor({
        dateOfBirth: new Date('2009-06-16T00:00:00.000Z'),
      });
      const underResult = isEligible(underageDonor, baseNow);
      expect(underResult.eligible).toBe(false);
      expect(underResult.reasons[0]).toMatch(/below minimum required age/);

      // Exactly minAge: 18 years old
      const exactMinDonor = createValidDonor({
        dateOfBirth: new Date('2008-06-15T00:00:00.000Z'),
      });
      expect(isEligible(exactMinDonor, baseNow).eligible).toBe(true);

      // Birthday not reached yet this year
      const almost18Donor = createValidDonor({
        dateOfBirth: new Date('2008-07-01T00:00:00.000Z'),
      });
      expect(isEligible(almost18Donor, baseNow).eligible).toBe(false);

      // Over permissible age: 66 years old
      const overageDonor = createValidDonor({
        dateOfBirth: new Date('1960-01-01T00:00:00.000Z'),
      });
      const overResult = isEligible(overageDonor, baseNow);
      expect(overResult.eligible).toBe(false);
      expect(overResult.reasons[0]).toMatch(/exceeds maximum permissible age/);
    });

    it('evaluates minimum weight constraints', () => {
      // Underweight (49 kg)
      const lightDonor = createValidDonor({ weightKg: 49.5 });
      const result = isEligible(lightDonor, baseNow);
      expect(result.eligible).toBe(false);
      expect(result.reasons[0]).toMatch(/below minimum threshold/);

      // Exact minimum weight (50 kg)
      const exactWeightDonor = createValidDonor({ weightKg: 50 });
      expect(isEligible(exactWeightDonor, baseNow).eligible).toBe(true);
    });

    it('evaluates active temporary deferral', () => {
      const deferredDonor = createValidDonor({
        temporaryDeferralUntil: new Date('2026-07-01T00:00:00.000Z'),
      });
      const result = isEligible(deferredDonor, baseNow);
      expect(result.eligible).toBe(false);
      expect(result.reasons[0]).toMatch(/temporarily deferred until/);

      // Expired deferral is acceptable
      const expiredDeferralDonor = createValidDonor({
        temporaryDeferralUntil: new Date('2026-05-01T00:00:00.000Z'),
      });
      expect(isEligible(expiredDeferralDonor, baseNow).eligible).toBe(true);
    });

    it('evaluates donation intervals by sex', () => {
      // Male donor: interval is 90 days. Tested at 89 days -> ineligible.
      const lastDonated89DaysAgo = new Date(baseNow.getTime() - 89 * 24 * 60 * 60 * 1000);
      const maleDonor = createValidDonor({ sex: 'male', lastDonationDate: lastDonated89DaysAgo });
      const maleResult = isEligible(maleDonor, baseNow);
      expect(maleResult.eligible).toBe(false);
      expect(maleResult.reasons[0]).toMatch(/1 day\(s\) remaining for male donor/);

      // Male donor at 90 days -> eligible
      const lastDonated90DaysAgo = new Date(baseNow.getTime() - 90 * 24 * 60 * 60 * 1000);
      expect(
        isEligible(
          createValidDonor({ sex: 'male', lastDonationDate: lastDonated90DaysAgo }),
          baseNow,
        ).eligible,
      ).toBe(true);

      // Female donor: interval is 120 days. Tested at 119 days -> ineligible.
      const lastDonated119DaysAgo = new Date(baseNow.getTime() - 119 * 24 * 60 * 60 * 1000);
      const femaleDonor = createValidDonor({
        sex: 'female',
        lastDonationDate: lastDonated119DaysAgo,
      });
      const femaleResult = isEligible(femaleDonor, baseNow);
      expect(femaleResult.eligible).toBe(false);
      expect(femaleResult.reasons[0]).toMatch(/1 day\(s\) remaining for female donor/);

      // Female donor at 120 days -> eligible
      const lastDonated120DaysAgo = new Date(baseNow.getTime() - 120 * 24 * 60 * 60 * 1000);
      expect(
        isEligible(
          createValidDonor({ sex: 'female', lastDonationDate: lastDonated120DaysAgo }),
          baseNow,
        ).eligible,
      ).toBe(true);

      // Other gender: interval is 90 days. Tested at 89 days -> ineligible.
      const otherDonor = createValidDonor({ sex: 'other', lastDonationDate: lastDonated89DaysAgo });
      expect(isEligible(otherDonor, baseNow).eligible).toBe(false);
    });

    it('evaluates quiet hours accurately across day and overnight windows', () => {
      // Overnight quiet hours: 22:00 to 07:00
      const quietHours = { start: '22:00', end: '07:00' };

      // At 23:30 (inside overnight quiet hours)
      const lateNight = new Date('2026-06-15T23:30:00');
      expect(isWithinQuietHours(lateNight, quietHours)).toBe(true);
      expect(isEligible(createValidDonor({ quietHours }), lateNight).eligible).toBe(false);

      // At 05:00 (inside overnight quiet hours)
      const earlyMorning = new Date('2026-06-15T05:00:00');
      expect(isWithinQuietHours(earlyMorning, quietHours)).toBe(true);

      // At 14:00 (outside overnight quiet hours)
      const midDay = new Date('2026-06-15T14:00:00');
      expect(isWithinQuietHours(midDay, quietHours)).toBe(false);

      // Daytime quiet hours: 13:00 to 15:00
      const dayQuiet = { start: '13:00', end: '15:00' };
      expect(isWithinQuietHours(midDay, dayQuiet)).toBe(true);
      expect(isWithinQuietHours(earlyMorning, dayQuiet)).toBe(false);

      // No quiet hours configured
      expect(isWithinQuietHours(lateNight, undefined)).toBe(false);
    });

    it('aggregates multiple reasons when multiple constraints fail simultaneously', () => {
      const multiFailDonor = createValidDonor({
        isAvailable: false,
        weightKg: 40,
        temporaryDeferralUntil: new Date('2026-12-01'),
      });

      const result = isEligible(multiFailDonor, baseNow);
      expect(result.eligible).toBe(false);
      expect(result.reasons.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('calculateNextEligibleAt', () => {
    it('returns null if donor has no prior donation and no deferral', () => {
      expect(calculateNextEligibleAt({ sex: 'male' })).toBeNull();
    });

    it('calculates next eligible date based on male 90-day interval', () => {
      const lastDonation = new Date('2026-01-01T00:00:00.000Z');
      const nextEligible = calculateNextEligibleAt({
        lastDonationDate: lastDonation,
        sex: 'male',
      });

      expect(nextEligible).toBeDefined();
      const diffDays = Math.round(
        (nextEligible!.getTime() - lastDonation.getTime()) / (1000 * 60 * 60 * 24),
      );
      expect(diffDays).toBe(90);
    });

    it('calculates next eligible date based on female 120-day interval', () => {
      const lastDonation = new Date('2026-01-01T00:00:00.000Z');
      const nextEligible = calculateNextEligibleAt({
        lastDonationDate: lastDonation,
        sex: 'female',
      });

      expect(nextEligible).toBeDefined();
      const diffDays = Math.round(
        (nextEligible!.getTime() - lastDonation.getTime()) / (1000 * 60 * 60 * 24),
      );
      expect(diffDays).toBe(120);
    });

    it('resolves latest date when temporary deferral extends beyond donation interval', () => {
      const lastDonation = new Date('2026-01-01T00:00:00.000Z');
      const deferralDate = new Date('2026-08-01T00:00:00.000Z'); // Further in future than 90 days

      const nextEligible = calculateNextEligibleAt({
        lastDonationDate: lastDonation,
        sex: 'male',
        temporaryDeferralUntil: deferralDate,
      });

      expect(nextEligible).toEqual(deferralDate);
    });
  });

  describe('pure helpers', () => {
    it('parses time strings to total minutes', () => {
      expect(parseTimeToMinutes('00:00')).toBe(0);
      expect(parseTimeToMinutes('01:30')).toBe(90);
      expect(parseTimeToMinutes('23:59')).toBe(1439);
    });

    it('calculates age in years accurately', () => {
      const dob = new Date('2000-05-10');
      expect(calculateAge(dob, new Date('2025-05-09'))).toBe(24);
      expect(calculateAge(dob, new Date('2025-05-10'))).toBe(25);
      expect(calculateAge(dob, new Date('2025-06-01'))).toBe(25);
    });
  });
});
