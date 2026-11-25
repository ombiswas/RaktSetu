import mongoose from 'mongoose';
import { validateEnv, type EnvConfig } from './config/env.js';
import { createLogger, type Logger } from './common/logger/logger.js';

export interface AppDependencies {
  env: EnvConfig;
  logger: Logger;
  mongoConnection?: mongoose.Connection;
}

export function createContainer(overrides: Partial<AppDependencies> = {}): AppDependencies {
  const env = overrides.env ?? validateEnv();
  const logger = overrides.logger ?? createLogger(env.LOG_LEVEL);
  const mongoConnection =
    overrides.mongoConnection ??
    (mongoose.connection.readyState !== 0 ? mongoose.connection : undefined);

  return {
    env,
    logger,
    mongoConnection,
  };
}
