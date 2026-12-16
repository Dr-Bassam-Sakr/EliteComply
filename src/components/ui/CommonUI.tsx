import React from 'react';
import {
  ActionPriority,
  CorrectiveActionStatus,
  FindingCategory,
  RequirementStatus,
} from '../../types/models';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0B1F3A] text-balance">
          {title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-3xl leading-relaxed">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'neutral' | 'teal' | 'positive' | 'warning' | 'danger';
}) {
  const valueTone =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'warning'
      ? 'text-amber-700'
      : tone === 'danger'
      ? 'text-red-700'
      : tone === 'teal'
      ? 'text-[#0D7377]'
      : 'text-[#0B1F3A]';

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
      <div className="text-xs font-medium text-slate-500 leading-snug">{label}</div>
      <div className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight ${valueTone}`}>
        {value}
      </div>
      {subtext && (
        <div className="mt-1.5 text-xs text-slate-500 tabular-nums leading-snug">{subtext}</div>
      )}
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  rightSlot,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white border border-slate-200 rounded-lg ${className}`}>
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#0B1F3A]">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function ComplianceBar({
  pct,
  target = 90,
}: {
  pct: number | null;
  target?: number;
}) {
  if (pct === null) {
    return <span className="text-xs text-slate-400 tabular-nums">—</span>;
  }
  const clamped = Math.max(0, Math.min(100, pct));
  const barColor =
    clamped >= target
      ? 'bg-[#0D7377]'
      : clamped >= target - 12
      ? 'bg-amber-600'
      : 'bg-red-600';

  return (
    <div className="flex items-center gap-2.5 min-w-[110px]">
      <div className="flex-1 h-1.5 bg-slate-100 rounded-sm overflow-hidden">
        <div
          className={`h-full ${barColor} transition-all duration-200`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="text-xs font-medium text-slate-700 tabular-nums w-11 text-end">
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}

export function RequirementStatusText({
  status,
  label,
}: {
  status: RequirementStatus;
  label: string;
}) {
  const color =
    status === 'complete'
      ? 'text-emerald-700 font-medium'
      : status === 'missing'
      ? 'text-red-700 font-medium'
      : status === 'overdue'
      ? 'text-red-800 font-semibold'
      : status === 'pending_verification'
      ? 'text-amber-700 font-medium'
      : 'text-slate-500';
  return <span className={`text-xs whitespace-nowrap ${color}`}>{label}</span>;
}

export function ActionStatusText({
  status,
  label,
}: {
  status: CorrectiveActionStatus;
  label: string;
}) {
  const color =
    status === 'effective_closed'
      ? 'text-emerald-700 font-medium'
      : status === 'ineffective_reopened'
      ? 'text-red-700 font-semibold'
      : status === 'pending_verification'
      ? 'text-amber-700 font-medium'
      : status === 'in_progress'
      ? 'text-[#0D7377] font-medium'
      : 'text-slate-700 font-medium';
  return <span className={`text-xs whitespace-nowrap ${color}`}>{label}</span>;
}

export function FindingCategoryText({
  category,
  label,
}: {
  category: FindingCategory;
  label: string;
}) {
  const color =
    category === 'strength' || category === 'improvement_achieved'
      ? 'text-emerald-700 font-medium'
      : category === 'deficiency'
      ? 'text-red-700 font-medium'
      : category === 'risk'
      ? 'text-amber-700 font-semibold'
      : 'text-[#0D7377] font-medium';
  return <span className={`text-xs whitespace-nowrap ${color}`}>{label}</span>;
}

export function PriorityText({
  priority,
  label,
}: {
  priority: ActionPriority;
  label: string;
}) {
  const color =
    priority === 'critical'
      ? 'text-red-700 font-semibold'
      : priority === 'high'
      ? 'text-amber-700 font-medium'
      : priority === 'medium'
      ? 'text-slate-700'
      : 'text-slate-500';
  return <span className={`text-xs whitespace-nowrap ${color}`}>{label}</span>;
}

export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
      <p className="text-sm text-slate-600">{message}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function GovernanceNotice({
  text,
  variant = 'info',
}: {
  text: string;
  variant?: 'info' | 'warning';
}) {
  const styles =
    variant === 'warning'
      ? 'bg-amber-50/70 border-amber-200 text-amber-950'
      : 'bg-slate-50 border-slate-200 text-slate-700';
  return (
    <div className={`border rounded-lg px-4 py-3 text-xs leading-relaxed ${styles}`}>
      {text}
    </div>
  );
}
