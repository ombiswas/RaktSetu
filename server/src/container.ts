import mongoose from 'mongoose';
import { validateEnv, type EnvConfig } from './config/env.js';
import { createLogger, type Logger } from './common/logger/logger.js';
import type { EmailSenderPort } from './common/ports/email-sender.port.js';
import { ConsoleEmailSenderAdapter } from './common/adapters/email/console-email.adapter.js';
import { BrevoEmailSenderAdapter } from './common/adapters/email/brevo-email.adapter.js';
import { MongoUserRepository, type UserRepositoryPort } from './modules/users/user.repository.js';
import {
  MongoAuditRepository,
  type AuditRepositoryPort,
} from './modules/audit/audit.repository.js';
import { AuditService } from './modules/audit/audit.service.js';
import { UserService } from './modules/users/user.service.js';
import { UserController } from './modules/users/user.controller.js';
import {
  MongoRefreshTokenRepository,
  type RefreshTokenRepositoryPort,
} from './modules/auth/refresh-token.repository.js';
import {
  MongoPasswordResetTokenRepository,
  type PasswordResetTokenRepositoryPort,
} from './modules/auth/password-reset-token.repository.js';
import { TokenService } from './modules/auth/token.service.js';
import { AuthService } from './modules/auth/auth.service.js';
import { AuthController } from './modules/auth/auth.controller.js';
import {
  MongoDonorRepository,
  type DonorRepositoryPort,
} from './modules/donors/donor.repository.js';
import { DonorService } from './modules/donors/donor.service.js';
import { DonorController } from './modules/donors/donor.controller.js';
import {
  MongoHospitalRepository,
  type HospitalRepositoryPort,
} from './modules/hospitals/hospital.repository.js';
import { HospitalService } from './modules/hospitals/hospital.service.js';
import { HospitalController } from './modules/hospitals/hospital.controller.js';
import {
  ForecastingRepository,
} from './modules/forecasting/forecasting.repository.js';
import {
  ForecastingService,
} from './modules/forecasting/forecasting.service.js';
import {
  ForecastingController,
} from './modules/forecasting/forecasting.controller.js';
import {
  MongoExperimentRepository,
  type ExperimentRepositoryPort,
} from './modules/experiments/experiment.repository.js';
import {
  ExperimentService,
} from './modules/experiments/experiment.service.js';
import {
  ExperimentController,
} from './modules/experiments/experiment.controller.js';
import {
  HttpDemandForecaster,
} from './modules/forecasting/http-demand-forecaster.js';
import type {
  DemandForecasterPort,
} from './modules/forecasting/forecaster.port.js';
import { createAuthenticateMiddleware } from './common/middleware/auth.middleware.js';
import type { RequestHandler } from 'express';
import type { EventBusPort } from './common/ports/event-bus.port.js';
import { InMemoryEventBusAdapter } from './common/adapters/events/in-memory-event-bus.adapter.js';
import {
  MongoBloodRequestRepository,
  type BloodRequestRepositoryPort,
} from './modules/blood-requests/blood-request.repository.js';
import { BloodRequestService } from './modules/blood-requests/blood-request.service.js';
import { BloodRequestController } from './modules/blood-requests/blood-request.controller.js';
import {
  MongoCandidateRepository,
  type CandidateRepositoryPort,
} from './modules/matching/candidate.repository.js';
import {
  MongoMatchRunRepository,
  type MatchRunRepositoryPort,
} from './modules/matching/match-run.repository.js';
import type { RoutingProviderPort } from './modules/matching/ports/routing-provider.port.js';
import { HaversineProvider } from './modules/matching/adapters/routing/haversine.provider.js';
import { OpenRouteServiceProvider } from './modules/matching/adapters/routing/open-routeservice.provider.js';
import type { ResponsePredictorPort } from './modules/matching/ports/response-predictor.port.js';
import { HttpResponsePredictor } from './modules/matching/adapters/ml/http-response-predictor.adapter.js';
import {
  ProximityBaselineStrategy,
  GeoOnlyStrategy,
  MlOnlyStrategy,
  HybridStrategy,
  StrategyRegistry,
  type RankingStrategy,
} from './modules/matching/domain/ranking.js';
import { MATCHING_CONFIG } from './modules/matching/matching.config.js';
import { MatchingEngineService } from './modules/matching/matching-engine.service.js';
import type { RequestCreatedEvent } from './modules/blood-requests/domain/events.js';
import { NotificationRepository } from './modules/notifications/notification.repository.js';
import { PushSubscriptionRepository } from './modules/notifications/push-subscription.repository.js';
import { InAppChannel } from './modules/notifications/adapters/in-app.channel.js';
import { EmailChannel } from './modules/notifications/adapters/email.channel.js';
import { WebPushChannel } from './modules/notifications/adapters/web-push.channel.js';
import { NotificationWorkflowService } from './modules/notifications/notification-workflow.service.js';
import { NotificationWorkflowScheduler } from './modules/notifications/notification-workflow.scheduler.js';
import { NotificationController } from './modules/notifications/notification.controller.js';
import { UserModel } from './modules/users/user.model.js';
import {
  MongoInventoryRepository,
  type InventoryRepositoryPort,
} from './modules/inventory/inventory.repository.js';
import { InventoryService } from './modules/inventory/inventory.service.js';
import { InventoryController } from './modules/inventory/inventory.controller.js';
import {
  MongoAnalyticsRepository,
  type AnalyticsRepositoryPort,
} from './modules/analytics/analytics.repository.js';
import { AnalyticsService } from './modules/analytics/analytics.service.js';
import { AnalyticsController } from './modules/analytics/analytics.controller.js';

