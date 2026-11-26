import { SeededPRNG } from './prng.js';
import {
  evaluateDonorResponse,
  type LatentDonorTraits,
  type GroundTruthSimulationConfig,
  DEFAULT_GROUND_TRUTH_CONFIG,
} from './groundTruth.js';
import {
  computeBootstrapCI,
  computePairedComparison,
  type ConfidenceInterval,
  type PairedComparisonResult,
} from './metrics.js';
import type { BloodGroup } from '../../matching/domain/bloodGroups.js';
import { DEFAULT_ELIGIBILITY_POLICY } from '../../matching/domain/eligibility.js';
import {
  type CandidateDonor,
  type MatchingRequestInput,
  type MatchingConfig,
  ProximityBaselineStrategy,
  GeoOnlyStrategy,
  HybridStrategy,
  MlOnlyStrategy,
} from '../../matching/domain/ranking.js';
import type {
  ResponsePredictorPort,
  PredictorBatchResponse,
} from '../../matching/ports/response-predictor.port.js';
import type { PreNotificationFeatureVector } from '../../matching/domain/features.builder.js';

const BLOOD_GROUPS: BloodGroup[] = ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'];

export interface SimulatedHospital {
  hospitalId: string;
  name: string;
  location: { lat: number; lng: number };
}

export interface SimulatedRequest {
  requestId: string;
  hospitalId: string;
  bloodGroup: BloodGroup;
  urgency: 'critical' | 'urgent' | 'standard';
  unitsNeeded: number;
  location: { lat: number; lng: number };
  neededBy: Date;
  createdAt: Date;
}

export interface StrategyRequestEvaluation {
  candidatesContacted: number;
  responseRate: number; // accepted / contacted
  timeToFirstPositiveSeconds: number | null;
  timeToSufficientResponsesSeconds: number | null;
  fulfilled: boolean; // sufficient responses within expiry window
  meanDistanceKm: number;
  medianDistanceKm: number;
  radiusExpansions: number;
}

export interface StrategySummaryMetrics {
  strategyName: string;
  candidatesContacted: ConfidenceInterval;
  responseRate: ConfidenceInterval;
  timeToFirstPositiveMinutes: ConfidenceInterval;
  timeToSufficientResponsesMinutes: ConfidenceInterval;
  fulfilmentRate: ConfidenceInterval;
  meanDistanceKm: ConfidenceInterval;
  medianDistanceKm: ConfidenceInterval;
  radiusExpansionFrequency: ConfidenceInterval;
  pairedAgainstBaseline?: Record<string, PairedComparisonResult>;
}

export interface SimulationResultPayload {
  seed: number;
  timestamp: string;
  numDonors: number;
  numHospitals: number;
  numRequests: number;
  config: GroundTruthSimulationConfig;
  limitations: string;
  summaries: Record<string, StrategySummaryMetrics>;
  requestLevelData: Array<{
    requestId: string;
    bloodGroup: BloodGroup;
    urgency: string;
    resultsByStrategy: Record<string, StrategyRequestEvaluation>;
  }>;
}

