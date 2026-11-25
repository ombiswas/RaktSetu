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
import { createAuthenticateMiddleware } from './common/middleware/auth.middleware.js';
import type { RequestHandler } from 'express';

export interface AppDependencies {
  env: EnvConfig;
  logger: Logger;
  mongoConnection?: mongoose.Connection;
  emailSender: EmailSenderPort;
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

  const authenticateMiddleware =
    overrides.authenticateMiddleware ?? createAuthenticateMiddleware(tokenService);

  return {
    env,
    logger,
    mongoConnection,
    emailSender,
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
    authenticateMiddleware,
  };
}
