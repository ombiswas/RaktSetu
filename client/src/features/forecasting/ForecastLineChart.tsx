import React from 'react';
import type { ForecastHorizonPoint, HistoricalDemandPoint } from './types';

interface ForecastLineChartProps {
  bloodGroup: string;
  modelName: string;
  history: HistoricalDemandPoint[];
  forecast: ForecastHorizonPoint[];
}

export const ForecastLineChart: React.FC<ForecastLineChartProps> = ({
  bloodGroup,
  modelName,
  history,
  forecast,
}) => {
  // Take trailing 14 days of history for clarity
  const trailingHistory = history.slice(-14);

  // Combine points for domain scaling
  const allHistoryDemands = trailingHistory.map((d) => d.demand);
  const allForecastDemands = forecast.map((f) => f.predictedDemand);
  const allUppers = forecast.map((f) => f.upperBound ?? f.predictedDemand);

  const maxVal = Math.max(
    ...allHistoryDemands,
    ...allForecastDemands,
    ...allUppers,
    5,
  );
  const minVal = 0;

  const width = 580;
  const height = 200;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 30;

  const totalPoints = trailingHistory.length + forecast.length;
  const stepX = (width - padLeft - padRight) / Math.max(1, totalPoints - 1);

  const getY = (val: number) => {
    const ratio = (val - minVal) / (maxVal - minVal);
    return height - padBottom - ratio * (height - padTop - padBottom);
  };

  // Build History Path
  let historyPath = '';
  trailingHistory.forEach((h, i) => {
    const x = padLeft + i * stepX;
    const y = getY(h.demand);
    historyPath += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
  });

  // Build Forecast Path (connects seamlessly from last history point)
  let forecastPath = '';
  const lastHistIndex = trailingHistory.length - 1;
  if (lastHistIndex >= 0) {
    const startX = padLeft + lastHistIndex * stepX;
    const startY = getY(trailingHistory[lastHistIndex].demand);
    forecastPath = `M ${startX} ${startY}`;
  }

  forecast.forEach((f, j) => {
    const idx = trailingHistory.length + j;
    const x = padLeft + idx * stepX;
    const y = getY(f.predictedDemand);
    forecastPath += forecastPath === '' ? `M ${x} ${y}` : ` L ${x} ${y}`;
  });

  // Build Uncertainty Confidence Area (Upper & Lower bounds)
  let areaPath = '';
  if (forecast.length > 0 && forecast[0].upperBound !== undefined) {
    const firstIdx = trailingHistory.length;
    // Top boundary
    forecast.forEach((f, j) => {
      const idx = firstIdx + j;
      const x = padLeft + idx * stepX;
      const y = getY(f.upperBound ?? f.predictedDemand);
      areaPath += j === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
    });
    // Bottom boundary in reverse
    for (let j = forecast.length - 1; j >= 0; j--) {
      const idx = firstIdx + j;
      const x = padLeft + idx * stepX;
      const y = getY(forecast[j].lowerBound ?? 0);
      areaPath += ` L ${x} ${y}`;
    }
    areaPath += ' Z';
  }

  return (
    <div className="p-4 rounded-card border border-hairline bg-card flex flex-col justify-between">
      <div className="flex items-center justify-between border-b border-hairline pb-3">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-crimson" />
          <span className="font-mono font-semibold text-sm text-ink">{bloodGroup}</span>
          <span className="text-[11px] font-mono text-mute px-1.5 py-0.5 rounded bg-canvas-soft border border-hairline uppercase">
            {modelName}
          </span>
        </div>
        <div className="flex items-center gap-4 text-[11px] font-mono text-mute">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-mute inline-block" />
            <span>Observed (14d)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-crimson inline-block border-b border-crimson" />
            <span>Forecast (7d)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2 bg-crimson/15 inline-block border border-crimson/30 rounded-xs" />
            <span>95% CI</span>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-44 overflow-visible"
          role="img"
          aria-label={`Demand forecast for ${bloodGroup}`}
        >
          {/* Baseline and gridlines */}
          <line
            x1={padLeft}
            y1={height - padBottom}
            x2={width - padRight}
            y2={height - padBottom}
            stroke="#212327"
            strokeWidth="1"
          />
          <line
            x1={padLeft}
            y1={getY(maxVal / 2)}
            x2={width - padRight}
            y2={getY(maxVal / 2)}
            stroke="#212327"
            strokeWidth="1"
            strokeDasharray="2 2"
          />

          {/* Y Axis Labels */}
          <text
            x={padLeft - 8}
            y={getY(maxVal) + 4}
            fill="#7d8187"
            fontSize="10"
            fontFamily="monospace"
            textAnchor="end"
          >
            {Math.round(maxVal)} U
          </text>
          <text
            x={padLeft - 8}
            y={height - padBottom}
            fill="#7d8187"
            fontSize="10"
            fontFamily="monospace"
            textAnchor="end"
          >
            0
          </text>

          {/* Uncertainty Area */}
          {areaPath && <path d={areaPath} fill="rgba(225, 29, 72, 0.12)" />}

          {/* Historical Series (Dull line) */}
          {historyPath && (
            <path
              d={historyPath}
              fill="none"
              stroke="#7d8187"
              strokeWidth="1.5"
            />
          )}

          {/* Forecast Series (Crimson dotted/dashed line) */}
          {forecastPath && (
            <path
              d={forecastPath}
              fill="none"
              stroke="#e11d48"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          )}

          {/* Historical Data dots */}
          {trailingHistory.map((h, i) => {
            const x = padLeft + i * stepX;
            const y = getY(h.demand);
            return (
              <circle
                key={`hist-${i}`}
                cx={x}
                cy={y}
                r="2"
                fill="#7d8187"
              />
            );
          })}

          {/* Forecast Data dots with hover tooltip capability */}
          {forecast.map((f, j) => {
            const idx = trailingHistory.length + j;
            const x = padLeft + idx * stepX;
            const y = getY(f.predictedDemand);
            return (
              <g key={`fc-${j}`} className="group cursor-pointer">
                <circle
                  cx={x}
                  cy={y}
                  r="3.5"
                  fill="#ffffff"
                  stroke="#e11d48"
                  strokeWidth="1.5"
                />
                <text
                  x={x}
                  y={y - 8}
                  fill="#ffffff"
                  fontSize="9"
                  fontFamily="monospace"
                  textAnchor="middle"
                  className="opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  {f.predictedDemand} U
                </text>
              </g>
            );
          })}

          {/* Forecast Start Marker vertical line */}
          {trailingHistory.length > 0 && (
            <line
              x1={padLeft + (trailingHistory.length - 1) * stepX}
              y1={padTop}
              x2={padLeft + (trailingHistory.length - 1) * stepX}
              y2={height - padBottom}
              stroke="#ff7a17"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}
        </svg>
      </div>
    </div>
  );
};
