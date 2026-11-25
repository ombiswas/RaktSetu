import { randomBytes } from 'node:crypto';
import { hash, verify, Algorithm } from '@node-rs/argon2';
import type { UserRepositoryPort } from '../users/user.repository.js';
import type { TokenService } from './token.service.js';
import type { PasswordResetTokenRepositoryPort } from './password-reset-token.repository.js';
import type { EmailSenderPort } from '../../common/ports/email-sender.port.js';
import {
  ConflictError,
  UnauthorizedError,
  ForbiddenError,
  BadRequestError,
} from '../../common/errors/app-error.js';
import type { UserRole, UserStatus, IUser } from '../users/user.model.js';
import type { EnvConfig } from '../../config/env.js';

export interface RegisterDto {
  email: string;
  password: string;
  role: 'donor' | 'hospital' | 'bloodbank';
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    role: string;
    status: string;
  };
}

export class AuthService {
  constructor(
    private readonly userRepository: UserRepositoryPort,
    private readonly tokenService: TokenService,
    private readonly passwordResetTokenRepository: PasswordResetTokenRepositoryPort,
    private readonly emailSender: EmailSenderPort,
    private readonly env: EnvConfig,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResult> {
    const normalizedEmail = dto.email.toLowerCase().trim();

    const existingUser = await this.userRepository.findByEmail(normalizedEmail);
    if (existingUser) {
      throw new ConflictError('Email already registered');
    }

    // Role-based initial status: donor is active immediately; hospital and bloodbank start pending
    const status: UserStatus = dto.role === 'donor' ? 'active' : 'pending';

    const passwordHash = await hash(dto.password, {
      algorithm: Algorithm.Argon2id,
    });

    const user = await this.userRepository.create({
      email: normalizedEmail,
      passwordHash,
      role: dto.role as UserRole,
      status,
    });

    const userId = user._id.toString();

    // If organisation starts pending, notify via email
    if (status === 'pending') {
      await this.emailSender.send({
        to: user.email,
        subject: 'RaktSetu Registration Received - Pending Verification',
        text: `Your ${user.role} registration for RaktSetu has been received and is pending administrator verification.`,
      });
    }

    // Generate tokens
    const { refreshToken } = await this.tokenService.generateRefreshToken(userId);
    const accessToken = this.tokenService.generateAccessToken({
      id: userId,
      email: user.email,
      role: user.role,
      status: user.status,
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: userId,
        email: user.email,
        role: user.role,
        status: user.status,
      },
    };
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const normalizedEmail = dto.email.toLowerCase().trim();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    // Generic error so emails cannot be enumerated
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const isPasswordValid = await verify(user.passwordHash, dto.password);
    if (!isPasswordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.status === 'suspended') {
      throw new ForbiddenError('Account is suspended. Please contact support.');
    }

    if (user.status === 'rejected') {
      throw new ForbiddenError('Account application was rejected.');
    }

    const userId = user._id.toString();
    const { refreshToken } = await this.tokenService.generateRefreshToken(userId);
    const accessToken = this.tokenService.generateAccessToken({
      id: userId,
      email: user.email,
      role: user.role,
      status: user.status,
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: userId,
        email: user.email,
        role: user.role,
        status: user.status,
      },
    };
  }

  async refresh(rawRefreshToken: string): Promise<AuthResult> {
    const { accessToken, newRefreshToken, user } = await this.tokenService.rotateRefreshToken(
      rawRefreshToken,
      (id) => this.userRepository.findById(id),
    );

    return {
      accessToken,
      refreshToken: newRefreshToken,
      user: {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
        status: user.status,
      },
    };
  }

  async logout(rawRefreshToken?: string): Promise<void> {
    if (rawRefreshToken) {
      await this.tokenService.revokeToken(rawRefreshToken);
    }
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    // Generic response regardless of whether user exists
    const genericResponse = {
      message: 'If the email is registered, a password reset link has been sent.',
    };

    if (!user) {
      return genericResponse;
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.tokenService.hashToken(rawToken);

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + this.env.PASSWORD_RESET_EXPIRES_IN_HOURS);

    // Remove any older reset tokens for user, then create new
    await this.passwordResetTokenRepository.deleteAllForUser(user._id.toString());
    await this.passwordResetTokenRepository.create({
      userId: user._id.toString(),
      tokenHash,
      expiresAt,
    });

    const resetLink = `${this.env.APP_URL}/reset-password?token=${rawToken}&email=${encodeURIComponent(user.email)}`;

    await this.emailSender.send({
      to: user.email,
      subject: 'RaktSetu Password Reset Request',
      text: `You requested a password reset. Please click the link to reset your password:\n${resetLink}\n\nThis link will expire in ${this.env.PASSWORD_RESET_EXPIRES_IN_HOURS} hour(s).`,
    });

    return genericResponse;
  }

  async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const tokenHash = this.tokenService.hashToken(token);
    const resetDoc = await this.passwordResetTokenRepository.findByTokenHash(tokenHash);

    if (!resetDoc) {
      throw new BadRequestError('Invalid or expired password reset token');
    }

    if (new Date() > resetDoc.expiresAt) {
      await this.passwordResetTokenRepository.deleteByTokenHash(tokenHash);
      throw new BadRequestError('Password reset token has expired');
    }

    const userId = resetDoc.userId.toString();
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new BadRequestError('User not found');
    }

    const passwordHash = await hash(newPassword, {
      algorithm: Algorithm.Argon2id,
    });

    await this.userRepository.updatePasswordHash(userId, passwordHash);
    await this.passwordResetTokenRepository.deleteAllForUser(userId);

    // Revoke all refresh tokens on password reset for security
    await this.tokenService.revokeAllUserTokens(userId);

    return {
      message: 'Password has been successfully reset. Please log in with your new password.',
    };
  }

  async getCurrentUser(userId: string): Promise<IUser> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User not found');
    }
    return user;
  }
}
