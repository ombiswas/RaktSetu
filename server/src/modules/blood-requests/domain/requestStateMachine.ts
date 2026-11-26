import { AppError } from '../../../common/errors/app-error.js';

export type RequestStatus =
  | 'created'
  | 'matching'
  | 'notifying'
  | 'partially_fulfilled'
  | 'fulfilled'
  | 'cancelled'
  | 'expired';

export class InvalidStateTransitionError extends AppError {
  readonly statusCode = 400;
  readonly code = 'INVALID_STATE_TRANSITION';

  constructor(public readonly from: RequestStatus, public readonly to: RequestStatus) {
    super(`Cannot transition blood request from status '${from}' to '${to}'.`, { from, to });
    this.name = 'InvalidStateTransitionError';
  }
}

export const ALLOWED_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  created: ['matching', 'cancelled', 'expired'],
  matching: ['notifying', 'cancelled', 'expired'],
  notifying: ['partially_fulfilled', 'fulfilled', 'cancelled', 'expired'],
  partially_fulfilled: ['matching', 'notifying', 'fulfilled', 'cancelled', 'expired'],
  fulfilled: [],
  cancelled: [],
  expired: [],
};

export function canTransition(from: RequestStatus, to: RequestStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function transitionRequestStatus(from: RequestStatus, to: RequestStatus): RequestStatus {
  if (!canTransition(from, to)) {
    throw new InvalidStateTransitionError(from, to);
  }
  return to;
}

export function isTerminalStatus(status: RequestStatus): boolean {
  return ALLOWED_TRANSITIONS[status].length === 0;
}
