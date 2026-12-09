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
    primary: 'bg-teal-700 hover:bg-teal-800 text-white shadow-sm',
    secondary: 'bg-orange-600 hover:bg-orange-700 text-white shadow-sm',
    outline: 'border border-slate-300 bg-white hover:bg-slate-50 text-slate-800',
    danger: 'bg-red-600 hover:bg-red-700 text-white shadow-sm',
    ghost: 'hover:bg-slate-100 text-slate-700',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs rounded-lg',
    md: 'px-4 py-2.5 text-sm rounded-xl',
    lg: 'px-6 py-3.5 text-base rounded-xl font-semibold',
  };
  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-2 font-medium transition focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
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
    <div className={clsx('bg-white border border-orange-100 rounded-2xl shadow-sm p-4 sm:p-5', className)}>
      {children}
    </div>
  );
}

export function StatusChip({ status }: { status: CaseStatus }) {
  const { t } = useTranslation();
  const palette: Record<CaseStatus, string> = {
    missing: 'bg-red-100 text-red-800 border-red-200',
    found: 'bg-amber-100 text-amber-900 border-amber-200',
    matched: 'bg-sky-100 text-sky-800 border-sky-200',
    verifying: 'bg-purple-100 text-purple-800 border-purple-200',
    reunited: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    closed: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={clsx('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border', palette[status])}>
      {t(`status.${status}`)}
    </span>
  );
}

export function SimulatedBadge({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
      {label || t('app.simulatedBadge')}
    </span>
  );
}

export function SkeletonCard() {
  return (
    <div className="bg-white border border-orange-100 rounded-2xl p-5 animate-pulse space-y-3">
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
        'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 focus:outline-none',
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
        'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20 focus:outline-none',
        props.className
      )}
    />
  );
}
