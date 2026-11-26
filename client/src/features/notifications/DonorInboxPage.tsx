import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { http } from '../../lib/http';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Bell, CheckCircle2, XCircle, Clock, ShieldCheck } from 'lucide-react';

interface NotificationItem {
  _id: string;
  requestId: {
    _id: string;
    bloodGroup: string;
    component: string;
    unitsNeeded: number;
    urgency: 'critical' | 'urgent' | 'standard';
  };
  batchNo: number;
  response: 'pending' | 'accepted' | 'declined' | 'expired';
  expiresAt: string;
  createdAt: string;
}

export const DonorInboxPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const {
    data: notifications,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['donor-notifications'],
    queryFn: async () => {
      const res = await http.get<{ data: NotificationItem[] }>('/notifications');
      return res.data;
    },
    refetchInterval: 10000, // Background poll every 10 seconds
  });

  const acceptMutation = useMutation({
    mutationFn: async (id: string) => {
      return http.post(`/notifications/${id}/accept`, {});
    },
    onSuccess: () => {
      setFeedback({
        type: 'success',
        message: 'Request accepted! Your contact has been securely provided to the hospital.',
      });
      void queryClient.invalidateQueries({ queryKey: ['donor-notifications'] });
    },
    onError: (err: Error) => {
      setFeedback({
        type: 'error',
        message: err.message || 'Failed to accept notification.',
      });
    },
  });

  const declineMutation = useMutation({
    mutationFn: async (id: string) => {
      return http.post(`/notifications/${id}/decline`, {});
    },
    onSuccess: () => {
      setFeedback({
        type: 'success',
        message: 'Request declined.',
      });
      void queryClient.invalidateQueries({ queryKey: ['donor-notifications'] });
    },
    onError: (err: Error) => {
      setFeedback({
        type: 'error',
        message: err.message || 'Failed to decline notification.',
      });
    },
  });

  const enableBrowserPush = async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatus('Web Push is not supported in this browser.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushStatus('Push notification permission denied.');
        return;
      }

      setPushStatus('Push notification permissions granted for this device.');
    } catch {
      setPushStatus('Failed to enable push notifications.');
    }
  };

  const getUrgencyBadge = (urgency?: string) => {
    switch (urgency) {
      case 'critical':
        return <Badge variant="danger">CRITICAL</Badge>;
      case 'urgent':
        return <Badge variant="warning">URGENT</Badge>;
      default:
        return <Badge variant="outline">STANDARD</Badge>;
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12">
        <Spinner size="lg" />
        <p className="mt-3 font-mono text-xs text-ink-muted">Checking donation requests...</p>
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorState
        title="Could not load notifications"
        message={error instanceof Error ? error.message : 'Unknown error'}
        onRetry={() => void refetch()}
      />
    );
  }

  const items = notifications || [];
  const pendingItems = items.filter((n) => n.response === 'pending');
  const pastItems = items.filter((n) => n.response !== 'pending');

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header with push notification toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-hairline gap-4">
        <div>
          <h1 className="text-xl font-mono tracking-tight font-medium text-ink flex items-center gap-2">
            <Bell className="w-5 h-5 text-crimson" />
            Donation Dispatch Inbox
          </h1>
          <p className="text-xs text-ink-muted font-sans mt-0.5">
            Real-time emergency donor requests matched to your blood profile and radius.
          </p>
        </div>

        <Button
          variant="outline-sm"
          onClick={() => void enableBrowserPush()}
          className="flex items-center gap-2 self-start sm:self-auto"
        >
          <ShieldCheck className="w-4 h-4 text-emerald" />
          <span>Enable Web Push</span>
        </Button>
      </div>

      {pushStatus && (
        <div className="p-3 bg-canvas-subtle border border-hairline rounded-sm text-xs font-mono text-ink-muted">
          {pushStatus}
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-sm border text-xs font-mono flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald/10 border-emerald/30 text-emerald'
              : 'bg-crimson/10 border-crimson/30 text-crimson'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="ml-4 underline hover:opacity-80 text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Pending Dispatch Section */}
      <div className="space-y-4">
        <h2 className="text-sm font-mono uppercase tracking-wider text-ink-muted flex items-center gap-2">
          <span>Active Inquiries</span>
          <span className="w-2 h-2 rounded-full bg-crimson animate-pulse" />
        </h2>

        {pendingItems.length === 0 ? (
          <EmptyState
            title="No active donation alerts"
            description="You are on standby. When a nearby hospital requires your blood group, you will receive an emergency dispatch alert."
          />
        ) : (
          <div className="space-y-3">
            {pendingItems.map((notif) => (
              <div
                key={notif._id}
                className="p-4 border border-hairline rounded-sm bg-canvas-soft flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-base font-bold text-crimson">
                      {notif.requestId?.bloodGroup || 'Blood'} Needed
                    </span>
                    {getUrgencyBadge(notif.requestId?.urgency)}
                    <Badge variant="outline">Batch #{notif.batchNo}</Badge>
                  </div>

                  <p className="text-xs text-ink font-sans">
                    Hospital requesting {notif.requestId?.unitsNeeded ?? 1} unit(s) of{' '}
                    <strong className="font-mono">{notif.requestId?.component || 'whole blood'}</strong>.
                  </p>

                  <div className="flex items-center gap-3 text-[11px] font-mono text-ink-muted">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Expires: {new Date(notif.expiresAt).toLocaleTimeString()}
                    </span>
                    <span>Received: {new Date(notif.createdAt).toLocaleTimeString()}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end md:self-auto">
                  <Button
                    variant="outline-sm"
                    onClick={() => declineMutation.mutate(notif._id)}
                    disabled={declineMutation.isPending || acceptMutation.isPending}
                    className="flex items-center gap-1 text-ink-muted hover:text-crimson"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Decline</span>
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => acceptMutation.mutate(notif._id)}
                    disabled={acceptMutation.isPending || declineMutation.isPending}
                    className="flex items-center gap-1 text-xs py-1 px-3"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Accept & Donate</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* History Section */}
      {pastItems.length > 0 && (
        <div className="pt-6 border-t border-hairline space-y-3">
          <h2 className="text-sm font-mono uppercase tracking-wider text-ink-muted">
            Past Responses
          </h2>
          <div className="divide-y divide-hairline border border-hairline rounded-sm bg-canvas">
            {pastItems.map((past) => (
              <div
                key={past._id}
                className="p-3 text-xs flex items-center justify-between font-mono"
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold text-ink">
                    {past.requestId?.bloodGroup || 'Blood'}
                  </span>
                  <span className="text-ink-muted">
                    {new Date(past.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div>
                  {past.response === 'accepted' && (
                    <Badge variant="success">ACCEPTED</Badge>
                  )}
                  {past.response === 'declined' && (
                    <Badge variant="outline">DECLINED</Badge>
                  )}
                  {past.response === 'expired' && (
                    <Badge variant="danger">EXPIRED</Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
