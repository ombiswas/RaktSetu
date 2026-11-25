import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { UnauthorizedError, ForbiddenError } from '../errors/app-error.js';
import type { TokenService } from '../../modules/auth/token.service.js';
import type { UserRole, UserStatus } from '../../modules/users/user.model.js';

export function createAuthenticateMiddleware(tokenService: TokenService): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(new UnauthorizedError('Authentication token missing or malformed'));
      return;
    }

    const token = authHeader.substring(7).trim();

    try {
      const payload = tokenService.verifyAccessToken(token);
      req.user = {
        id: payload.sub,
        email: payload.email,
        role: payload.role as UserRole,
        status: payload.status as UserStatus,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError(`Insufficient permissions. Required role: [${roles.join(', ')}]`));
      return;
    }

    next();
  };
}

export function requireActive(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new UnauthorizedError('Authentication required'));
    return;
  }

  if (req.user.status === 'pending') {
    next(
      new ForbiddenError(
        'Account approval pending. Organisations must be verified by an administrator before accessing protected resources.',
      ),
    );
    return;
  }

  if (req.user.status === 'rejected') {
    next(new ForbiddenError('Account application was rejected.'));
    return;
  }

  if (req.user.status === 'suspended') {
    next(new ForbiddenError('Account is suspended.'));
    return;
  }

  if (req.user.status !== 'active') {
    next(new ForbiddenError('Account is not active.'));
    return;
  }

  next();
}
