import { PushSubscriptionModel, type IPushSubscription } from './push-subscription.model.js';

export interface CreateSubscriptionDTO {
  userId: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export class PushSubscriptionRepository {
  async upsert(dto: CreateSubscriptionDTO): Promise<IPushSubscription> {
    const updated = await PushSubscriptionModel.findOneAndUpdate(
      { endpoint: dto.endpoint },
      {
        userId: dto.userId,
        endpoint: dto.endpoint,
        keys: dto.keys,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    return updated;
  }

  async findByUserId(userId: string): Promise<IPushSubscription[]> {
    return PushSubscriptionModel.find({ userId }).exec();
  }

  async deleteByEndpoint(endpoint: string): Promise<void> {
    await PushSubscriptionModel.deleteOne({ endpoint });
  }
}
