import type { Request, Response, NextFunction } from 'express';
import * as Sentry from '@sentry/node';
import { AppError } from '../errors/app-error.js';
import type { Logger } from '../logger/logger.js';

export interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
}

export function createErrorMiddleware(logger: Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = req.requestId ?? (res.getHeader('X-Request-Id') as string) ?? 'unknown';

    if (err instanceof AppError) {
      const response: ErrorResponse = {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
          requestId,
        },
      };

      if (err.statusCode >= 500) {
        logger.error({ err, requestId }, err.message);
        Sentry.captureException(err, { extra: { requestId, statusCode: err.statusCode } });
      } else {
        logger.warn(
          { code: err.code, message: err.message, requestId },
          'Handled operational error',
        );
      }

      res.status(err.statusCode).json(response);
      return;
    }

    // Unexpected internal server error
    logger.error({ err, requestId }, 'Unhandled internal server error');
    Sentry.captureException(err, { extra: { requestId } });

    const response: ErrorResponse = {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
        requestId,
      },
    };

    res.status(500).json(response);
  };
}
