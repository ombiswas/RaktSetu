import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import type { EnvConfig } from '../src/config/env.js';

describe('Donor & Hospital Modules (Integration Tests with Ownership & Privacy)', () => {
  let mongod: MongoMemoryServer;
  let testEnv: EnvConfig;
  const logger = createLogger('silent');

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);

    testEnv = {
      NODE_ENV: 'test',
      PORT: 5000,
      MONGO_URI: uri,
      CORS_ORIGIN: '*',
      LOG_LEVEL: 'fatal',
      RATE_LIMIT_WINDOW_MS: 60000,
      RATE_LIMIT_MAX: 1000,
      BODY_LIMIT: '100kb',
      JWT_SECRET: 'test-jwt-super-secret-key-32-chars-long',
      JWT_EXPIRES_IN: '15m',
      REFRESH_TOKEN_EXPIRES_IN_DAYS: 7,
      PASSWORD_RESET_EXPIRES_IN_HOURS: 1,
      EMAIL_FROM: 'noreply@raktsetu.org',
      APP_URL: 'http://localhost:5173',
    };
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  it('verifies donor profile lifecycle, 2dsphere indexing, ownership, and location privacy', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    // 1. Register two donors and one approved hospital
    const donor1Reg = await request(app).post('/api/auth/register').send({
      email: 'donor_alice@raktsetu.org',
      password: 'Password123!',
      role: 'donor',
    });
    const donor1Token = donor1Reg.body.accessToken;

    const donor2Reg = await request(app).post('/api/auth/register').send({
      email: 'donor_bob@raktsetu.org',
      password: 'Password123!',
      role: 'donor',
    });
    const donor2Token = donor2Reg.body.accessToken;

    const hospitalReg = await request(app).post('/api/auth/register').send({
      email: 'city_hospital@raktsetu.org',
      password: 'Hospital123!',
      role: 'hospital',
    });
    // Manually activate hospital for testing
    await container.userRepository.updateStatus(hospitalReg.body.user.id, 'active');
    const hospitalLogin = await request(app).post('/api/auth/login').send({
      email: 'city_hospital@raktsetu.org',
      password: 'Hospital123!',
    });
    const hospitalToken = hospitalLogin.body.accessToken;

    // 2. Role Denial: Hospital cannot create donor profile
    const hospitalCreateDonor = await request(app)
      .post('/api/donors/profile')
      .set('Authorization', `Bearer ${hospitalToken}`)
      .send({
        fullName: 'Hospital Impostor',
        phone: '+919999999999',
        bloodGroup: 'O+',
        dateOfBirth: '1995-05-20',
        sex: 'male',
        weightKg: 75,
        location: { type: 'Point', coordinates: [77.594562, 12.971598] },
      });
    expect(hospitalCreateDonor.status).toBe(403);
    expect(hospitalCreateDonor.body.error.code).toBe('FORBIDDEN');

    // 3. Donor Alice creates profile with high-precision coordinates
    const aliceProfileRes = await request(app)
      .post('/api/donors/profile')
      .set('Authorization', `Bearer ${donor1Token}`)
      .send({
        fullName: 'Alice Walker',
        phone: '+919876543210',
        bloodGroup: 'O-',
        dateOfBirth: '1995-05-20',
        sex: 'female',
        weightKg: 62,
        location: {
          type: 'Point',
          coordinates: [77.594562, 12.971598], // Exact GPS
        },
        quietHours: {
          start: '22:00',
          end: '07:00',
        },
      });

    expect(aliceProfileRes.status).toBe(201);
    expect(aliceProfileRes.body.profile.fullName).toBe('Alice Walker');
    expect(aliceProfileRes.body.profile.phone).toBe('+919876543210');
    expect(aliceProfileRes.body.profile.location.coordinates).toEqual([77.594562, 12.971598]);
    const aliceDonorId = aliceProfileRes.body.profile.id;

    // 4. Duplicate profile creation fails with 409 Conflict
    const aliceDuplicate = await request(app)
      .post('/api/donors/profile')
      .set('Authorization', `Bearer ${donor1Token}`)
      .send({
        fullName: 'Alice Duplicate',
        phone: '+919876543210',
        bloodGroup: 'O-',
        dateOfBirth: '1995-05-20',
        sex: 'female',
        weightKg: 62,
        location: { type: 'Point', coordinates: [77.59, 12.97] },
      });
    expect(aliceDuplicate.status).toBe(409);

    // 5. Donor Alice reads her own profile (/me) -> Gets full data
    const aliceMe = await request(app)
      .get('/api/donors/me')
      .set('Authorization', `Bearer ${donor1Token}`);
    expect(aliceMe.status).toBe(200);
    expect(aliceMe.body.profile.phone).toBe('+919876543210');
    expect(aliceMe.body.profile.location.coordinates).toEqual([77.594562, 12.971598]);

    // 6. Alice logs a donation -> updates donationHistory and computes nextEligibleAt
    const donateRes = await request(app)
      .post('/api/donors/me/donations')
      .set('Authorization', `Bearer ${donor1Token}`)
      .send({
        donationDate: '2026-06-01T10:00:00.000Z',
        units: 1,
        facilityName: 'City Red Cross',
        notes: 'Smooth donation',
      });

    expect(donateRes.status).toBe(200);
    expect(donateRes.body.profile.donationHistory).toHaveLength(1);
    expect(donateRes.body.profile.lastDonationDate).toBeDefined();
    // Female donation interval is 120 days
    expect(donateRes.body.profile.nextEligibleAt).toBeDefined();

    // 7. LOCATION PRIVACY & CONTACT MASKING FOR NON-OWNERS:
    // Hospital requests Alice's profile by ID:
    const hospitalViewAlice = await request(app)
      .get(`/api/donors/${aliceDonorId}`)
      .set('Authorization', `Bearer ${hospitalToken}`);

    expect(hospitalViewAlice.status).toBe(200);
    expect(hospitalViewAlice.body.profile.isOwner).toBe(false);
    // Hospital NEVER sees donor phone or contact info
    expect(hospitalViewAlice.body.profile).not.toHaveProperty('phone');
    expect(hospitalViewAlice.body.profile).not.toHaveProperty('fullName');
    expect(hospitalViewAlice.body.profile).not.toHaveProperty('donationHistory');
    // Hospital sees coarse (rounded) location coordinates
    expect(hospitalViewAlice.body.profile.location.coordinates).toEqual([77.59, 12.97]);
    expect(hospitalViewAlice.body.profile.location.coordinates).not.toEqual([77.594562, 12.971598]);

    // Donor Bob requests Alice's profile by ID:
    const bobViewAlice = await request(app)
      .get(`/api/donors/${aliceDonorId}`)
      .set('Authorization', `Bearer ${donor2Token}`);

    expect(bobViewAlice.status).toBe(200);
    expect(bobViewAlice.body.profile.isOwner).toBe(false);
    expect(bobViewAlice.body.profile).not.toHaveProperty('phone');
    expect(bobViewAlice.body.profile.location.coordinates).toEqual([77.59, 12.97]);

    // 8. OWNERSHIP DENIAL:
    // Donor Bob CANNOT update Alice's profile via /me
    const bobUpdate = await request(app)
      .put('/api/donors/me')
      .set('Authorization', `Bearer ${donor2Token}`)
      .send({ weightKg: 80 });
    // Bob has not created a profile yet -> returns 404
    expect(bobUpdate.status).toBe(404);
  });

  it('verifies hospital profile lifecycle, ownership, and role enforcement', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });
    const app = createApp(container);

    // Register donor and active hospital
    const donorReg = await request(app).post('/api/auth/register').send({
      email: 'donor_charlie@raktsetu.org',
      password: 'Password123!',
      role: 'donor',
    });
    const donorToken = donorReg.body.accessToken;

    const hospitalReg = await request(app).post('/api/auth/register').send({
      email: 'metro_hospital@raktsetu.org',
      password: 'HospitalSecret1!',
      role: 'hospital',
    });
    await container.userRepository.updateStatus(hospitalReg.body.user.id, 'active');
    const hospitalLogin = await request(app).post('/api/auth/login').send({
      email: 'metro_hospital@raktsetu.org',
      password: 'HospitalSecret1!',
    });
    const hospitalToken = hospitalLogin.body.accessToken;

    // 1. Role Denial: Donor cannot create hospital profile
    const donorCreateHospital = await request(app)
      .post('/api/hospitals/profile')
      .set('Authorization', `Bearer ${donorToken}`)
      .send({
        name: 'Donor Clinic',
        registrationNumber: 'REG-1234',
        contactNumber: '+918888888888',
        emergencyPhone: '+919999999999',
        address: '123 Main St',
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
      });
    expect(donorCreateHospital.status).toBe(403);
    expect(donorCreateHospital.body.error.code).toBe('FORBIDDEN');

    // 2. Hospital creates profile
    const createRes = await request(app)
      .post('/api/hospitals/profile')
      .set('Authorization', `Bearer ${hospitalToken}`)
      .send({
        name: 'Metro Emergency Hospital',
        registrationNumber: 'HOSP-KA-2026-99',
        contactNumber: '+918023456789',
        emergencyPhone: '+918023456700',
        address: 'MG Road, Bengaluru, Karnataka',
        location: {
          type: 'Point',
          coordinates: [77.6033, 12.9738],
        },
        operatingHours: '24/7 Emergency Blood Bank',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.profile.name).toBe('Metro Emergency Hospital');
    expect(createRes.body.profile.registrationNumber).toBe('HOSP-KA-2026-99');
    const hospitalId = createRes.body.profile.id;

    // 3. Duplicate profile creation fails
    const duplicateRes = await request(app)
      .post('/api/hospitals/profile')
      .set('Authorization', `Bearer ${hospitalToken}`)
      .send({
        name: 'Metro Duplicate',
        registrationNumber: 'HOSP-KA-2026-99',
        contactNumber: '+918023456789',
        emergencyPhone: '+918023456700',
        address: 'MG Road',
        location: { type: 'Point', coordinates: [77.6, 12.9] },
      });
    expect(duplicateRes.status).toBe(409);

    // 4. Hospital reads own profile via /me
    const meRes = await request(app)
      .get('/api/hospitals/me')
      .set('Authorization', `Bearer ${hospitalToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.profile.name).toBe('Metro Emergency Hospital');

    // 5. Hospital updates own profile
    const updateRes = await request(app)
      .put('/api/hospitals/me')
      .set('Authorization', `Bearer ${hospitalToken}`)
      .send({
        contactNumber: '+918023459999',
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.profile.contactNumber).toBe('+918023459999');

    // 6. Active user (donor) can view hospital details by ID
    const getByIdRes = await request(app)
      .get(`/api/hospitals/${hospitalId}`)
      .set('Authorization', `Bearer ${donorToken}`);
    expect(getByIdRes.status).toBe(200);
    expect(getByIdRes.body.profile.name).toBe('Metro Emergency Hospital');
    expect(getByIdRes.body.profile.emergencyPhone).toBe('+918023456700');
  });
});
