import { DonorModel, type IDonor, type IDonationRecord } from './donor.model.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';

export interface CreateDonorDto {
  userId: string;
  fullName: string;
  phone: string;
  bloodGroup: BloodGroup;
  dateOfBirth: Date;
  sex: 'male' | 'female' | 'other';
  weightKg: number;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  isAvailable?: boolean;
  quietHours?: {
    start: string;
    end: string;
  };
  lastDonationDate?: Date;
  nextEligibleAt?: Date;
  temporaryDeferralUntil?: Date;
}

export interface UpdateDonorDto {
  fullName?: string;
  phone?: string;
  weightKg?: number;
  location?: {
    type: 'Point';
    coordinates: [number, number];
  };
  isAvailable?: boolean;
  quietHours?: {
    start: string;
    end: string;
  };
  temporaryDeferralUntil?: Date;
  lastDonationDate?: Date;
  nextEligibleAt?: Date;
}

export interface DonorRepositoryPort {
  create(data: CreateDonorDto): Promise<IDonor>;
  findByUserId(userId: string): Promise<IDonor | null>;
  findById(id: string): Promise<IDonor | null>;
  updateByUserId(userId: string, data: UpdateDonorDto): Promise<IDonor | null>;
  addDonationRecord(
    userId: string,
    record: IDonationRecord,
    nextEligibleAt: Date | undefined,
  ): Promise<IDonor | null>;
  findNearbyCompatible(
    coordinates: [number, number],
    maxDistanceMeters: number,
    compatibleBloodGroups: readonly BloodGroup[],
  ): Promise<IDonor[]>;
}

export class MongoDonorRepository implements DonorRepositoryPort {
  async create(data: CreateDonorDto): Promise<IDonor> {
    return DonorModel.create(data);
  }

  async findByUserId(userId: string): Promise<IDonor | null> {
    return DonorModel.findOne({ userId }).exec();
  }

  async findById(id: string): Promise<IDonor | null> {
    return DonorModel.findById(id).exec();
  }

  async updateByUserId(userId: string, data: UpdateDonorDto): Promise<IDonor | null> {
    return DonorModel.findOneAndUpdate({ userId }, data, { new: true }).exec();
  }

  async addDonationRecord(
    userId: string,
    record: IDonationRecord,
    nextEligibleAt: Date | undefined,
  ): Promise<IDonor | null> {
    return DonorModel.findOneAndUpdate(
      { userId },
      {
        $push: { donationHistory: record },
        $set: {
          lastDonationDate: record.donationDate,
          ...(nextEligibleAt ? { nextEligibleAt } : {}),
        },
      },
      { new: true },
    ).exec();
  }

  async findNearbyCompatible(
    coordinates: [number, number],
    maxDistanceMeters: number,
    compatibleBloodGroups: readonly BloodGroup[],
  ): Promise<IDonor[]> {
    return DonorModel.find({
      bloodGroup: { $in: compatibleBloodGroups },
      isAvailable: true,
      location: {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates,
          },
          $maxDistance: maxDistanceMeters,
        },
      },
    }).exec();
  }
}
