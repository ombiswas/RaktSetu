import { PasswordResetTokenModel, type IPasswordResetToken } from './password-reset-token.model.js';

export interface CreatePasswordResetTokenDto {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface PasswordResetTokenRepositoryPort {
  create(data: CreatePasswordResetTokenDto): Promise<IPasswordResetToken>;
  findByTokenHash(tokenHash: string): Promise<IPasswordResetToken | null>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
  deleteAllForUser(userId: string): Promise<void>;
}

export class MongoPasswordResetTokenRepository implements PasswordResetTokenRepositoryPort {
  async create(data: CreatePasswordResetTokenDto): Promise<IPasswordResetToken> {
    return PasswordResetTokenModel.create(data);
  }

  async findByTokenHash(tokenHash: string): Promise<IPasswordResetToken | null> {
    return PasswordResetTokenModel.findOne({ tokenHash }).exec();
  }

  async deleteByTokenHash(tokenHash: string): Promise<void> {
    await PasswordResetTokenModel.deleteOne({ tokenHash }).exec();
  }

  async deleteAllForUser(userId: string): Promise<void> {
    await PasswordResetTokenModel.deleteMany({ userId }).exec();
  }
}
