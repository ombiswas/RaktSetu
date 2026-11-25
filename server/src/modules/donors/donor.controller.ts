import type { Request, Response, NextFunction } from 'express';
import type { DonorService } from './donor.service.js';
import { UnauthorizedError } from '../../common/errors/app-error.js';

export class DonorController {
  constructor(private readonly donorService: DonorService) {}

  createProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const profile = await this.donorService.createProfile(req.user.id, {
        ...req.body,
        dateOfBirth: new Date(req.body.dateOfBirth),
        lastDonationDate: req.body.lastDonationDate
          ? new Date(req.body.lastDonationDate)
          : undefined,
        temporaryDeferralUntil: req.body.temporaryDeferralUntil
          ? new Date(req.body.temporaryDeferralUntil)
          : undefined,
      });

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

      const profile = await this.donorService.getMyProfile(req.user.id);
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

      const profile = await this.donorService.updateMyProfile(req.user.id, {
        ...req.body,
        lastDonationDate: req.body.lastDonationDate
          ? new Date(req.body.lastDonationDate)
          : undefined,
        temporaryDeferralUntil: req.body.temporaryDeferralUntil
          ? new Date(req.body.temporaryDeferralUntil)
          : undefined,
      });

      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  };

  logDonation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const profile = await this.donorService.logDonation(req.user.id, {
        ...req.body,
        donationDate: new Date(req.body.donationDate),
      });

      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  };

  getDonorById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const { id } = req.params;
      const donorId = Array.isArray(id) ? id[0] : id;
      const profile = await this.donorService.getDonorById(req.user.id, donorId);

      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  };
}
