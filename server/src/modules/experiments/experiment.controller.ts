import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ExperimentService } from './experiment.service.js';

const runSimSchema = z.object({
  seed: z.coerce.number().int().default(1337),
  numDonors: z.coerce.number().int().min(50).max(2000).default(300),
  numHospitals: z.coerce.number().int().min(1).max(50).default(10),
  numRequests: z.coerce.number().int().min(5).max(500).default(50),
});

const sensitivityQuerySchema = z.object({
  parameter: z.enum(['baseResponsivenessShift', 'donorDensity', 'noiseLevel']).default('baseResponsivenessShift'),
  seed: z.coerce.number().int().default(2026),
});

export class ExperimentController {
  constructor(private readonly service: ExperimentService) {}

  getResults = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const results = await this.service.getLatestSimulationResults();
      res.status(200).json(results);
    } catch (err) {
      next(err);
    }
  };

  runSimulation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const params = runSimSchema.parse(req.body || {});
      const record = await this.service.executeAndPersistSimulation(params);
      res.status(201).json(record.results);
    } catch (err) {
      next(err);
    }
  };

  getSensitivity = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { parameter, seed } = sensitivityQuerySchema.parse(req.query);
      const results = await this.service.getSensitivityResults(parameter, seed);
      res.status(200).json(results);
    } catch (err) {
      next(err);
    }
  };

  exportCSV = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const results = await this.service.getLatestSimulationResults();
      const csv = this.service.exportToCSV(results);

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="simulation-results.csv"');
      res.status(200).send(csv);
    } catch (err) {
      next(err);
    }
  };
}
