import { Schema, model, type Document, type Types } from 'mongoose';

export type NotificationResponse = 'pending' | 'accepted' | 'declined' | 'expired';

export interface IChannelStatus {
  channel: 'in_app' | 'email' | 'web_push';
  status: 'sent' | 'failed' | 'skipped';
  sentAt?: Date;
  error?: string;
}

export interface INotification extends Document {
  _id: Types.ObjectId;
  requestId: Types.ObjectId;
  donorId: Types.ObjectId;
  matchRunId?: Types.ObjectId;
  batchNo: number;
  channelStatuses: IChannelStatus[];
  expiresAt: Date;
  response: NotificationResponse;
  respondedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    requestId: {
      type: Schema.Types.ObjectId,
      ref: 'BloodRequest',
      required: true,
      index: true,
    },
    donorId: {
      type: Schema.Types.ObjectId,
      ref: 'Donor',
      required: true,
      index: true,
    },
    matchRunId: {
      type: Schema.Types.ObjectId,
      ref: 'MatchRun',
    },
    batchNo: {
      type: Number,
      required: true,
      min: 1,
    },
    channelStatuses: [
      {
        channel: {
          type: String,
          enum: ['in_app', 'email', 'web_push'],
          required: true,
        },
        status: {
          type: String,
          enum: ['sent', 'failed', 'skipped'],
          required: true,
        },
        sentAt: { type: Date, default: Date.now },
        error: { type: String },
      },
    ],
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    response: {
      type: String,
      enum: ['pending', 'accepted', 'declined', 'expired'],
      default: 'pending',
      required: true,
      index: true,
    },
    respondedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  },
);

// Donor can only be notified once per blood request
notificationSchema.index({ requestId: 1, donorId: 1 }, { unique: true });
notificationSchema.index({ donorId: 1, response: 1, createdAt: -1 });

export const NotificationModel = model<INotification>('Notification', notificationSchema);