export interface AppDependencies {
  env: EnvConfig;
  logger: Logger;
  mongoConnection?: mongoose.Connection;
  emailSender: EmailSenderPort;
  eventBus: EventBusPort;
  userRepository: UserRepositoryPort;
  auditRepository: AuditRepositoryPort;
  auditService: AuditService;
  userService: UserService;
  userController: UserController;
  refreshTokenRepository: RefreshTokenRepositoryPort;
  passwordResetTokenRepository: PasswordResetTokenRepositoryPort;
  tokenService: TokenService;
  authService: AuthService;
  authController: AuthController;
  donorRepository: DonorRepositoryPort;
  donorService: DonorService;
  donorController: DonorController;
  hospitalRepository: HospitalRepositoryPort;
  hospitalService: HospitalService;
  hospitalController: HospitalController;
  bloodRequestRepository: BloodRequestRepositoryPort;
  bloodRequestService: BloodRequestService;
  bloodRequestController: BloodRequestController;
  candidateRepository: CandidateRepositoryPort;
  matchRunRepository: MatchRunRepositoryPort;
  routingProvider: RoutingProviderPort;
  responsePredictor: ResponsePredictorPort;
  strategyRegistry: StrategyRegistry;
  rankingStrategy: RankingStrategy;
  matchingEngineService: MatchingEngineService;
  notificationRepository: NotificationRepository;
  pushSubscriptionRepository: PushSubscriptionRepository;
  notificationWorkflowService: NotificationWorkflowService;
  notificationWorkflowScheduler: NotificationWorkflowScheduler;
  notificationController: NotificationController;
  inventoryRepository: InventoryRepositoryPort;
  inventoryService: InventoryService;
  inventoryController: InventoryController;
  analyticsRepository: AnalyticsRepositoryPort;
  analyticsService: AnalyticsService;
  analyticsController: AnalyticsController;
  forecastingRepository: ForecastingRepository;
  forecastingService: ForecastingService;
  forecastingController: ForecastingController;
  experimentRepository: ExperimentRepositoryPort;
  experimentService: ExperimentService;
  experimentController: ExperimentController;
  demandForecaster: DemandForecasterPort;
  authenticateMiddleware: RequestHandler;
}

