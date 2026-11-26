import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import type { AuthController } from './auth.controller.js';
import { validate } from '../../common/middleware/validate.middleware.js';
import type { RequestHandler } from 'express';

export const registerSchema = {
  body: z.object({
    email: z.string().email('Invalid email address').toLowerCase().trim(),
    password: z.string().min(8, 'Password must be at least 8 characters long'),
    role: z.enum(['donor', 'hospital', 'bloodbank'], {
      errorMap: () => ({ message: "Role must be 'donor', 'hospital', or 'bloodbank'" }),
    }),
  }),
};

export const loginSchema = {
  body: z.object({
    email: z.string().email('Invalid email address').toLowerCase().trim(),
    password: z.string().min(1, 'Password is required'),
  }),
};

export const forgotPasswordSchema = {
  body: z.object({
    email: z.string().email('Invalid email address').toLowerCase().trim(),
  }),
};

export const resetPasswordSchema = {
  body: z.object({
    token: z.string().min(1, 'Reset token is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters long'),
  }),
};

export function createAuthRouter(
  controller: AuthController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  // Strict rate limiters for sensitive endpoints
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many authentication attempts, please try again in 15 minutes.',
        requestId: 'unknown',
      },
    },
  });

  router.post('/register', authLimiter, validate(registerSchema), controller.register);
  router.post('/login', authLimiter, validate(loginSchema), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticateMiddleware, controller.me);
  router.post(
    '/forgot-password',
    authLimiter,
    validate(forgotPasswordSchema),
    controller.forgotPassword,
  );
  router.post('/reset-password', validate(resetPasswordSchema), controller.resetPassword);

  return router;
}
