import type { Request, Response, NextFunction } from 'express';
import type { UserService } from './user.service.js';
import { UnauthorizedError } from '../../common/errors/app-error.js';

export class UserController {
  constructor(private readonly userService: UserService) {}

  getPendingOrganisations = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const organisations = await this.userService.getPendingOrganisations();
      res.status(200).json({ organisations });
    } catch (err) {
      next(err);
    }
  };

  approveOrganisation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const result = await this.userService.approveOrganisation(req.user.id, id);
      res.status(200).json({
        message: 'Organisation approved successfully',
        organisation: result,
      });
    } catch (err) {
      next(err);
    }
  };

  rejectOrganisation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const reason = (req.body?.reason as string | undefined) ?? undefined;
      const result = await this.userService.rejectOrganisation(req.user.id, id, reason);
      res.status(200).json({
        message: 'Organisation rejected successfully',
        organisation: result,
      });
    } catch (err) {
      next(err);
    }
  };
}