export function createContainer(overrides: Partial<AppDependencies> = {}): AppDependencies {
  const env = overrides.env ?? validateEnv();
  const logger = overrides.logger ?? createLogger(env.LOG_LEVEL);
  const mongoConnection =
    overrides.mongoConnection ??
    (mongoose.connection.readyState !== 0 ? mongoose.connection : undefined);

  const emailSender: EmailSenderPort =
    overrides.emailSender ??
    (env.BREVO_API_KEY && env.NODE_ENV === 'production'
      ? new BrevoEmailSenderAdapter(env.BREVO_API_KEY, env.EMAIL_FROM, logger)
      : new ConsoleEmailSenderAdapter(logger));

  const eventBus: EventBusPort = overrides.eventBus ?? new InMemoryEventBusAdapter(logger);

  const userRepository = overrides.userRepository ?? new MongoUserRepository();
  const auditRepository = overrides.auditRepository ?? new MongoAuditRepository();
  const auditService = overrides.auditService ?? new AuditService(auditRepository);
  const userService =
    overrides.userService ?? new UserService(userRepository, auditService, emailSender);
  const userController = overrides.userController ?? new UserController(userService);

  const refreshTokenRepository =
    overrides.refreshTokenRepository ?? new MongoRefreshTokenRepository();
  const passwordResetTokenRepository =
    overrides.passwordResetTokenRepository ?? new MongoPasswordResetTokenRepository();
  const tokenService = overrides.tokenService ?? new TokenService(refreshTokenRepository, env);
  const authService =
    overrides.authService ??
    new AuthService(userRepository, tokenService, passwordResetTokenRepository, emailSender, env);
  const authController =
    overrides.authController ?? new AuthController(authService, userService, env);

  const donorRepository = overrides.donorRepository ?? new MongoDonorRepository();
  const donorService = overrides.donorService ?? new DonorService(donorRepository);
  const donorController = overrides.donorController ?? new DonorController(donorService);

  const hospitalRepository = overrides.hospitalRepository ?? new MongoHospitalRepository();
  const hospitalService = overrides.hospitalService ?? new HospitalService(hospitalRepository);
  const hospitalController =
    overrides.hospitalController ?? new HospitalController(hospitalService);

  const bloodRequestRepository =
    overrides.bloodRequestRepository ?? new MongoBloodRequestRepository();
  const bloodRequestService =
    overrides.bloodRequestService ??
    new BloodRequestService(bloodRequestRepository, hospitalRepository, eventBus, logger);

  const candidateRepository =
    overrides.candidateRepository ?? new MongoCandidateRepository();
  const matchRunRepository =
    overrides.matchRunRepository ?? new MongoMatchRunRepository();
  const haversineProvider = new HaversineProvider();
  const routingProvider =
    overrides.routingProvider ??
    (env.ORS_API_KEY
      ? new OpenRouteServiceProvider({
          apiKey: env.ORS_API_KEY,
          fallbackProvider: haversineProvider,
          logger,
        })
      : haversineProvider);

  const responsePredictor: ResponsePredictorPort =
    overrides.responsePredictor ??
    new HttpResponsePredictor({
      baseUrl: env.ML_SERVICE_URL,
      apiKey: env.ML_SERVICE_API_KEY,
      timeoutMs: MATCHING_CONFIG.predictorTimeoutMs,
      maxRetries: MATCHING_CONFIG.predictorMaxRetries,
      failureThreshold: MATCHING_CONFIG.circuitBreaker.failureThreshold,
      resetTimeoutMs: MATCHING_CONFIG.circuitBreaker.resetTimeoutMs,
      logger,
    });

  const strategyRegistry =
    overrides.strategyRegistry ??
    new StrategyRegistry()
      .register(new ProximityBaselineStrategy())
      .register(new GeoOnlyStrategy(MATCHING_CONFIG))
      .register(new MlOnlyStrategy(responsePredictor, MATCHING_CONFIG))
      .register(new HybridStrategy(responsePredictor, MATCHING_CONFIG));

  if (strategyRegistry.has(env.MATCHING_STRATEGY)) {
    strategyRegistry.setDefault(env.MATCHING_STRATEGY);
  }

  const rankingStrategy =
    overrides.rankingStrategy ?? strategyRegistry.get(env.MATCHING_STRATEGY);

  const matchingEngineService =
    overrides.matchingEngineService ??
    new MatchingEngineService(
      candidateRepository,
      matchRunRepository,
      routingProvider,
      bloodRequestRepository,
      hospitalRepository,
      eventBus,
      rankingStrategy,
      logger,
    );

  // Setup event listeners for matching
  matchingEngineService.setupEventListeners();

  const notificationRepository =
    overrides.notificationRepository ?? new NotificationRepository();
  const pushSubscriptionRepository =
    overrides.pushSubscriptionRepository ?? new PushSubscriptionRepository();

  const inAppChannel = new InAppChannel(logger);
  const emailChannel = new EmailChannel(emailSender, UserModel, logger);
  const webPushChannel = new WebPushChannel(
    pushSubscriptionRepository,
    {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
      subject: env.VAPID_SUBJECT,
    },
    logger,
  );

  const notificationWorkflowService =
    overrides.notificationWorkflowService ??
    new NotificationWorkflowService(
      notificationRepository,
      pushSubscriptionRepository,
      [inAppChannel, emailChannel, webPushChannel],
      matchingEngineService,
      donorRepository,
      hospitalRepository,
      auditService,
      logger,
    );

  const notificationWorkflowScheduler =
    overrides.notificationWorkflowScheduler ??
    new NotificationWorkflowScheduler(notificationWorkflowService, logger);

  // Automatically trigger batch notifications when a new blood request is created
  eventBus.subscribe<RequestCreatedEvent>('RequestCreated', async (event) => {
    try {
      await notificationWorkflowService.sendTopKBatch(event.requestId);
    } catch (err) {
      logger.error({ err, requestId: event.requestId }, 'Failed to trigger batch notification for request');
    }
  });

  const notificationController =
    overrides.notificationController ??
    new NotificationController(notificationWorkflowService);

  const inventoryRepository =
    overrides.inventoryRepository ?? new MongoInventoryRepository();
  const inventoryService =
    overrides.inventoryService ?? new InventoryService(inventoryRepository);
  const inventoryController =
    overrides.inventoryController ??
    new InventoryController(inventoryService, hospitalRepository);

  const analyticsRepository =
    overrides.analyticsRepository ?? new MongoAnalyticsRepository();
  const analyticsService =
    overrides.analyticsService ?? new AnalyticsService(analyticsRepository);
  const analyticsController =
    overrides.analyticsController ?? new AnalyticsController(analyticsService);

  const forecastingRepository = overrides.forecastingRepository ?? new ForecastingRepository();
  const demandForecaster: DemandForecasterPort =
    overrides.demandForecaster ??
    new HttpDemandForecaster({
      baseUrl: env.ML_SERVICE_URL || 'http://localhost:7860',
      internalKey: env.ML_SERVICE_API_KEY || 'raktsetu-dev-internal-key-secure',
    });
  const forecastingService =
    overrides.forecastingService ??
    new ForecastingService(forecastingRepository, demandForecaster);
  const forecastingController =
    overrides.forecastingController ?? new ForecastingController(forecastingService);

  const experimentRepository =
    overrides.experimentRepository ?? new MongoExperimentRepository();
  const experimentService =
    overrides.experimentService ?? new ExperimentService(experimentRepository);
  const experimentController =
    overrides.experimentController ?? new ExperimentController(experimentService);

  const bloodRequestController =
    overrides.bloodRequestController ??
    new BloodRequestController(bloodRequestService, matchingEngineService);

  const authenticateMiddleware =
    overrides.authenticateMiddleware ?? createAuthenticateMiddleware(tokenService);

  return {
    env,
    logger,
    mongoConnection,
    emailSender,
    eventBus,
    userRepository,
    auditRepository,
    auditService,
    userService,
    userController,
    refreshTokenRepository,
    passwordResetTokenRepository,
    tokenService,
    authService,
    authController,
    donorRepository,
    donorService,
    donorController,
    hospitalRepository,
    hospitalService,
    hospitalController,
    bloodRequestRepository,
    bloodRequestService,
    bloodRequestController,
    candidateRepository,
    matchRunRepository,
    routingProvider,
    responsePredictor,
    strategyRegistry,
    rankingStrategy,
    matchingEngineService,
    notificationRepository,
    pushSubscriptionRepository,
    notificationWorkflowService,
    notificationWorkflowScheduler,
    notificationController,
    inventoryRepository,
    inventoryService,
    inventoryController,
    analyticsRepository,
    analyticsService,
    analyticsController,
    forecastingRepository,
    forecastingService,
    forecastingController,
    experimentRepository,
    experimentService,
    experimentController,
    demandForecaster,
    authenticateMiddleware,
  };
}
