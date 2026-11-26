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
  ciDifference: [number, number];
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
  config: {
    baseResponsivenessShift: number;
    noiseLevel: number;
    distancePenaltyKm: number;
    delayPerKmSeconds: number;
    minDelaySeconds: number;
    expiryWindowMinutes: number;
    unitsNeededPerRequest: number;
  };
  limitations: string;
  summaries: Record<string, StrategySummaryMetrics>;
  requestLevelData: Array<{
    requestId: string;
    bloodGroup: string;
    urgency: string;
    resultsByStrategy: Record<
      string,
      {
        candidatesContacted: number;
        responseRate: number;
        timeToFirstPositiveSeconds: number | null;
        timeToSufficientResponsesSeconds: number | null;
        fulfilled: boolean;
        meanDistanceKm: number;
        medianDistanceKm: number;
        radiusExpansions: number;
      }
    >;
  }>;
}