// Great circle Haversine distance in metres
export function calculateHaversineDistanceMetres(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Creates reproducible synthetic universe: donors, hospitals, and requests generated ONCE.
 */
export function generateSyntheticUniverse(
  numDonors: number,
  numHospitals: number,
  numRequests: number,
  seed: number,
): {
  donors: LatentDonorTraits[];
  hospitals: SimulatedHospital[];
  requests: SimulatedRequest[];
} {
  const prng = new SeededPRNG(seed);

  // Geographic anchor (e.g. National Capital Region / Urban center ~28.6 lat, 77.2 lng)
  const centerLat = 28.6139;
  const centerLng = 77.2090;
  const cityRadiusDegrees = 0.25; // ~25-30 km radius

  // 1. Generate Hospitals
  const hospitals: SimulatedHospital[] = [];
  for (let i = 0; i < numHospitals; i++) {
    hospitals.push({
      hospitalId: `hosp-${i + 1}`,
      name: `Apex Medical Center #${i + 1}`,
      location: {
        lat: centerLat + (prng.next() - 0.5) * cityRadiusDegrees,
        lng: centerLng + (prng.next() - 0.5) * cityRadiusDegrees,
      },
    });
  }

  // 2. Generate Donors with Latent Traits
  const donors: LatentDonorTraits[] = [];
  for (let i = 0; i < numDonors; i++) {
    const bg = BLOOD_GROUPS[prng.nextInt(0, BLOOD_GROUPS.length - 1)];
    donors.push({
      donorId: `donor-${i + 1}`,
      bloodGroup: bg,
      altruism: prng.next(), // unobserved
      fatigueResistance: prng.next(), // unobserved
      transportReadiness: prng.next(), // unobserved
      baseResponseRate: 0.2 + 0.6 * prng.next(), // observed historical
      location: {
        lat: centerLat + (prng.next() - 0.5) * cityRadiusDegrees * 1.5,
        lng: centerLng + (prng.next() - 0.5) * cityRadiusDegrees * 1.5,
      },
      weightKg: 50 + prng.nextInt(0, 45),
      sex: prng.next() > 0.4 ? 'male' : 'female',
      isAvailable: true,
      daysSinceLastDonation: prng.nextInt(95, 400),
      donationsLast12m: prng.nextInt(0, 4),
      pastNotifications7d: prng.nextInt(0, 5),
    });
  }

  // 3. Generate Emergency Requests
  const urgencies: Array<'critical' | 'urgent' | 'standard'> = ['critical', 'urgent', 'standard'];
  const requests: SimulatedRequest[] = [];
  for (let i = 0; i < numRequests; i++) {
    const hosp = hospitals[prng.nextInt(0, hospitals.length - 1)];
    const bg = BLOOD_GROUPS[prng.nextInt(0, BLOOD_GROUPS.length - 1)];
    const urgency = urgencies[prng.nextInt(0, urgencies.length - 1)];

    const createdAt = new Date('2026-06-01T10:00:00Z');
    createdAt.setMinutes(createdAt.getMinutes() + i * 25);
    const neededBy = new Date(createdAt.getTime() + 120 * 60 * 1000); // 2-hour window

    requests.push({
      requestId: `req-${i + 1}`,
      hospitalId: hosp.hospitalId,
      bloodGroup: bg,
      urgency,
      unitsNeeded: 2,
      location: { ...hosp.location },
      neededBy,
      createdAt,
    });
  }

  return { donors, hospitals, requests };
}

/**
 * Predictor adapter for simulation running with trained heuristic / logistic proxy.
 */
export class SimulatedResponsePredictor implements ResponsePredictorPort {
  async predict(instances: PreNotificationFeatureVector[]): Promise<PredictorBatchResponse> {
    const predictions = instances.map((row) => {
      const pastRate = row.past_response_rate ?? 0.35;
      const distanceKm = row.distance_km ?? 5.0;
      const urgency = row.urgency;
      const urgMult = urgency === 'critical' ? 1.2 : urgency === 'urgent' ? 1.05 : 0.9;

      // Model's pre-notification estimate (cannot see latent altruism/fatigue resistance)
      const p = Math.max(
        0.05,
        Math.min(0.95, (pastRate * 0.7 + 0.15) * urgMult * Math.exp(-distanceKm / 35.0)),
      );

      return {
        donor_id: row.donor_id,
        probability: Math.round(p * 1000) / 1000,
        calibrated: true,
      };
    });

    return {
      model_version: 'sim-predictor-v1',
      feature_schema_version: 'v1',
      predictions,
    };
  }
}

/**
 * Executes multi-strategy simulation on identical inputs.
 */
export async function runSimulation(
  numDonors: number = 300,
  numHospitals: number = 10,
  numRequests: number = 50,
  seed: number = 1337,
  config: GroundTruthSimulationConfig = DEFAULT_GROUND_TRUTH_CONFIG,
): Promise<SimulationResultPayload> {
  const { donors, requests } = generateSyntheticUniverse(
    numDonors,
    numHospitals,
    numRequests,
    seed,
  );

  const predictor = new SimulatedResponsePredictor();
  const baselineStrategy = new ProximityBaselineStrategy();
  const geoOnlyStrategy = new GeoOnlyStrategy();
  const mlOnlyStrategy = new MlOnlyStrategy(predictor);
  const hybridStrategy = new HybridStrategy(predictor);

  const strategies = [
    { name: 'baseline', instance: baselineStrategy },
    { name: 'geo_only', instance: geoOnlyStrategy },
    { name: 'ml_only', instance: mlOnlyStrategy },
    { name: 'hybrid', instance: hybridStrategy },
  ];

  const matchingConfig: MatchingConfig = {
    minCandidates: 10,
    radiusStepsMetres: [5000, 10000, 15000, 25000],
    policySnapshot: { ...DEFAULT_ELIGIBILITY_POLICY },
  };

  const resultsByStrategyAccumulator: Record<string, StrategyRequestEvaluation[]> = {
    baseline: [],
    geo_only: [],
    ml_only: [],
    hybrid: [],
  };

  const requestLevelData: SimulationResultPayload['requestLevelData'] = [];

  // Evaluate each request across all strategies identically
  for (let rIdx = 0; rIdx < requests.length; rIdx++) {
    const req = requests[rIdx];

    // Filter eligible candidates for this request (compatible group & available)
    const eligibleDonors = donors.filter((d) => d.bloodGroup === req.bloodGroup && d.isAvailable);

    const candidateDonors: CandidateDonor[] = eligibleDonors.map((d) => {
      const distMetres = calculateHaversineDistanceMetres(
        req.location.lat,
        req.location.lng,
        d.location.lat,
        d.location.lng,
      );
      return {
        donorId: d.donorId,
        bloodGroup: d.bloodGroup,
        location: {
          type: 'Point',
          coordinates: [d.location.lng, d.location.lat],
        },
        distanceMetres: Math.round(distMetres),
        dateOfBirth: new Date('1990-01-01'),
        sex: d.sex,
        weightKg: d.weightKg,
        isAvailable: true,
        estimatedTravelMinutes: Math.round((distMetres / 1000) * 2.5), // ~24 km/h urban speed
        pastResponseRate: d.baseResponseRate,
        pastNotifications7d: d.pastNotifications7d,
        donationHistory: [],
      };
    });

    const matchingRequest: MatchingRequestInput = {
      requestId: req.requestId,
      hospitalId: req.hospitalId,
      bloodGroup: req.bloodGroup,
      component: 'whole_blood',
      unitsNeeded: req.unitsNeeded,
      urgency: req.urgency,
      location: {
        type: 'Point',
        coordinates: [req.location.lng, req.location.lat],
      },
      neededBy: req.neededBy,
      createdAt: req.createdAt,
    };

    const perRequestResults: Record<string, StrategyRequestEvaluation> = {};

    for (const strat of strategies) {
      // Deterministic PRNG seed per request and candidate evaluation to guarantee identically distributed response rolls
      const reqPrng = new SeededPRNG(seed + rIdx * 1000 + 42);

      let ranked = await strat.instance.rank(candidateDonors, matchingRequest, matchingConfig);
      if (!Array.isArray(ranked)) {
        ranked = ranked.rankedCandidates;
      }

      // Simulate step-wise notification dispatch
      let positivesCount = 0;
      let contactedCount = 0;
      const contactedDistancesKm: number[] = [];
      let firstPositiveDelay: number | null = null;
      let sufficientResponsesDelay: number | null = null;
      let radiusExpansions = 0;

      const expirySeconds = config.expiryWindowMinutes * 60;

      for (let cIdx = 0; cIdx < ranked.length; cIdx++) {
        const candidate = ranked[cIdx];
        const donorData = donors.find((d) => d.donorId === candidate.donorId);
        if (!donorData) continue;

        contactedCount++;
        const distKm = candidate.distanceMetres / 1000;
        contactedDistancesKm.push(distKm);

        if (candidate.distanceMetres > 5000 && radiusExpansions === 0) radiusExpansions = 1;
        if (candidate.distanceMetres > 10000 && radiusExpansions === 1) radiusExpansions = 2;
        if (candidate.distanceMetres > 15000 && radiusExpansions === 2) radiusExpansions = 3;

        const outcome = evaluateDonorResponse(donorData, distKm, req.urgency, reqPrng, config);

        if (outcome.responded && outcome.responseDelaySeconds <= expirySeconds) {
          positivesCount++;
          if (firstPositiveDelay === null || outcome.responseDelaySeconds < firstPositiveDelay) {
            firstPositiveDelay = outcome.responseDelaySeconds;
          }

          if (positivesCount >= req.unitsNeeded && sufficientResponsesDelay === null) {
            sufficientResponsesDelay = outcome.responseDelaySeconds;
            break; // Reached required units
          }
        }
      }

      const meanDist =
        contactedDistancesKm.length > 0
          ? contactedDistancesKm.reduce((a, b) => a + b, 0) / contactedDistancesKm.length
          : 0;

      const sortedDists = [...contactedDistancesKm].sort((a, b) => a - b);
      const medianDist =
        sortedDists.length > 0 ? sortedDists[Math.floor(sortedDists.length / 2)] : 0;

      const evalResult: StrategyRequestEvaluation = {
        candidatesContacted: contactedCount,
        responseRate: contactedCount > 0 ? (positivesCount / contactedCount) * 100 : 0,
        timeToFirstPositiveSeconds: firstPositiveDelay,
        timeToSufficientResponsesSeconds: sufficientResponsesDelay,
        fulfilled: positivesCount >= req.unitsNeeded,
        meanDistanceKm: Math.round(meanDist * 10) / 10,
        medianDistanceKm: Math.round(medianDist * 10) / 10,
        radiusExpansions,
      };

      perRequestResults[strat.name] = evalResult;
      resultsByStrategyAccumulator[strat.name].push(evalResult);
    }

    requestLevelData.push({
      requestId: req.requestId,
      bloodGroup: req.bloodGroup,
      urgency: req.urgency,
      resultsByStrategy: perRequestResults,
    });
  }

  // 4. Compute aggregate metrics with Bootstrap 95% Confidence Intervals
  const summaries: Record<string, StrategySummaryMetrics> = {};
  const baselineList = resultsByStrategyAccumulator['baseline'];

  for (const strat of strategies) {
    const list = resultsByStrategyAccumulator[strat.name];

    const contactedList = list.map((l) => l.candidatesContacted);
    const respRateList = list.map((l) => l.responseRate);
    const tFirstList = list.map((l) => (l.timeToFirstPositiveSeconds !== null ? l.timeToFirstPositiveSeconds / 60 : config.expiryWindowMinutes));
    const tSuffList = list.map((l) => (l.timeToSufficientResponsesSeconds !== null ? l.timeToSufficientResponsesSeconds / 60 : config.expiryWindowMinutes));
    const fulfilledList = list.map((l) => (l.fulfilled ? 100 : 0));
    const meanDistList = list.map((l) => l.meanDistanceKm);
    const medDistList = list.map((l) => l.medianDistanceKm);
    const expansionsList = list.map((l) => l.radiusExpansions);

    const summary: StrategySummaryMetrics = {
      strategyName: strat.name,
      candidatesContacted: computeBootstrapCI(contactedList, seed + 1),
      responseRate: computeBootstrapCI(respRateList, seed + 2),
      timeToFirstPositiveMinutes: computeBootstrapCI(tFirstList, seed + 3),
      timeToSufficientResponsesMinutes: computeBootstrapCI(tSuffList, seed + 4),
      fulfilmentRate: computeBootstrapCI(fulfilledList, seed + 5),
      meanDistanceKm: computeBootstrapCI(meanDistList, seed + 6),
      medianDistanceKm: computeBootstrapCI(medDistList, seed + 7),
      radiusExpansionFrequency: computeBootstrapCI(expansionsList, seed + 8),
    };

    if (strat.name !== 'baseline') {
      summary.pairedAgainstBaseline = {
        candidatesContacted: computePairedComparison(
          baselineList.map((b) => b.candidatesContacted),
          contactedList,
          seed + 10,
        ),
        timeToSufficientMinutes: computePairedComparison(
          baselineList.map((b) => (b.timeToSufficientResponsesSeconds !== null ? b.timeToSufficientResponsesSeconds / 60 : config.expiryWindowMinutes)),
          tSuffList,
          seed + 11,
        ),
        fulfilmentRate: computePairedComparison(
          baselineList.map((b) => (b.fulfilled ? 100 : 0)),
          fulfilledList,
          seed + 12,
        ),
        meanDistanceKm: computePairedComparison(
          baselineList.map((b) => b.meanDistanceKm),
          meanDistList,
          seed + 13,
        ),
      };
    }

    summaries[strat.name] = summary;
  }

  const limitations =
    'Methodological limitation: The ground-truth response model evaluates latent donor altruism, transit readiness, and distance-decay friction that are unobserved by the model. Real human behavior may exhibit non-stationary fatigue or time-of-day availability shifts beyond this simulated process.';

  return {
    seed,
    timestamp: new Date().toISOString(),
    numDonors,
    numHospitals,
    numRequests,
    config,
    limitations,
    summaries,
    requestLevelData,
  };
}
