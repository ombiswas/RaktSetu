import { BloodRequestModel } from '../blood-requests/blood-request.model.js';
import { ForecastRecordModel, type IForecastRecord } from './forecasting.model.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { HistoryByGroup } from './domain/seasonalNaiveFallback.js';

export class ForecastingRepository {
  /**
   * Aggregates real blood request history grouped by date (YYYY-MM-DD) and blood group.
   */
  async aggregateRequestHistory(days: number = 60): Promise<HistoryByGroup> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const results = await BloodRequestModel.aggregate<{
      _id: { dateStr: string; bloodGroup: BloodGroup };
      totalDemand: number;
    }>([
      {
        $match: {
          createdAt: { $gte: cutoffDate },
          status: { $in: ['fulfilled', 'partially_fulfilled', 'notifying', 'matching', 'created'] },
        },
      },
      {
        $group: {
          _id: {
            dateStr: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            bloodGroup: '$bloodGroup',
          },
          totalDemand: { $sum: '$unitsNeeded' },
        },
      },
      {
        $sort: { '_id.dateStr': 1 },
      },
    ]);

    const history: HistoryByGroup = {
      'O-': [],
      'O+': [],
      'B-': [],
      'B+': [],
      'A-': [],
      'A+': [],
      'AB-': [],
      'AB+': [],
    };

    for (const r of results) {
      if (history[r._id.bloodGroup]) {
        history[r._id.bloodGroup].push({
          date: r._id.dateStr,
          demand: r.totalDemand,
        });
      }
    }

    return history;
  }

  async saveForecast(record: Partial<IForecastRecord>): Promise<IForecastRecord> {
    return ForecastRecordModel.create(record);
  }

  async getLatestForecast(): Promise<IForecastRecord | null> {
    return ForecastRecordModel.findOne().sort({ createdAt: -1 }).lean<IForecastRecord>();
  }
}
