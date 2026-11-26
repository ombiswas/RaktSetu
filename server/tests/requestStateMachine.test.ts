import { describe, it, expect } from 'vitest';
import {
  transitionRequestStatus,
  canTransition,
  isTerminalStatus,
  InvalidStateTransitionError,
  ALLOWED_TRANSITIONS,
  type RequestStatus,
} from '../src/modules/blood-requests/domain/requestStateMachine.js';

describe('Blood Request State Machine (Pure Domain)', () => {
  const allStatuses: RequestStatus[] = [
    'created',
    'matching',
    'notifying',
    'partially_fulfilled',
    'fulfilled',
    'cancelled',
    'expired',
  ];

  describe('Valid Transitions', () => {
    // 1. From 'created'
    it('transitions from created to matching', () => {
      expect(transitionRequestStatus('created', 'matching')).toBe('matching');
      expect(canTransition('created', 'matching')).toBe(true);
    });

    it('transitions from created to cancelled', () => {
      expect(transitionRequestStatus('created', 'cancelled')).toBe('cancelled');
      expect(canTransition('created', 'cancelled')).toBe(true);
    });

    it('transitions from created to expired', () => {
      expect(transitionRequestStatus('created', 'expired')).toBe('expired');
      expect(canTransition('created', 'expired')).toBe(true);
    });

    // 2. From 'matching'
    it('transitions from matching to notifying', () => {
      expect(transitionRequestStatus('matching', 'notifying')).toBe('notifying');
      expect(canTransition('matching', 'notifying')).toBe(true);
    });

    it('transitions from matching to cancelled', () => {
      expect(transitionRequestStatus('matching', 'cancelled')).toBe('cancelled');
      expect(canTransition('matching', 'cancelled')).toBe(true);
    });

    it('transitions from matching to expired', () => {
      expect(transitionRequestStatus('matching', 'expired')).toBe('expired');
      expect(canTransition('matching', 'expired')).toBe(true);
    });

    // 3. From 'notifying'
    it('transitions from notifying to partially_fulfilled', () => {
      expect(transitionRequestStatus('notifying', 'partially_fulfilled')).toBe(
        'partially_fulfilled',
      );
      expect(canTransition('notifying', 'partially_fulfilled')).toBe(true);
    });

    it('transitions from notifying to fulfilled', () => {
      expect(transitionRequestStatus('notifying', 'fulfilled')).toBe('fulfilled');
      expect(canTransition('notifying', 'fulfilled')).toBe(true);
    });

    it('transitions from notifying to cancelled', () => {
      expect(transitionRequestStatus('notifying', 'cancelled')).toBe('cancelled');
      expect(canTransition('notifying', 'cancelled')).toBe(true);
    });

    it('transitions from notifying to expired', () => {
      expect(transitionRequestStatus('notifying', 'expired')).toBe('expired');
      expect(canTransition('notifying', 'expired')).toBe(true);
    });

    // 4. From 'partially_fulfilled'
    it('transitions from partially_fulfilled to matching', () => {
      expect(transitionRequestStatus('partially_fulfilled', 'matching')).toBe('matching');
      expect(canTransition('partially_fulfilled', 'matching')).toBe(true);
    });

    it('transitions from partially_fulfilled to notifying', () => {
      expect(transitionRequestStatus('partially_fulfilled', 'notifying')).toBe('notifying');
      expect(canTransition('partially_fulfilled', 'notifying')).toBe(true);
    });

    it('transitions from partially_fulfilled to fulfilled', () => {
      expect(transitionRequestStatus('partially_fulfilled', 'fulfilled')).toBe('fulfilled');
      expect(canTransition('partially_fulfilled', 'fulfilled')).toBe(true);
    });

    it('transitions from partially_fulfilled to cancelled', () => {
      expect(transitionRequestStatus('partially_fulfilled', 'cancelled')).toBe('cancelled');
      expect(canTransition('partially_fulfilled', 'cancelled')).toBe(true);
    });

    it('transitions from partially_fulfilled to expired', () => {
      expect(transitionRequestStatus('partially_fulfilled', 'expired')).toBe('expired');
      expect(canTransition('partially_fulfilled', 'expired')).toBe(true);
    });
  });

  describe('Illegal Transitions', () => {
    it('exhaustively rejects all disallowed edges across all 49 state pairs', () => {
      for (const from of allStatuses) {
        const allowedTargets = ALLOWED_TRANSITIONS[from];
        for (const to of allStatuses) {
          if (!allowedTargets.includes(to)) {
            expect(canTransition(from, to)).toBe(false);
            expect(() => transitionRequestStatus(from, to)).toThrowError(
              InvalidStateTransitionError,
            );
          }
        }
      }
    });

    it('rejects self-transitions for all states', () => {
      for (const status of allStatuses) {
        expect(canTransition(status, status)).toBe(false);
        expect(() => transitionRequestStatus(status, status)).toThrowError(
          InvalidStateTransitionError,
        );
      }
    });

    it('rejects any transition out of terminal states (fulfilled, cancelled, expired)', () => {
      const terminalStates: RequestStatus[] = ['fulfilled', 'cancelled', 'expired'];
      for (const terminal of terminalStates) {
        expect(isTerminalStatus(terminal)).toBe(true);
        for (const target of allStatuses) {
          expect(canTransition(terminal, target)).toBe(false);
          expect(() => transitionRequestStatus(terminal, target)).toThrowError(
            InvalidStateTransitionError,
          );
        }
      }
    });

    it('rejects non-terminal states from being classified as terminal', () => {
      expect(isTerminalStatus('created')).toBe(false);
      expect(isTerminalStatus('matching')).toBe(false);
      expect(isTerminalStatus('notifying')).toBe(false);
      expect(isTerminalStatus('partially_fulfilled')).toBe(false);
    });
  });
});
