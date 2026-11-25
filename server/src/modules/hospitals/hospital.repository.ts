import { HospitalModel, type IHospital } from './hospital.model.js';

export interface CreateHospitalDto {
  userId: string;
  name: string;
  registrationNumber: string;
  contactNumber: string;
  emergencyPhone: string;
  address: string;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  operatingHours?: string;
}

export interface UpdateHospitalDto {
  name?: string;
  contactNumber?: string;
  emergencyPhone?: string;
  address?: string;
  location?: {
    type: 'Point';
    coordinates: [number, number];
  };
  operatingHours?: string;
}

export interface HospitalRepositoryPort {
  create(data: CreateHospitalDto): Promise<IHospital>;
  findByUserId(userId: string): Promise<IHospital | null>;
  findById(id: string): Promise<IHospital | null>;
  updateByUserId(userId: string, data: UpdateHospitalDto): Promise<IHospital | null>;
}

export class MongoHospitalRepository implements HospitalRepositoryPort {
  async create(data: CreateHospitalDto): Promise<IHospital> {
    return HospitalModel.create(data);
  }

  async findByUserId(userId: string): Promise<IHospital | null> {
    return HospitalModel.findOne({ userId }).exec();
  }

  async findById(id: string): Promise<IHospital | null> {
    return HospitalModel.findById(id).exec();
  }

  async updateByUserId(userId: string, data: UpdateHospitalDto): Promise<IHospital | null> {
    return HospitalModel.findOneAndUpdate({ userId }, data, { new: true }).exec();
  }
}
