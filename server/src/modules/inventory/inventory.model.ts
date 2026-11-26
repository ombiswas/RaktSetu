import { Schema, model, type Document, type Types } from 'mongoose';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { BloodComponent, InventoryMovementType } from './domain/ledgerMath.js';

export interface IInventoryLedger extends Document {
  _id: Types.ObjectId;
  facilityId: Types.ObjectId; // Hospital or Blood Bank
  bloodGroup: BloodGroup;
  component: BloodComponent;
  movementType: InventoryMovementType;
  units: number;
  balanceAfter: number;
  batchNumber?: string;
  expiryDate?: Date;
  referenceId?: string; // Request ID or Donation ID
  notes?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface IInventoryStock extends Document {
  _id: Types.ObjectId;
  facilityId: Types.ObjectId;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  units: number;
  lowStockThreshold: number;
  updatedAt: Date;
  createdAt: Date;
}

const inventoryLedgerSchema = new Schema<IInventoryLedger>(
  {
    facilityId: {
      type: Schema.Types.ObjectId,
      ref: 'Hospital',
      required: true,
      index: true,
    },
    bloodGroup: {
      type: String,
      enum: ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'],
      required: true,
      index: true,
    },
    component: {
      type: String,
      enum: ['whole_blood', 'prbc', 'platelets', 'ffp'],
      required: true,
      index: true,
    },
    movementType: {
      type: String,
      enum: ['in', 'out', 'expired', 'adjustment'],
      required: true,
      index: true,
    },
    units: {
      type: Number,
      required: true,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
    },
    batchNumber: {
      type: String,
      trim: true,
    },
    expiryDate: {
      type: Date,
      index: true,
    },
    referenceId: {
      type: String,
      trim: true,
      index: true,
    },
    notes: {
      type: String,
      trim: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    collection: 'inventoryLedgers',
    timestamps: true,
  },
);

inventoryLedgerSchema.index({ facilityId: 1, bloodGroup: 1, component: 1, createdAt: -1 });
inventoryLedgerSchema.index({ facilityId: 1, createdAt: -1 });

const inventoryStockSchema = new Schema<IInventoryStock>(
  {
    facilityId: {
      type: Schema.Types.ObjectId,
      ref: 'Hospital',
      required: true,
      index: true,
    },
    bloodGroup: {
      type: String,
      enum: ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'],
      required: true,
    },
    component: {
      type: String,
      enum: ['whole_blood', 'prbc', 'platelets', 'ffp'],
      required: true,
    },
    units: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    lowStockThreshold: {
      type: Number,
      required: true,
      min: 0,
      default: 5,
    },
  },
  {
    collection: 'inventoryStocks',
    timestamps: true,
  },
);

inventoryStockSchema.index({ facilityId: 1, bloodGroup: 1, component: 1 }, { unique: true });

export const InventoryLedgerModel = model<IInventoryLedger>('InventoryLedger', inventoryLedgerSchema);
export const InventoryStockModel = model<IInventoryStock>('InventoryStock', inventoryStockSchema);
