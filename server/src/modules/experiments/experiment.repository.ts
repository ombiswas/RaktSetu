import { ExperimentRecordModel, type IExperimentRecord } from './experiment.model.js';
import type { SimulationResultPayload } from './domain/simulationEngine.js';

export interface ExperimentRepositoryPort {
  saveExperimentRun(record: {
    name: string;
    seed: number;
    algorithmVersion: string;
    modelVersion: string;
    config: Record<string, unknown>;
    results: SimulationResultPayload;
  }): Promise<IExperimentRecord>;
  findLatestRun(name?: string): Promise<IExperimentRecord | null>;
  findRunBySeed(seed: number): Promise<IExperimentRecord | null>;
  listRuns(limit?: number): Promise<IExperimentRecord[]>;
}

export class MongoExperimentRepository implements ExperimentRepositoryPort {
  async saveExperimentRun(record: {
    name: string;
    seed: number;
    algorithmVersion: string;
    modelVersion: string;
    config: Record<string, unknown>;
    results: SimulationResultPayload;
  }): Promise<IExperimentRecord> {
    return ExperimentRecordModel.create(record);
  }

  async findLatestRun(name?: string): Promise<IExperimentRecord | null> {
    const query = name ? { name } : {};
    return ExperimentRecordModel.findOne(query).sort({ createdAt: -1 }).lean<IExperimentRecord>();
  }

  async findRunBySeed(seed: number): Promise<IExperimentRecord | null> {
    return ExperimentRecordModel.findOne({ seed }).sort({ createdAt: -1 }).lean<IExperimentRecord>();
  }

  async listRuns(limit: number = 20): Promise<IExperimentRecord[]> {
    return ExperimentRecordModel.find().sort({ createdAt: -1 }).limit(limit).lean<IExperimentRecord[]>();
  }
}
