import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  calculateAggregateCompliance,
  calculateEffectivenessSummary,
  calculateMonthlyTrend,
  calculatePhysicianMetricsList,
  formatPct,
  formatRatio,
} from '../../utils/analytics';
import {
  ComplianceBar,
  KpiCard,
  PageHeader,
  SectionCard,
} from '../ui/CommonUI';
import { DayToDayDiffCards } from './bedOccupancy/DayToDayDiffCards';
import { MultiDayTrendPanel } from './bedOccupancy/MultiDayTrendPanel';

export function PerformanceTracking() {
  const {
    state,
    dataSourceMode,
    selectedDates,
    availableReportingDates,
    dayToDayDiff,
    multiDayTrend,
    diffCompareMode,
    setDiffCompareMode,
    selectSingleDate,
    applyDatePreset,
    vteStartRule,
    setActiveNav,
    lang,
    t,
  } = useApp();
  const [granularity, setGranularity] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [deptFilter, setDeptFilter] = useState<string>('all');

  const scopedEpisodes = useMemo(
    () =>
      deptFilter === 'all'
        ? state.episodes
        : state.episodes.filter((e) => e.departmentId === deptFilter),
    [state.episodes, deptFilter]
  );

  const scopedActions = useMemo(
    () =>
      deptFilter === 'all'
        ? state.correctiveActions
        : state.correctiveActions.filter((a) => a.departmentId === deptFilter),
    [state.correctiveActions, deptFilter]
  );

  const scopedFindings = useMemo(
    () =>
      deptFilter === 'all'
        ? state.findings
        : state.findings.filter((f) => f.departmentId === deptFilter),
    [state.findings, deptFilter]
  );

  const monthlySeries = useMemo(
    () =>
      calculateMonthlyTrend(scopedEpisodes, state.requirements, state.auditPeriods, lang),
    [scopedEpisodes, state.requirements, state.auditPeriods, lang]
  );

  const chartSeries = useMemo(() => {
    if (granularity === 'monthly') {
      return monthlySeries.map((m) => ({
        label: m.label,
        compliancePct: m.compliancePct !== null ? Number(m.compliancePct.toFixed(1)) : null,
        audited: m.auditedEpisodes,
      }));
    }
    if (granularity === 'quarterly') {
      const q3Eps = scopedEpisodes.filter(
        (e) => e.isVerifiedAudit && ['2026-07', '2026-08', '2026-09'].includes(e.period)
      );
      const q4Eps = scopedEpisodes.filter(
        (e) => e.isVerifiedAudit && ['2026-10', '2026-11', '2026-12'].includes(e.period)
      );
      const q3 = calculateAggregateCompliance(q3Eps, state.requirements);
      const q4 = calculateAggregateCompliance(q4Eps, state.requirements);
      return [
        {
          label: lang === 'ar' ? 'الربع الثالث 2026' : 'Q3 2026 (Jul–Sep)',
          compliancePct: q3.compliancePct !== null ? Number(q3.compliancePct.toFixed(1)) : null,
          audited: q3Eps.length,
        },
        {
          label: lang === 'ar' ? 'الربع الرابع 2026' : 'Q4 2026 (Oct–Dec)',
          compliancePct: q4.compliancePct !== null ? Number(q4.compliancePct.toFixed(1)) : null,
          audited: q4Eps.length,
        },
      ];
    }
    // Yearly FY 2026
    const verified2026 = scopedEpisodes.filter(
      (e) => e.isVerifiedAudit && e.period.startsWith('2026')
    );
    const y2026 = calculateAggregateCompliance(verified2026, state.requirements);
    return [
      {
        label: lang === 'ar' ? 'السنة المالية 2026' : 'FY 2026 (Jul–Dec Verified)',
        compliancePct: y2026.compliancePct !== null ? Number(y2026.compliancePct.toFixed(1)) : null,
        audited: verified2026.length,
      },
    ];
  }, [granularity, monthlySeries, scopedEpisodes, state.requirements, lang]);

  // Baseline (Q3: Jul–Sep) vs Current (Q4: Oct–Dec)
  const baselineCompliance = useMemo(() => {
    const eps = scopedEpisodes.filter(
      (e) => e.isVerifiedAudit && ['2026-07', '2026-08', '2026-09'].includes(e.period)
    );
    return calculateAggregateCompliance(eps, state.requirements);
  }, [scopedEpisodes, state.requirements]);

  const currentCompliance = useMemo(() => {
    const eps = scopedEpisodes.filter(
      (e) => e.isVerifiedAudit && ['2026-10', '2026-11', '2026-12'].includes(e.period)
    );
    return calculateAggregateCompliance(eps, state.requirements);
  }, [scopedEpisodes, state.requirements]);

  const improvementDelta =
    baselineCompliance.compliancePct !== null && currentCompliance.compliancePct !== null
      ? currentCompliance.compliancePct - baselineCompliance.compliancePct
      : null;

  const effectiveness = useMemo(
    () => calculateEffectivenessSummary(scopedActions, scopedFindings),
    [scopedActions, scopedFindings]
  );

  // Department Baseline (Q3) vs Current (Q4)
  const deptComparison = useMemo(() => {
    return state.departments
      .filter((d) => d.active)
      .map((dept) => {
        const q3 = calculateAggregateCompliance(
          state.episodes.filter(
            (e) =>
              e.departmentId === dept.id &&
              e.isVerifiedAudit &&
              ['2026-07', '2026-08', '2026-09'].includes(e.period)
          ),
          state.requirements
        );
        const q4 = calculateAggregateCompliance(
          state.episodes.filter(
            (e) =>
              e.departmentId === dept.id &&
              e.isVerifiedAudit &&
              ['2026-10', '2026-11', '2026-12'].includes(e.period)
          ),
          state.requirements
        );
        return {
          department: dept,
          name: pickLang(lang, dept.nameEn, dept.nameAr),
          baseline: q3.compliancePct !== null ? Number(q3.compliancePct.toFixed(1)) : 0,
          current: q4.compliancePct !== null ? Number(q4.compliancePct.toFixed(1)) : 0,
          q3Metrics: q3,
          q4Metrics: q4,
          delta:
            q3.compliancePct !== null && q4.compliancePct !== null
              ? q4.compliancePct - q3.compliancePct
              : null,
        };
      });
  }, [state.departments, state.episodes, state.requirements, lang]);

  const physicianTrends = useMemo(
    () =>
      calculatePhysicianMetricsList(
        state.physicians,
        state.departments,
        scopedEpisodes,
        state.requirements,
        state.correctiveActions,
        state.findings,
        state.targets.compositeWeights,
        state.targets.minimumSampleSizeForComparison
      ).filter((p) => deptFilter === 'all' || p.physician.departmentId === deptFilter),
    [
      state.physicians,
      state.departments,
      scopedEpisodes,
      state.requirements,
      state.correctiveActions,
      state.findings,
      state.targets,
      deptFilter,
    ]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.performance.title}
        subtitle={t.performance.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
              {(['monthly', 'quarterly', 'yearly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-3 py-1 text-xs rounded whitespace-nowrap ${
                    granularity === g
                      ? 'bg-white text-[#0B1F3A] font-medium shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {t.performance[g]}
                </button>
              ))}
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
            >
              <option value="all">{t.common.allDepartments}</option>
              {state.departments
                .filter((d) => d.active)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {pickLang(lang, d.nameEn, d.nameAr)}
                  </option>
                ))}
            </select>
          </div>
        }
      />

      {/* Live Multi-Day Cloud Archive Diffs & Trend Charts (Uploaded Mode) */}
      {dataSourceMode === 'uploaded' && dayToDayDiff && (
        <div className="space-y-6">
          <DayToDayDiffCards
            diff={dayToDayDiff}
            lang={lang}
            vteStartRule={vteStartRule}
            selectedDaysCount={selectedDates.length}
            compareMode={diffCompareMode}
            onChangeCompareMode={setDiffCompareMode}
            onJumpToPaper={() => setActiveNav('clinical_audit')}
            onUploadDay={() => setActiveNav('data_import_validation')}
          />

          <MultiDayTrendPanel
            series={multiDayTrend}
            totalAvailableDays={availableReportingDates.length}
            lang={lang}
            onSelectDate={(date) => {
              selectSingleDate(date);
              setActiveNav('clinical_audit');
            }}
            onApplyPreset={applyDatePreset}
            onUploadDay={() => setActiveNav('data_import_validation')}
          />
        </div>
      )}

      {/* Core Performance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard
          label={t.performance.baselineCompliance}
          value={formatPct(baselineCompliance.compliancePct)}
          subtext={`Q3 2026 (${formatRatio(
            baselineCompliance.completed,
            baselineCompliance.applicable
          )})`}
        />
        <KpiCard
          label={t.performance.currentCompliance}
          value={formatPct(currentCompliance.compliancePct)}
          subtext={`Q4 2026 (${formatRatio(
            currentCompliance.completed,
            currentCompliance.applicable
          )})`}
          tone="teal"
        />
        <KpiCard
          label={t.performance.improvementDelta}
          value={
            improvementDelta !== null
              ? `${improvementDelta >= 0 ? '+' : ''}${improvementDelta.toFixed(1)}%`
              : '—'
          }
          subtext="Q3 → Q4 2026"
          tone={improvementDelta !== null ? (improvementDelta >= 0 ? 'positive' : 'danger') : 'neutral'}
        />
        <KpiCard
          label={t.performance.repeatDeficiencyRate}
          value={formatPct(effectiveness.repeatDeficiencyRatePct)}
          subtext={t.common.repeat}
          tone={(effectiveness.repeatDeficiencyRatePct ?? 0) > 30 ? 'danger' : 'warning'}
        />
        <KpiCard
          label={t.performance.actionCompletionRate}
          value={formatPct(effectiveness.completionRatePct)}
          subtext={`${effectiveness.completedOrSubmittedCount} / ${effectiveness.totalActions}`}
        />
        <KpiCard
          label={t.performance.verifiedEffectivenessRate}
          value={formatPct(effectiveness.effectivenessRatePct)}
          subtext={`${effectiveness.verifiedEffectiveCount} / ${effectiveness.totalActions} (${t.effectivenessOutcomes.effective})`}
          tone="positive"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SectionCard
          title={t.performance.complianceTrajectory}
          subtitle={`${t.performance[granularity]} · ${t.common.verifiedAudit}`}
        >
          <div className="h-[280px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)}%`, t.common.compliance]}
                />
                <Area
                  type="monotone"
                  dataKey="compliancePct"
                  stroke="#0D7377"
                  strokeWidth={2.5}
                  fill="#0D7377"
                  fillOpacity={0.12}
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title={t.performance.deptTrends}
          subtitle="Q3 2026 (Baseline) vs. Q4 2026 (Current)"
        >
          <div className="h-[280px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptComparison} margin={{ top: 10, right: 16, left: 0, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#475569' }}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={48}
                />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)}%`, '']} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="baseline"
                  name={t.performance.baselineCompliance}
                  fill="#94A3B8"
                  radius={[3, 3, 0, 0]}
                  barSize={14}
                />
                <Bar
                  dataKey="current"
                  name={t.performance.currentCompliance}
                  fill="#0D7377"
                  radius={[3, 3, 0, 0]}
                  barSize={14}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Department Baseline vs Current Detail Table */}
      <SectionCard title={t.performance.deptTrends}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 pe-3 text-start">{t.common.department}</th>
                <th className="py-2.5 px-2 text-end">{t.performance.baselineCompliance} (Q3)</th>
                <th className="py-2.5 px-2 text-end">{t.performance.currentCompliance} (Q4)</th>
                <th className="py-2.5 ps-2 text-end">{t.performance.improvementDelta}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deptComparison.map((row) => (
                <tr key={row.department.id}>
                  <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">{row.name}</td>
                  <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                    {formatPct(row.q3Metrics.compliancePct)} (
                    {formatRatio(row.q3Metrics.completed, row.q3Metrics.applicable)})
                  </td>
                  <td className="py-2.5 px-2 text-end font-mono-data text-[#0B1F3A] font-medium">
                    {formatPct(row.q4Metrics.compliancePct)} (
                    {formatRatio(row.q4Metrics.completed, row.q4Metrics.applicable)})
                  </td>
                  <td className="py-2.5 ps-2 text-end font-mono-data font-semibold">
                    {row.delta !== null ? (
                      <span className={row.delta >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                        {row.delta >= 0 ? '+' : ''}
                        {row.delta.toFixed(1)}%
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Physician Trend Table */}
      <SectionCard
        title={t.performance.physicianTrends}
        subtitle={`${t.common.allPeriods} · ${t.settings.minSampleSize}: n ≥ ${state.targets.minimumSampleSizeForComparison}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 pe-3 text-start">{t.common.physician}</th>
                <th className="py-2.5 px-2 text-start">{t.common.department}</th>
                <th className="py-2.5 px-2 text-end">{t.common.sampleSize}</th>
                <th className="py-2.5 px-2 text-end">{t.common.numeratorDenominator}</th>
                <th className="py-2.5 ps-2 text-start">{t.common.compliance}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {physicianTrends.map((pm) => (
                <tr key={pm.physician.id}>
                  <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">
                    {pickLang(lang, pm.physician.nameEn, pm.physician.nameAr)}
                  </td>
                  <td className="py-2.5 px-2 text-slate-600">
                    {pm.department
                      ? pickLang(lang, pm.department.nameEn, pm.department.nameAr)
                      : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-end font-mono-data">
                    n={pm.auditedEpisodes}
                    {pm.belowMinSample ? ' *' : ''}
                  </td>
                  <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                    {formatRatio(pm.compliance.completed, pm.compliance.applicable)}
                  </td>
                  <td className="py-2.5 ps-2">
                    <ComplianceBar
                      pct={pm.compliance.compliancePct}
                      target={state.targets.overallComplianceTarget}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
