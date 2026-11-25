import { UserModel, type IUser, type UserRole, type UserStatus } from './user.model.js';

export interface CreateUserData {
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
}

export interface UserRepositoryPort {
  create(data: CreateUserData): Promise<IUser>;
  findById(id: string): Promise<IUser | null>;
  findByEmail(email: string): Promise<IUser | null>;
  findPendingOrganisations(): Promise<IUser[]>;
  updateStatus(id: string, status: UserStatus): Promise<IUser | null>;
  updatePasswordHash(id: string, passwordHash: string): Promise<IUser | null>;
}

export class MongoUserRepository implements UserRepositoryPort {
  async create(data: CreateUserData): Promise<IUser> {
    return UserModel.create({
      ...data,
      email: data.email.toLowerCase().trim(),
    });
  }

  async findById(id: string): Promise<IUser | null> {
    return UserModel.findById(id).exec();
  }

  async findByEmail(email: string): Promise<IUser | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim() }).exec();
  }

  async findPendingOrganisations(): Promise<IUser[]> {
    return UserModel.find({
      status: 'pending',
      role: { $in: ['hospital', 'bloodbank'] },
    })
      .sort({ createdAt: -1 })
      .exec();
  }

  async updateStatus(id: string, status: UserStatus): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(id, { status }, { new: true }).exec();
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(id, { passwordHash }, { new: true }).exec();
  }
}
