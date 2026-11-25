import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TokenService } from '../src/modules/auth/token.service.js';
import type { RefreshTokenRepositoryPort } from '../src/modules/auth/refresh-token.repository.js';
import type { IRefreshToken } from '../src/modules/auth/refresh-token.model.js';
import type { IUser } from '../src/modules/users/user.model.js';
import type { EnvConfig } from '../src/config/env.js';

describe('TokenService (Unit Tests)', () => {
  let tokenService: TokenService;
  let mockRepo: RefreshTokenRepositoryPort;
  let mockEnv: EnvConfig;

  beforeEach(() => {
    mockRepo = {
      create: vi.fn(),
      findByTokenHash: vi.fn(),
      revoke: vi.fn(),
      revokeFamily: vi.fn(),
      revokeAllForUser: vi.fn(),
    };

    mockEnv = {
      NODE_ENV: 'test',
      PORT: 5000,
      MONGO_URI: 'mongodb://localhost:27017/dummy',
      CORS_ORIGIN: '*',
      LOG_LEVEL: 'silent',
      RATE_LIMIT_WINDOW_MS: 60000,
      RATE_LIMIT_MAX: 100,
      BODY_LIMIT: '100kb',
      JWT_SECRET: 'test-jwt-secret-min-16-chars-long',
      JWT_EXPIRES_IN: '15m',
      REFRESH_TOKEN_EXPIRES_IN_DAYS: 7,
      PASSWORD_RESET_EXPIRES_IN_HOURS: 1,
      EMAIL_FROM: 'noreply@raktsetu.org',
      APP_URL: 'http://localhost:5173',
    };

    tokenService = new TokenService(mockRepo, mockEnv);
  });

  it('generates a valid JWT access token with correct claims', () => {
    const user = {
      id: 'user123',
      email: 'donor@raktsetu.org',
      role: 'donor',
      status: 'active',
    };

    const token = tokenService.generateAccessToken(user);
    expect(typeof token).toBe('string');

    const decoded = tokenService.verifyAccessToken(token);
    expect(decoded.sub).toBe('user123');
    expect(decoded.email).toBe('donor@raktsetu.org');
    expect(decoded.role).toBe('donor');
    expect(decoded.status).toBe('active');
  });

  it('throws UnauthorizedError when access token is invalid or tampered', () => {
    expect(() => {
      tokenService.verifyAccessToken('invalid.token.string');
    }).toThrowError(/Invalid or expired access token/);
  });

  it('generates an opaque refresh token and persists its SHA-256 hash', async () => {
    const result = await tokenService.generateRefreshToken('user123');

    expect(typeof result.refreshToken).toBe('string');
    expect(result.refreshToken.length).toBe(64); // 32 bytes hex
    expect(mockRepo.create).toHaveBeenCalledWith({
      userId: 'user123',
      tokenHash: expect.any(String),
      family: expect.any(String),
      expiresAt: expect.any(Date),
    });
  });

  it('rotates refresh token and preserves family on valid rotation', async () => {
    const rawToken = 'abc123opaque';
    const tokenHash = tokenService.hashToken(rawToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 1);

    const mockTokenDoc = {
      _id: 'doc123',
      userId: 'user123',
      tokenHash,
      family: 'family-uuid-1',
      isRevoked: false,
      expiresAt,
    } as unknown as IRefreshToken;

    vi.mocked(mockRepo.findByTokenHash).mockResolvedValue(mockTokenDoc);

    const mockUser = {
      _id: 'user123',
      email: 'donor@raktsetu.org',
      role: 'donor',
      status: 'active',
    } as unknown as IUser;

    const userFinder = vi.fn().mockResolvedValue(mockUser);

    const rotated = await tokenService.rotateRefreshToken(rawToken, userFinder);

    expect(mockRepo.revoke).toHaveBeenCalledWith('doc123');
    expect(mockRepo.create).toHaveBeenCalledWith({
      userId: 'user123',
      tokenHash: expect.any(String),
      family: 'family-uuid-1',
      expiresAt: expect.any(Date),
    });
    expect(rotated.accessToken).toBeDefined();
    expect(rotated.newRefreshToken).toBeDefined();
  });

  it('detects reuse of revoked refresh token and revokes entire family', async () => {
    const rawToken = 'revokedOpaqueToken';
    const tokenHash = tokenService.hashToken(rawToken);

    const mockRevokedDoc = {
      _id: 'docRevoked',
      userId: 'user123',
      tokenHash,
      family: 'compromised-family-123',
      isRevoked: true, // Already revoked!
      expiresAt: new Date(Date.now() + 10000),
    } as unknown as IRefreshToken;

    vi.mocked(mockRepo.findByTokenHash).mockResolvedValue(mockRevokedDoc);

    const userFinder = vi.fn();

    await expect(tokenService.rotateRefreshToken(rawToken, userFinder)).rejects.toThrowError(
      /Reused refresh token detected/,
    );

    expect(mockRepo.revokeFamily).toHaveBeenCalledWith('compromised-family-123');
  });

  it('rejects expired refresh token and revokes it', async () => {
    const rawToken = 'expiredToken';
    const tokenHash = tokenService.hashToken(rawToken);

    const mockExpiredDoc = {
      _id: 'docExpired',
      userId: 'user123',
      tokenHash,
      family: 'family-456',
      isRevoked: false,
      expiresAt: new Date(Date.now() - 10000), // In the past!
    } as unknown as IRefreshToken;

    vi.mocked(mockRepo.findByTokenHash).mockResolvedValue(mockExpiredDoc);

    const userFinder = vi.fn();

    await expect(tokenService.rotateRefreshToken(rawToken, userFinder)).rejects.toThrowError(
      /Refresh token expired/,
    );

    expect(mockRepo.revoke).toHaveBeenCalledWith('docExpired');
  });
});
