import { runSimulation, type SimulationResultPayload } from './simulationEngine.js';
import { type GroundTruthSimulationConfig, DEFAULT_GROUND_TRUTH_CONFIG } from './groundTruth.js';

export interface SensitivityAnalysisResult {
  variedParameter: 'baseResponsivenessShift' | 'donorDensity' | 'noiseLevel';
  sweepValues: number[];
  runs: Array<{
    parameterValue: number;
    results: SimulationResultPayload;
  }>;
}

/**
 * Runs parameter sensitivity analysis across base response rate, donor density, and noise.
 */
export async function runSensitivityAnalysis(
  parameter: 'baseResponsivenessShift' | 'donorDensity' | 'noiseLevel',
  baseSeed: number = 2026,
): Promise<SensitivityAnalysisResult> {
  const sweepValues =
    parameter === 'baseResponsivenessShift'
      ? [-0.2, 0.0, 0.2]
      : parameter === 'donorDensity'
        ? [150, 300, 600] // varying donor count in fixed area
        : [0.2, 0.5, 0.8]; // varying noise std

  const runs: SensitivityAnalysisResult['runs'] = [];

  for (let idx = 0; idx < sweepValues.length; idx++) {
    const val = sweepValues[idx];
    const runConfig: GroundTruthSimulationConfig = {
      ...DEFAULT_GROUND_TRUTH_CONFIG,
    };

    let donorsCount = 300;

    if (parameter === 'baseResponsivenessShift') {
      runConfig.baseResponsivenessShift = val;
    } else if (parameter === 'donorDensity') {
      donorsCount = val;
    } else if (parameter === 'noiseLevel') {
      runConfig.noiseLevel = val;
    }

    const simRes = await runSimulation(
      donorsCount,
      8,
      35,
      baseSeed + idx * 777,
      runConfig,
    );

    runs.push({
      parameterValue: val,
      results: simRes,
    });
  }

  return {
    variedParameter: parameter,
    sweepValues,
    runs,
  };
}
