import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IHospital extends Document {
  userId: Types.ObjectId | string;
  name: string;
  registrationNumber: string;
  contactNumber: string;
  emergencyPhone: string;
  address: string;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  operatingHours?: string;
  createdAt: Date;
  updatedAt: Date;
}

const hospitalSchema = new Schema<IHospital>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    registrationNumber: { type: String, required: true, trim: true },
    contactNumber: { type: String, required: true, trim: true },
    emergencyPhone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
      },
    },
    operatingHours: { type: String, trim: true },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

hospitalSchema.index({ location: '2dsphere' });

export const HospitalModel = mongoose.model<IHospital>('Hospital', hospitalSchema);
