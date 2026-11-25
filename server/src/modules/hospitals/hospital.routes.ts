import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { HospitalController } from './hospital.controller.js';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';

export const createHospitalSchema = {
  body: z.object({
    name: z.string().min(2, 'Hospital name is required'),
    registrationNumber: z.string().min(3, 'Registration number is required'),
    contactNumber: z.string().min(8, 'Contact number is required'),
    emergencyPhone: z.string().min(8, 'Emergency phone is required'),
    address: z.string().min(5, 'Address is required'),
    location: z.object({
      type: z.literal('Point').default('Point'),
      coordinates: z.tuple([
        z.number().min(-180).max(180), // Longitude
        z.number().min(-90).max(90), // Latitude
      ]),
    }),
    operatingHours: z.string().optional(),
  }),
};

export const updateHospitalSchema = {
  body: z.object({
    name: z.string().min(2).optional(),
    contactNumber: z.string().min(8).optional(),
    emergencyPhone: z.string().min(8).optional(),
    address: z.string().min(5).optional(),
    location: z
      .object({
        type: z.literal('Point').default('Point'),
        coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
      })
      .optional(),
    operatingHours: z.string().optional(),
  }),
};

export function createHospitalRouter(
  controller: HospitalController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticateMiddleware);

  // Profile creation: hospital role + active status required
  router.post(
    '/profile',
    requireRole('hospital'),
    requireActive,
    validate(createHospitalSchema),
    controller.createProfile,
  );

  router.get('/me', requireRole('hospital'), controller.getMyProfile);
  router.put(
    '/me',
    requireRole('hospital'),
    requireActive,
    validate(updateHospitalSchema),
    controller.updateMyProfile,
  );

  // Read hospital by ID
  router.get('/:id', requireActive, controller.getHospitalById);

  return router;
}
