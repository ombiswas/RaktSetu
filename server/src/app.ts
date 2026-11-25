import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import {
  helmet,
  createCorsMiddleware,
  createRateLimiter,
  mongoSanitizeMiddleware,
} from './common/middleware/security.middleware.js';
import { createErrorMiddleware } from './common/middleware/error.middleware.js';
import { NotFoundError } from './common/errors/app-error.js';
import type { AppDependencies } from './container.js';

export interface CreateAppOptions {
  routes?: (app: Express) => void;
}

export function createApp(deps: AppDependencies, options?: CreateAppOptions): Express {
  const app = express();

  // 1. Request ID tagging
  app.use(requestIdMiddleware);

  // 2. Security headers
  app.use(helmet());

  // 3. CORS
  app.use(createCorsMiddleware(deps.env.CORS_ORIGIN));

  // 4. Rate Limiting
  app.use(createRateLimiter(deps.env.RATE_LIMIT_WINDOW_MS, deps.env.RATE_LIMIT_MAX));

  // 5. Body Parsing with size limits
  app.use(express.json({ limit: deps.env.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: deps.env.BODY_LIMIT }));

  // 6. Mongo Query Sanitization
  app.use(mongoSanitizeMiddleware);

  // 7. Health & Readiness endpoints
  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/ready', (_req: Request, res: Response) => {
    const isMongoConnected = deps.mongoConnection?.readyState === 1;

    if (!isMongoConnected) {
      res.status(503).json({
        status: 'not_ready',
        mongo: 'disconnected',
      });
      return;
    }

    res.status(200).json({
      status: 'ready',
      mongo: 'connected',
    });
  });

  // Custom or application routes
  if (options?.routes) {
    options.routes(app);
  }

  // 8. 404 Handler for undefined routes
  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
  });

  // 9. Central error handling
  app.use(createErrorMiddleware(deps.logger));

  return app;
}
