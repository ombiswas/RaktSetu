import {
  MatchRunModel,
  type IMatchRun,
  type IMatchRunCandidate,
  type IMlPredictionRecord,
  type IRadiusStepRecord,
} from './match-run.model.js';
import type { Types } from 'mongoose';

export interface CreateMatchRunDto {
  requestId: string | Types.ObjectId;
  hospitalId: string | Types.ObjectId;
  strategy: string;
  algorithmVersion: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  modelVersion?: string;
  mlPredictions?: IMlPredictionRecord[];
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
}

export interface MatchRunRepositoryPort {
  create(data: CreateMatchRunDto): Promise<IMatchRun>;
  findByRequestId(requestId: string): Promise<IMatchRun[]>;
  findLatestByRequestId(requestId: string): Promise<IMatchRun | null>;
}

export class MongoMatchRunRepository implements MatchRunRepositoryPort {
  async create(data: CreateMatchRunDto): Promise<IMatchRun> {
    return MatchRunModel.create(data);
  }

  async findByRequestId(requestId: string): Promise<IMatchRun[]> {
    return MatchRunModel.find({ requestId }).sort({ createdAt: -1 }).exec();
  }

  async findLatestByRequestId(requestId: string): Promise<IMatchRun | null> {
    return MatchRunModel.findOne({ requestId }).sort({ createdAt: -1 }).exec();
  }
}
