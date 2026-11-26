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

export interface MatchRunCandidate {
  anonymizedDonorId: string;
  score: number;
  distanceMetres: number;
  estimatedTravelMinutes?: number;
  bloodGroup: string;
  coarseLocation: {
    type: 'Point';
    coordinates: [number, number];
  };
}

export interface MatchRun {
  _id: string;
  requestId: string;
  strategy: string;
  algorithmVersion: string;
  config: {
    minCandidates: number;
    radiusStepsMetres: number[];
  };
  radiusSteps: Array<{
    step: number;
    radiusMetres: number;
    candidatesFound: number;
  }>;
  candidates: MatchRunCandidate[];
  timings: {
    startedAt: string;
    completedAt: string;
    durationMs: number;
  };
  createdAt: string;
}
