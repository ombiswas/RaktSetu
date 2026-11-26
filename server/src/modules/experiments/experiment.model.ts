import { Schema, model, type Document, type Types } from 'mongoose';
import type { SimulationResultPayload } from './domain/simulationEngine.js';

export interface IExperimentRecord extends Document {
  _id: Types.ObjectId;
  name: string;
  seed: number;
  algorithmVersion: string;
  modelVersion: string;
  config: Record<string, unknown>;
  results: SimulationResultPayload;
  createdAt: Date;
  updatedAt: Date;
}

const experimentRecordSchema = new Schema<IExperimentRecord>(
  {
    name: { type: String, required: true },
    seed: { type: Number, required: true, index: true },
    algorithmVersion: { type: String, required: true },
    modelVersion: { type: String, required: true },
    config: { type: Schema.Types.Mixed, required: true },
    results: { type: Schema.Types.Mixed, required: true },
  },
  {
    timestamps: true,
  },
);

experimentRecordSchema.index({ createdAt: -1 });

export const ExperimentRecordModel = model<IExperimentRecord>(
  'ExperimentRecord',
  experimentRecordSchema,
);
