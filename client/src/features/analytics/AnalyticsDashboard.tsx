import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, Clock, Users, ArrowUpRight, Calendar } from 'lucide-react';
import { http, ApiError } from '../../lib/http';
import { Select } from '../../components/ui/Select';
import { Input } from '../../components/ui/Input';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { AccessibleBarChart, BreakdownBar } from './AnalyticsCharts';
import { CoverageMap } from './CoverageMap';
import type { DashboardMetricsResponse } from './types';

export const AnalyticsDashboard: React.FC = () => {
  const [rangePreset, setRangePreset] = useState<'7d' | '30d' | 'custom'>('30d');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  // Calculate actual date strings based on preset
  const { computedFrom, computedTo } = React.useMemo(() => {
    if (rangePreset === 'custom') {
      return { computedFrom: fromDate, computedTo: toDate };
    }
    const now = new Date();
    const days = rangePreset === '7d' ? 7 : 30;
    const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    return {
      computedFrom: start.toISOString().split('T')[0],
      computedTo: now.toISOString().split('T')[0],
    };
  }, [rangePreset, fromDate, toDate]);

  const { data, isLoading, error, refetch } = useQuery<DashboardMetricsResponse, ApiError>({
    queryKey: ['analytics', 'dashboard', { computedFrom, computedTo }],
    queryFn: () => {
      const params: Record<string, string> = {};
      if (computedFrom) params.from = computedFrom;
      if (computedTo) params.to = computedTo;
      return http.get<DashboardMetricsResponse>('/analytics/dashboard', { params });
    },
  });

  // Prepare chart series from API payload
  const expansionData = React.useMemo(() => {
    if (!data?.radiusExpansionFrequency?.distribution) return [];
    return data.radiusExpansionFrequency.distribution.map((d) => ({
      label: `Step ${d.step}`,
      value: d.count,
    }));
  }, [data]);

  const donorData = React.useMemo(() => {
    if (!data?.donorDistribution?.distribution) return [];
    return data.donorDistribution.distribution.map((d) => ({
      label: d.bloodGroup,
      value: d.count,
    }));
  }, [data]);

  const statusItems = React.useMemo(() => {
    if (!data?.requestsByStatus) return [];
    const colors: Record<string, string> = {
      fulfilled: '#10b981', // emerald
      in_progress: '#a0c3ec', // breeze
      searching: '#ff7a17', // sunset
      cancelled: '#7d8187', // mute
      expired: '#e11d48', // crimson
    };
    return Object.entries(data.requestsByStatus).map(([status, item]) => ({
      label: status.replace('_', ' ').toUpperCase(),
      count: item.count,
      percentage: item.percentage,
      color: colors[status] || '#7d8187',
    }));
  }, [data]);

  const urgencyItems = React.useMemo(() => {
    if (!data?.requestsByUrgency) return [];
    const colors: Record<string, string> = {
      critical: '#e11d48', // crimson
      urgent: '#ff7a17', // sunset
      standard: '#a0c3ec', // breeze
    };
    return Object.entries(data.requestsByUrgency).map(([urgency, item]) => ({
      label: urgency.toUpperCase(),
      count: item.count,
      percentage: item.percentage,
      color: colors[urgency] || '#7d8187',
    }));
  }, [data]);

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header & Date Range Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-crimson" />
            <h1 className="text-xl font-mono uppercase tracking-header text-ink">
              Operational Analytics
            </h1>
          </div>
          <p className="text-xs font-mono uppercase tracking-caption-mono text-mute mt-1">
            Real-time pipeline metrics · response latencies · geographic coverage
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-canvas-soft border border-hairline rounded-sm px-2 py-1">
            <Calendar className="w-3.5 h-3.5 text-mute" />
            <Select
              value={rangePreset}
              onChange={(e) => setRangePreset(e.target.value as '7d' | '30d' | 'custom')}
              className="text-xs font-mono py-0 h-6 border-0 bg-transparent focus:ring-0"
            >
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="custom">Custom Range</option>
            </Select>
          </div>

          {rangePreset === 'custom' && (
            <div className="flex items-center gap-1">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="text-xs font-mono py-1 h-8 w-32"
              />
              <span className="text-mute text-xs">to</span>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="text-xs font-mono py-1 h-8 w-32"
              />
            </div>
          )}
        </div>
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : (
        <>
          {/* Key Metric Headline Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-card border border-hairline bg-card">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-caption-mono text-mute">
                <span>Donor Response Rate</span>
                <Activity className="w-4 h-4 text-mute" />
              </div>
              <div className="mt-2 text-2xl font-mono text-ink font-semibold">
                {isLoading ? (
                  <Skeleton className="h-8 w-20" />
                ) : (
                  `${data?.responseRate.ratePercentage.toFixed(1) ?? 0}%`
                )}
              </div>
              <div className="mt-1 text-xs text-mute font-mono">
                {data?.responseRate.totalResponded ?? 0} responses / {data?.responseRate.totalDispatched ?? 0} calls
              </div>
            </div>

            <div className="p-4 rounded-card border border-hairline bg-card">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-caption-mono text-mute">
                <span>Time to First Positive</span>
                <Clock className="w-4 h-4 text-mute" />
              </div>
              <div className="mt-2 text-2xl font-mono text-ink font-semibold">
                {isLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  `${data?.timeToFirstPositive.avgMinutes.toFixed(1) ?? 0}m`
                )}
              </div>
              <div className="mt-1 text-xs text-mute font-mono">
                Median: {data?.timeToFirstPositive.medianSeconds ?? 0}s across {data?.timeToFirstPositive.sampleCount ?? 0} reqs
              </div>
            </div>

            <div className="p-4 rounded-card border border-hairline bg-card">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-caption-mono text-mute">
                <span>Contacted / Fulfilment</span>
                <Users className="w-4 h-4 text-mute" />
              </div>
              <div className="mt-2 text-2xl font-mono text-ink font-semibold">
                {isLoading ? (
                  <Skeleton className="h-8 w-20" />
                ) : (
                  `${data?.candidatesPerFulfilment.avgCandidates.toFixed(1) ?? 0}`
                )}
              </div>
              <div className="mt-1 text-xs text-mute font-mono">
                Min: {data?.candidatesPerFulfilment.minCandidates ?? 0} · Max: {data?.candidatesPerFulfilment.maxCandidates ?? 0}
              </div>
            </div>

            <div className="p-4 rounded-card border border-hairline bg-card">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-caption-mono text-mute">
                <span>Total Donors Mapped</span>
                <ArrowUpRight className="w-4 h-4 text-mute" />
              </div>
              <div className="mt-2 text-2xl font-mono text-ink font-semibold">
                {isLoading ? (
                  <Skeleton className="h-8 w-24" />
                ) : (
                  data?.geographicCoverage.totalDonorsMapped ?? 0
                )}
              </div>
              <div className="mt-1 text-xs text-mute font-mono">
                Across {data?.geographicCoverage.totalFacilities ?? 0} blood banking facilities
              </div>
            </div>
          </div>

          {/* Breakdown Segment Bars */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <BreakdownBar
              title="Requests by Urgency Tier"
              items={urgencyItems}
              unit="requests"
            />
            <BreakdownBar
              title="Requests by Pipeline Status"
              items={statusItems}
              unit="requests"
            />
          </div>

          {/* Real Accessible SVG Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AccessibleBarChart
              title="Radius Expansion Frequency"
              subtitle="Dispatch escalation steps before positive donor match"
              unit="expansions"
              data={expansionData}
              barColor="#a0c3ec"
            />
            <AccessibleBarChart
              title="Donor Distribution by Blood Group"
              subtitle="Registered and eligible donors in registry"
              unit="donors"
              data={donorData}
              barColor="#ff7a17"
            />
          </div>

          {/* Interactive Leaflet Coverage Map */}
          <CoverageMap
            coverage={data?.geographicCoverage}
            isLoading={isLoading}
          />
        </>
      )}
    </div>
  );
};
