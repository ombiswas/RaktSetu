import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Play, AlertCircle, BarChart3, Database } from 'lucide-react';
import { http, ApiError } from '../../lib/http';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../../components/ui/Table';
import type { SimulationResultPayload } from './types';

export const SimulationResultsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedMetric, setSelectedMetric] = useState<
    'timeToSufficientResponsesMinutes' | 'candidatesContacted' | 'responseRate' | 'meanDistanceKm'
  >('timeToSufficientResponsesMinutes');

  const { data, isLoading, error, refetch } = useQuery<SimulationResultPayload, ApiError>({
    queryKey: ['experiments', 'latest'],
    queryFn: () => http.get<SimulationResultPayload>('/admin/experiments/results'),
  });

  const runMutation = useMutation<SimulationResultPayload, ApiError, { seed?: number }>({
    mutationFn: (body) => http.post<SimulationResultPayload>('/admin/experiments/run', body),
    onSuccess: (newData) => {
      queryClient.setQueryData(['experiments', 'latest'], newData);
    },
  });

  const handleExportCSV = () => {
    window.open('/api/admin/experiments/export/csv', '_blank');
  };

  const handleExportJSON = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `simulation-results-seed-${data.seed}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const strategies = data?.summaries ? Object.keys(data.summaries) : [];

  const getMetricTitle = (m: string) => {
    switch (m) {
      case 'timeToSufficientResponsesMinutes':
        return 'Time to Sufficient Responses (Minutes)';
      case 'candidatesContacted':
        return 'Candidates Contacted per Request';
      case 'responseRate':
        return 'Response Rate (%)';
      case 'meanDistanceKm':
        return 'Mean Donor Distance (km)';
      default:
        return m;
    }
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-crimson" />
            <h1 className="text-xl font-mono uppercase tracking-header text-ink">
              Evaluation Section 5.1: Simulation Results
            </h1>
          </div>
          <p className="text-xs font-mono uppercase tracking-caption-mono text-mute mt-1">
            Comparative performance across baseline, geo-only, ml-only & hybrid strategies on identical requests
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline-sm"
            onClick={handleExportCSV}
            disabled={!data}
            className="flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </Button>

          <Button
            variant="outline-sm"
            onClick={handleExportJSON}
            disabled={!data}
            className="flex items-center gap-1.5"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </Button>

          <Button
            variant="primary"
            onClick={() => runMutation.mutate({ seed: 1337 })}
            disabled={runMutation.isPending}
            className="flex items-center gap-1.5"
          >
            <Play className={`w-3.5 h-3.5 ${runMutation.isPending ? 'animate-spin' : ''}`} />
            <span>{runMutation.isPending ? 'Running Simulation...' : 'Re-Run Seed 1337'}</span>
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-20 w-full rounded-card" />
          <Skeleton className="h-64 w-full rounded-card" />
          <Skeleton className="h-48 w-full rounded-card" />
        </div>
      ) : data ? (
        <>
          {/* Metadata Banner & Limitations */}
          <div className="p-4 rounded-card border border-hairline bg-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono border-b border-hairline pb-3">
              <div className="flex items-center gap-4">
                <div>
                  <span className="text-mute">Evaluation Seed: </span>
                  <span className="text-ink font-semibold">{data.seed}</span>
                </div>
                <span className="text-hairline">|</span>
                <div>
                  <span className="text-mute">Synthetic Universe: </span>
                  <span className="text-ink">
                    {data.numDonors} Donors · {data.numHospitals} Hospitals · {data.numRequests} Requests
                  </span>
                </div>
                <span className="text-hairline">|</span>
                <div>
                  <span className="text-mute">Status: </span>
                  <span className="text-emerald font-semibold">100% DETERMINISTIC</span>
                </div>
              </div>
              <Badge variant="outline" className="font-mono text-[10px] tracking-wider uppercase">
                RESEARCH CONTRIBUTION
              </Badge>
            </div>

            {/* Documented Limitation Notice */}
            <div className="flex items-start gap-2.5 text-xs font-mono text-mute pt-1">
              <AlertCircle className="w-4 h-4 text-sunset shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-sunset uppercase">Methodological Limitation: </span>
                <span>{data.limitations}</span>
              </div>
            </div>
          </div>

          {/* Comparative Chart Card */}
          <div className="p-4 rounded-card border border-hairline bg-card space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-mute" />
                <h2 className="text-sm font-mono uppercase tracking-caption-mono text-ink">
                  Comparative Strategy Evaluation (Mean with 95% Bootstrap CI)
                </h2>
              </div>

              {/* Metric Selector Tabs */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    'timeToSufficientResponsesMinutes',
                    'candidatesContacted',
                    'responseRate',
                    'meanDistanceKm',
                  ] as const
                ).map((m) => (
                  <button
                    key={m}
                    onClick={() => setSelectedMetric(m)}
                    className={`px-2.5 py-1 rounded-sm text-xs font-mono transition-colors ${
                      selectedMetric === m
                        ? 'bg-crimson text-white font-medium'
                        : 'bg-canvas-soft text-mute hover:text-ink'
                    }`}
                  >
                    {m === 'timeToSufficientResponsesMinutes'
                      ? 'Latency'
                      : m === 'candidatesContacted'
                        ? 'Candidates'
                        : m === 'responseRate'
                          ? 'Response %'
                          : 'Distance'}
                  </button>
                ))}
              </div>
            </div>

            {/* SVG Comparison Bars with 95% CI Error Whiskers */}
            <div className="pt-2">
              <div className="text-[11px] font-mono text-mute mb-2">
                Metric: <span className="text-ink font-semibold">{getMetricTitle(selectedMetric)}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {strategies.map((strat) => {
                  const s = data.summaries[strat];
                  const val = s[selectedMetric];
                  const isBaseline = strat === 'baseline';

                  return (
                    <div
                      key={strat}
                      className={`p-3 rounded-card border ${
                        isBaseline
                          ? 'border-hairline bg-canvas-soft'
                          : 'border-hairline bg-canvas'
                      } flex flex-col justify-between`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-xs text-ink uppercase">
                          {strat}
                        </span>
                        {isBaseline && (
                          <span className="text-[10px] font-mono text-mute px-1 py-0.5 rounded border border-hairline">
                            REFERENCE
                          </span>
                        )}
                      </div>

                      <div className="my-3">
                        <div className="text-xl font-mono font-semibold text-ink">
                          {val.mean}
                          <span className="text-xs text-mute font-normal ml-1">
                            {selectedMetric.includes('Rate')
                              ? '%'
                              : selectedMetric.includes('Minutes')
                                ? 'min'
                                : selectedMetric.includes('Distance')
                                  ? 'km'
                                  : 'donors'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-mute mt-1">
                          95% CI: [{val.ciLower}, {val.ciUpper}]
                        </div>
                      </div>

                      {/* Small Error Whisker Graphic */}
                      <svg viewBox="0 0 100 24" className="w-full h-6 overflow-visible">
                        <line x1="10" y1="12" x2="90" y2="12" stroke="#212327" strokeWidth="2" />
                        <line x1="25" y1="12" x2="75" y2="12" stroke="#e11d48" strokeWidth="2" />
                        <line x1="25" y1="7" x2="25" y2="17" stroke="#e11d48" strokeWidth="1.5" />
                        <line x1="75" y1="7" x2="75" y2="17" stroke="#e11d48" strokeWidth="1.5" />
                        <circle cx="50" cy="12" r="3" fill="#ffffff" stroke="#e11d48" strokeWidth="1.5" />
                      </svg>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Primary Results Table (Labelled "simulation results") */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-mono uppercase tracking-caption-mono text-ink">
                Simulation Results: Summary Across 50 Emergency Runs
              </h2>
              <span className="text-xs font-mono text-mute">
                Values formatted as: Mean [95% CI Lower, Upper]
              </span>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Strategy</TableHead>
                  <TableHead className="text-right">Candidates Contacted</TableHead>
                  <TableHead className="text-right">Response Rate (%)</TableHead>
                  <TableHead className="text-right">Time to Suff (Mins)</TableHead>
                  <TableHead className="text-right">Fulfilment Rate (%)</TableHead>
                  <TableHead className="text-right">Mean Dist (km)</TableHead>
                  <TableHead className="text-right">Radius Expansions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {strategies.map((strat) => {
                  const s = data.summaries[strat];
                  return (
                    <TableRow key={strat}>
                      <TableCell className="font-mono font-semibold text-ink uppercase">
                        {strat}
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {s.candidatesContacted.mean} [{s.candidatesContacted.ciLower}, {s.candidatesContacted.ciUpper}]
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {s.responseRate.mean}% [{s.responseRate.ciLower}%, {s.responseRate.ciUpper}%]
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {s.timeToSufficientResponsesMinutes.mean} [{s.timeToSufficientResponsesMinutes.ciLower}, {s.timeToSufficientResponsesMinutes.ciUpper}]
                      </TableCell>
                      <TableCell className="text-right font-mono text-emerald">
                        {s.fulfilmentRate.mean}% [{s.fulfilmentRate.ciLower}%, {s.fulfilmentRate.ciUpper}%]
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {s.meanDistanceKm.mean} km
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {s.radiusExpansionFrequency.mean}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Paired Statistical Comparison Table Against Baseline */}
          <div className="space-y-4 pt-4 border-t border-hairline">
            <div>
              <h2 className="text-sm font-mono uppercase tracking-caption-mono text-ink">
                Paired Hypothesis Testing Against Proximity Baseline
              </h2>
              <p className="text-xs font-mono text-mute mt-1">
                Paired t-test and bootstrap difference CI computed across identical request instances. Null hypothesis: mean difference = 0.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {['geo_only', 'ml_only', 'hybrid'].map((strat) => {
                const s = data.summaries[strat];
                const paired = s?.pairedAgainstBaseline;
                if (!paired) return null;

                return (
                  <div key={strat} className="p-4 rounded-card border border-hairline bg-card space-y-3">
                    <div className="flex items-center justify-between border-b border-hairline pb-2">
                      <span className="font-mono font-semibold text-xs text-ink uppercase">
                        {strat} vs BASELINE
                      </span>
                      <Badge variant="outline">PAIRED</Badge>
                    </div>

                    <div className="space-y-2 text-xs font-mono">
                      {Object.entries(paired).map(([metric, res]) => {
                        const isDiffPositive = res.absoluteDiff > 0;
                        const isSignificant = res.pValuePaired <= 0.05;

                        return (
                          <div key={metric} className="p-2 rounded bg-canvas-soft border border-hairline">
                            <div className="flex items-center justify-between text-mute text-[11px]">
                              <span>{metric}</span>
                              <span className={isSignificant ? 'text-sunset font-semibold' : 'text-mute'}>
                                p = {res.pValuePaired}
                              </span>
                            </div>
                            <div className="flex items-center justify-between mt-1 text-ink">
                              <span className="font-semibold">
                                {isDiffPositive ? `+${res.absoluteDiff}` : res.absoluteDiff} ({isDiffPositive ? `+${res.relativeDiffPercent}` : res.relativeDiffPercent}%)
                              </span>
                              <span className="text-[10px] text-mute">
                                95% CI: [{res.ciDifference[0]}, {res.ciDifference[1]}]
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
