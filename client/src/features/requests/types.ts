import type { BloodGroup } from '../donor/types';

export type BloodComponent = 'whole_blood' | 'prbc';
export type RequestUrgency = 'critical' | 'urgent' | 'standard';
export type RequestStatus =
  | 'created'
  | 'matching'
  | 'notifying'
  | 'partially_fulfilled'
  | 'fulfilled'
  | 'cancelled'
  | 'expired';

export interface BloodRequest {
  _id: string;
  hospitalId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  unitsNeeded: number;
  urgency: RequestUrgency;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
  };
  neededBy: string;
  status: RequestStatus;
  unitsConfirmed: number;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface BloodRequestListResponse {
  items: BloodRequest[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
