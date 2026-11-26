import type { Types } from 'mongoose';
import {
  NotificationModel,
  type INotification,
  type NotificationResponse,
  type IChannelStatus,
} from './notification.model.js';

export interface CreateNotificationDTO {
  requestId: string | Types.ObjectId;
  donorId: string | Types.ObjectId;
  matchRunId?: string | Types.ObjectId;
  batchNo: number;
  channelStatuses: IChannelStatus[];
  expiresAt: Date;
}

export class NotificationRepository {
  async create(dto: CreateNotificationDTO): Promise<INotification> {
    return NotificationModel.create(dto);
  }

  async createMany(dtos: CreateNotificationDTO[]): Promise<INotification[]> {
    if (dtos.length === 0) return [];
    return NotificationModel.insertMany(dtos) as unknown as Promise<INotification[]>;
  }

  async findById(id: string): Promise<INotification | null> {
    return NotificationModel.findById(id);
  }

  async findByDonorId(donorId: string, response?: NotificationResponse): Promise<INotification[]> {
    const filter: Record<string, unknown> = { donorId };
    if (response) {
      filter.response = response;
    }
    return NotificationModel.find(filter).sort({ createdAt: -1 }).populate('requestId');
  }

  async findByRequestId(requestId: string): Promise<INotification[]> {
    return NotificationModel.find({ requestId }).sort({ createdAt: 1 });
  }

  async countByRequestIdAndResponse(
    requestId: string,
  ): Promise<Record<NotificationResponse, number>> {
    const counts = await NotificationModel.aggregate<{ _id: NotificationResponse; count: number }>([
      { $match: { requestId: NotificationModel.base.Types.ObjectId.createFromHexString(requestId) } },
      { $group: { _id: '$response', count: { $sum: 1 } } },
    ]);

    const result: Record<NotificationResponse, number> = {
      pending: 0,
      accepted: 0,
      declined: 0,
      expired: 0,
    };

    for (const c of counts) {
      if (c._id in result) {
        result[c._id] = c.count;
      }
    }

    return result;
  }

  async markExpiredBefore(date: Date): Promise<number> {
    const res = await NotificationModel.updateMany(
      { response: 'pending', expiresAt: { $lte: date } },
      { $set: { response: 'expired', updatedAt: new Date() } },
    );
    return res.modifiedCount;
  }
}
