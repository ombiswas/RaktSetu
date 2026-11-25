import type { Request, Response, NextFunction } from 'express';
import type { HospitalService } from './hospital.service.js';
import { UnauthorizedError } from '../../common/errors/app-error.js';

export class HospitalController {
  constructor(private readonly hospitalService: HospitalService) {}

  createProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const profile = await this.hospitalService.createProfile(req.user.id, req.body);
      res.status(201).json({ profile });
    } catch (err) {
      next(err);
    }
  };

  getMyProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const profile = await this.hospitalService.getMyProfile(req.user.id);
      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  };

  updateMyProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const profile = await this.hospitalService.updateMyProfile(req.user.id, req.body);
      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  };

  getHospitalById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params;
      const hospitalId = Array.isArray(id) ? id[0] : id;
      const profile = await this.hospitalService.getHospitalById(hospitalId);

      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  };
}
