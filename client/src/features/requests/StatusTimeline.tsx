import React from 'react';
import { Check, XCircle, AlertTriangle } from 'lucide-react';
import type { RequestStatus } from './types';

interface StatusTimelineProps {
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
}

const standardSteps: {
  key: RequestStatus;
  label: string;
  description: string;
}[] = [
  {
    key: 'created',
    label: 'Request Logged',
    description: 'Requisition entered into system registry',
  },
  {
    key: 'matching',
    label: 'Donor Matching',
    description: 'Evaluating clinical compatibility & proximity',
  },
  {
    key: 'notifying',
    label: 'Alerts Dispatched',
    description: 'Dispatching notifications to eligible donors',
  },
  {
    key: 'fulfilled',
    label: 'Fulfillment',
    description: 'Confirmed units allocated to facility',
  },
];

export const StatusTimeline: React.FC<StatusTimelineProps> = ({ status, createdAt, updatedAt }) => {
  const isCancelled = status === 'cancelled';
  const isExpired = status === 'expired';

  // Map status to progress step index (0 to 3)
  const getStepIndex = (s: RequestStatus): number => {
    switch (s) {
      case 'created':
        return 0;
      case 'matching':
        return 1;
      case 'notifying':
        return 2;
      case 'partially_fulfilled':
        return 2.5;
      case 'fulfilled':
        return 3;
      default:
        return 0;
    }
  };

  const currentIndex = getStepIndex(status);

  return (
    <div className="bg-card border border-hairline rounded-sm p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Lifecycle Progress
          </p>
          <h2 className="text-base text-ink font-sans">Dispatch Coordination Timeline</h2>
        </div>
        <div className="text-right">
          <span className="font-mono text-[11px] text-ink-muted block">
            LOGGED:{' '}
            {new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
          <span className="font-mono text-[10px] text-ink-muted block mt-0.5">
            UPDATED:{' '}
            {new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>

      {/* Terminal Alert states */}
      {isCancelled && (
        <div className="p-3 bg-crimson/10 border border-crimson/30 rounded-sm flex items-center gap-3">
          <XCircle className="w-5 h-5 text-crimson flex-shrink-0" />
          <div>
            <p className="text-xs text-crimson font-mono uppercase tracking-wide">
              Requisition Cancelled
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5">
              This request was cancelled by the requisitioning hospital facility.
            </p>
          </div>
        </div>
      )}

      {isExpired && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-sm flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
          <div>
            <p className="text-xs text-amber-500 font-mono uppercase tracking-wide">
              Requisition Expired
            </p>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Target medical delivery window passed without complete fulfillment.
            </p>
          </div>
        </div>
      )}

      {/* Steps visualization */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 relative">
        {standardSteps.map((step, idx) => {
          const isCompleted = !isCancelled && !isExpired && currentIndex > idx;
          const isCurrent =
            !isCancelled &&
            !isExpired &&
            (currentIndex === idx ||
              (step.key === 'notifying' && status === 'partially_fulfilled'));

          let dotClass = 'border-hairline bg-canvas-soft text-ink-muted';

          if (isCompleted) {
            dotClass = 'border-emerald-400 bg-emerald-400/10 text-emerald-400';
          } else if (isCurrent) {
            dotClass = 'border-crimson bg-crimson/10 text-crimson ring-2 ring-crimson/20';
          }

          return (
            <div
              key={step.key}
              className={`p-3.5 border rounded-sm transition-colors ${
                isCurrent
                  ? 'border-crimson/40 bg-crimson/5'
                  : isCompleted
                    ? 'border-emerald-400/20 bg-emerald-400/5'
                    : 'border-hairline bg-canvas-soft/40'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center border font-mono text-[10px] ${dotClass}`}
                >
                  {isCompleted ? <Check className="w-3 h-3" /> : idx + 1}
                </div>
                <span className="font-mono text-xs uppercase tracking-wider text-ink">
                  {step.label}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted leading-relaxed">{step.description}</p>
              {isCurrent && status === 'partially_fulfilled' && (
                <span className="inline-block mt-2 font-mono text-[10px] text-amber-500 uppercase">
                  Partially Fulfilled
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
