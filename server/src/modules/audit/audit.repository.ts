import { AuditLogModel, type IAuditLog } from './audit.model.js';

export interface CreateAuditLogDto {
  actorId: string;
  action: string;
  targetId: string;
  details?: Record<string, unknown>;
}

export interface AuditRepositoryPort {
  create(data: CreateAuditLogDto): Promise<IAuditLog>;
  findByTarget(targetId: string): Promise<IAuditLog[]>;
  findAll(limit?: number): Promise<IAuditLog[]>;
}

export class MongoAuditRepository implements AuditRepositoryPort {
  async create(data: CreateAuditLogDto): Promise<IAuditLog> {
    return AuditLogModel.create(data);
  }

  async findByTarget(targetId: string): Promise<IAuditLog[]> {
    return AuditLogModel.find({ targetId }).sort({ createdAt: -1 }).exec();
  }

  async findAll(limit = 100): Promise<IAuditLog[]> {
    return AuditLogModel.find().sort({ createdAt: -1 }).limit(limit).exec();
  }
}
