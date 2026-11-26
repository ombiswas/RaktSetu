import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { http } from '../../lib/http';
import { Spinner } from '../../components/ui/Spinner';
import { Badge } from '../../components/ui/Badge';
import { ErrorState } from '../../components/ui/ErrorState';
import { ArrowLeft, Clock, Radio, UserCheck, ShieldAlert } from 'lucide-react';

interface LiveStatusData {
  requestId: string;
  status: string;
  unitsNeeded: number;
  unitsConfirmed: number;
  batchNo: number;
  nextActionAt: string | null;
  counts: {
    pending: number;
    accepted: number;
    declined: number;
    expired: number;
  };
  revealedContacts: Array<{
    donorId: string;
    fullName: string;
    phone: string;
    bloodGroup: string;
    acceptedAt: string;
  }>;
}

export const HospitalLiveStatusPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();

  const {
    data: liveStatus,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['hospital-live-status', id],
    queryFn: async () => {
      const res = await http.get<{ data: LiveStatusData }>(`/blood-requests/${id}/live-status`);
      return res.data;
    },
    refetchInterval: 5000, // Real-time poll every 5 seconds
    enabled: !!id,
  });

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12">
        <Spinner size="lg" />
        <p className="mt-3 font-mono text-xs text-ink-muted">Connecting to live dispatch node...</p>
      </div>
    );
  }

  if (isError || !liveStatus) {
    return (
      <ErrorState
        title="Could not load live status"
        message={error instanceof Error ? error.message : 'Unknown error occurred'}
        onRetry={() => void refetch()}
      />
    );
  }

  const progressPercent = Math.min(
    100,
    Math.round((liveStatus.unitsConfirmed / liveStatus.unitsNeeded) * 100),
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-4 border-b border-hairline">
        <div className="flex items-center gap-3">
          <Link
            to={`/hospital/requests/${id}`}
            className="p-1 rounded-sm border border-hairline hover:bg-canvas-soft transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-ink-muted" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-mono tracking-tight font-medium text-ink">
                Live Requisition Dispatch
              </h1>
              <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-crimson/10 border border-crimson/20 text-[11px] font-mono text-crimson">
                <Radio className="w-3 h-3 animate-pulse" />
                POLLING (5s)
              </span>
            </div>
            <p className="text-xs text-ink-muted font-mono mt-0.5">
              Request ID: {liveStatus.requestId}
            </p>
          </div>
        </div>

        <Badge
          variant={
            liveStatus.status === 'fulfilled'
              ? 'success'
              : liveStatus.status === 'partially_fulfilled'
              ? 'warning'
              : 'outline'
          }
        >
          {liveStatus.status.toUpperCase()}
        </Badge>
      </div>

      {/* Progress Card */}
      <div className="p-5 border border-hairline rounded-sm bg-canvas-soft space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-ink-muted">
              Fulfillment Status
            </span>
            <div className="text-2xl font-mono font-bold text-ink mt-0.5">
              {liveStatus.unitsConfirmed} / {liveStatus.unitsNeeded}{' '}
              <span className="text-sm font-normal text-ink-muted">Units Confirmed</span>
            </div>
          </div>
          <div className="text-right font-mono">
            <span className="text-xs text-ink-muted">Current Batch</span>
            <div className="text-lg font-bold text-crimson">#{liveStatus.batchNo}</div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-canvas-subtle h-2.5 rounded-full overflow-hidden border border-hairline">
          <div
            className="bg-crimson h-full transition-all duration-500 rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Scheduler countdown indicator */}
        <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted pt-1">
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Next Workflow Step:
          </span>
          <span>
            {liveStatus.nextActionAt
              ? new Date(liveStatus.nextActionAt).toLocaleTimeString()
              : 'Completed / Idle'}
          </span>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
        <div className="p-3 border border-hairline rounded-sm bg-canvas">
          <span className="text-[11px] text-ink-muted uppercase">Pending</span>
          <div className="text-xl font-bold text-ink mt-1">{liveStatus.counts.pending}</div>
        </div>
        <div className="p-3 border border-hairline rounded-sm bg-canvas">
          <span className="text-[11px] text-ink-muted uppercase text-emerald">Accepted</span>
          <div className="text-xl font-bold text-emerald mt-1">{liveStatus.counts.accepted}</div>
        </div>
        <div className="p-3 border border-hairline rounded-sm bg-canvas">
          <span className="text-[11px] text-ink-muted uppercase text-ink-muted">Declined</span>
          <div className="text-xl font-bold text-ink-muted mt-1">{liveStatus.counts.declined}</div>
        </div>
        <div className="p-3 border border-hairline rounded-sm bg-canvas">
          <span className="text-[11px] text-ink-muted uppercase text-crimson">Expired</span>
          <div className="text-xl font-bold text-crimson mt-1">{liveStatus.counts.expired}</div>
        </div>
      </div>

      {/* Revealed Donor Contacts (Confirmed Donors) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-mono uppercase tracking-wider text-ink-muted flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-emerald" />
            Confirmed Voluntary Donors (Contact Revealed)
          </h2>
          <span className="text-xs font-mono text-ink-muted">
            {liveStatus.revealedContacts.length} Donors
          </span>
        </div>

        {liveStatus.revealedContacts.length === 0 ? (
          <div className="p-6 border border-hairline rounded-sm bg-canvas text-center space-y-1">
            <ShieldAlert className="w-6 h-6 text-ink-muted mx-auto" />
            <p className="font-mono text-xs text-ink font-medium">No donor has accepted yet</p>
            <p className="text-[11px] text-ink-muted font-sans">
              Once a matched donor accepts the dispatch inquiry, their verified contact details will appear here immediately.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-hairline border border-hairline rounded-sm bg-canvas">
            {liveStatus.revealedContacts.map((contact, idx) => (
              <div
                key={`${contact.donorId}-${idx}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-mono text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-ink text-sm">{contact.fullName}</span>
                    <Badge variant="success">{contact.bloodGroup}</Badge>
                  </div>
                  <div className="text-ink-muted text-[11px] mt-0.5">
                    Accepted at: {new Date(contact.acceptedAt).toLocaleTimeString()}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <a
                    href={`tel:${contact.phone}`}
                    className="px-3 py-1.5 rounded-sm bg-emerald/10 border border-emerald/30 text-emerald hover:bg-emerald/20 transition-colors font-bold"
                  >
                    Call: {contact.phone}
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
