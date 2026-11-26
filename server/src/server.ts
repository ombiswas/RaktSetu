import mongoose from 'mongoose';
import * as Sentry from '@sentry/node';
import { validateEnv } from './config/env.js';
import { createLogger } from './common/logger/logger.js';
import { createContainer } from './container.js';
import { createApp } from './app.js';
import { ensureDatabaseIndexes } from './db/ensure-indexes.js';

const env = validateEnv();
const logger = createLogger(env.LOG_LEVEL);

if (env.SENTRY_DSN) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === 'production' ? 0.2 : 1.0,
  });
  logger.info('Sentry error and performance monitoring initialized');
}

async function startServer(): Promise<void> {
  try {
    logger.info('Connecting to MongoDB...');
    await mongoose.connect(env.MONGO_URI);
    logger.info('Connected to MongoDB.');

    // Ensure database indexes on boot (safe to repeat)
    logger.info('Ensuring database indexes...');
    await ensureDatabaseIndexes(logger);
    logger.info('Database indexes synchronized.');

    const container = createContainer({
      env,
      logger,
      mongoConnection: mongoose.connection,
    });

    const app = createApp(container);

    // Start background notification workflow scheduler
    container.notificationWorkflowScheduler.start();

    const server = app.listen(env.PORT, () => {
      logger.info({ port: env.PORT, env: env.NODE_ENV }, 'RaktSetu Server running');
    });

    // Graceful Shutdown
    const shutdown = async (signal: string): Promise<void> => {
      logger.info({ signal }, 'Received shutdown signal, terminating server gracefully...');

      container.notificationWorkflowScheduler.stop();

      server.close(async () => {
        logger.info('HTTP server closed.');
        try {
          await mongoose.disconnect();
          logger.info('MongoDB disconnected.');
          process.exit(0);
        } catch (err) {
          logger.error({ err }, 'Error during MongoDB disconnection');
          process.exit(1);
        }
      });

      // Force shutdown if cleanup takes too long
      setTimeout(() => {
        logger.error('Forced shutdown due to timeout');
        process.exit(1);
      }, 10000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    logger.fatal({ err: error }, 'Failed to start server');
    process.exit(1);
  }
}

void startServer();
