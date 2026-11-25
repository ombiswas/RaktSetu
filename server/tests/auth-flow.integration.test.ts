import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { hash, Algorithm } from '@node-rs/argon2';
import { createApp } from '../src/app.js';
import { createContainer } from '../src/container.js';
import { createLogger } from '../src/common/logger/logger.js';
import { requireRole, requireActive } from '../src/common/middleware/auth.middleware.js';
import { AuditLogModel } from '../src/modules/audit/audit.model.js';
import { PasswordResetTokenModel } from '../src/modules/auth/password-reset-token.model.js';
import type { EnvConfig } from '../src/config/env.js';

describe('Auth & User Management (Full Flow Integration Tests)', () => {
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

  it('executes the complete authentication and organisation lifecycle', async () => {
    const container = createContainer({
      env: testEnv,
      logger,
      mongoConnection: mongoose.connection,
    });

    // Custom test route to verify requireActive and requireRole
    const app = createApp(container, {
      routes: (router) => {
        router.get(
          '/api/donor-feed',
          container.authenticateMiddleware,
          requireActive,
          (_req, res) => {
            res.status(200).json({ message: 'Welcome to active feed' });
          },
        );

        router.get(
          '/api/hospital-portal',
          container.authenticateMiddleware,
          requireRole('hospital'),
          requireActive,
          (_req, res) => {
            res.status(200).json({ message: 'Hospital portal data' });
          },
        );
      },
    });

    // 1. REGISTER DONOR -> starts active immediately
    const donorRes = await request(app).post('/api/auth/register').send({
      email: 'donor1@raktsetu.org',
      password: 'Password123!',
      role: 'donor',
    });

    expect(donorRes.status).toBe(201);
    expect(donorRes.body.user.role).toBe('donor');
    expect(donorRes.body.user.status).toBe('active');
    expect(donorRes.body.accessToken).toBeDefined();

    const donorCookie = donorRes.headers['set-cookie']?.[0];
    expect(donorCookie).toBeDefined();
    expect(donorCookie).toContain('refreshToken=');
    expect(donorCookie).toContain('HttpOnly');
    expect(donorCookie).toContain('Path=/api/auth');

    // 2. ACTIVE DONOR CAN ACCESS PROTECTED ROUTE
    const donorFeedRes = await request(app)
      .get('/api/donor-feed')
      .set('Authorization', `Bearer ${donorRes.body.accessToken}`);
    expect(donorFeedRes.status).toBe(200);

    // 3. REGISTER HOSPITAL -> starts pending
    const hospitalRes = await request(app).post('/api/auth/register').send({
      email: 'apollo@raktsetu.org',
      password: 'HospitalSecret123!',
      role: 'hospital',
    });

    expect(hospitalRes.status).toBe(201);
    expect(hospitalRes.body.user.role).toBe('hospital');
    expect(hospitalRes.body.user.status).toBe('pending');

    const hospitalAccessToken = hospitalRes.body.accessToken;

    // 4. PENDING ORGANISATION DENIED ON PROTECTED ROUTE
    const pendingAccessRes = await request(app)
      .get('/api/donor-feed')
      .set('Authorization', `Bearer ${hospitalAccessToken}`);

    expect(pendingAccessRes.status).toBe(403);
    expect(pendingAccessRes.body.error.code).toBe('FORBIDDEN');
    expect(pendingAccessRes.body.error.message).toContain('Account approval pending');

    // 5. DONOR DENIED ON ADMIN ROUTE
    const donorAdminRes = await request(app)
      .get('/api/admin/organisations/pending')
      .set('Authorization', `Bearer ${donorRes.body.accessToken}`);

    expect(donorAdminRes.status).toBe(403);
    expect(donorAdminRes.body.error.code).toBe('FORBIDDEN');
    expect(donorAdminRes.body.error.message).toContain('Insufficient permissions');

    // 6. SEED ADMIN USER & ADMIN APPROVAL OF HOSPITAL
    const adminPasswordHash = await hash('AdminPassword123!', { algorithm: Algorithm.Argon2id });
    const adminUser = await container.userRepository.create({
      email: 'admin@raktsetu.org',
      passwordHash: adminPasswordHash,
      role: 'admin',
      status: 'active',
    });

    const adminLoginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@raktsetu.org',
      password: 'AdminPassword123!',
    });
    expect(adminLoginRes.status).toBe(200);
    const adminAccessToken = adminLoginRes.body.accessToken;

    // Admin lists pending organisations
    const pendingListRes = await request(app)
      .get('/api/admin/organisations/pending')
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(pendingListRes.status).toBe(200);
    expect(Array.isArray(pendingListRes.body.organisations)).toBe(true);
    const foundOrg = pendingListRes.body.organisations.find(
      (org: { email: string }) => org.email === 'apollo@raktsetu.org',
    );
    expect(foundOrg).toBeDefined();

    // Admin approves the hospital
    const approveRes = await request(app)
      .post(`/api/admin/organisations/${hospitalRes.body.user.id}/approve`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.organisation.status).toBe('active');

    // Verify Audit Log was recorded
    const auditLogs = await AuditLogModel.find({ targetId: hospitalRes.body.user.id });
    expect(auditLogs.length).toBe(1);
    expect(auditLogs[0].action).toBe('ORGANISATION_APPROVED');
    expect(auditLogs[0].actorId).toBe(adminUser._id.toString());

    // 7. APPROVED HOSPITAL LOGS IN & ACCESSES PORTAL
    const hospitalLoginRes = await request(app).post('/api/auth/login').send({
      email: 'apollo@raktsetu.org',
      password: 'HospitalSecret123!',
    });

    expect(hospitalLoginRes.status).toBe(200);
    expect(hospitalLoginRes.body.user.status).toBe('active');

    const hospitalPortalRes = await request(app)
      .get('/api/hospital-portal')
      .set('Authorization', `Bearer ${hospitalLoginRes.body.accessToken}`);
    expect(hospitalPortalRes.status).toBe(200);

    // 8. LOGIN SECURITY: Generic error on invalid password & non-existent email
    const badPasswordRes = await request(app).post('/api/auth/login').send({
      email: 'donor1@raktsetu.org',
      password: 'WrongPassword!',
    });
    expect(badPasswordRes.status).toBe(401);
    expect(badPasswordRes.body.error.code).toBe('UNAUTHORIZED');
    expect(badPasswordRes.body.error.message).toBe('Invalid email or password');

    const badEmailRes = await request(app).post('/api/auth/login').send({
      email: 'doesnotexist@raktsetu.org',
      password: 'WrongPassword!',
    });
    expect(badEmailRes.status).toBe(401);
    expect(badEmailRes.body.error.message).toBe('Invalid email or password');

    // 9. REFRESH TOKEN ROTATION & REUSE DETECTION
    // Valid refresh
    const firstRefreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', donorCookie ?? '');

    expect(firstRefreshRes.status).toBe(200);
    expect(firstRefreshRes.body.accessToken).toBeDefined();
    const secondCookie = firstRefreshRes.headers['set-cookie']?.[0];
    expect(secondCookie).toBeDefined();

    // Replay attack: present the first (already consumed) refresh token
    const replayRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', donorCookie ?? '');

    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.message).toContain('Reused refresh token detected');

    // Attempting to refresh with the second cookie now also fails because the entire family was revoked!
    const subsequentRefreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', secondCookie ?? '');

    expect(subsequentRefreshRes.status).toBe(401);

    // 10. LOGOUT
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', secondCookie ?? '');

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.message).toBe('Successfully logged out');

    // 11. FORGOT PASSWORD & RESET PASSWORD FLOW
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'donor1@raktsetu.org' });

    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.message).toContain('If the email is registered');

    // Retrieve generated reset token from database
    const resetDoc = await PasswordResetTokenModel.findOne({
      userId: donorRes.body.user.id,
    });
    expect(resetDoc).toBeDefined();

    // Mock token verification by creating a known token
    const rawResetToken = 'test-known-reset-token-12345';
    const hashedResetToken = container.tokenService.hashToken(rawResetToken);
    await PasswordResetTokenModel.create({
      userId: donorRes.body.user.id,
      tokenHash: hashedResetToken,
      expiresAt: new Date(Date.now() + 3600000),
    });

    const resetRes = await request(app).post('/api/auth/reset-password').send({
      token: rawResetToken,
      newPassword: 'BrandNewPassword999!',
    });

    expect(resetRes.status).toBe(200);
    expect(resetRes.body.message).toContain('Password has been successfully reset');

    // Verify old password fails
    const oldLogin = await request(app).post('/api/auth/login').send({
      email: 'donor1@raktsetu.org',
      password: 'Password123!',
    });
    expect(oldLogin.status).toBe(401);

    // Verify new password succeeds
    const newLogin = await request(app).post('/api/auth/login').send({
      email: 'donor1@raktsetu.org',
      password: 'BrandNewPassword999!',
    });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.user.email).toBe('donor1@raktsetu.org');
  });
});
