import React from 'react';
import { useTranslation } from 'react-i18next';
import { clsx } from 'clsx';
import type { CaseStatus } from '@/types/sangam';

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}) {
  const styles = {
    primary: 'bg-teal-700 hover:bg-teal-800 active:bg-teal-900 text-white shadow-xs hover:shadow-sm',
    secondary: 'bg-orange-600 hover:bg-orange-700 active:bg-orange-800 text-white shadow-xs hover:shadow-sm',
    outline: 'border-2 border-slate-400 bg-white hover:bg-slate-100 hover:border-slate-600 text-slate-900 shadow-2xs font-semibold',
    danger: 'bg-red-600 hover:bg-red-700 active:bg-red-800 text-white shadow-xs',
    ghost: 'hover:bg-slate-100 text-slate-800',
  };
  const sizes = {
    sm: 'px-3 py-2 text-xs rounded-lg min-h-[40px]',
    md: 'px-4 py-2.5 text-sm rounded-xl min-h-[48px]',
    lg: 'px-6 py-3.5 text-base rounded-xl font-semibold min-h-[50px]',
  };
  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-teal-500/70 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
        styles[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={clsx(
        'bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.05),0_1px_2px_rgba(15,23,42,0.03)] p-4 sm:p-5 min-w-0 max-w-full',
        className
      )}
    >
      {children}
    </div>
  );
}

export type KpiTone = 'teal' | 'orange' | 'emerald' | 'red' | 'amber' | 'sky' | 'indigo' | 'slate';

const KPI_TONE_MAP: Record<KpiTone, { bar: string; iconBg: string; val: string; label: string }> = {
  teal: { bar: 'bg-teal-600', iconBg: 'bg-teal-50 text-teal-700 border-teal-100', val: 'text-teal-950', label: 'text-slate-600' },
  orange: { bar: 'bg-orange-500', iconBg: 'bg-orange-50 text-orange-600 border-orange-100', val: 'text-slate-900', label: 'text-slate-600' },
  emerald: { bar: 'bg-emerald-600', iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-100', val: 'text-emerald-950', label: 'text-slate-600' },
  red: { bar: 'bg-red-600', iconBg: 'bg-red-50 text-red-600 border-red-100', val: 'text-red-950', label: 'text-slate-600' },
  amber: { bar: 'bg-amber-500', iconBg: 'bg-amber-50 text-amber-700 border-amber-100', val: 'text-amber-950', label: 'text-slate-600' },
  sky: { bar: 'bg-sky-600', iconBg: 'bg-sky-50 text-sky-700 border-sky-100', val: 'text-sky-950', label: 'text-slate-600' },
  indigo: { bar: 'bg-indigo-600', iconBg: 'bg-indigo-50 text-indigo-700 border-indigo-100', val: 'text-indigo-950', label: 'text-slate-600' },
  slate: { bar: 'bg-slate-600', iconBg: 'bg-slate-100 text-slate-700 border-slate-200', val: 'text-slate-900', label: 'text-slate-600' },
};

export function KpiCard({
  label,
  value,
  subtext,
  icon,
  tone = 'teal',
  className,
}: {
  label: string;
  value: React.ReactNode;
  subtext?: string;
  icon?: React.ReactNode;
  tone?: KpiTone;
  className?: string;
}) {
  const t = KPI_TONE_MAP[tone];
  return (
    <div
      className={clsx(
        'relative overflow-hidden bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex items-start justify-between gap-3 min-w-0',
        className
      )}
    >
      <div className={clsx('absolute left-0 top-0 bottom-0 w-1', t.bar)} />
      <div className="min-w-0 pl-1.5 space-y-1">
        <div className={clsx('text-[11px] font-semibold uppercase tracking-wider truncate', t.label)}>{label}</div>
        <div className={clsx('font-heading text-2xl sm:text-[26px] font-extrabold leading-none tabular-nums', t.val)}>
          {value}
        </div>
        {subtext && <div className="text-[11px] text-slate-500 truncate pt-0.5">{subtext}</div>}
      </div>
      {icon && (
        <div className={clsx('w-9 h-9 rounded-xl border flex items-center justify-center shrink-0', t.iconBg)}>
          {icon}
        </div>
      )}
    </div>
  );
}

export function SectionHeader({
  icon,
  title,
  subtitle,
  action,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2.5">
      <div className="min-w-0">
        <h3 className="font-heading font-bold text-sm sm:text-base text-slate-900 flex items-center gap-2">
          {icon}
          <span>{title}</span>
        </h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function StatusChip({ status }: { status: CaseStatus }) {
  const { t } = useTranslation();
  const palette: Record<CaseStatus, string> = {
    missing: 'bg-red-50 text-red-700 border-red-200',
    found: 'bg-amber-50 text-amber-800 border-amber-200',
    matched: 'bg-sky-50 text-sky-700 border-sky-200',
    verifying: 'bg-purple-50 text-purple-700 border-purple-200',
    reunited: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    closed: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={clsx('inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border', palette[status])}>
      {t(`status.${status}`)}
    </span>
  );
}

export function SimulatedBadge({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200/90">
      {label || t('app.simulatedBadge')}
    </span>
  );
}

export function SkeletonCard() {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 animate-pulse space-y-3">
      <div className="h-4 bg-slate-200 rounded w-1/3" />
      <div className="h-3 bg-slate-200 rounded w-2/3" />
      <div className="h-8 bg-slate-100 rounded w-full" />
    </div>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        'w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 focus:outline-none',
        props.className
      )}
    />
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        'w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 focus:outline-none',
        props.className
      )}
    />
  );
}
