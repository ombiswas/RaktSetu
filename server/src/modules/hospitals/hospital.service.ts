import type {
  HospitalRepositoryPort,
  CreateHospitalDto,
  UpdateHospitalDto,
} from './hospital.repository.js';
import type { IHospital } from './hospital.model.js';
import { NotFoundError, ConflictError } from '../../common/errors/app-error.js';

export interface HospitalResponseDto {
  id: string;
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
  createdAt: Date;
}

export function toHospitalResponseDto(hospital: IHospital): HospitalResponseDto {
  return {
    id: hospital._id.toString(),
    userId: hospital.userId.toString(),
    name: hospital.name,
    registrationNumber: hospital.registrationNumber,
    contactNumber: hospital.contactNumber,
    emergencyPhone: hospital.emergencyPhone,
    address: hospital.address,
    location: hospital.location,
    operatingHours: hospital.operatingHours,
    createdAt: hospital.createdAt,
  };
}

export class HospitalService {
  constructor(private readonly hospitalRepository: HospitalRepositoryPort) {}

  async createProfile(
    userId: string,
    data: Omit<CreateHospitalDto, 'userId'>,
  ): Promise<HospitalResponseDto> {
    const existing = await this.hospitalRepository.findByUserId(userId);
    if (existing) {
      throw new ConflictError('Hospital profile already exists for this account');
    }

    const hospital = await this.hospitalRepository.create({
      ...data,
      userId,
    });

    return toHospitalResponseDto(hospital);
  }

  async getMyProfile(userId: string): Promise<HospitalResponseDto> {
    const hospital = await this.hospitalRepository.findByUserId(userId);
    if (!hospital) {
      throw new NotFoundError('Hospital profile not found');
    }
    return toHospitalResponseDto(hospital);
  }

  async updateMyProfile(userId: string, data: UpdateHospitalDto): Promise<HospitalResponseDto> {
    const existing = await this.hospitalRepository.findByUserId(userId);
    if (!existing) {
      throw new NotFoundError('Hospital profile not found');
    }

    const updated = await this.hospitalRepository.updateByUserId(userId, data);
    if (!updated) {
      throw new NotFoundError('Failed to update hospital profile');
    }

    return toHospitalResponseDto(updated);
  }

  async getHospitalById(id: string): Promise<HospitalResponseDto> {
    const hospital = await this.hospitalRepository.findById(id);
    if (!hospital) {
      throw new NotFoundError('Hospital not found');
    }
    return toHospitalResponseDto(hospital);
  }
}
