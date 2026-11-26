import { Schema, model, type Document, type Types } from 'mongoose';

export interface IMatchRunCandidate {
  donorId: Types.ObjectId;
  score: number;
  distanceMetres: number;
  estimatedTravelMinutes?: number;
  bloodGroup: string;
  coarseLocation: {
    type: 'Point';
    coordinates: [number, number];
  };
}

export interface IRadiusStepRecord {
  step: number;
  radiusMetres: number;
  candidatesFound: number;
}

export interface IMatchRun extends Document {
  _id: Types.ObjectId;
  requestId: Types.ObjectId;
  hospitalId: Types.ObjectId;
  strategy: string;
  algorithmVersion: string;
  config: {
    minCandidates: number;
    radiusStepsMetres: number[];
    policySnapshot: Record<string, unknown>;
  };
  radiusSteps: IRadiusStepRecord[];
  candidates: IMatchRunCandidate[];
  timings: {
    startedAt: Date;
    completedAt: Date;
    durationMs: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

const matchRunCandidateSchema = new Schema<IMatchRunCandidate>(
  {
    donorId: { type: Schema.Types.ObjectId, ref: 'Donor', required: true },
    score: { type: Number, required: true },
    distanceMetres: { type: Number, required: true },
    estimatedTravelMinutes: { type: Number },
    bloodGroup: { type: String, required: true },
    coarseLocation: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
        required: true,
      },
      coordinates: {
        type: [Number],
        required: true,
      },
    },
  },
  { _id: false },
);

const radiusStepRecordSchema = new Schema<IRadiusStepRecord>(
  {
    step: { type: Number, required: true },
    radiusMetres: { type: Number, required: true },
    candidatesFound: { type: Number, required: true },
  },
  { _id: false },
);

const matchRunSchema = new Schema<IMatchRun>(
  {
    requestId: {
      type: Schema.Types.ObjectId,
      ref: 'BloodRequest',
      required: true,
      index: true,
    },
    hospitalId: {
      type: Schema.Types.ObjectId,
      ref: 'Hospital',
      required: true,
      index: true,
    },
    strategy: { type: String, required: true },
    algorithmVersion: { type: String, required: true },
    config: {
      minCandidates: { type: Number, required: true },
      radiusStepsMetres: { type: [Number], required: true },
      policySnapshot: { type: Schema.Types.Mixed, required: true },
    },
    radiusSteps: { type: [radiusStepRecordSchema], default: [] },
    candidates: { type: [matchRunCandidateSchema], default: [] },
    timings: {
      startedAt: { type: Date, required: true },
      completedAt: { type: Date, required: true },
      durationMs: { type: Number, required: true },
    },
  },
  {
    collection: 'matchRuns',
    timestamps: true,
  },
);

matchRunSchema.index({ requestId: 1, createdAt: -1 });

export const MatchRunModel = model<IMatchRun>('MatchRun', matchRunSchema);
