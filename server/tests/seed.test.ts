import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { seedDatabase } from '../scripts/seed.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { HospitalModel } from '../src/modules/hospitals/hospital.model.js';
import { DonorModel } from '../src/modules/donors/donor.model.js';

describe('Database Seeding Script (Idempotency and Demo Generation)', () => {
  let mongoServer: MongoMemoryServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongoServer.getUri();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('seeds admin, sample hospitals, and demo donors correctly and idempotently on consecutive runs', async () => {
    // First run
    await seedDatabase();

    const adminUser = await UserModel.findOne({ email: 'admin@raktsetu.org' });
    expect(adminUser).not.toBeNull();
    expect(adminUser?.role).toBe('admin');
    expect(adminUser?.status).toBe('active');

    const hospitalsCount = await HospitalModel.countDocuments();
    expect(hospitalsCount).toBe(4);

    const donorsCount = await DonorModel.countDocuments();
    expect(donorsCount).toBe(250);

    // Verify sample hospital geospatial coordinates
    const doonHospital = await HospitalModel.findOne({ registrationNumber: 'UK-DDN-HOSP-001' });
    expect(doonHospital).not.toBeNull();
    expect(doonHospital?.location.coordinates).toEqual([78.0322, 30.3165]);

    // Second run: verify idempotency (counts must stay identical without duplicates)
    await seedDatabase();

    const secondHospitalsCount = await HospitalModel.countDocuments();
    const secondDonorsCount = await DonorModel.countDocuments();
    const secondUsersCount = await UserModel.countDocuments();

    expect(secondHospitalsCount).toBe(4);
    expect(secondDonorsCount).toBe(250);
    // 1 admin + 4 hospitals + 250 donors = 255 users
    expect(secondUsersCount).toBe(255);
  }, 30000);
});
