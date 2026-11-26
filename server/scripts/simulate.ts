#!/usr/bin/env node
/**
 * RaktSetu Section 5.1 Simulation Runner CLI
 * Executes reproducible multi-strategy simulation on synthetic donor-hospital interactions,
 * exports results to JSON and CSV artifacts, and prints statistical comparison tables.
 */

import fs from 'node:fs';
import path from 'node:path';
import { runSimulation } from '../src/modules/experiments/domain/simulationEngine.js';
import { runSensitivityAnalysis } from '../src/modules/experiments/domain/sensitivityRunner.js';
import { DEFAULT_GROUND_TRUTH_CONFIG } from '../src/modules/experiments/domain/groundTruth.js';

async function main() {
  const seed = 1337;
  const numDonors = 300;
  const numHospitals = 10;
  const numRequests = 50;

  console.log('='.repeat(78));
  console.log(' RaktSetu Evaluation 5.1: Comparative Simulation Across Matching Strategies');
  console.log('='.repeat(78));
  console.log(`[Config] Seed: ${seed} | Donors: ${numDonors} | Hospitals: ${numHospitals} | Requests: ${numRequests}`);
  console.log(`[Status] Generating reproducible universe and executing strategies...\n`);

  const results = await runSimulation(
    numDonors,
    numHospitals,
    numRequests,
    seed,
    DEFAULT_GROUND_TRUTH_CONFIG,
  );

  console.log('------------------------------------------------------------------------------');
  console.log(' STRATEGY COMPARISON SUMMARY (Mean with Bootstrap 95% Confidence Intervals)');
  console.log('------------------------------------------------------------------------------');

  const tableData = Object.entries(results.summaries).map(([strat, s]) => ({
    Strategy: strat.toUpperCase(),
    'Candidates (95% CI)': `${s.candidatesContacted.mean} [${s.candidatesContacted.ciLower}, ${s.candidatesContacted.ciUpper}]`,
    'Response % (95% CI)': `${s.responseRate.mean}% [${s.responseRate.ciLower}%, ${s.responseRate.ciUpper}%]`,
    'Time to Suff (min)': `${s.timeToSufficientResponsesMinutes.mean} [${s.timeToSufficientResponsesMinutes.ciLower}, ${s.timeToSufficientResponsesMinutes.ciUpper}]`,
    'Fulfilment %': `${s.fulfilmentRate.mean}% [${s.fulfilmentRate.ciLower}%, ${s.fulfilmentRate.ciUpper}%]`,
    'Mean Dist (km)': `${s.meanDistanceKm.mean} km`,
  }));

  console.table(tableData);

  console.log('\n------------------------------------------------------------------------------');
  console.log(' PAIRED COMPARISON AGAINST BASELINE (Relative Difference & p-value)');
  console.log('------------------------------------------------------------------------------');

  for (const [strat, s] of Object.entries(results.summaries)) {
    if (s.pairedAgainstBaseline) {
      console.log(`\n[${strat.toUpperCase()} vs BASELINE]:`);
      for (const [metric, p] of Object.entries(s.pairedAgainstBaseline)) {
        console.log(
          `  - ${metric.padEnd(25)}: Diff: ${p.absoluteDiff > 0 ? '+' : ''}${p.absoluteDiff} (${p.relativeDiffPercent > 0 ? '+' : ''}${p.relativeDiffPercent}%) | 95% CI: [${p.ciDifference[0]}, ${p.ciDifference[1]}] | p-val: ${p.pValuePaired}`,
        );
      }
    }
  }

  console.log('\n' + '-'.repeat(78));
  console.log(`[Limitations]: ${results.limitations}`);
  console.log('-'.repeat(78));

  // Run sensitivity sweep
  console.log('\n[Status] Running sensitivity analysis on donor density...');
  const sensitivityDensity = await runSensitivityAnalysis('donorDensity', seed);
  console.log(`[Sensitivity] Tested donor densities: ${sensitivityDensity.sweepValues.join(', ')}`);

  // Export to artifacts directory / local exports
  const exportDir = path.resolve(process.cwd(), 'reports');
  if (!fs.existsSync(exportDir)) {
    fs.mkdirSync(exportDir, { recursive: true });
  }

  const jsonPath = path.join(exportDir, 'simulation-results.json');
  fs.writeFileSync(jsonPath, JSON.stringify(results, null, 2), 'utf-8');
  console.log(`[Export] Full JSON results written to: ${jsonPath}`);

  // Build CSV
  const csvHeaders = [
    'Strategy',
    'Candidates_Mean',
    'Candidates_CI_Lower',
    'Candidates_CI_Upper',
    'Response_Rate_Mean',
    'Response_Rate_CI_Lower',
    'Response_Rate_CI_Upper',
    'Time_To_Suff_Mins_Mean',
    'Time_To_Suff_Mins_CI_Lower',
    'Time_To_Suff_Mins_CI_Upper',
    'Fulfilment_Rate_Mean',
    'Fulfilment_Rate_CI_Lower',
    'Fulfilment_Rate_CI_Upper',
    'Mean_Distance_Km',
  ];

  const csvRows = [csvHeaders.join(',')];
  for (const [strat, s] of Object.entries(results.summaries)) {
    csvRows.push(
      [
        strat,
        s.candidatesContacted.mean,
        s.candidatesContacted.ciLower,
        s.candidatesContacted.ciUpper,
        s.responseRate.mean,
        s.responseRate.ciLower,
        s.responseRate.ciUpper,
        s.timeToSufficientResponsesMinutes.mean,
        s.timeToSufficientResponsesMinutes.ciLower,
        s.timeToSufficientResponsesMinutes.ciUpper,
        s.fulfilmentRate.mean,
        s.fulfilmentRate.ciLower,
        s.fulfilmentRate.ciUpper,
        s.meanDistanceKm.mean,
      ].join(','),
    );
  }

  const csvPath = path.join(exportDir, 'simulation-results.csv');
  fs.writeFileSync(csvPath, csvRows.join('\n'), 'utf-8');
  console.log(`[Export] Summary CSV written to: ${csvPath}`);
  console.log('='.repeat(78));
}

main().catch((err) => {
  console.error('[Error] Simulation failed:', err);
  process.exit(1);
});
