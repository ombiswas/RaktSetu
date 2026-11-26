import { Schema, model, type Document, type Types } from 'mongoose';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';

export interface IForecastHorizonPoint {
  date: string;
  predictedDemand: number;
  lowerBound?: number | null;
  upperBound?: number | null;
}

export interface IForecastMetrics {
  mae: number;
  rmse: number;
  mape?: number | null;
}

export interface IGroupForecast {
  bloodGroup: BloodGroup;
  modelName: string;
  metrics: IForecastMetrics;
  forecast: IForecastHorizonPoint[];
}

export interface IForecastRecord extends Document {
  _id: Types.ObjectId;
  modelVersion: string;
  fallbackUsed: boolean;
  fallbackReason?: string | null;
  horizonDays: number;
  results: IGroupForecast[];
  generatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const forecastHorizonPointSchema = new Schema<IForecastHorizonPoint>(
  {
    date: { type: String, required: true },
    predictedDemand: { type: Number, required: true },
    lowerBound: { type: Number, default: null },
    upperBound: { type: Number, default: null },
  },
  { _id: false },
);

const forecastMetricsSchema = new Schema<IForecastMetrics>(
  {
    mae: { type: Number, required: true },
    rmse: { type: Number, required: true },
    mape: { type: Number, default: null },
  },
  { _id: false },
);

const groupForecastSchema = new Schema<IGroupForecast>(
  {
    bloodGroup: {
      type: String,
      enum: ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'],
      required: true,
    },
    modelName: { type: String, required: true },
    metrics: { type: forecastMetricsSchema, required: true },
    forecast: { type: [forecastHorizonPointSchema], required: true },
  },
  { _id: false },
);

const forecastRecordSchema = new Schema<IForecastRecord>(
  {
    modelVersion: { type: String, required: true },
    fallbackUsed: { type: Boolean, required: true, default: false },
    fallbackReason: { type: String, default: null },
    horizonDays: { type: Number, required: true, default: 7 },
    results: { type: [groupForecastSchema], required: true },
    generatedAt: { type: Date, required: true, default: Date.now },
  },
  {
    timestamps: true,
  },
);

forecastRecordSchema.index({ createdAt: -1 });

export const ForecastRecordModel = model<IForecastRecord>('ForecastRecord', forecastRecordSchema);
