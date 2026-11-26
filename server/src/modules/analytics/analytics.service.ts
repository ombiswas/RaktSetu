import type {
  AnalyticsRepositoryPort,
  BloodGroupDistributionItem,
  DateRangeFilter,
  FulfilmentContactAnalytics,
  GeographicCoverageAnalytics,
  RadiusExpansionStep,
  ResponseRateAnalytics,
  StatusAndUrgencyAnalytics,
  TimeToFirstPositiveAnalytics,
} from './analytics.repository.js';

export interface DashboardAnalyticsResponse {
  range: {
    from?: string;
    to?: string;
  };
  kpis: {
    responseRate: number; // percentage
    acceptanceRate: number; // percentage
    avgTimeToFirstPositiveMinutes: number;
    avgCandidatesContactedPerFulfilment: number;
    totalFulfilledRequests: number;
    totalRequests: number;
    totalRegisteredDonors: number;
    totalHospitals: number;
  };
  responseBreakdown: ResponseRateAnalytics;
  timeToFirstPositive: TimeToFirstPositiveAnalytics;
  candidatesPerFulfilment: FulfilmentContactAnalytics;
  radiusExpansionFrequency: RadiusExpansionStep[];
  requestsByStatusAndUrgency: StatusAndUrgencyAnalytics;
  donorDistribution: BloodGroupDistributionItem[];
  geographicCoverage: GeographicCoverageAnalytics;
}

export class AnalyticsService {
  constructor(private readonly analyticsRepository: AnalyticsRepositoryPort) {}

  async getDashboardAnalytics(range: DateRangeFilter): Promise<DashboardAnalyticsResponse> {
    const [
      responseRate,
      timeToPositive,
      candidatesContacted,
      radiusExpansion,
      statusAndUrgency,
      donorDistribution,
      geoCoverage,
    ] = await Promise.all([
      this.analyticsRepository.getResponseRate(range),
      this.analyticsRepository.getTimeToFirstPositive(range),
      this.analyticsRepository.getCandidatesContactedPerFulfilment(range),
      this.analyticsRepository.getRadiusExpansionFrequency(range),
      this.analyticsRepository.getRequestsByStatusAndUrgency(range),
      this.analyticsRepository.getDonorDistributionByBloodGroup(),
      this.analyticsRepository.getGeographicCoverage(),
    ]);

    const totalDonors = donorDistribution.reduce((acc, curr) => acc + curr.count, 0);

    return {
      range: {
        from: range.from?.toISOString(),
        to: range.to?.toISOString(),
      },
      kpis: {
        responseRate: Math.round(responseRate.responseRate * 1000) / 10,
        acceptanceRate: Math.round(responseRate.acceptanceRate * 1000) / 10,
        avgTimeToFirstPositiveMinutes: Math.round((timeToPositive.avgSeconds / 60) * 10) / 10,
        avgCandidatesContactedPerFulfilment: candidatesContacted.avgCandidatesContacted,
        totalFulfilledRequests: candidatesContacted.totalFulfilledRequests,
        totalRequests: statusAndUrgency.totalRequests,
        totalRegisteredDonors: totalDonors,
        totalHospitals: geoCoverage.totalHospitals,
      },
      responseBreakdown: responseRate,
      timeToFirstPositive: timeToPositive,
      candidatesPerFulfilment: candidatesContacted,
      radiusExpansionFrequency: radiusExpansion,
      requestsByStatusAndUrgency: statusAndUrgency,
      donorDistribution,
      geographicCoverage: geoCoverage,
    };
  }

  async getResponseRate(range: DateRangeFilter): Promise<ResponseRateAnalytics> {
    return this.analyticsRepository.getResponseRate(range);
  }

  async getTimeToFirstPositive(range: DateRangeFilter): Promise<TimeToFirstPositiveAnalytics> {
    return this.analyticsRepository.getTimeToFirstPositive(range);
  }

  async getCandidatesContactedPerFulfilment(
    range: DateRangeFilter,
  ): Promise<FulfilmentContactAnalytics> {
    return this.analyticsRepository.getCandidatesContactedPerFulfilment(range);
  }

  async getRadiusExpansion(range: DateRangeFilter): Promise<RadiusExpansionStep[]> {
    return this.analyticsRepository.getRadiusExpansionFrequency(range);
  }

  async getRequestsBreakdown(range: DateRangeFilter): Promise<StatusAndUrgencyAnalytics> {
    return this.analyticsRepository.getRequestsByStatusAndUrgency(range);
  }

  async getDonorDistribution(): Promise<BloodGroupDistributionItem[]> {
    return this.analyticsRepository.getDonorDistributionByBloodGroup();
  }

  async getGeographicCoverage(): Promise<GeographicCoverageAnalytics> {
    return this.analyticsRepository.getGeographicCoverage();
  }
}
