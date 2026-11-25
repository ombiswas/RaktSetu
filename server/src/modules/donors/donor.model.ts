import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';

export interface IDonationRecord {
  donationDate: Date;
  units: number;
  facilityName?: string;
  notes?: string;
}

export interface IDonor extends Document {
  userId: Types.ObjectId | string;
  fullName: string;
  phone: string;
  bloodGroup: BloodGroup;
  dateOfBirth: Date;
  sex: 'male' | 'female' | 'other';
  weightKg: number;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  isAvailable: boolean;
  quietHours?: {
    start: string;
    end: string;
  };
  donationHistory: IDonationRecord[];
  lastDonationDate?: Date;
  nextEligibleAt?: Date;
  temporaryDeferralUntil?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const donationRecordSchema = new Schema<IDonationRecord>(
  {
    donationDate: { type: Date, required: true },
    units: { type: Number, required: true, min: 1, default: 1 },
    facilityName: { type: String, trim: true },
    notes: { type: String, trim: true },
  },
  { _id: false },
);

const donorSchema = new Schema<IDonor>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    bloodGroup: {
      type: String,
      enum: ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'],
      required: true,
      index: true,
    },
    dateOfBirth: { type: Date, required: true },
    sex: { type: String, enum: ['male', 'female', 'other'], required: true },
    weightKg: { type: Number, required: true, min: 30 },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
      },
    },
    isAvailable: { type: Boolean, required: true, default: true, index: true },
    quietHours: {
      start: { type: String },
      end: { type: String },
    },
    donationHistory: [donationRecordSchema],
    lastDonationDate: { type: Date },
    nextEligibleAt: { type: Date, index: true },
    temporaryDeferralUntil: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// 1. Geospatial 2dsphere index for proximity queries
donorSchema.index({ location: '2dsphere' });

// 2. Compound index for rapid emergency donor candidate queries
donorSchema.index({ bloodGroup: 1, isAvailable: 1, nextEligibleAt: 1 });

export const DonorModel = mongoose.model<IDonor>('Donor', donorSchema);
