import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import {
  helmet,
  createCorsMiddleware,
  createRateLimiter,
  mongoSanitizeMiddleware,
} from './common/middleware/security.middleware.js';
import { createErrorMiddleware } from './common/middleware/error.middleware.js';
import { NotFoundError } from './common/errors/app-error.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAdminRouter } from './modules/users/admin.routes.js';
import { createDonorRouter } from './modules/donors/donor.routes.js';
import { createHospitalRouter } from './modules/hospitals/hospital.routes.js';
import { createBloodRequestRouter } from './modules/blood-requests/blood-request.routes.js';
import { createNotificationRouter } from './modules/notifications/notification.routes.js';
import { createInventoryRouter } from './modules/inventory/inventory.routes.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { createForecastingRoutes } from './modules/forecasting/forecasting.routes.js';
import { createExperimentRoutes } from './modules/experiments/experiment.routes.js';
import { openApiDocument } from './docs/openapi.js';
import type { AppDependencies } from './container.js';

export interface CreateAppOptions {
  routes?: (app: Express) => void;
}

export function createApp(deps: AppDependencies, options?: CreateAppOptions): Express {
  const app = express();

  // 1. Request ID tagging
  app.use(requestIdMiddleware);

  // 2. Cookie parser for httpOnly refresh tokens
  app.use(cookieParser());

  // 3. Security headers
  app.use(helmet());

  // 4. CORS
  app.use(createCorsMiddleware(deps.env.CORS_ORIGIN));

  // 5. Global Rate Limiting
  app.use(createRateLimiter(deps.env.RATE_LIMIT_WINDOW_MS, deps.env.RATE_LIMIT_MAX));

  // 6. Body Parsing with size limits
  app.use(express.json({ limit: deps.env.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: deps.env.BODY_LIMIT }));

  // 7. Mongo Query Sanitization
  app.use(mongoSanitizeMiddleware);

  // 8. Health & Readiness endpoints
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

  // 8b. Interactive API Documentation (served in non-production)
  if (deps.env.NODE_ENV !== 'production') {
    app.get('/docs/openapi.json', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/json');
      res.status(200).json(openApiDocument);
    });

    app.get('/docs', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'text/html');
      res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>RaktSetu API Documentation</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui.css" />
  <style>body { margin: 0; background: #fafafa; font-family: sans-serif; }</style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5.18.2/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: '/docs/openapi.json',
      dom_id: '#swagger-ui',
      deepLinking: true,
      presets: [SwaggerUIBundle.presets.apis],
      layout: "BaseLayout"
    });
  </script>
</body>
</html>`);
    });
  }

  // 9. API Modules
  app.use('/api/auth', createAuthRouter(deps.authController, deps.authenticateMiddleware));
  app.use('/api/admin', createAdminRouter(deps.userController, deps.authenticateMiddleware));
  app.use('/api/donors', createDonorRouter(deps.donorController, deps.authenticateMiddleware));
  app.use(
    '/api/hospitals',
    createHospitalRouter(deps.hospitalController, deps.authenticateMiddleware),
  );
  app.use(
    '/api/blood-requests',
    createBloodRequestRouter(deps.bloodRequestController, deps.authenticateMiddleware),
  );
  app.use(
    '/requests',
    createBloodRequestRouter(deps.bloodRequestController, deps.authenticateMiddleware),
  );
  app.use(
    '/api',
    createNotificationRouter(deps.notificationController, deps.authenticateMiddleware),
  );
  app.use(
    '/api/inventory',
    createInventoryRouter(deps.inventoryController, deps.authenticateMiddleware),
  );
  app.use(
    '/api/analytics',
    createAnalyticsRouter(deps.analyticsController, deps.authenticateMiddleware),
  );
  app.use(
    '/api/forecasts',
    createForecastingRoutes(deps.forecastingController, deps.authenticateMiddleware),
  );
  app.use(
    '/api/admin/experiments',
    createExperimentRoutes(deps.experimentController, deps.authenticateMiddleware),
  );

  // 10. Additional custom or test routes
  if (options?.routes) {
    options.routes(app);
  }

  // 11. 404 Handler for undefined routes
  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
  });

  // 12. Central error handling
  app.use(createErrorMiddleware(deps.logger));

  return app;
}
