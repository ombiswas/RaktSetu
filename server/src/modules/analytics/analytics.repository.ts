import { NotificationModel } from '../notifications/notification.model.js';
import { BloodRequestModel } from '../blood-requests/blood-request.model.js';
import { MatchRunModel } from '../matching/match-run.model.js';
import { DonorModel } from '../donors/donor.model.js';
import { HospitalModel } from '../hospitals/hospital.model.js';
import { ALL_BLOOD_GROUPS, type BloodGroup } from '../matching/domain/bloodGroups.js';

export interface DateRangeFilter {
  from?: Date;
  to?: Date;
}

export interface ResponseRateAnalytics {
  totalDispatched: number;
  acceptedCount: number;
  declinedCount: number;
  expiredCount: number;
  pendingCount: number;
  responseRate: number; // (accepted + declined) / totalDispatched
  acceptanceRate: number; // accepted / totalDispatched
}

export interface TimeToFirstPositiveAnalytics {
  avgSeconds: number;
  minSeconds: number;
  maxSeconds: number;
  sampleSize: number;
}

export interface FulfilmentContactAnalytics {
  avgCandidatesContacted: number;
  totalFulfilledRequests: number;
}

export interface RadiusExpansionStep {
  step: number;
  radiusMetres: number;
  frequency: number;
  percentage: number;
}

export interface StatusAndUrgencyAnalytics {
  byStatus: Record<string, number>;
  byUrgency: Record<string, number>;
  totalRequests: number;
}

export interface BloodGroupDistributionItem {
  bloodGroup: BloodGroup;
  count: number;
  percentage: number;
}

export interface GeoCluster {
  coordinates: [number, number]; // [lng, lat]
  donorCount: number;
}

export interface GeographicCoverageAnalytics {
  totalDonorsWithLocation: number;
  totalHospitals: number;
  donorClusters: GeoCluster[];
  hospitals: Array<{
    id: string;
    name: string;
    coordinates: [number, number];
  }>;
}

export interface AnalyticsRepositoryPort {
  getResponseRate(range: DateRangeFilter): Promise<ResponseRateAnalytics>;
  getTimeToFirstPositive(range: DateRangeFilter): Promise<TimeToFirstPositiveAnalytics>;
  getCandidatesContactedPerFulfilment(range: DateRangeFilter): Promise<FulfilmentContactAnalytics>;
  getRadiusExpansionFrequency(range: DateRangeFilter): Promise<RadiusExpansionStep[]>;
  getRequestsByStatusAndUrgency(range: DateRangeFilter): Promise<StatusAndUrgencyAnalytics>;
  getDonorDistributionByBloodGroup(): Promise<BloodGroupDistributionItem[]>;
  getGeographicCoverage(): Promise<GeographicCoverageAnalytics>;
}

export class MongoAnalyticsRepository implements AnalyticsRepositoryPort {
  private buildDateMatch(range: DateRangeFilter, dateField = 'createdAt'): Record<string, unknown> {
    if (!range.from && !range.to) return {};
    const dateFilter: Record<string, Date> = {};
    if (range.from) dateFilter.$gte = range.from;
    if (range.to) dateFilter.$lte = range.to;
    return { [dateField]: dateFilter };
  }

