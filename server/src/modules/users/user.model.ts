import mongoose, { Schema, type Document } from 'mongoose';

export type UserRole = 'donor' | 'hospital' | 'bloodbank' | 'admin';
export type UserStatus = 'active' | 'pending' | 'rejected' | 'suspended';

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['donor', 'hospital', 'bloodbank', 'admin'],
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'pending', 'rejected', 'suspended'],
      required: true,
      default: 'pending',
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

export const UserModel = mongoose.model<IUser>('User', userSchema);
