import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { AnalyticsService } from './analytics.service.js';

export const dateRangeSchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  getDashboard = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = dateRangeSchema.parse(req.query);
      const data = await this.analyticsService.getDashboardAnalytics({
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      });
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  getResponseRate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = dateRangeSchema.parse(req.query);
      const data = await this.analyticsService.getResponseRate({
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      });
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  getTimeToPositive = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = dateRangeSchema.parse(req.query);
      const data = await this.analyticsService.getTimeToFirstPositive({
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      });
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  getCandidatesContacted = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const query = dateRangeSchema.parse(req.query);
      const data = await this.analyticsService.getCandidatesContactedPerFulfilment({
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      });
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  getRadiusExpansion = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = dateRangeSchema.parse(req.query);
      const data = await this.analyticsService.getRadiusExpansion({
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      });
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  getRequestsBreakdown = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = dateRangeSchema.parse(req.query);
      const data = await this.analyticsService.getRequestsBreakdown({
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      });
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  getDonorDistribution = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await this.analyticsService.getDonorDistribution();
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };

  getGeographicCoverage = async (
    _req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const data = await this.analyticsService.getGeographicCoverage();
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };
}
