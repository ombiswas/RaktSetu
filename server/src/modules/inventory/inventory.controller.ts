import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { InventoryService } from './inventory.service.js';
import type { HospitalRepositoryPort } from '../hospitals/hospital.repository.js';
import { UnauthorizedError, ForbiddenError } from '../../common/errors/app-error.js';

export const recordMovementSchema = z.object({
  bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']),
  component: z.enum(['whole_blood', 'prbc', 'platelets', 'ffp']),
  movementType: z.enum(['in', 'out', 'expired', 'adjustment']),
  units: z.coerce.number().int().refine((val) => val !== 0, {
    message: 'Units must be a non-zero integer',
  }),
  batchNumber: z.string().trim().optional(),
  expiryDate: z.string().datetime().optional(),
  referenceId: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const setThresholdSchema = z.object({
  bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']),
  component: z.enum(['whole_blood', 'prbc', 'platelets', 'ffp']),
  threshold: z.coerce.number().int().min(0, {
    message: 'Threshold must be a non-negative integer',
  }),
});

export const ledgerFilterSchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  movementType: z.enum(['in', 'out', 'expired', 'adjustment']).optional(),
  bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']).optional(),
  component: z.enum(['whole_blood', 'prbc', 'platelets', 'ffp']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  facilityId: z.string().optional(),
});

export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly hospitalRepository: HospitalRepositoryPort,
  ) {}

  private async resolveFacilityId(req: Request): Promise<string> {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    // Admins can query or manage any facility by query param
    if (req.user.role === 'admin' && req.query.facilityId) {
      return req.query.facilityId as string;
    }

    const hospital = await this.hospitalRepository.findByUserId(req.user.id);
    if (!hospital) {
      throw new ForbiddenError('Hospital or blood bank facility profile required');
    }
    return hospital._id.toString();
  }

  getSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const facilityId = await this.resolveFacilityId(req);
      const summary = await this.inventoryService.getInventorySummary(facilityId);
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  };

  getLedger = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const facilityId = await this.resolveFacilityId(req);
      const query = ledgerFilterSchema.parse(req.query);

      const result = await this.inventoryService.getLedgerHistory(facilityId, {
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
        movementType: query.movementType,
        bloodGroup: query.bloodGroup,
        component: query.component,
        page: query.page,
        limit: query.limit,
      });

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  recordMovement = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const facilityId = await this.resolveFacilityId(req);
      const parsedBody = recordMovementSchema.parse(req.body);

      const result = await this.inventoryService.recordMovement(facilityId, req.user!.id, {
        ...parsedBody,
        expiryDate: parsedBody.expiryDate ? new Date(parsedBody.expiryDate) : undefined,
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  };

  setThreshold = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const facilityId = await this.resolveFacilityId(req);
      const parsedBody = setThresholdSchema.parse(req.body);

      const result = await this.inventoryService.setThreshold(
        facilityId,
        parsedBody.bloodGroup,
        parsedBody.component,
        parsedBody.threshold,
      );

      res.status(200).json({ success: true, stock: result });
    } catch (err) {
      next(err);
    }
  };
}
