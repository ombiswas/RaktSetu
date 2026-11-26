import type { Request, Response, NextFunction } from 'express';
import type { BloodRequestService, ListBloodRequestsQuery } from './blood-request.service.js';
import type { MatchingEngineService } from '../matching/matching-engine.service.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { RequestUrgency } from './domain/events.js';
import type { RequestStatus } from './domain/requestStateMachine.js';
import { UnauthorizedError, ValidationError } from '../../common/errors/app-error.js';

export class BloodRequestController {
  constructor(
    private readonly bloodRequestService: BloodRequestService,
    private readonly matchingEngineService?: MatchingEngineService,
  ) {}

  createRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const idempotencyKey =
        (req.headers['idempotency-key'] as string | undefined) ??
        (req.headers['Idempotency-Key'] as string | undefined);

      if (!idempotencyKey || !idempotencyKey.trim()) {
        throw new ValidationError('Idempotency-Key header is required');
      }

      const request = await this.bloodRequestService.createRequest(
        req.user.id,
        idempotencyKey.trim(),
        req.body,
      );

      res.status(201).json({ request });
    } catch (err) {
      next(err);
    }
  };

  listRequests = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const query: ListBloodRequestsQuery = {
        status:
          typeof req.query.status === 'string'
            ? (req.query.status as RequestStatus)
            : undefined,
        bloodGroup:
          typeof req.query.bloodGroup === 'string'
            ? (req.query.bloodGroup as BloodGroup)
            : undefined,
        urgency:
          typeof req.query.urgency === 'string'
            ? (req.query.urgency as RequestUrgency)
            : undefined,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      };

      const result = await this.bloodRequestService.listRequests(req.user.id, query);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  getRequestById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const request = await this.bloodRequestService.getRequestById(req.user.id, id);
      res.status(200).json({ request });
    } catch (err) {
      next(err);
    }
  };

  cancelRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const request = await this.bloodRequestService.cancelRequest(req.user.id, id);
      res.status(200).json({ message: 'Blood request cancelled successfully', request });
    } catch (err) {
      next(err);
    }
  };

  closeRequest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }

      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const request = await this.bloodRequestService.closeRequest(req.user.id, id);
      res.status(200).json({ message: 'Blood request closed successfully', request });
    } catch (err) {
      next(err);
    }
  };

  getMatchRuns = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required');
      }
      if (!this.matchingEngineService) {
        res.status(200).json({ matchRuns: [] });
        return;
      }

      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const matchRuns = await this.matchingEngineService.getMatchRunsForRequest(
        req.user.id,
        id,
        req.user.role,
      );
      res.status(200).json({ matchRuns });
    } catch (err) {
      next(err);
    }
  };
}
