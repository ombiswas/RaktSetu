import { SeededPRNG } from './prng.js';

export interface ConfidenceInterval {
  mean: number;
  ciLower: number;
  ciUpper: number;
}

export interface PairedComparisonResult {
  metricName: string;
  baselineMean: number;
  strategyMean: number;
  absoluteDiff: number;
  relativeDiffPercent: number;
  pValuePaired: number;
  ciDifference: [number, number]; // [lower, upper]
}

/**
 * Error function approximation (Abramowitz and Stegun 7.1.26).
 */
export function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const a = Math.abs(x);

  const p = 0.3275911;
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;

  const t = 1.0 / (1.0 + p * a);
  const y = 1.0 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-a * a);

  return sign * y;
}

export function erfc(x: number): number {
  return 1.0 - erf(x);
}
export function computeBootstrapCI(
  values: number[],
  seed: number = 42,
  bResamples: number = 1000,
): ConfidenceInterval {
  if (values.length === 0) {
    return { mean: 0, ciLower: 0, ciUpper: 0 };
  }

  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;

  if (n === 1) {
    return { mean, ciLower: mean, ciUpper: mean };
  }

  const prng = new SeededPRNG(seed);
  const bootMeans: number[] = new Array(bResamples);

  for (let b = 0; b < bResamples; b++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const idx = prng.nextInt(0, n - 1);
      sum += values[idx];
    }
    bootMeans[b] = sum / n;
  }

  bootMeans.sort((a, b) => a - b);

  // 2.5th and 97.5th percentiles
  const lowerIdx = Math.floor(0.025 * bResamples);
  const upperIdx = Math.floor(0.975 * bResamples);

  return {
    mean: Math.round(mean * 1000) / 1000,
    ciLower: Math.round(bootMeans[lowerIdx] * 1000) / 1000,
    ciUpper: Math.round(bootMeans[upperIdx] * 1000) / 1000,
  };
}

/**
 * Computes paired comparison between a strategy and the baseline across the identical request instances.
 */
export function computePairedComparison(
  baselineValues: number[],
  strategyValues: number[],
  seed: number = 42,
): PairedComparisonResult {
  const n = baselineValues.length;
  if (n === 0 || n !== strategyValues.length) {
    throw new Error('Mismatched or empty series for paired comparison');
  }

  const baseMean = baselineValues.reduce((a, b) => a + b, 0) / n;
  const stratMean = strategyValues.reduce((a, b) => a + b, 0) / n;
  const absDiff = stratMean - baseMean;
  const relDiff = baseMean !== 0 ? (absDiff / baseMean) * 100 : 0;

  // Differences d_i = strat_i - base_i
  const diffs = strategyValues.map((v, i) => v - baselineValues[i]);
  const diffMean = diffs.reduce((a, b) => a + b, 0) / n;
  const diffVar = diffs.reduce((a, b) => a + (b - diffMean) ** 2, 0) / Math.max(1, n - 1);
  const diffStd = Math.sqrt(diffVar);
  const seDiff = diffStd / Math.sqrt(n);

  // Approximate paired t-statistic and two-sided p-value
  const tStat = seDiff > 0 ? diffMean / seDiff : 0;
  // Normal CDF approximation for two-tailed p-value
  const z = Math.abs(tStat);
  const pApprox = erfc(z / Math.SQRT2);

  // Bootstrap CI on difference
  const diffCI = computeBootstrapCI(diffs, seed);

  return {
    metricName: '',
    baselineMean: Math.round(baseMean * 1000) / 1000,
    strategyMean: Math.round(stratMean * 1000) / 1000,
    absoluteDiff: Math.round(absDiff * 1000) / 1000,
    relativeDiffPercent: Math.round(relDiff * 100) / 100,
    pValuePaired: Math.max(0.0001, Math.min(1.0, Math.round(pApprox * 10000) / 10000)),
    ciDifference: [diffCI.ciLower, diffCI.ciUpper],
  };
}
