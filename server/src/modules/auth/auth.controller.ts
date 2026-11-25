import type { Request, Response, NextFunction } from 'express';
import type { AuthService } from './auth.service.js';
import type { UserService } from '../users/user.service.js';
import type { EnvConfig } from '../../config/env.js';
import { UnauthorizedError } from '../../common/errors/app-error.js';

export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
    private readonly env: EnvConfig,
  ) {}

  private setRefreshTokenCookie(res: Response, refreshToken: string): void {
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: this.env.REFRESH_TOKEN_EXPIRES_IN_DAYS * 24 * 60 * 60 * 1000,
    });
  }

  private clearRefreshTokenCookie(res: Response): void {
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/auth',
    });
  }

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.register(req.body);
      this.setRefreshTokenCookie(res, result.refreshToken);
      res.status(201).json({
        accessToken: result.accessToken,
        user: result.user,
      });
    } catch (err) {
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.login(req.body);
      this.setRefreshTokenCookie(res, result.refreshToken);
      res.status(200).json({
        accessToken: result.accessToken,
        user: result.user,
      });
    } catch (err) {
      next(err);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawRefreshToken =
        (req.cookies?.refreshToken as string | undefined) ??
        (req.body?.refreshToken as string | undefined);

      if (!rawRefreshToken) {
        throw new UnauthorizedError('Refresh token missing');
      }

      const result = await this.authService.refresh(rawRefreshToken);
      this.setRefreshTokenCookie(res, result.refreshToken);
      res.status(200).json({
        accessToken: result.accessToken,
        user: result.user,
      });
    } catch (err) {
      next(err);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const rawRefreshToken =
        (req.cookies?.refreshToken as string | undefined) ??
        (req.body?.refreshToken as string | undefined);

      await this.authService.logout(rawRefreshToken);
      this.clearRefreshTokenCookie(res);
      res.status(200).json({
        message: 'Successfully logged out',
      });
    } catch (err) {
      next(err);
    }
  };

  me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const user = await this.userService.getUserById(req.user.id);
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  };

  forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.forgotPassword(req.body.email);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.authService.resetPassword(req.body.token, req.body.newPassword);
      this.clearRefreshTokenCookie(res);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}
