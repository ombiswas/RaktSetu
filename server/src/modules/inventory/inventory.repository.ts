import mongoose, { type Types } from 'mongoose';
import {
  InventoryLedgerModel,
  InventoryStockModel,
  type IInventoryLedger,
  type IInventoryStock,
} from './inventory.model.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { BloodComponent, InventoryMovementType } from './domain/ledgerMath.js';

export interface CreateLedgerDto {
  facilityId: string | Types.ObjectId;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  movementType: InventoryMovementType;
  units: number;
  balanceAfter: number;
  batchNumber?: string;
  expiryDate?: Date;
  referenceId?: string;
  notes?: string;
  createdBy: string | Types.ObjectId;
}

export interface LedgerFilterOptions {
  from?: Date;
  to?: Date;
  movementType?: InventoryMovementType;
  bloodGroup?: BloodGroup;
  component?: BloodComponent;
  page?: number;
  limit?: number;
}

export interface PaginatedLedgerResult {
  entries: IInventoryLedger[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface InventoryRepositoryPort {
  createLedgerEntry(dto: CreateLedgerDto): Promise<IInventoryLedger>;
  findLedgerEntries(
    facilityId: string | Types.ObjectId,
    options: LedgerFilterOptions,
  ): Promise<PaginatedLedgerResult>;
  getStockList(facilityId: string | Types.ObjectId): Promise<IInventoryStock[]>;
  getStockItem(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
  ): Promise<IInventoryStock | null>;
  upsertStock(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
    units: number,
    threshold?: number,
  ): Promise<IInventoryStock>;
  updateThreshold(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
    threshold: number,
  ): Promise<IInventoryStock | null>;
  computeDerivedStockFromLedger(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
  ): Promise<number>;
}

export class MongoInventoryRepository implements InventoryRepositoryPort {
  async createLedgerEntry(dto: CreateLedgerDto): Promise<IInventoryLedger> {
    return InventoryLedgerModel.create({
      ...dto,
      facilityId: new mongoose.Types.ObjectId(dto.facilityId),
      createdBy: new mongoose.Types.ObjectId(dto.createdBy),
    });
  }

  async findLedgerEntries(
    facilityId: string | Types.ObjectId,
    options: LedgerFilterOptions,
  ): Promise<PaginatedLedgerResult> {
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.max(1, Math.min(100, options.limit ?? 20));
    const skip = (page - 1) * limit;

    const query: Record<string, unknown> = {
      facilityId: new mongoose.Types.ObjectId(facilityId),
    };

    if (options.movementType) {
      query.movementType = options.movementType;
    }
    if (options.bloodGroup) {
      query.bloodGroup = options.bloodGroup;
    }
    if (options.component) {
      query.component = options.component;
    }

    if (options.from || options.to) {
      const dateFilter: Record<string, Date> = {};
      if (options.from) dateFilter.$gte = options.from;
      if (options.to) dateFilter.$lte = options.to;
      query.createdAt = dateFilter;
    }

    const [entries, total] = await Promise.all([
      InventoryLedgerModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).exec(),
      InventoryLedgerModel.countDocuments(query).exec(),
    ]);

    return {
      entries,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getStockList(facilityId: string | Types.ObjectId): Promise<IInventoryStock[]> {
    return InventoryStockModel.find({
      facilityId: new mongoose.Types.ObjectId(facilityId),
    }).exec();
  }

  async getStockItem(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
  ): Promise<IInventoryStock | null> {
    return InventoryStockModel.findOne({
      facilityId: new mongoose.Types.ObjectId(facilityId),
      bloodGroup,
      component,
    }).exec();
  }

  async upsertStock(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
    units: number,
    threshold?: number,
  ): Promise<IInventoryStock> {
    const updateDoc: Record<string, unknown> = {
      $set: { units, updatedAt: new Date() },
    };
    if (threshold !== undefined) {
      updateDoc.$setOnInsert = { lowStockThreshold: threshold };
    }

    return InventoryStockModel.findOneAndUpdate(
      {
        facilityId: new mongoose.Types.ObjectId(facilityId),
        bloodGroup,
        component,
      },
      updateDoc,
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      },
    ).exec();
  }

  async updateThreshold(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
    threshold: number,
  ): Promise<IInventoryStock | null> {
    return InventoryStockModel.findOneAndUpdate(
      {
        facilityId: new mongoose.Types.ObjectId(facilityId),
        bloodGroup,
        component,
      },
      {
        $set: { lowStockThreshold: threshold, updatedAt: new Date() },
      },
      {
        upsert: true,
        new: true,
      },
    ).exec();
  }

  async computeDerivedStockFromLedger(
    facilityId: string | Types.ObjectId,
    bloodGroup: BloodGroup,
    component: BloodComponent,
  ): Promise<number> {
    const result = await InventoryLedgerModel.aggregate([
      {
        $match: {
          facilityId: new mongoose.Types.ObjectId(facilityId),
          bloodGroup,
          component,
        },
      },
      {
        $project: {
          delta: {
            $switch: {
              branches: [
                { case: { $eq: ['$movementType', 'in'] }, then: { $abs: '$units' } },
                { case: { $eq: ['$movementType', 'out'] }, then: { $multiply: [-1, { $abs: '$units' }] } },
                { case: { $eq: ['$movementType', 'expired'] }, then: { $multiply: [-1, { $abs: '$units' }] } },
                { case: { $eq: ['$movementType', 'adjustment'] }, then: '$units' },
              ],
              default: 0,
            },
          },
        },
      },
      {
        $group: {
          _id: null,
          totalStock: { $sum: '$delta' },
        },
      },
    ]);

    if (!result || result.length === 0) {
      return 0;
    }

    return result[0].totalStock as number;
  }
}
