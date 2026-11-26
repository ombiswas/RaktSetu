export interface MetricRate {
  totalDispatched: number;
  totalResponded: number;
  ratePercentage: number;
}

export interface MetricTimeToFirstPositive {
  sampleCount: number;
  avgSeconds: number;
  avgMinutes: number;
  medianSeconds: number;
}

export interface MetricCandidatesPerFulfilment {
  sampleCount: number;
  avgCandidates: number;
  minCandidates: number;
  maxCandidates: number;
}

export interface MetricExpansionFrequency {
  distribution: {
    step: number;
    count: number;
    percentage: number;
  }[];
  totalExpansions: number;
}

export interface MetricBreakdownItem {
  count: number;
  percentage: number;
}

export interface MetricDonorDistribution {
  totalDonors: number;
  distribution: {
    bloodGroup: string;
    count: number;
    percentage: number;
  }[];
}

export interface GeographicFacilityCoverage {
  facilityId: string;
  name: string;
  city: string;
  state: string;
  coordinates: [number, number]; // [lng, lat]
  totalDonorsCovered: number;
}

export interface GeographicCoverage {
  totalFacilities: number;
  totalDonorsMapped: number;
  facilities: GeographicFacilityCoverage[];
}

export interface DashboardMetricsResponse {
  dateRange: {
    from: string;
    to: string;
  };
  responseRate: MetricRate;
  timeToFirstPositive: MetricTimeToFirstPositive;
  candidatesPerFulfilment: MetricCandidatesPerFulfilment;
  radiusExpansionFrequency: MetricExpansionFrequency;
  requestsByStatus: Record<string, MetricBreakdownItem>;
  requestsByUrgency: Record<string, MetricBreakdownItem>;
  donorDistribution: MetricDonorDistribution;
  geographicCoverage: GeographicCoverage;
}
