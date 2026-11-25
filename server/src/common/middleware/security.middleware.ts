import type { Request, Response, NextFunction, RequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { ForbiddenError } from '../errors/app-error.js';

export function sanitizeInput<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeInput(item)) as unknown as T;
  }
  if (input !== null && typeof input === 'object') {
    const cleanObj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (!key.startsWith('$') && !key.includes('.')) {
        cleanObj[key] = sanitizeInput(value);
      }
    }
    return cleanObj as unknown as T;
  }
  return input;
}

export function mongoSanitizeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeInput(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeInput(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeInput(req.params);
  }
  next();
}

export function createCorsMiddleware(allowedOriginsStr: string): RequestHandler {
  const allowedOrigins = allowedOriginsStr
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, or same-origin server requests)
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new ForbiddenError(`Origin '${origin}' not allowed by CORS`));
    },
    credentials: true,
  });
}

export function createRateLimiter(windowMs: number, max: number): RequestHandler {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new ForbiddenError('Too many requests from this IP, please try again later.'));
    },
  });
}

export { helmet };