  async getResponseRate(range: DateRangeFilter): Promise<ResponseRateAnalytics> {
    const match = this.buildDateMatch(range);

    const result = await NotificationModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalDispatched: { $sum: 1 },
          acceptedCount: { $sum: { $cond: [{ $eq: ['$response', 'accepted'] }, 1, 0] } },
          declinedCount: { $sum: { $cond: [{ $eq: ['$response', 'declined'] }, 1, 0] } },
          expiredCount: { $sum: { $cond: [{ $eq: ['$response', 'expired'] }, 1, 0] } },
          pendingCount: { $sum: { $cond: [{ $eq: ['$response', 'pending'] }, 1, 0] } },
        },
      },
    ]);

    if (!result || result.length === 0) {
      return {
        totalDispatched: 0,
        acceptedCount: 0,
        declinedCount: 0,
        expiredCount: 0,
        pendingCount: 0,
        responseRate: 0,
        acceptanceRate: 0,
      };
    }

    const row = result[0];
    const total = row.totalDispatched || 0;
    const accepted = row.acceptedCount || 0;
    const declined = row.declinedCount || 0;

    return {
      totalDispatched: total,
      acceptedCount: accepted,
      declinedCount: declined,
      expiredCount: row.expiredCount || 0,
      pendingCount: row.pendingCount || 0,
      responseRate: total > 0 ? Math.round(((accepted + declined) / total) * 10000) / 10000 : 0,
      acceptanceRate: total > 0 ? Math.round((accepted / total) * 10000) / 10000 : 0,
    };
  }

  async getTimeToFirstPositive(range: DateRangeFilter): Promise<TimeToFirstPositiveAnalytics> {
    const match: Record<string, unknown> = {
      response: 'accepted',
      respondedAt: { $exists: true },
      ...this.buildDateMatch(range),
    };

    const result = await NotificationModel.aggregate([
      { $match: match },
      {
        $project: {
          requestId: 1,
          elapsedSeconds: {
            $divide: [{ $subtract: ['$respondedAt', '$createdAt'] }, 1000],
          },
        },
      },
      {
        $group: {
          _id: '$requestId',
          firstPositiveSeconds: { $min: '$elapsedSeconds' },
        },
      },
      {
        $group: {
          _id: null,
          avgSeconds: { $avg: '$firstPositiveSeconds' },
          minSeconds: { $min: '$firstPositiveSeconds' },
          maxSeconds: { $max: '$firstPositiveSeconds' },
          sampleSize: { $sum: 1 },
        },
      },
    ]);

    if (!result || result.length === 0) {
      return { avgSeconds: 0, minSeconds: 0, maxSeconds: 0, sampleSize: 0 };
    }

    const row = result[0];
    return {
      avgSeconds: Math.round((row.avgSeconds || 0) * 10) / 10,
      minSeconds: Math.round((row.minSeconds || 0) * 10) / 10,
      maxSeconds: Math.round((row.maxSeconds || 0) * 10) / 10,
      sampleSize: row.sampleSize || 0,
    };
  }

  async getCandidatesContactedPerFulfilment(
    range: DateRangeFilter,
  ): Promise<FulfilmentContactAnalytics> {
    const match: Record<string, unknown> = {
      status: 'fulfilled',
      ...this.buildDateMatch(range),
    };

    const result = await BloodRequestModel.aggregate([
      { $match: match },
      {
        $lookup: {
          from: 'notifications',
          localField: '_id',
          foreignField: 'requestId',
          as: 'dispatchedNotifications',
        },
      },
      {
        $project: {
          _id: 1,
          contactCount: { $size: '$dispatchedNotifications' },
        },
      },
      {
        $group: {
          _id: null,
          avgCandidatesContacted: { $avg: '$contactCount' },
          totalFulfilledRequests: { $sum: 1 },
        },
      },
    ]);

    if (!result || result.length === 0) {
      return { avgCandidatesContacted: 0, totalFulfilledRequests: 0 };
    }

    return {
      avgCandidatesContacted: Math.round((result[0].avgCandidatesContacted || 0) * 10) / 10,
      totalFulfilledRequests: result[0].totalFulfilledRequests || 0,
    };
  }

  async getRadiusExpansionFrequency(range: DateRangeFilter): Promise<RadiusExpansionStep[]> {
    const match = this.buildDateMatch(range);

    const result = await MatchRunModel.aggregate([
      { $match: match },
      {
        $project: {
          maxStep: { $max: '$radiusSteps.step' },
          maxRadius: { $max: '$radiusSteps.radiusMetres' },
        },
      },
      {
        $group: {
          _id: '$maxStep',
          count: { $sum: 1 },
          radiusMetres: { $first: '$maxRadius' },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    const totalRuns = result.reduce((acc, curr) => acc + (curr.count || 0), 0);

    const stepMap = new Map<number, { count: number; radius: number }>();
    for (const row of result) {
      if (row._id != null) {
        stepMap.set(row._id, { count: row.count, radius: row.radiusMetres });
      }
    }

    const defaultSteps = [
      { step: 1, defaultRadius: 5000 },
      { step: 2, defaultRadius: 10000 },
      { step: 3, defaultRadius: 25000 },
      { step: 4, defaultRadius: 50000 },
    ];

    return defaultSteps.map(({ step, defaultRadius }) => {
      const entry = stepMap.get(step);
      const count = entry ? entry.count : 0;
      const radius = entry ? entry.radius : defaultRadius;
      const pct = totalRuns > 0 ? Math.round((count / totalRuns) * 10000) / 100 : 0;

      return {
        step,
        radiusMetres: radius,
        frequency: count,
        percentage: pct,
      };
    });
  }

  async getRequestsByStatusAndUrgency(range: DateRangeFilter): Promise<StatusAndUrgencyAnalytics> {
    const match = this.buildDateMatch(range);

    const result = await BloodRequestModel.aggregate([
      { $match: match },
      {
        $facet: {
          byStatus: [
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ],
          byUrgency: [
            { $group: { _id: '$urgency', count: { $sum: 1 } } },
          ],
        },
      },
    ]);

    if (!result || result.length === 0) {
      return { byStatus: {}, byUrgency: {}, totalRequests: 0 };
    }

    const { byStatus, byUrgency } = result[0];

    const statusMap: Record<string, number> = {};
    let total = 0;
    for (const item of byStatus) {
      if (item._id) {
        statusMap[item._id] = item.count;
        total += item.count;
      }
    }

    const urgencyMap: Record<string, number> = {};
    for (const item of byUrgency) {
      if (item._id) {
        urgencyMap[item._id] = item.count;
      }
    }

    return {
      byStatus: statusMap,
      byUrgency: urgencyMap,
      totalRequests: total,
    };
  }

  async getDonorDistributionByBloodGroup(): Promise<BloodGroupDistributionItem[]> {
    const result = await DonorModel.aggregate([
      {
        $group: {
          _id: '$bloodGroup',
          count: { $sum: 1 },
        },
      },
    ]);

    const totalDonors = result.reduce((acc, curr) => acc + (curr.count || 0), 0);
    const countMap = new Map<string, number>();
    for (const row of result) {
      if (row._id) {
        countMap.set(row._id, row.count);
      }
    }

    return ALL_BLOOD_GROUPS.map((bg) => {
      const count = countMap.get(bg) ?? 0;
      const percentage = totalDonors > 0 ? Math.round((count / totalDonors) * 10000) / 100 : 0;
      return {
        bloodGroup: bg,
        count,
        percentage,
      };
    });
  }

  async getGeographicCoverage(): Promise<GeographicCoverageAnalytics> {
    // 1. Group donors into approximate geo-clusters (~0.05 degree grid)
    const [donorClustersResult, totalDonors, hospitalsResult] = await Promise.all([
      DonorModel.aggregate([
        {
          $group: {
            _id: {
              lng: { $round: [{ $arrayElemAt: ['$location.coordinates', 0] }, 2] },
              lat: { $round: [{ $arrayElemAt: ['$location.coordinates', 1] }, 2] },
            },
            count: { $sum: 1 },
          },
        },
      ]),
      DonorModel.countDocuments(),
      HospitalModel.find({}, { name: 1, location: 1 }).exec(),
    ]);

    const donorClusters: GeoCluster[] = donorClustersResult
      .filter((c) => c._id?.lng != null && c._id?.lat != null)
      .map((c) => ({
        coordinates: [c._id.lng, c._id.lat],
        donorCount: c.count,
      }));

    const hospitals = hospitalsResult.map((h) => ({
      id: h._id.toString(),
      name: h.name,
      coordinates: h.location.coordinates,
    }));

    return {
      totalDonorsWithLocation: totalDonors,
      totalHospitals: hospitals.length,
      donorClusters,
      hospitals,
    };
  }
}
