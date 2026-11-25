import { RefreshTokenModel, type IRefreshToken } from './refresh-token.model.js';

export interface CreateRefreshTokenDto {
  userId: string;
  tokenHash: string;
  family: string;
  expiresAt: Date;
}

export interface RefreshTokenRepositoryPort {
  create(data: CreateRefreshTokenDto): Promise<IRefreshToken>;
  findByTokenHash(tokenHash: string): Promise<IRefreshToken | null>;
  revoke(id: string): Promise<void>;
  revokeFamily(family: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
}

export class MongoRefreshTokenRepository implements RefreshTokenRepositoryPort {
  async create(data: CreateRefreshTokenDto): Promise<IRefreshToken> {
    return RefreshTokenModel.create(data);
  }

  async findByTokenHash(tokenHash: string): Promise<IRefreshToken | null> {
    return RefreshTokenModel.findOne({ tokenHash }).exec();
  }

  async revoke(id: string): Promise<void> {
    await RefreshTokenModel.findByIdAndUpdate(id, { isRevoked: true }).exec();
  }

  async revokeFamily(family: string): Promise<void> {
    await RefreshTokenModel.updateMany({ family }, { isRevoked: true }).exec();
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await RefreshTokenModel.updateMany({ userId }, { isRevoked: true }).exec();
  }
}
