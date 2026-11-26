import type { DomainEvent } from '../../../common/ports/event-bus.port.js';
import type { BloodGroup } from '../../matching/domain/bloodGroups.js';

export type BloodComponent = 'whole_blood' | 'prbc';
export type RequestUrgency = 'critical' | 'urgent' | 'standard';

export interface RequestCreatedEvent extends DomainEvent {
  eventName: 'RequestCreated';
  requestId: string;
  hospitalId: string;
  bloodGroup: BloodGroup;
  component: BloodComponent;
  unitsNeeded: number;
  urgency: RequestUrgency;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  neededBy: Date;
}
