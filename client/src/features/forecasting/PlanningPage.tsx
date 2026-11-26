import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, TrendingUp, AlertTriangle } from 'lucide-react';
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
import { ForecastLineChart } from './ForecastLineChart';
import type { ForecastResponsePayload, BloodGroup } from './types';

const BLOOD_GROUPS: BloodGroup[] = ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'];

export const PlanningPage: React.FC = () => {
  const [selectedGroup, setSelectedGroup] = useState<BloodGroup | 'ALL'>('ALL');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { data, isLoading, error, refetch } = useQuery<ForecastResponsePayload, ApiError>({
    queryKey: ['forecasting', 'demand'],
    queryFn: () => http.get<ForecastResponsePayload>('/forecasts'),
  });

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await http.get('/forecasts?refresh=true');
      await refetch();
    } finally {
      setIsRefreshing(false);
    }
  };

  const results = data?.forecast.results || [];
  const history = data?.history || ({} as Record<BloodGroup, []>);

  const displayedResults = selectedGroup === 'ALL'
    ? results
    : results.filter((r) => r.bloodGroup === selectedGroup);

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-crimson" />
            <h1 className="text-xl font-mono uppercase tracking-header text-ink">
              Blood Demand Planning & Forecasting
            </h1>
          </div>
          <p className="text-xs font-mono uppercase tracking-caption-mono text-mute mt-1">
            Predictive time series models (SARIMA / XGBoost / Seasonal-Naive) · rolling-origin evaluation
          </p>
        </div>

        <div className="flex items-center gap-3">
          {data?.forecast.fallbackUsed && (
            <Badge variant="warning" className="flex items-center gap-1.5 py-1">
              <AlertTriangle className="w-3.5 h-3.5 text-sunset" />
              <span>FALLBACK ACTIVE (SEASONAL-NAIVE)</span>
            </Badge>
          )}

          <Button
            variant="outline-sm"
            onClick={() => void handleManualRefresh()}
            disabled={isRefreshing || isLoading}
            className="flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Updating Models...' : 'Re-forecast'}</span>
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      ) : (
        <>
          {/* Metadata Banner */}
          <div className="p-4 rounded-card border border-hairline bg-card flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
            <div className="flex items-center gap-4">
              <div>
                <span className="text-mute">Model Version: </span>
                <span className="text-ink font-semibold">{data?.forecast.modelVersion || '—'}</span>
              </div>
              <span className="text-hairline">|</span>
              <div>
                <span className="text-mute">Horizon: </span>
                <span className="text-ink">{data?.forecast.horizonDays || 7} Days</span>
              </div>
              <span className="text-hairline">|</span>
              <div>
                <span className="text-mute">Generated: </span>
                <span className="text-ink">
                  {data?.forecast.generatedAt
                    ? new Date(data.forecast.generatedAt).toLocaleString()
                    : '—'}
                </span>
              </div>
            </div>

            {/* Filter pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setSelectedGroup('ALL')}
                className={`px-2.5 py-1 rounded-sm text-xs font-mono transition-colors ${
                  selectedGroup === 'ALL'
                    ? 'bg-crimson text-white font-medium'
                    : 'bg-canvas-soft text-mute hover:text-ink'
                }`}
              >
                ALL
              </button>
              {BLOOD_GROUPS.map((bg) => (
                <button
                  key={bg}
                  onClick={() => setSelectedGroup(bg)}
                  className={`px-2 py-1 rounded-sm text-xs font-mono transition-colors ${
                    selectedGroup === bg
                      ? 'bg-crimson text-white font-medium'
                      : 'bg-canvas-soft text-mute hover:text-ink'
                  }`}
                >
                  {bg}
                </button>
              ))}
            </div>
          </div>

          {/* Line Charts Grid */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-mute" />
                <h2 className="text-sm font-mono uppercase tracking-caption-mono text-ink">
                  7-Day Projected Demand vs. Trailing 14-Day History
                </h2>
              </div>
              <span className="text-xs font-mono text-mute">
                Point predictions with calibrated 95% uncertainty
              </span>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-60 rounded-card" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {displayedResults.map((r) => (
                  <ForecastLineChart
                    key={r.bloodGroup}
                    bloodGroup={r.bloodGroup}
                    modelName={r.modelName}
                    history={history[r.bloodGroup] || []}
                    forecast={r.forecast}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Model Error Metrics Table */}
          <div className="space-y-4 pt-4 border-t border-hairline">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-mono uppercase tracking-caption-mono text-ink">
                Model Performance & Rolling-Origin Error Metrics
              </h2>
              <span className="text-xs font-mono text-mute">
                MAPE reported only where demand is &ge; 3 units
              </span>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Blood Group</TableHead>
                  <TableHead>Active Algorithm</TableHead>
                  <TableHead className="text-right">MAE (Units)</TableHead>
                  <TableHead className="text-right">RMSE (Units)</TableHead>
                  <TableHead className="text-right">MAPE (%)</TableHead>
                  <TableHead className="text-right">7-Day Projected Sum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((r) => {
                  const projectedTotal = r.forecast.reduce(
                    (acc, pt) => acc + pt.predictedDemand,
                    0,
                  );
                  return (
                    <TableRow key={r.bloodGroup}>
                      <TableCell className="font-mono font-semibold text-ink">
                        {r.bloodGroup}
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.modelName.includes('fallback') ? 'warning' : 'outline'}>
                          {r.modelName.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {r.metrics.mae.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {r.metrics.rmse.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-ink">
                        {r.metrics.mape !== null && r.metrics.mape !== undefined
                          ? `${r.metrics.mape.toFixed(1)}%`
                          : 'N/A (Near Zero)'}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-crimson">
                        {Math.round(projectedTotal)} Units
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
};
