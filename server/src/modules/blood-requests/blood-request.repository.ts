import { BloodRequestModel, type IBloodRequest } from './blood-request.model.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { BloodComponent, RequestUrgency } from './domain/events.js';
import type { RequestStatus } from './domain/requestStateMachine.js';
import type { Types } from 'mongoose';

export interface CreateBloodRequestDto {
  hospitalId: string | Types.ObjectId;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  unitsNeeded: number;
  urgency: RequestUrgency;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  neededBy: Date;
  idempotencyKey: string;
  status?: RequestStatus;
  unitsConfirmed?: number;
}

export interface BloodRequestFilter {
  hospitalId: string;
  status?: RequestStatus;
  bloodGroup?: BloodGroup;
  urgency?: RequestUrgency;
}

export interface PaginationOptions {
  page: number;
  limit: number;
}

export interface BloodRequestRepositoryPort {
  create(data: CreateBloodRequestDto): Promise<IBloodRequest>;
  findById(id: string): Promise<IBloodRequest | null>;
  findByIdAndHospitalId(id: string, hospitalId: string): Promise<IBloodRequest | null>;
  findByIdempotencyKey(
    hospitalId: string,
    idempotencyKey: string,
  ): Promise<IBloodRequest | null>;
  findWithPagination(
    filter: BloodRequestFilter,
    pagination: PaginationOptions,
  ): Promise<{ items: IBloodRequest[]; total: number }>;
  updateStatus(
    id: string,
    status: RequestStatus,
    unitsConfirmed?: number,
  ): Promise<IBloodRequest | null>;
}

export class MongoBloodRequestRepository implements BloodRequestRepositoryPort {
  async create(data: CreateBloodRequestDto): Promise<IBloodRequest> {
    return BloodRequestModel.create(data);
  }

  async findById(id: string): Promise<IBloodRequest | null> {
    return BloodRequestModel.findById(id).exec();
  }

  async findByIdAndHospitalId(id: string, hospitalId: string): Promise<IBloodRequest | null> {
    return BloodRequestModel.findOne({ _id: id, hospitalId }).exec();
  }

  async findByIdempotencyKey(
    hospitalId: string,
    idempotencyKey: string,
  ): Promise<IBloodRequest | null> {
    return BloodRequestModel.findOne({ hospitalId, idempotencyKey }).exec();
  }

  async findWithPagination(
    filter: BloodRequestFilter,
    pagination: PaginationOptions,
  ): Promise<{ items: IBloodRequest[]; total: number }> {
    const query: Record<string, unknown> = { hospitalId: filter.hospitalId };

    if (filter.status) query.status = filter.status;
    if (filter.bloodGroup) query.bloodGroup = filter.bloodGroup;
    if (filter.urgency) query.urgency = filter.urgency;

    const skip = (pagination.page - 1) * pagination.limit;

    const [items, total] = await Promise.all([
      BloodRequestModel.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(pagination.limit)
        .exec(),
      BloodRequestModel.countDocuments(query).exec(),
    ]);

    return { items, total };
  }

  async updateStatus(
    id: string,
    status: RequestStatus,
    unitsConfirmed?: number,
  ): Promise<IBloodRequest | null> {
    const updateData: Record<string, unknown> = { status };
    if (unitsConfirmed !== undefined) {
      updateData.unitsConfirmed = unitsConfirmed;
    }

    return BloodRequestModel.findByIdAndUpdate(id, updateData, { new: true }).exec();
  }
}
