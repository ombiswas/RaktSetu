import mongoose, { Schema, type Document } from 'mongoose';

export interface IAuditLog extends Document {
  actorId: string;
  action: string;
  targetId: string;
  details?: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: String, required: true, index: true },
    action: { type: String, required: true, index: true },
    targetId: { type: String, required: true, index: true },
    details: { type: Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false }, // Append-only: no updatedAt
    versionKey: false,
  },
);

export const AuditLogModel = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
