import { DonorModel } from '../donors/donor.model.js';
import type { BloodGroup } from './domain/bloodGroups.js';
import { getCompatibleDonorGroups } from './domain/bloodGroups.js';
import type { EligibilityPolicy } from './domain/eligibility.js';
import { isEligible } from './domain/eligibility.js';
import type { CandidateDonor } from './domain/ranking.js';

export interface CandidateRepositoryPort {
  findWithinRadius(
    nearCoordinates: [number, number],
    radiusMetres: number,
    recipientBloodGroup: BloodGroup,
    now: Date,
    policy: EligibilityPolicy,
  ): Promise<CandidateDonor[]>;
}

export class MongoCandidateRepository implements CandidateRepositoryPort {
  async findWithinRadius(
    nearCoordinates: [number, number],
    radiusMetres: number,
    recipientBloodGroup: BloodGroup,
    now: Date,
    policy: EligibilityPolicy,
  ): Promise<CandidateDonor[]> {
    // 1. Determine medically compatible donor RBC groups
    const compatibleGroups = getCompatibleDonorGroups(recipientBloodGroup);

    // 2. Database GeoNear aggregation
    const rawCandidates = await DonorModel.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: nearCoordinates },
          distanceField: 'distanceMetres',
          maxDistance: radiusMetres,
          spherical: true,
          query: {
            bloodGroup: { $in: compatibleGroups },
            isAvailable: true,
            $or: [
              { nextEligibleAt: { $exists: false } },
              { nextEligibleAt: { $lte: now } },
            ],
          },
        },
      },
    ]);

    // 3. Pure eligibility second guard in code
    const eligibleCandidates: CandidateDonor[] = [];

    for (const doc of rawCandidates) {
      const eligibilityResult = isEligible(
        {
          dateOfBirth: doc.dateOfBirth,
          sex: doc.sex,
          weightKg: doc.weightKg,
          isAvailable: doc.isAvailable,
          lastDonationDate: doc.lastDonationDate,
          temporaryDeferralUntil: doc.temporaryDeferralUntil,
          quietHours: doc.quietHours,
        },
        now,
        policy,
      );

      // Only candidates who pass full medical criteria proceed to ranking
      if (eligibilityResult.eligible) {
        eligibleCandidates.push({
          donorId: doc._id.toString(),
          bloodGroup: doc.bloodGroup,
          location: doc.location,
          distanceMetres: doc.distanceMetres,
          dateOfBirth: doc.dateOfBirth,
          sex: doc.sex,
          weightKg: doc.weightKg,
          isAvailable: doc.isAvailable,
          quietHours: doc.quietHours,
          lastDonationDate: doc.lastDonationDate,
          temporaryDeferralUntil: doc.temporaryDeferralUntil,
        });
      }
    }

    return eligibleCandidates;
  }
}
