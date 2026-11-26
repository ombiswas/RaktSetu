import { describe, it, expect } from 'vitest';
import {
  buildPreNotificationFeatureVector,
  BLOOD_GROUP_RARITY_TABLE,
} from '../src/modules/matching/domain/features.builder.js';

const FORBIDDEN_POST_NOTIFICATION_KEYS = [
  'responded',
  'response_time',
  'response_delay',
  'accepted',
  'declined',
  'rejected',
  'donated',
  'donation_id',
  'arrival_time',
  'arrived',
  'feedback',
  'rating',
  'cancellation_reason',
  'actual_travel_minutes',
  'completed_at',
  'hospital_verified',
];

describe('Pre-Notification Feature Vector Builder (features.builder.ts)', () => {
  const fixedNow = new Date('2026-06-15T14:30:00.000Z'); // Monday 14:30 UTC

  it('builds exact pre-notification feature vector from candidate and request context', () => {
    const candidate = {
      donorId: 'DONOR-TEST-001',
      bloodGroup: 'O+' as const,
      distanceMetres: 4850,
      estimatedTravelMinutes: 14.5,
      lastDonationDate: new Date('2026-03-17T10:00:00.000Z'), // ~90 days prior
      donationHistory: [
        { donationDate: new Date('2026-03-17T10:00:00.000Z') },
        { donationDate: new Date('2025-11-01T10:00:00.000Z') },
        { donationDate: new Date('2024-01-01T10:00:00.000Z') }, // > 365 days ago, should not count in last 12m
      ],
      pastResponseRate: 0.85,
      pastNotifications7d: 1,
    };

    const request = {
      urgency: 'critical' as const,
      unitsNeeded: 2,
      createdAt: fixedNow,
    };

    const vector = buildPreNotificationFeatureVector(candidate, request, fixedNow);

    expect(vector.donor_id).toBe('DONOR-TEST-001');
    expect(vector.distance_km).toBe(4.85);
    expect(vector.travel_minutes).toBe(14.5);
    expect(vector.days_since_last_donation).toBeCloseTo(90, 0);
    expect(vector.donations_last_12m).toBe(2);
    expect(vector.past_response_rate).toBe(0.85);
    expect(vector.past_notifications_7d).toBe(1);
    expect(vector.urgency).toBe('critical');
    expect(vector.units_needed).toBe(2);
    expect(vector.blood_group_rarity).toBe(BLOOD_GROUP_RARITY_TABLE['O+']);
  });

  it('allows nullable travel_minutes when routing service estimate is unavailable', () => {
    const candidate = {
      donorId: 'DONOR-TEST-002',
      bloodGroup: 'AB-' as const,
      distanceMetres: 12000,
      estimatedTravelMinutes: undefined, // no travel time
    };

    const request = {
      urgency: 'standard' as const,
      unitsNeeded: 1,
      createdAt: fixedNow,
    };

    const vector = buildPreNotificationFeatureVector(candidate, request, fixedNow);
    expect(vector.distance_km).toBe(12.0);
    expect(vector.travel_minutes).toBeNull();
    expect(vector.blood_group_rarity).toBe(BLOOD_GROUP_RARITY_TABLE['AB-']);
  });

  it('enforces strict zero data leakage against forbidden post-notification attributes', () => {
    // Contaminate candidate and request with hypothetical post-notification fields
    const contaminatedCandidate = {
      donorId: 'DONOR-LEAK-TEST',
      bloodGroup: 'B+' as const,
      distanceMetres: 3000,
      estimatedTravelMinutes: 10,
      // Attempted injected post-notification data
      responded: true,
      response_time: 45,
      accepted: true,
      donation_id: 'DONATION-999',
      arrival_time: new Date(),
      feedback: 5,
    };

    const contaminatedRequest = {
      urgency: 'urgent' as const,
      unitsNeeded: 1,
      createdAt: fixedNow,
      // Attempted injected post-notification outcome
      completed_at: new Date(),
      hospital_verified: true,
    };

    const vector = buildPreNotificationFeatureVector(
      contaminatedCandidate as unknown as import('../src/modules/matching/domain/features.builder.js').CandidateDonorPreContext,
      contaminatedRequest as unknown as import('../src/modules/matching/domain/features.builder.js').BloodRequestPreContext,
      fixedNow,
    );

    const generatedKeys = Object.keys(vector);

    // Verify none of the generated keys match forbidden post-notification patterns
    for (const forbidden of FORBIDDEN_POST_NOTIFICATION_KEYS) {
      expect(generatedKeys).not.toContain(forbidden);
      for (const key of generatedKeys) {
        expect(key.toLowerCase()).not.toContain(forbidden);
      }
    }

    // Verify exactly the allowed 12 pre-notification keys are present
    const allowedKeys = [
      'donor_id',
      'distance_km',
      'travel_minutes',
      'days_since_last_donation',
      'donations_last_12m',
      'past_response_rate',
      'past_notifications_7d',
      'hour_of_day',
      'day_of_week',
      'urgency',
      'units_needed',
      'blood_group_rarity',
    ];

    expect(generatedKeys.sort()).toEqual(allowedKeys.sort());
  });
});
