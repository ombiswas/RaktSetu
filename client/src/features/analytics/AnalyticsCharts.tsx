import React from 'react';

// Design tokens
const HAIRLINE = '#212327';
const MUTE = '#7d8187';
const INK = '#ffffff';

interface BarDataPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

interface AccessibleBarChartProps {
  title: string;
  subtitle?: string;
  unit: string;
  data: BarDataPoint[];
  barColor?: string;
  secondaryColor?: string;
}

export const AccessibleBarChart: React.FC<AccessibleBarChartProps> = ({
  title,
  subtitle,
  unit,
  data,
  barColor = '#e11d48',
}) => {
  const maxValue = Math.max(...data.map((d) => d.value), 1);
  const chartHeight = 160;

  return (
    <div className="p-4 rounded-card border border-hairline bg-card flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-xs font-mono uppercase tracking-caption-mono text-ink">
            {title}
          </span>
          <span className="text-[11px] font-mono text-mute">Unit: {unit}</span>
        </div>
        {subtitle && (
          <p className="text-[11px] font-mono text-mute mt-0.5">{subtitle}</p>
        )}
      </div>

      <div className="mt-6">
        <svg
          viewBox={`0 0 500 ${chartHeight}`}
          className="w-full h-40 overflow-visible"
          role="img"
          aria-label={title}
        >
          {/* Axis horizontal baseline */}
          <line
            x1="40"
            y1={chartHeight - 25}
            x2="480"
            y2={chartHeight - 25}
            stroke={HAIRLINE}
            strokeWidth="1"
          />

          {/* Gridlines */}
          <line
            x1="40"
            y1={(chartHeight - 25) / 2}
            x2="480"
            y2={(chartHeight - 25) / 2}
            stroke={HAIRLINE}
            strokeWidth="1"
            strokeDasharray="2 2"
          />

          {/* Y Axis max label */}
          <text
            x="32"
            y="12"
            fill={MUTE}
            fontSize="10"
            fontFamily="monospace"
            textAnchor="end"
          >
            {maxValue}
          </text>
          <text
            x="32"
            y={chartHeight - 25}
            fill={MUTE}
            fontSize="10"
            fontFamily="monospace"
            textAnchor="end"
          >
            0
          </text>

          {/* Bars */}
          {data.map((item, index) => {
            const barWidth = Math.max(12, Math.min(32, 380 / (data.length * 1.6)));
            const stepWidth = (440 - 40) / data.length;
            const x = 50 + index * stepWidth + (stepWidth - barWidth) / 2;
            const barH = (item.value / maxValue) * (chartHeight - 40);
            const y = chartHeight - 25 - barH;

            return (
              <g key={item.label} className="group cursor-pointer">
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={Math.max(barH, 2)}
                  fill={barColor}
                  rx="2"
                  className="transition-all hover:opacity-80"
                />
                {/* Value text above bar */}
                <text
                  x={x + barWidth / 2}
                  y={y - 4}
                  fill={INK}
                  fontSize="9"
                  fontFamily="monospace"
                  textAnchor="middle"
                  className="opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  {item.value}
                </text>
                {/* X-axis label */}
                <text
                  x={x + barWidth / 2}
                  y={chartHeight - 8}
                  fill={MUTE}
                  fontSize="10"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  {item.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

interface BreakdownBarProps {
  title: string;
  items: { label: string; count: number; percentage: number; color?: string }[];
  unit?: string;
}

export const BreakdownBar: React.FC<BreakdownBarProps> = ({
  title,
  items,
  unit = 'requests',
}) => {
  const total = items.reduce((acc, curr) => acc + curr.count, 0);

  return (
    <div className="p-4 rounded-card border border-hairline bg-card space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-mono uppercase tracking-caption-mono text-ink">
          {title}
        </span>
        <span className="text-[11px] font-mono text-mute">
          Total: {total} {unit}
        </span>
      </div>

      {/* Segmented Bar */}
      <div className="h-3 w-full rounded-sm overflow-hidden flex bg-canvas-soft border border-hairline">
        {items.map((item, idx) => {
          if (item.percentage <= 0) return null;
          return (
            <div
              key={idx}
              style={{
                width: `${item.percentage}%`,
                backgroundColor: item.color || '#e11d48',
              }}
              title={`${item.label}: ${item.count} (${item.percentage}%)`}
              className="h-full transition-all"
            />
          );
        })}
      </div>

      {/* Legend list */}
      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
        {items.map((item, idx) => (
          <div key={idx} className="flex items-center justify-between pr-2">
            <div className="flex items-center gap-1.5 truncate">
              <span
                className="w-2 h-2 rounded-full inline-block shrink-0"
                style={{ backgroundColor: item.color || '#e11d48' }}
              />
              <span className="text-ink truncate">{item.label}</span>
            </div>
            <span className="text-mute font-medium shrink-0">
              {item.count} ({item.percentage}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
