import type { ExperimentRepositoryPort } from './experiment.repository.js';
import { runSimulation, type SimulationResultPayload } from './domain/simulationEngine.js';
import { runSensitivityAnalysis, type SensitivityAnalysisResult } from './domain/sensitivityRunner.js';
import { DEFAULT_GROUND_TRUTH_CONFIG, type GroundTruthSimulationConfig } from './domain/groundTruth.js';
import type { IExperimentRecord } from './experiment.model.js';

export class ExperimentService {
  constructor(private readonly repository: ExperimentRepositoryPort) {}

  async executeAndPersistSimulation(options: {
    seed?: number;
    numDonors?: number;
    numHospitals?: number;
    numRequests?: number;
    config?: Partial<GroundTruthSimulationConfig>;
  } = {}): Promise<IExperimentRecord> {
    const seed = options.seed ?? 1337;
    const numDonors = options.numDonors ?? 300;
    const numHospitals = options.numHospitals ?? 10;
    const numRequests = options.numRequests ?? 50;
    const groundTruthConfig: GroundTruthSimulationConfig = {
      ...DEFAULT_GROUND_TRUTH_CONFIG,
      ...(options.config || {}),
    };

    const results = await runSimulation(
      numDonors,
      numHospitals,
      numRequests,
      seed,
      groundTruthConfig,
    );

    const record = await this.repository.saveExperimentRun({
      name: 'strategy-comparison-v1',
      seed,
      algorithmVersion: '1.0.0',
      modelVersion: 'sim-predictor-v1',
      config: {
        numDonors,
        numHospitals,
        numRequests,
        groundTruthConfig,
      },
      results,
    });

    return record;
  }

  async getLatestSimulationResults(): Promise<SimulationResultPayload> {
    const record = await this.repository.findLatestRun('strategy-comparison-v1');
    if (record) {
      return record.results;
    }
    // If no run saved yet, generate and save deterministic baseline run
    const newRecord = await this.executeAndPersistSimulation({ seed: 1337 });
    return newRecord.results;
  }

  async getSensitivityResults(
    parameter: 'baseResponsivenessShift' | 'donorDensity' | 'noiseLevel',
    seed: number = 2026,
  ): Promise<SensitivityAnalysisResult> {
    return runSensitivityAnalysis(parameter, seed);
  }

  exportToCSV(results: SimulationResultPayload): string {
    const headers = [
      'Strategy',
      'Candidates Contacted (Mean)',
      'Candidates Contacted (95% CI Lower)',
      'Candidates Contacted (95% CI Upper)',
      'Response Rate % (Mean)',
      'Response Rate % (95% CI Lower)',
      'Response Rate % (95% CI Upper)',
      'Time to First Pos Mins (Mean)',
      'Time to Suff Pos Mins (Mean)',
      'Fulfilment Rate % (Mean)',
      'Fulfilment Rate % (95% CI Lower)',
      'Fulfilment Rate % (95% CI Upper)',
      'Mean Distance Km',
      'Radius Expansions Mean',
    ];

    const rows: string[] = [headers.join(',')];

    for (const [strat, summary] of Object.entries(results.summaries)) {
      rows.push(
        [
          strat,
          summary.candidatesContacted.mean,
          summary.candidatesContacted.ciLower,
          summary.candidatesContacted.ciUpper,
          summary.responseRate.mean,
          summary.responseRate.ciLower,
          summary.responseRate.ciUpper,
          summary.timeToFirstPositiveMinutes.mean,
          summary.timeToSufficientResponsesMinutes.mean,
          summary.fulfilmentRate.mean,
          summary.fulfilmentRate.ciLower,
          summary.fulfilmentRate.ciUpper,
          summary.meanDistanceKm.mean,
          summary.radiusExpansionFrequency.mean,
        ].join(','),
      );
    }

    return rows.join('\n');
  }
}
