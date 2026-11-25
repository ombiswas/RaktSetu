import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Check, X } from 'lucide-react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/Table';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Dialog } from '../../components/ui/Dialog';
import { Textarea } from '../../components/ui/Textarea';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { http, ApiError } from '../../lib/http';

export interface PendingOrganisation {
  id: string;
  email: string;
  role: 'hospital' | 'bloodbank';
  status: 'pending';
  createdAt: string;
}

export const PendingOrganisationsQueue: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [selectedOrg, setSelectedOrg] = useState<PendingOrganisation | null>(null);
  const [actionType, setActionType] = useState<'approve' | 'reject' | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery<
    { organisations: PendingOrganisation[] },
    ApiError
  >({
    queryKey: ['pending-organisations'],
    queryFn: () =>
      http.get<{ organisations: PendingOrganisation[] }>('/admin/organisations/pending'),
  });

  const organisations = data?.organisations ?? [];

  const handleOpenAction = (org: PendingOrganisation, type: 'approve' | 'reject') => {
    setSelectedOrg(org);
    setActionType(type);
    setRejectReason('');
    setActionError(null);
  };

  const handleCloseDialog = () => {
    setSelectedOrg(null);
    setActionType(null);
    setRejectReason('');
    setActionError(null);
  };

  const handleConfirmAction = async () => {
    if (!selectedOrg || !actionType) return;

    setIsSubmitting(true);
    setActionError(null);

    try {
      if (actionType === 'approve') {
        await http.post(`/admin/organisations/${selectedOrg.id}/approve`);
        toast({
          title: 'Organisation Approved',
          description: `${selectedOrg.email} has been verified and granted active system access.`,
          type: 'success',
        });
      } else {
        await http.post(`/admin/organisations/${selectedOrg.id}/reject`, {
          reason: rejectReason.trim() || undefined,
        });
        toast({
          title: 'Registration Rejected',
          description: `${selectedOrg.email} registration was rejected.`,
          type: 'info',
        });
      }

      handleCloseDialog();
      void queryClient.invalidateQueries({ queryKey: ['pending-organisations'] });
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.message);
      } else {
        setActionError('Failed to process administrative decision.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto space-y-4 py-4">
        <Skeleton className="h-16 w-full rounded-sm" />
        <Skeleton className="h-64 w-full rounded-sm" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto py-12">
        <ErrorState
          title="Failed to load verification queue"
          message={error.message || 'Could not retrieve pending organisations.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 py-4">
      {/* Title block */}
      <div className="bg-card border border-hairline rounded-sm p-6 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck className="w-4 h-4 text-crimson" />
            <h1 className="text-xl text-ink font-sans">Institutional Verification Queue</h1>
          </div>
          <p className="text-xs text-ink-muted">
            Audit and authorize hospitals and blood banks requesting emergency dispatch credentials.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="default">{organisations.length} PENDING</Badge>
        </div>
      </div>

      {/* Main Table or Empty State */}
      <div className="bg-card border border-hairline rounded-sm p-6">
        {organisations.length === 0 ? (
          <EmptyState
            title="Verification queue clear"
            description="All institutional registration requests have been audited. New registrations will appear here for verification."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account Email</TableHead>
                <TableHead>Entity Classification</TableHead>
                <TableHead>Requested On</TableHead>
                <TableHead className="text-right">Audit Decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {organisations.map((org) => (
                <TableRow key={org.id}>
                  <TableCell className="font-mono text-xs text-ink">{org.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {org.role === 'hospital' ? 'HOSPITAL CLINIC' : 'BLOOD REPOSITORY'}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-ink-muted">
                    {new Date(org.createdAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="outline-sm"
                        onClick={() => handleOpenAction(org, 'approve')}
                        className="text-emerald-400 hover:text-emerald-300 border-hairline hover:border-emerald-500/50"
                      >
                        <Check className="w-3.5 h-3.5 mr-1" />
                        Approve
                      </Button>
                      <Button
                        variant="outline-sm"
                        onClick={() => handleOpenAction(org, 'reject')}
                        className="text-crimson hover:text-crimson-hover border-hairline hover:border-crimson/50"
                      >
                        <X className="w-3.5 h-3.5 mr-1" />
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Action Dialog */}
      <Dialog
        isOpen={Boolean(selectedOrg && actionType)}
        onClose={handleCloseDialog}
        title={
          actionType === 'approve'
            ? 'Confirm Institutional Authorization'
            : 'Reject Institutional Registration'
        }
      >
        <div className="space-y-4">
          {actionError && (
            <div className="p-3 bg-crimson/10 border border-crimson/30 rounded-sm">
              <p className="text-xs text-crimson font-mono">{actionError}</p>
            </div>
          )}

          {actionType === 'approve' ? (
            <div className="space-y-3">
              <p className="text-xs text-ink leading-relaxed">
                You are about to authorize{' '}
                <strong className="text-crimson font-mono">{selectedOrg?.email}</strong> as an
                active {selectedOrg?.role}.
              </p>
              <p className="text-xs text-ink-muted">
                This will grant immediate permission to initiate emergency blood requests and query
                matched donor networks.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-ink leading-relaxed">
                You are rejecting the registration for{' '}
                <strong className="text-crimson font-mono">{selectedOrg?.email}</strong>.
              </p>
              <FormField label="Rejection Justification (Optional audit note)">
                <Textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Unverifiable medical establishment license."
                  rows={3}
                />
              </FormField>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-hairline">
            <Button variant="ghost" onClick={handleCloseDialog} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button
              variant={actionType === 'approve' ? 'primary' : 'danger'}
              onClick={() => void handleConfirmAction()}
              isLoading={isSubmitting}
            >
              {actionType === 'approve' ? 'Authorize Entity' : 'Confirm Rejection'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
