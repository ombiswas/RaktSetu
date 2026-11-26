import { Schema, model, type Document, type Types } from 'mongoose';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { BloodComponent, RequestUrgency } from './domain/events.js';
import type { RequestStatus } from './domain/requestStateMachine.js';

export interface IRevealedContact {
  donorId: Types.ObjectId;
  fullName: string;
  phone: string;
  bloodGroup: string;
  acceptedAt: Date;
}

export interface IRequestWorkflow {
  batchNo: number;
  nextActionAt?: Date | null;
  lockedUntil?: Date | null;
  lockedBy?: string | null;
  waitWindowSeconds: number;
  currentRadiusKm: number;
  notifiedDonorIds: Types.ObjectId[];
}

export interface IBloodRequest extends Document {
  _id: Types.ObjectId;
  hospitalId: Types.ObjectId;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  unitsNeeded: number;
  urgency: RequestUrgency;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  neededBy: Date;
  status: RequestStatus;
  unitsConfirmed: number;
  idempotencyKey: string;
  workflow?: IRequestWorkflow;
  revealedContacts?: IRevealedContact[];
  createdAt: Date;
  updatedAt: Date;
}

const bloodRequestSchema = new Schema<IBloodRequest>(
  {
    hospitalId: {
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
      enum: ['whole_blood', 'prbc'],
      required: true,
    },
    unitsNeeded: {
      type: Number,
      required: true,
      min: 1,
    },
    urgency: {
      type: String,
      enum: ['critical', 'urgent', 'standard'],
      required: true,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
        required: true,
      },
      coordinates: {
        type: [Number], // [lng, lat]
        required: true,
      },
    },
    neededBy: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: [
        'created',
        'matching',
        'notifying',
        'partially_fulfilled',
        'fulfilled',
        'cancelled',
        'expired',
      ],
      default: 'created',
      required: true,
    },
    unitsConfirmed: {
      type: Number,
      default: 0,
      min: 0,
    },
    idempotencyKey: {
      type: String,
      required: true,
    },
    workflow: {
      batchNo: { type: Number, default: 0 },
      nextActionAt: { type: Date, default: null },
      lockedUntil: { type: Date, default: null },
      lockedBy: { type: String, default: null },
      waitWindowSeconds: { type: Number, default: 600 }, // 10 minutes default
      currentRadiusKm: { type: Number, default: 5 },
      notifiedDonorIds: [{ type: Schema.Types.ObjectId, ref: 'Donor' }],
    },
    revealedContacts: [
      {
        donorId: { type: Schema.Types.ObjectId, ref: 'Donor', required: true },
        fullName: { type: String, required: true },
        phone: { type: String, required: true },
        bloodGroup: { type: String, required: true },
        acceptedAt: { type: Date, default: Date.now },
      },
    ],
  },
  {
    timestamps: true,
  },
);

// Indexes
bloodRequestSchema.index({ hospitalId: 1, idempotencyKey: 1 }, { unique: true });
bloodRequestSchema.index({ hospitalId: 1, createdAt: -1 });
bloodRequestSchema.index({ hospitalId: 1, status: 1, createdAt: -1 });
bloodRequestSchema.index({ status: 1, urgency: 1, neededBy: 1 });
bloodRequestSchema.index({ 'workflow.nextActionAt': 1, status: 1 });
bloodRequestSchema.index({ location: '2dsphere' });

export const BloodRequestModel = model<IBloodRequest>('BloodRequest', bloodRequestSchema);
