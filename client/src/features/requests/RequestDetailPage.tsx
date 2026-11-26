import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, CheckCircle } from 'lucide-react';
import { StatusTimeline } from './StatusTimeline';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { LocationPicker } from '../../components/map/LocationPicker';
import { useToast } from '../../components/ui/Toast';
import { http, ApiError } from '../../lib/http';
import type { BloodRequest, RequestUrgency, RequestStatus } from './types';

export const RequestDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isCloseOpen, setIsCloseOpen] = useState(false);
  const [isActionSubmitting, setIsActionSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery<{ request: BloodRequest }, ApiError>({
    queryKey: ['blood-request', id],
    queryFn: () => http.get<{ request: BloodRequest }>(`/blood-requests/${id}`),
    enabled: Boolean(id),
  });

  const requestItem = data?.request;

  const handleCancelRequest = async () => {
    if (!id) return;
    setIsActionSubmitting(true);
    setActionError(null);

    try {
      const result = await http.post<{ message: string; request: BloodRequest }>(
        `/blood-requests/${id}/cancel`,
      );
      toast({
        title: 'Request Cancelled',
        description: 'Requisition was marked cancelled.',
        type: 'info',
      });
      queryClient.setQueryData(['blood-request', id], { request: result.request });
      setIsCancelOpen(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.message);
      } else {
        setActionError('Failed to cancel request.');
      }
    } finally {
      setIsActionSubmitting(false);
    }
  };

  const handleCloseRequest = async () => {
    if (!id) return;
    setIsActionSubmitting(true);
    setActionError(null);

    try {
      const result = await http.post<{ message: string; request: BloodRequest }>(
        `/blood-requests/${id}/close`,
      );
      toast({
        title: 'Request Closed',
        description: 'Requisition status updated.',
        type: 'success',
      });
      queryClient.setQueryData(['blood-request', id], { request: result.request });
      setIsCloseOpen(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.message);
      } else {
        setActionError('Failed to close request.');
      }
    } finally {
      setIsActionSubmitting(false);
    }
  };

  const getUrgencyBadge = (urgency: RequestUrgency) => {
    switch (urgency) {
      case 'critical':
        return <Badge variant="danger">CRITICAL</Badge>;
      case 'urgent':
        return <Badge variant="warning">URGENT</Badge>;
      case 'standard':
        return <Badge variant="default">STANDARD</Badge>;
    }
  };

  const getStatusBadge = (status: RequestStatus) => {
    switch (status) {
      case 'created':
        return <Badge variant="default">CREATED</Badge>;
      case 'matching':
        return <Badge variant="outline">MATCHING</Badge>;
      case 'notifying':
        return <Badge variant="warning">NOTIFYING</Badge>;
      case 'partially_fulfilled':
        return <Badge variant="warning">PARTIAL</Badge>;
      case 'fulfilled':
        return <Badge variant="success">FULFILLED</Badge>;
      case 'cancelled':
        return <Badge variant="danger">CANCELLED</Badge>;
      case 'expired':
        return <Badge variant="default">EXPIRED</Badge>;
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto space-y-6 py-4">
        <Skeleton className="h-16 w-full rounded-sm" />
        <Skeleton className="h-48 w-full rounded-sm" />
        <Skeleton className="h-64 w-full rounded-sm" />
      </div>
    );
  }

  if (error || !requestItem) {
    return (
      <div className="max-w-md mx-auto py-12">
        <ErrorState
          title="Requisition not found"
          message={error?.message || 'The requested blood requisition could not be loaded.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const isTerminal =
    requestItem.status === 'fulfilled' ||
    requestItem.status === 'cancelled' ||
    requestItem.status === 'expired';

  return (
    <div className="max-w-5xl mx-auto space-y-6 py-4">
      {/* Top Bar Navigation */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/hospital/requests"
            className="p-2 border border-hairline rounded-sm hover:bg-canvas-soft transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-ink-muted" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs uppercase text-ink-muted">
                REQUISITION #{requestItem._id.slice(-6).toUpperCase()}
              </span>
              {getUrgencyBadge(requestItem.urgency)}
              {getStatusBadge(requestItem.status)}
            </div>
            <h1 className="text-xl text-ink font-sans mt-0.5">
              {requestItem.bloodGroup}{' '}
              {requestItem.component === 'whole_blood' ? 'Whole Blood' : 'PRBC'}
            </h1>
          </div>
        </div>

        {!isTerminal && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline-sm"
              onClick={() => {
                setActionError(null);
                setIsCancelOpen(true);
              }}
              className="text-crimson border-hairline hover:border-crimson/50"
            >
              <Ban className="w-3.5 h-3.5 mr-1" />
              Cancel Requisition
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setActionError(null);
                setIsCloseOpen(true);
              }}
            >
              <CheckCircle className="w-3.5 h-3.5 mr-1" />
              Close / Finalize
            </Button>
          </div>
        )}
      </div>

      {/* Status Timeline Component */}
      <StatusTimeline
        status={requestItem.status}
        createdAt={requestItem.createdAt}
        updatedAt={requestItem.updatedAt}
      />

      {/* Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left summary card */}
        <div className="bg-card border border-hairline rounded-sm p-6 space-y-4">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Transfusion Ledger
          </p>

          <div className="border-b border-hairline pb-3">
            <span className="text-xs text-ink-muted block font-mono uppercase">Target Units</span>
            <span className="text-2xl font-mono text-ink">
              {requestItem.unitsConfirmed} / {requestItem.unitsNeeded}
            </span>
            <span className="text-[11px] text-ink-muted block mt-0.5">
              {requestItem.unitsNeeded - requestItem.unitsConfirmed} unit(s) remaining for complete
              fulfillment
            </span>
          </div>

          <div className="border-b border-hairline pb-3">
            <span className="text-xs text-ink-muted block font-mono uppercase">
              Delivery Deadline
            </span>
            <span className="text-sm font-sans text-ink block mt-0.5">
              {new Date(requestItem.neededBy).toLocaleString('en-GB', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>

          <div className="border-b border-hairline pb-3">
            <span className="text-xs text-ink-muted block font-mono uppercase">
              Requisition Created
            </span>
            <span className="text-xs font-mono text-ink-muted block mt-0.5">
              {new Date(requestItem.createdAt).toLocaleString('en-GB')}
            </span>
          </div>

          <div>
            <span className="text-xs text-ink-muted block font-mono uppercase">
              Idempotency Hash
            </span>
            <span className="text-[11px] font-mono text-ink-muted block mt-0.5 break-all">
              {requestItem.idempotencyKey}
            </span>
          </div>
        </div>

        {/* Right map card (2 columns on md) */}
        <div className="md:col-span-2 bg-card border border-hairline rounded-sm p-6 flex flex-col justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-ink-muted mb-3">
              Delivery Target Coordinates
            </p>
            <LocationPicker
              value={requestItem.location.coordinates}
              readOnly={true}
              label="Recipient Facility Coordinates"
            />
          </div>
        </div>
      </div>

      {/* Cancel Confirmation Dialog */}
      <Dialog
        isOpen={isCancelOpen}
        onClose={() => setIsCancelOpen(false)}
        title="Cancel Blood Requisition"
      >
        <div className="space-y-4">
          {actionError && (
            <div className="p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
              <p className="text-xs text-crimson font-mono">{actionError}</p>
            </div>
          )}

          <p className="text-xs text-ink leading-relaxed">
            Are you sure you want to cancel this emergency requisition for{' '}
            <strong className="text-crimson font-mono">
              {requestItem.unitsNeeded} unit(s) of {requestItem.bloodGroup}
            </strong>
            ?
          </p>
          <p className="text-xs text-ink-muted">
            Matching algorithms will immediately stop evaluating voluntary donors for this request.
          </p>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-hairline">
            <Button
              variant="ghost"
              onClick={() => setIsCancelOpen(false)}
              disabled={isActionSubmitting}
            >
              Keep Active
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleCancelRequest()}
              isLoading={isActionSubmitting}
            >
              Confirm Cancellation
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Close / Finalize Confirmation Dialog */}
      <Dialog
        isOpen={isCloseOpen}
        onClose={() => setIsCloseOpen(false)}
        title="Finalize Blood Requisition"
      >
        <div className="space-y-4">
          {actionError && (
            <div className="p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
              <p className="text-xs text-crimson font-mono">{actionError}</p>
            </div>
          )}

          <p className="text-xs text-ink leading-relaxed">
            Finalize blood requisition with{' '}
            <strong className="text-ink font-mono">
              {requestItem.unitsConfirmed} confirmed units
            </strong>
            .
          </p>
          <p className="text-xs text-ink-muted">
            {requestItem.unitsConfirmed >= requestItem.unitsNeeded
              ? 'This will mark the request as fulfilled.'
              : requestItem.unitsConfirmed > 0
                ? 'This will close the request as partially fulfilled.'
                : 'Zero units have been confirmed. This will transition the requisition to cancelled.'}
          </p>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-hairline">
            <Button
              variant="ghost"
              onClick={() => setIsCloseOpen(false)}
              disabled={isActionSubmitting}
            >
              Back
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleCloseRequest()}
              isLoading={isActionSubmitting}
            >
              Finalize Request
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
