import mongoose from 'mongoose';
import { UserModel } from '../modules/users/user.model.js';
import { HospitalModel } from '../modules/hospitals/hospital.model.js';
import { DonorModel } from '../modules/donors/donor.model.js';
import { BloodRequestModel } from '../modules/blood-requests/blood-request.model.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { PushSubscriptionModel } from '../modules/notifications/push-subscription.model.js';
import { RefreshTokenModel } from '../modules/auth/refresh-token.model.js';
import { PasswordResetTokenModel } from '../modules/auth/password-reset-token.model.js';
import { AuditLogModel } from '../modules/audit/audit.model.js';
import { InventoryLedgerModel, InventoryStockModel } from '../modules/inventory/inventory.model.js';
import { MatchRunModel } from '../modules/matching/match-run.model.js';
import { ExperimentRecordModel } from '../modules/experiments/experiment.model.js';
import { ForecastRecordModel } from '../modules/forecasting/forecasting.model.js';
import { validateEnv } from '../config/env.js';

export interface IndexLogger {
  info: (msg: string | Record<string, unknown>, msg2?: string) => void;
  error: (err: unknown, msg?: string) => void;
}

/**
 * Ensures all schema-defined indexes are created across all MongoDB collections.
 * Safe to repeat on every application boot (idempotent).
 */
export async function ensureDatabaseIndexes(logger?: IndexLogger): Promise<void> {
  const models = [
    { name: 'User', model: UserModel },
    { name: 'Hospital', model: HospitalModel },
    { name: 'Donor', model: DonorModel },
    { name: 'BloodRequest', model: BloodRequestModel },
    { name: 'Notification', model: NotificationModel },
    { name: 'PushSubscription', model: PushSubscriptionModel },
    { name: 'RefreshToken', model: RefreshTokenModel },
    { name: 'PasswordResetToken', model: PasswordResetTokenModel },
    { name: 'AuditLog', model: AuditLogModel },
    { name: 'InventoryLedger', model: InventoryLedgerModel },
    { name: 'InventoryStock', model: InventoryStockModel },
    { name: 'MatchRun', model: MatchRunModel },
    { name: 'ExperimentRecord', model: ExperimentRecordModel },
    { name: 'ForecastRecord', model: ForecastRecordModel },
  ];

  for (const { name, model } of models) {
    try {
      await model.createIndexes();
      logger?.info({ collection: model.collection.name }, `Verified indexes for ${name}`);
    } catch (error) {
      logger?.error(error, `Failed to ensure indexes for collection ${name}`);
      throw error;
    }
  }
}

// Allow running standalone via CLI: tsx src/db/ensure-indexes.ts
if (process.argv[1]?.endsWith('ensure-indexes.ts') || process.argv[1]?.endsWith('ensure-indexes.js')) {
  const env = validateEnv();
  console.log('[ensure-indexes] Connecting to MongoDB...');
  await mongoose.connect(env.MONGO_URI);
  console.log('[ensure-indexes] Connected. Synchronizing indexes...');
  await ensureDatabaseIndexes({
    info: (msg, detail) => console.log('[ensure-indexes]', msg, detail ?? ''),
    error: (err, msg) => console.error('[ensure-indexes] ERROR:', msg, err),
  });
  console.log('[ensure-indexes] All database indexes created successfully.');
  await mongoose.disconnect();
  process.exit(0);
}
