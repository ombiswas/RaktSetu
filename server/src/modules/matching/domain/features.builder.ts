import type { BloodGroup } from './bloodGroups.js';

export const BLOOD_GROUP_RARITY_TABLE: Readonly<Record<BloodGroup, number>> = {
  'O+': 0.37,
  'A+': 0.30,
  'B+': 0.22,
  'AB+': 0.05,
  'O-': 0.03,
  'A-': 0.015,
  'B-': 0.01,
  'AB-': 0.005,
} as const;

export interface CandidateDonorPreContext {
  donorId: string;
  bloodGroup: BloodGroup;
  distanceMetres: number;
  estimatedTravelMinutes?: number | null;
  lastDonationDate?: Date;
  donationHistory?: Array<{ donationDate: Date }>;
  pastResponseRate?: number;
  pastNotifications7d?: number;
}

export interface BloodRequestPreContext {
  urgency: 'critical' | 'urgent' | 'standard';
  unitsNeeded: number;
  neededBy?: Date;
  createdAt?: Date;
}

export interface PreNotificationFeatureVector {
  donor_id: string;
  distance_km: number;
  travel_minutes: number | null;
  days_since_last_donation: number;
  donations_last_12m: number;
  past_response_rate: number;
  past_notifications_7d: number;
  hour_of_day: number;
  day_of_week: number;
  urgency: 'critical' | 'urgent' | 'standard';
  units_needed: number;
  blood_group_rarity: number;
}

/**
 * Pure function: Builds pre-notification feature vector for a candidate donor.
 *
 * CRITICAL ZERO-LEAKAGE INVARIANT:
 * This function only reads candidate state and request context available PRIOR to dispatching
 * an emergency notification. It never accesses or accepts response timestamps, acceptance flags,
 * feedback, arrival records, or post-notification outcomes.
 */
export function buildPreNotificationFeatureVector(
  candidate: CandidateDonorPreContext,
  request: BloodRequestPreContext,
  now: Date = new Date(),
): PreNotificationFeatureVector {
  const referenceTime = request.createdAt ?? now;

  // 1. Distance in kilometres
  const distanceKm = Math.round((Math.max(0, candidate.distanceMetres) / 1000) * 100) / 100;

  // 2. Travel minutes (nullable if routing provider timed out or is uncomputed)
  const travelMinutes =
    candidate.estimatedTravelMinutes !== undefined &&
    candidate.estimatedTravelMinutes !== null &&
    !Number.isNaN(candidate.estimatedTravelMinutes) &&
    candidate.estimatedTravelMinutes >= 0
      ? Math.round(candidate.estimatedTravelMinutes * 10) / 10
      : null;

  // 3. Days since prior donation
  let daysSinceLastDonation = 365.0; // Reasonable baseline for first-time or untracked donors
  if (candidate.lastDonationDate) {
    const diffMs = referenceTime.getTime() - new Date(candidate.lastDonationDate).getTime();
    daysSinceLastDonation = Math.max(0, Math.round((diffMs / (1000 * 60 * 60 * 24)) * 10) / 10);
  }

  // 4. Donations in the trailing 12 months (365 days)
  let donationsLast12m = 0;
  if (candidate.donationHistory && Array.isArray(candidate.donationHistory)) {
    const oneYearAgo = referenceTime.getTime() - 365 * 24 * 60 * 60 * 1000;
    donationsLast12m = candidate.donationHistory.filter((d) => {
      const dt = new Date(d.donationDate).getTime();
      return dt >= oneYearAgo && dt <= referenceTime.getTime();
    }).length;
  }

  // 5. Past response rate [0.0, 1.0]
  const rawPastResponseRate = candidate.pastResponseRate ?? 0.0;
  const pastResponseRate = Math.min(1.0, Math.max(0.0, Math.round(rawPastResponseRate * 1000) / 1000));

  // 6. Notifications received in preceding 7 calendar days
  const pastNotifications7d = Math.max(0, Math.min(50, Math.floor(candidate.pastNotifications7d ?? 0)));

  // 7. Temporal dispatch context
  const hourOfDay = referenceTime.getHours();
  // In JS Date, getDay() returns 0 for Sunday, 1 for Monday, ..., 6 for Saturday.
  // Standardize to ISO week: 0 = Monday, ..., 6 = Sunday.
  const rawDay = referenceTime.getDay();
  const dayOfWeek = rawDay === 0 ? 6 : rawDay - 1;

  // 8. Rarity fraction
  const rarity = BLOOD_GROUP_RARITY_TABLE[candidate.bloodGroup] ?? 0.20;

  return {
    donor_id: candidate.donorId,
    distance_km: distanceKm,
    travel_minutes: travelMinutes,
    days_since_last_donation: daysSinceLastDonation,
    donations_last_12m: donationsLast12m,
    past_response_rate: pastResponseRate,
    past_notifications_7d: pastNotifications7d,
    hour_of_day: hourOfDay,
    day_of_week: dayOfWeek,
    urgency: request.urgency,
    units_needed: Math.max(1, request.unitsNeeded),
    blood_group_rarity: rarity,
  };
}
