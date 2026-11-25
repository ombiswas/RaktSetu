import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { DonorController } from './donor.controller.js';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';

export const createDonorSchema = {
  body: z.object({
    fullName: z.string().min(2, 'Full name is required'),
    phone: z.string().min(8, 'Phone number must be valid'),
    bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']),
    dateOfBirth: z
      .string()
      .datetime()
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    sex: z.enum(['male', 'female', 'other']),
    weightKg: z.number().min(30, 'Weight must be at least 30kg'),
    location: z.object({
      type: z.literal('Point').default('Point'),
      coordinates: z.tuple([
        z.number().min(-180).max(180), // Longitude
        z.number().min(-90).max(90), // Latitude
      ]),
    }),
    isAvailable: z.boolean().optional(),
    quietHours: z
      .object({
        start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Format HH:mm'),
        end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Format HH:mm'),
      })
      .optional(),
    lastDonationDate: z
      .string()
      .datetime()
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .optional(),
    temporaryDeferralUntil: z
      .string()
      .datetime()
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .optional(),
  }),
};

export const updateDonorSchema = {
  body: z.object({
    fullName: z.string().min(2).optional(),
    phone: z.string().min(8).optional(),
    weightKg: z.number().min(30).optional(),
    location: z
      .object({
        type: z.literal('Point').default('Point'),
        coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
      })
      .optional(),
    isAvailable: z.boolean().optional(),
    quietHours: z
      .object({
        start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
        end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
      })
      .optional(),
    lastDonationDate: z
      .string()
      .datetime()
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .optional(),
    temporaryDeferralUntil: z
      .string()
      .datetime()
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
      .optional(),
  }),
};

export const logDonationSchema = {
  body: z.object({
    donationDate: z
      .string()
      .datetime()
      .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    units: z.number().int().min(1).default(1),
    facilityName: z.string().optional(),
    notes: z.string().optional(),
  }),
};

export function createDonorRouter(
  controller: DonorController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  // All donor endpoints require authentication
  router.use(authenticateMiddleware);

  // Profile creation & self management: restricted to donors
  router.post(
    '/profile',
    requireRole('donor'),
    requireActive,
    validate(createDonorSchema),
    controller.createProfile,
  );
  router.get('/me', requireRole('donor'), controller.getMyProfile);
  router.put('/me', requireRole('donor'), validate(updateDonorSchema), controller.updateMyProfile);
  router.post(
    '/me/donations',
    requireRole('donor'),
    validate(logDonationSchema),
    controller.logDonation,
  );

  // Read donor by ID: any active authenticated user can view (ownership & privacy enforced in service)
  router.get('/:id', requireActive, controller.getDonorById);

  return router;
}
