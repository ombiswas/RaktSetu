import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { http, ApiError } from '../../lib/http';
import type { BloodGroup } from '../donor/types';
import type { BloodRequestListResponse, RequestStatus, RequestUrgency } from './types';

const bloodGroups: BloodGroup[] = ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'];

export const RequestListPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('');
  const [bloodGroupFilter, setBloodGroupFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const limit = 10;

  const { data, isLoading, error, refetch } = useQuery<BloodRequestListResponse, ApiError>({
    queryKey: ['blood-requests', { page, limit, statusFilter, urgencyFilter, bloodGroupFilter }],
    queryFn: () => {
      const params: Record<string, string | number> = { page, limit };
      if (statusFilter) params.status = statusFilter;
      if (urgencyFilter) params.urgency = urgencyFilter;
      if (bloodGroupFilter) params.bloodGroup = bloodGroupFilter;
      return http.get<BloodRequestListResponse>('/blood-requests', { params });
    },
  });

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
      <div className="max-w-6xl mx-auto space-y-4 py-4">
        <Skeleton className="h-16 w-full rounded-sm" />
        <Skeleton className="h-96 w-full rounded-sm" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto py-12">
        <ErrorState
          title="Failed to load blood requests"
          message={error.message || 'Unable to retrieve hospital request register.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="max-w-6xl mx-auto space-y-6 py-4">
      {/* Header */}
      <div className="bg-card border border-hairline rounded-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-crimson mb-1">
            Clinical Requisitions
          </p>
          <h1 className="text-xl text-ink font-sans">Hospital Blood Requests</h1>
          <p className="text-xs text-ink-muted mt-1">
            Emergency matching ledger for voluntary donor dispatch and platelet/RBC supply.
          </p>
        </div>
        <Link to="/hospital/requests/new">
          <Button variant="primary" className="flex items-center gap-1.5">
            <Plus className="w-4 h-4" />
            <span>New Requisition</span>
          </Button>
        </Link>
      </div>

      {/* Filter Row */}
      <div className="bg-card border border-hairline rounded-sm p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block font-mono text-[10px] uppercase text-ink-muted mb-1">
            Status Filter
          </label>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="created">Created</option>
            <option value="matching">Matching</option>
            <option value="notifying">Notifying</option>
            <option value="partially_fulfilled">Partially Fulfilled</option>
            <option value="fulfilled">Fulfilled</option>
            <option value="cancelled">Cancelled</option>
            <option value="expired">Expired</option>
          </Select>
        </div>

        <div>
          <label className="block font-mono text-[10px] uppercase text-ink-muted mb-1">
            Urgency Filter
          </label>
          <Select
            value={urgencyFilter}
            onChange={(e) => {
              setUrgencyFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Urgencies</option>
            <option value="critical">Critical</option>
            <option value="urgent">Urgent</option>
            <option value="standard">Standard</option>
          </Select>
        </div>

        <div>
          <label className="block font-mono text-[10px] uppercase text-ink-muted mb-1">
            Blood Group
          </label>
          <Select
            value={bloodGroupFilter}
            onChange={(e) => {
              setBloodGroupFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Groups</option>
            {bloodGroups.map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Main Table or Empty State */}
      <div className="bg-card border border-hairline rounded-sm p-6">
        {items.length === 0 ? (
          <EmptyState
            title="No blood requests found"
            description={
              statusFilter || urgencyFilter || bloodGroupFilter
                ? 'No requisitions match the selected filters.'
                : 'Your facility has not logged any active blood requisitions.'
            }
            action={
              <Link to="/hospital/requests/new">
                <Button variant="outline-sm">Initiate Emergency Request</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Target Group</TableHead>
                  <TableHead>Component</TableHead>
                  <TableHead>Units Required</TableHead>
                  <TableHead>Urgency</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Needed By</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((req) => (
                  <TableRow key={req._id}>
                    <TableCell className="font-mono text-sm text-crimson font-normal">
                      {req.bloodGroup}
                    </TableCell>
                    <TableCell className="text-xs text-ink uppercase font-mono">
                      {req.component === 'whole_blood' ? 'Whole Blood' : 'PRBC'}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {req.unitsConfirmed} / {req.unitsNeeded} units
                    </TableCell>
                    <TableCell>{getUrgencyBadge(req.urgency)}</TableCell>
                    <TableCell>{getStatusBadge(req.status)}</TableCell>
                    <TableCell className="font-mono text-xs text-ink-muted">
                      {new Date(req.neededBy).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link to={`/hospital/requests/${req._id}`}>
                        <Button variant="outline-sm">Details</Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="pt-4 border-t border-hairline flex items-center justify-between text-xs font-mono text-ink-muted">
                <span>
                  Showing {items.length} of {total} requests
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                    Previous
                  </Button>
                  <span className="text-ink">
                    Page {page} of {totalPages}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
