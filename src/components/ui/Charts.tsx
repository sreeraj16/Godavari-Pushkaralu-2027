import React from 'react';
import { ResponsiveContainer } from 'recharts';
import { clsx } from 'clsx';

/**
 * Cohesive executive color palette aligned with SANGAM Godavari Teal & Saffron theme.
 */
export const CHART_COLORS = {
  teal: '#0f766e',
  tealLight: '#14b8a6',
  saffron: '#ea580c',
  saffronLight: '#fb923c',
  emerald: '#059669',
  amber: '#d97706',
  red: '#dc2626',
  sky: '#0284c7',
  indigo: '#4f46e5',
  slate: '#64748b',
};

/**
 * Wraps Recharts ResponsiveContainer cleanly and degrades gracefully in test/jsdom
 * environments where ResizeObserver is not present.
 */
export function SafeChartContainer({
  height = 220,
  className,
  children,
}: {
  height?: number;
  className?: string;
  children: React.ReactElement;
}) {
  const hasResizeObserver = typeof window !== 'undefined' && typeof window.ResizeObserver !== 'undefined';

  if (!hasResizeObserver) {
    return (
      <div
        className={clsx('w-full overflow-hidden', className)}
        style={{ height }}
        data-testid="chart-fallback-container"
      >
        {React.cloneElement(children as React.ReactElement<{ width?: number; height?: number }>, {
          width: 480,
          height,
        })}
      </div>
    );
  }

  return (
    <div className={clsx('w-full', className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Crisp dark slate tooltip for all Recharts graphs.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  unit = '',
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string }>;
  label?: string | number;
  unit?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl bg-slate-900/95 text-white px-3 py-2 shadow-xl border border-slate-700/80 text-xs space-y-1 backdrop-blur-xs">
      {label !== undefined && label !== '' && (
        <div className="font-bold text-slate-200 border-b border-slate-700/80 pb-1 mb-1">{label}</div>
      )}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-300">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color || CHART_COLORS.teal }}
            />
            <span>{entry.name}</span>
          </span>
          <span className="font-mono font-bold text-white tabular-nums">
            {entry.value}
            {unit}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * Clean visual ratio bar for single-glance capacity/progress reading.
 */
export function VisualMetricBar({
  label,
  value,
  max,
  sublabel,
  tone = 'teal',
}: {
  label: string;
  value: number;
  max: number;
  sublabel?: string;
  tone?: 'teal' | 'orange' | 'emerald' | 'red' | 'amber';
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const barTone = {
    teal: 'bg-teal-600',
    orange: 'bg-orange-500',
    emerald: 'bg-emerald-600',
    red: 'bg-red-600',
    amber: 'bg-amber-500',
  }[tone];

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="font-semibold text-slate-800 truncate">{label}</span>
        <span className="font-mono text-[11px] font-bold text-slate-600 tabular-nums shrink-0">
          {sublabel ?? `${value} / ${max} (${pct}%)`}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
        <div className={clsx('h-full rounded-full transition-all duration-500', barTone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
