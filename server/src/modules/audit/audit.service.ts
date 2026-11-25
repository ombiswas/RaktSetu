import type { AuditRepositoryPort, CreateAuditLogDto } from './audit.repository.js';
import type { IAuditLog } from './audit.model.js';

export class AuditService {
  constructor(private readonly auditRepository: AuditRepositoryPort) {}

  async logAction(dto: CreateAuditLogDto): Promise<IAuditLog> {
    return this.auditRepository.create(dto);
  }

  async getLogsByTarget(targetId: string): Promise<IAuditLog[]> {
    return this.auditRepository.findByTarget(targetId);
  }

  async getRecentLogs(limit = 100): Promise<IAuditLog[]> {
    return this.auditRepository.findAll(limit);
  }
}
