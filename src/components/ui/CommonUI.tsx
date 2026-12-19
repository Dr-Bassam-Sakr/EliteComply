import React from 'react';
import { Inbox } from 'lucide-react';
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
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200/80">
      <div className="min-w-0">
        <h1 className="text-[22px] sm:text-2xl font-semibold tracking-[-0.02em] text-slate-900">
          {title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-[65ch] leading-relaxed">{subtitle}</p>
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
      ? 'text-[#0C6E72]'
      : 'text-slate-900';

  const topAccent =
    tone === 'positive'
      ? 'bg-emerald-500/70'
      : tone === 'warning'
      ? 'bg-amber-500/70'
      : tone === 'danger'
      ? 'bg-red-500/70'
      : tone === 'teal'
      ? 'bg-gradient-to-r from-[#0C6E72] to-[#24B8B4]'
      : 'bg-slate-300';

  return (
    <div className="surface-card rounded-xl p-4 flex flex-col justify-between transition-shadow duration-150 hover:shadow-[0_2px_8px_rgba(15,23,42,0.06)]">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-slate-500 leading-snug">{label}</div>
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${topAccent}`} aria-hidden="true" />
      </div>
      <div className={`mt-2.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] ${valueTone}`}>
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
    <section className={`surface-card rounded-xl overflow-hidden ${className}`}>
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">{title}</h2>
          {subtitle && (
            <p className="text-xs text-slate-500 mt-0.5 max-w-[70ch] leading-relaxed">{subtitle}</p>
          )}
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
      ? 'bg-gradient-to-r from-[#0C6E72] to-[#24B8B4]'
      : clamped >= target - 12
      ? 'bg-amber-600'
      : 'bg-red-600';

  return (
    <div className="flex items-center gap-2.5 min-w-[110px]">
      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${barColor} transition-all duration-200`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="text-xs font-medium text-slate-700 tabular-nums w-11 text-end">
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: 'emerald' | 'red' | 'amber' | 'teal' | 'slate';
}) {
  const styles = {
    emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-200/70',
    red: 'bg-red-50 text-red-800 ring-red-200/70',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200/70',
    teal: 'bg-teal-50 text-[#0D7377] ring-teal-200/70',
    slate: 'bg-slate-100 text-slate-600 ring-slate-200/70',
  }[tone];

  const dot = {
    emerald: 'bg-emerald-600',
    red: 'bg-red-600',
    amber: 'bg-amber-600',
    teal: 'bg-[#0D7377]',
    slate: 'bg-slate-400',
  }[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium ring-1 ring-inset whitespace-nowrap ${styles}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function RequirementStatusText({
  status,
  label,
}: {
  status: RequirementStatus;
  label: string;
}) {
  const tone =
    status === 'complete'
      ? 'emerald'
      : status === 'missing' || status === 'overdue'
      ? 'red'
      : status === 'pending_verification'
      ? 'amber'
      : 'slate';
  return <StatusPill label={label} tone={tone} />;
}

export function ActionStatusText({
  status,
  label,
}: {
  status: CorrectiveActionStatus;
  label: string;
}) {
  const tone =
    status === 'effective_closed'
      ? 'emerald'
      : status === 'ineffective_reopened'
      ? 'red'
      : status === 'pending_verification'
      ? 'amber'
      : status === 'in_progress'
      ? 'teal'
      : 'slate';
  return <StatusPill label={label} tone={tone} />;
}

export function FindingCategoryText({
  category,
  label,
}: {
  category: FindingCategory;
  label: string;
}) {
  const tone =
    category === 'strength' || category === 'improvement_achieved'
      ? 'emerald'
      : category === 'deficiency'
      ? 'red'
      : category === 'risk'
      ? 'amber'
      : 'teal';
  return <StatusPill label={label} tone={tone} />;
}

export function PriorityText({
  priority,
  label,
}: {
  priority: ActionPriority;
  label: string;
}) {
  const tone =
    priority === 'critical'
      ? 'red'
      : priority === 'high'
      ? 'amber'
      : 'slate';
  return <StatusPill label={label} tone={tone} />;
}

export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-10 px-6 text-center rounded-xl border border-slate-200/80 bg-slate-50/70 flex flex-col items-center">
      <div className="w-10 h-10 rounded-full bg-white border border-slate-200/80 flex items-center justify-center text-slate-400 mb-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <Inbox className="w-4 h-4" />
      </div>
      <p className="text-sm text-slate-600 max-w-md leading-relaxed">{message}</p>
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
      ? 'bg-amber-50/70 border-amber-200/80 border-s-amber-500 text-amber-950'
      : 'bg-slate-50/80 border-slate-200/80 border-s-[#0D7377] text-slate-700';
  return (
    <div className={`border border-s-[3px] rounded-lg px-4 py-3 text-xs leading-relaxed ${styles}`}>
      {text}
    </div>
  );
}
