export interface EligibilityPolicy {
  /** Minimum age in full years */
  minAgeYears: number;
  /** Maximum age in full years */
  maxAgeYears: number;
  /** Minimum body weight in kilograms */
  minWeightKg: number;
  /** Mandatory donation interval for male donors in days */
  intervalDaysMale: number;
  /** Mandatory donation interval for female donors in days */
  intervalDaysFemale: number;
  /** Mandatory donation interval for other genders in days */
  intervalDaysOther: number;
}

/**
 * DISCLAIMER & NOTICE:
 * The default values below represent engineering project assumptions for demo
 * software development and unit tests. They DO NOT constitute medical advice.
 * Actual medical eligibility must be determined by qualified healthcare professionals
 * and certified blood donation centers adhering to jurisdictional blood banking regulations.
 */
export const DEFAULT_ELIGIBILITY_POLICY: Readonly<EligibilityPolicy> = {
  minAgeYears: 18,
  maxAgeYears: 65,
  minWeightKg: 50,
  intervalDaysMale: 90, // ~12 weeks assumption
  intervalDaysFemale: 120, // ~16 weeks assumption
  intervalDaysOther: 90,
} as const;

export interface QuietHours {
  /** Format "HH:mm" in 24-hour time, e.g. "22:00" */
  start: string;
  /** Format "HH:mm" in 24-hour time, e.g. "07:00" */
  end: string;
}

export interface DonorEligibilityInput {
  dateOfBirth: Date;
  sex: 'male' | 'female' | 'other';
  weightKg: number;
  isAvailable: boolean;
  lastDonationDate?: Date;
  temporaryDeferralUntil?: Date;
  quietHours?: QuietHours;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
}

/**
 * Pure helper to parse "HH:mm" into minutes past midnight.
 */
export function parseTimeToMinutes(timeStr: string): number {
  const parts = timeStr.split(':');
  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  return hours * 60 + minutes;
}

/**
 * Pure function: checks if a given time falls inside quiet hours.
 * Handles overnight intervals (e.g. 22:00 to 07:00).
 */
export function isWithinQuietHours(now: Date, quietHours?: QuietHours): boolean {
  if (!quietHours) {
    return false;
  }

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = parseTimeToMinutes(quietHours.start);
  const endMinutes = parseTimeToMinutes(quietHours.end);

  if (startMinutes <= endMinutes) {
    // Normal day interval, e.g. 13:00 to 15:00
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }

  // Overnight interval, e.g. 22:00 to 07:00
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

/**
 * Pure function calculating age in complete years.
 */
export function calculateAge(dateOfBirth: Date, now: Date): number {
  let age = now.getFullYear() - dateOfBirth.getFullYear();
  const monthDiff = now.getMonth() - dateOfBirth.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dateOfBirth.getDate())) {
    age--;
  }

  return age;
}

/**
 * Pure function calculating next eligible donation date based on policy and last donation.
 */
export function calculateNextEligibleAt(
  donor: {
    lastDonationDate?: Date;
    sex: 'male' | 'female' | 'other';
    temporaryDeferralUntil?: Date;
  },
  policy: EligibilityPolicy = DEFAULT_ELIGIBILITY_POLICY,
): Date | null {
  const candidateDates: Date[] = [];

  if (donor.lastDonationDate) {
    let intervalDays = policy.intervalDaysOther;
    if (donor.sex === 'male') {
      intervalDays = policy.intervalDaysMale;
    } else if (donor.sex === 'female') {
      intervalDays = policy.intervalDaysFemale;
    }

    const nextDate = new Date(donor.lastDonationDate.getTime());
    nextDate.setDate(nextDate.getDate() + intervalDays);
    candidateDates.push(nextDate);
  }

  if (donor.temporaryDeferralUntil) {
    candidateDates.push(new Date(donor.temporaryDeferralUntil.getTime()));
  }

  if (candidateDates.length === 0) {
    return null;
  }

  // Next eligible date is the latest deferral requirement
  const latestTimestamp = Math.max(...candidateDates.map((d) => d.getTime()));
  return new Date(latestTimestamp);
}

/**
 * Pure domain rule: Evaluates all donor eligibility constraints.
 * Has zero I/O and zero database calls.
 */
export function isEligible(
  donor: DonorEligibilityInput,
  now: Date,
  policy: EligibilityPolicy = DEFAULT_ELIGIBILITY_POLICY,
): EligibilityResult {
  const reasons: string[] = [];

  // 1. Donor availability toggle
  if (!donor.isAvailable) {
    reasons.push('Donor has set their availability status to inactive');
  }

  // 2. Quiet hours check
  if (isWithinQuietHours(now, donor.quietHours)) {
    reasons.push(
      `Currently within donor quiet hours (${donor.quietHours?.start ?? ''} - ${donor.quietHours?.end ?? ''})`,
    );
  }

  // 3. Age criteria
  const age = calculateAge(donor.dateOfBirth, now);
  if (age < policy.minAgeYears) {
    reasons.push(`Donor age (${age}) is below minimum required age (${policy.minAgeYears})`);
  } else if (age > policy.maxAgeYears) {
    reasons.push(`Donor age (${age}) exceeds maximum permissible age (${policy.maxAgeYears})`);
  }

  // 4. Weight criteria
  if (donor.weightKg < policy.minWeightKg) {
    reasons.push(
      `Donor weight (${donor.weightKg}kg) is below minimum threshold (${policy.minWeightKg}kg)`,
    );
  }

  // 5. Temporary deferral
  if (donor.temporaryDeferralUntil && now < donor.temporaryDeferralUntil) {
    reasons.push(
      `Donor is temporarily deferred until ${donor.temporaryDeferralUntil.toISOString().split('T')[0]}`,
    );
  }

  // 6. Minimum donation interval
  if (donor.lastDonationDate) {
    let requiredIntervalDays = policy.intervalDaysOther;
    if (donor.sex === 'male') {
      requiredIntervalDays = policy.intervalDaysMale;
    } else if (donor.sex === 'female') {
      requiredIntervalDays = policy.intervalDaysFemale;
    }

    const elapsedDays = Math.floor(
      (now.getTime() - donor.lastDonationDate.getTime()) / (1000 * 60 * 60 * 24),
    );

    if (elapsedDays < requiredIntervalDays) {
      const remainingDays = requiredIntervalDays - elapsedDays;
      reasons.push(
        `Donation interval not met: ${remainingDays} day(s) remaining for ${donor.sex} donor (interval: ${requiredIntervalDays} days)`,
      );
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}
