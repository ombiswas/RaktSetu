import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { RefreshTokenRepositoryPort } from './refresh-token.repository.js';
import { UnauthorizedError } from '../../common/errors/app-error.js';
import type { IUser } from '../users/user.model.js';
import type { EnvConfig } from '../../config/env.js';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  status: string;
  iat?: number;
  exp?: number;
}

export interface GeneratedTokens {
  accessToken: string;
  refreshToken: string;
  family: string;
  expiresAt: Date;
}

export class TokenService {
  constructor(
    private readonly refreshTokenRepository: RefreshTokenRepositoryPort,
    private readonly env: EnvConfig,
  ) {}

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  generateAccessToken(user: { id: string; email: string; role: string; status: string }): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
    };

    return jwt.sign(payload, this.env.JWT_SECRET, {
      expiresIn: this.env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  }

  verifyAccessToken(token: string): JwtPayload {
    try {
      const decoded = jwt.verify(token, this.env.JWT_SECRET);
      return decoded as JwtPayload;
    } catch (_err) {
      throw new UnauthorizedError('Invalid or expired access token');
    }
  }

  async generateRefreshToken(userId: string, family?: string): Promise<GeneratedTokens> {
    const opaqueToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(opaqueToken);
    const tokenFamily = family ?? randomUUID();

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + this.env.REFRESH_TOKEN_EXPIRES_IN_DAYS);

    await this.refreshTokenRepository.create({
      userId,
      tokenHash,
      family: tokenFamily,
      expiresAt,
    });

    return {
      accessToken: '', // populated by caller if needed
      refreshToken: opaqueToken,
      family: tokenFamily,
      expiresAt,
    };
  }

  async rotateRefreshToken(
    rawToken: string,
    userFinder: (userId: string) => Promise<IUser | null>,
  ): Promise<{ accessToken: string; newRefreshToken: string; user: IUser }> {
    const tokenHash = this.hashToken(rawToken);
    const tokenDoc = await this.refreshTokenRepository.findByTokenHash(tokenHash);

    if (!tokenDoc) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    // Reuse detection: If token was already revoked, revoke the ENTIRE family
    if (tokenDoc.isRevoked) {
      await this.refreshTokenRepository.revokeFamily(tokenDoc.family);
      throw new UnauthorizedError('Reused refresh token detected. Session terminated.');
    }

    // Check expiration
    if (new Date() > tokenDoc.expiresAt) {
      await this.refreshTokenRepository.revoke(tokenDoc._id.toString());
      throw new UnauthorizedError('Refresh token expired');
    }

    // Revoke the current token
    await this.refreshTokenRepository.revoke(tokenDoc._id.toString());

    // Fetch user
    const userId = tokenDoc.userId.toString();
    const user = await userFinder(userId);
    if (!user) {
      throw new UnauthorizedError('User associated with refresh token no longer exists');
    }

    // Issue new tokens keeping the SAME family
    const newTokens = await this.generateRefreshToken(userId, tokenDoc.family);
    const newAccessToken = this.generateAccessToken({
      id: user._id.toString(),
      email: user.email,
      role: user.role,
      status: user.status,
    });

    return {
      accessToken: newAccessToken,
      newRefreshToken: newTokens.refreshToken,
      user,
    };
  }

  async revokeToken(rawToken: string): Promise<void> {
    const tokenHash = this.hashToken(rawToken);
    const tokenDoc = await this.refreshTokenRepository.findByTokenHash(tokenHash);
    if (tokenDoc) {
      await this.refreshTokenRepository.revoke(tokenDoc._id.toString());
    }
  }

  async revokeAllUserTokens(userId: string): Promise<void> {
    await this.refreshTokenRepository.revokeAllForUser(userId);
  }
}
