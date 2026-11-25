import type { DonorRepositoryPort, CreateDonorDto, UpdateDonorDto } from './donor.repository.js';
import type { IDonor, IDonationRecord } from './donor.model.js';
import { calculateNextEligibleAt } from '../matching/domain/eligibility.js';
import { toCoarseLocation, type GeoJsonPoint } from '../matching/domain/locationPrivacy.js';
import { NotFoundError, ConflictError } from '../../common/errors/app-error.js';

export interface PublicDonorProfile {
  id: string;
  bloodGroup: string;
  location: GeoJsonPoint; // Coarsened/rounded location
  isAvailable: boolean;
  nextEligibleAt?: Date;
  quietHours?: {
    start: string;
    end: string;
  };
  sex: string;
  isOwner: false;
}

export interface OwnerDonorProfile {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  bloodGroup: string;
  dateOfBirth: Date;
  sex: string;
  weightKg: number;
  location: GeoJsonPoint; // Exact location
  isAvailable: boolean;
  quietHours?: {
    start: string;
    end: string;
  };
  donationHistory: IDonationRecord[];
  lastDonationDate?: Date;
  nextEligibleAt?: Date;
  temporaryDeferralUntil?: Date;
  isOwner: true;
}

export type DonorProfileResponse = OwnerDonorProfile | PublicDonorProfile;

export function toOwnerProfile(donor: IDonor): OwnerDonorProfile {
  return {
    id: donor._id.toString(),
    userId: donor.userId.toString(),
    fullName: donor.fullName,
    phone: donor.phone,
    bloodGroup: donor.bloodGroup,
    dateOfBirth: donor.dateOfBirth,
    sex: donor.sex,
    weightKg: donor.weightKg,
    location: donor.location,
    isAvailable: donor.isAvailable,
    quietHours: donor.quietHours,
    donationHistory: donor.donationHistory,
    lastDonationDate: donor.lastDonationDate,
    nextEligibleAt: donor.nextEligibleAt,
    temporaryDeferralUntil: donor.temporaryDeferralUntil,
    isOwner: true,
  };
}

export function toPublicProfile(donor: IDonor): PublicDonorProfile {
  return {
    id: donor._id.toString(),
    bloodGroup: donor.bloodGroup,
    location: toCoarseLocation(donor.location), // Location privacy applied
    isAvailable: donor.isAvailable,
    nextEligibleAt: donor.nextEligibleAt,
    quietHours: donor.quietHours,
    sex: donor.sex,
    isOwner: false,
  };
}

export class DonorService {
  constructor(private readonly donorRepository: DonorRepositoryPort) {}

  async createProfile(
    userId: string,
    data: Omit<CreateDonorDto, 'userId' | 'nextEligibleAt'>,
  ): Promise<OwnerDonorProfile> {
    const existing = await this.donorRepository.findByUserId(userId);
    if (existing) {
      throw new ConflictError('Donor profile already exists for this account');
    }

    const nextEligibleAt =
      calculateNextEligibleAt({
        lastDonationDate: data.lastDonationDate,
        sex: data.sex,
        temporaryDeferralUntil: data.temporaryDeferralUntil,
      }) ?? undefined;

    const donor = await this.donorRepository.create({
      ...data,
      userId,
      nextEligibleAt,
    });

    return toOwnerProfile(donor);
  }

  async getMyProfile(userId: string): Promise<OwnerDonorProfile> {
    const donor = await this.donorRepository.findByUserId(userId);
    if (!donor) {
      throw new NotFoundError('Donor profile not found');
    }
    return toOwnerProfile(donor);
  }

  async updateMyProfile(userId: string, data: UpdateDonorDto): Promise<OwnerDonorProfile> {
    const existing = await this.donorRepository.findByUserId(userId);
    if (!existing) {
      throw new NotFoundError('Donor profile not found');
    }

    let nextEligibleAt = existing.nextEligibleAt;

    if (data.lastDonationDate !== undefined || data.temporaryDeferralUntil !== undefined) {
      nextEligibleAt =
        calculateNextEligibleAt({
          lastDonationDate: data.lastDonationDate ?? existing.lastDonationDate,
          sex: existing.sex,
          temporaryDeferralUntil:
            data.temporaryDeferralUntil !== undefined
              ? data.temporaryDeferralUntil
              : existing.temporaryDeferralUntil,
        }) ?? undefined;
    }

    const updated = await this.donorRepository.updateByUserId(userId, {
      ...data,
      nextEligibleAt,
    });

    if (!updated) {
      throw new NotFoundError('Failed to update donor profile');
    }

    return toOwnerProfile(updated);
  }

  async logDonation(userId: string, record: IDonationRecord): Promise<OwnerDonorProfile> {
    const existing = await this.donorRepository.findByUserId(userId);
    if (!existing) {
      throw new NotFoundError('Donor profile not found');
    }

    const nextEligibleAt =
      calculateNextEligibleAt({
        lastDonationDate: record.donationDate,
        sex: existing.sex,
        temporaryDeferralUntil: existing.temporaryDeferralUntil,
      }) ?? undefined;

    const updated = await this.donorRepository.addDonationRecord(userId, record, nextEligibleAt);

    if (!updated) {
      throw new NotFoundError('Failed to record donation');
    }

    return toOwnerProfile(updated);
  }

  async getDonorById(requesterUserId: string, donorId: string): Promise<DonorProfileResponse> {
    const donor = await this.donorRepository.findById(donorId);
    if (!donor) {
      throw new NotFoundError('Donor not found');
    }

    // Ownership check: If requester is the donor themselves, return full profile
    if (donor.userId.toString() === requesterUserId) {
      return toOwnerProfile(donor);
    }

    // Non-owners (hospitals, other donors): strictly sanitize contact data and coarsen location
    return toPublicProfile(donor);
  }
}
