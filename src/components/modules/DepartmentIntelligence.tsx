import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts';
import {
  Building2,
  Copy,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  Star,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  calculateAggregateCompliance,
  calculateDepartmentMetricsList,
  calculateMonthlyTrend,
  calculateRequirementBreakdown,
  filterEpisodes,
  formatPct,
  formatRatio,
  isActionOverdue,
} from '../../utils/analytics';
import {
  BED_FIELD_TABS,
  computeOverviewAuditSummary,
  SCORED_DOC_PAPER_IDS,
  UNASSIGNED_SPECIALIST_LABEL,
} from '../../utils/bedFieldReviewEngine';
import { exportRowsToCsv } from '../../utils/excelUtils';
import { exportDepartmentAnalysisExcel } from '../../utils/workbookExportBuilder';
import {
  formatPeriodScopeLabel,
  PeriodScopeBar,
  PeriodScopeValue,
  resolvePeriodScopeDates,
} from './bedOccupancy/PeriodScopeBar';
import {
  compareNumbers,
  compareText,
  SortDirection,
  TableSortState,
  toggleSortState,
} from '../../utils/tableSortUtils';
import {
  ActionStatusText,
  ComplianceBar,
  EmptyState,
  KpiCard,
  PageHeader,
  SectionCard,
} from '../ui/CommonUI';
import { SortableTh, StaticStickyTh } from '../ui/SortableTableHeader';

type DeptAnalysisSortKey =
  | 'specialty'
  | 'beds'
  | 'total_papers'
  | 'los'
  | 'ia'
  | 'vte'
  | 'ho'
  | 'pn'
  | 'or_notes'
  | 'meds'
  | 'nutrition'
  | 'copy_paste'
  | 'compat'
  | 'excl_new'
  | 'overall';

const DEPT_SORT_DEFAULT_DIR: Record<DeptAnalysisSortKey, SortDirection> = {
  specialty: 'asc',
  beds: 'desc',
  total_papers: 'desc',
  los: 'desc',
  ia: 'desc',
  vte: 'desc',
  ho: 'desc',
  pn: 'desc',
  or_notes: 'desc',
  meds: 'desc',
  nutrition: 'desc',
  copy_paste: 'desc',
  compat: 'desc',
  excl_new: 'desc',
  overall: 'desc',
};

function DeptPctCell({
  pct,
  complete,
  eligible,
}: {
  pct: number | null;
  complete?: number;
  eligible?: number;
}) {
  if (pct === null || (eligible !== undefined && eligible === 0)) {
    return <span className="text-slate-300 font-mono-data">—</span>;
  }
  const tone =
    pct >= 90
      ? 'text-emerald-700 font-semibold'
      : pct >= 70
      ? 'text-amber-800 font-medium'
      : 'text-red-700 font-semibold';
  return (
    <div className="font-mono-data leading-tight">
      <div className={tone}>{pct.toFixed(0)}%</div>
      {complete !== undefined && eligible !== undefined && (
        <div className="text-[10px] text-slate-400">
          {complete}/{eligible}
        </div>
      )}
    </div>
  );
}

export function DepartmentIntelligence() {
  const {
    state,
    dataSourceMode,
    trackingScope,
    selectedReportingDate,
    availableReportingDates,
    allDailySummaries,
    allBedSnapshots,
    loadingCloudDates,
    loadDatesFromCloud,
    vteStartRule,
    uploadedBedOverview,
    lang,
    t,
    setActiveNav,
  } = useApp();
  const isAr = lang === 'ar';

  const [selectedSpecialtyName, setSelectedSpecialtyName] = useState<string>('');
  const [deptSort, setDeptSort] = useState<TableSortState<DeptAnalysisSortKey>>({
    key: 'overall',
    direction: 'asc',
  });

  const [periodScope, setPeriodScope] = useState<PeriodScopeValue>(() => ({
    mode:
      trackingScope === 'cumulative' && availableReportingDates.length > 1
        ? 'period'
        : 'single_day',
    singleDate: selectedReportingDate || availableReportingDates[0] || '',
    fromDate:
      availableReportingDates[availableReportingDates.length - 1] ||
      availableReportingDates[0] ||
      '',
    toDate: availableReportingDates[0] || '',
  }));

  const matchedScopeDates = useMemo(
    () => resolvePeriodScopeDates(periodScope, availableReportingDates),
    [periodScope, availableReportingDates]
  );

  useEffect(() => {
    if (matchedScopeDates.length === 0) return;
    const loadedDateSet = new Set(allBedSnapshots.map((s) => s.date));
    const missingFromMemory = matchedScopeDates.filter((d) => !loadedDateSet.has(d));
    if (missingFromMemory.length > 0) {
      void loadDatesFromCloud(missingFromMemory);
    }
  }, [matchedScopeDates, allBedSnapshots, loadDatesFromCloud]);

  const { scopedOverview, snapshotsInScope } = useMemo(() => {
    if (dataSourceMode !== 'uploaded') {
      return { scopedOverview: null, snapshotsInScope: [] };
    }
    if (allBedSnapshots.length === 0) {
      return { scopedOverview: uploadedBedOverview, snapshotsInScope: [] };
    }
    const dateSet = new Set(matchedScopeDates);
    const scoped = allBedSnapshots.filter((s) => dateSet.has(s.date));
    const resolvedSnaps = scoped.length > 0 ? scoped : [allBedSnapshots[0]];
    const primary = resolvedSnaps[0];
    const primaryIdx = allBedSnapshots.findIndex((s) => s.date === primary.date);
    const prev =
      primaryIdx >= 0 && primaryIdx + 1 < allBedSnapshots.length
        ? allBedSnapshots[primaryIdx + 1]
        : null;
    const scopeMode = resolvedSnaps.length > 1 ? 'cumulative' : 'daily';
    return {
      snapshotsInScope: resolvedSnaps,
      scopedOverview: computeOverviewAuditSummary(
        primary,
        prev,
        state.targets.overallComplianceTarget,
        resolvedSnaps,
        scopeMode,
        vteStartRule
      ),
    };
  }, [
    dataSourceMode,
    allBedSnapshots,
    matchedScopeDates,
    uploadedBedOverview,
    state.targets.overallComplianceTarget,
    vteStartRule,
  ]);

  const activePeriodLabel = useMemo(
    () => formatPeriodScopeLabel(periodScope, matchedScopeDates, isAr),
    [periodScope, matchedScopeDates, isAr]
  );

  const handleSortDeptCol = (key: DeptAnalysisSortKey) => {
    setDeptSort((prev) => toggleSortState(prev, key, DEPT_SORT_DEFAULT_DIR[key]));
  };

  // Demo mode state hooks (must remain unconditional before any early return)
  const activeDepts = useMemo(
    () => state.departments.filter((d) => d.active),
    [state.departments]
  );

  const [selectedDeptId, setSelectedDeptId] = useState<string>(activeDepts[0]?.id || 'dept-gm');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const selectedDept =
    activeDepts.find((d) => d.id === selectedDeptId) || activeDepts[0];

  const allDateFilteredEpisodes = useMemo(
    () =>
      filterEpisodes(state.episodes, {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    [state.episodes, startDate, endDate]
  );

  const deptEpisodes = useMemo(
    () =>
      allDateFilteredEpisodes.filter((e) => e.departmentId === selectedDept?.id),
    [allDateFilteredEpisodes, selectedDept]
  );

  const verifiedDeptEpisodes = useMemo(
    () => deptEpisodes.filter((e) => e.isVerifiedAudit),
    [deptEpisodes]
  );

  const deptCompliance = useMemo(
    () => calculateAggregateCompliance(verifiedDeptEpisodes, state.requirements),
    [verifiedDeptEpisodes, state.requirements]
  );

  const hospitalCompliance = useMemo(
    () =>
      calculateAggregateCompliance(
        allDateFilteredEpisodes.filter((e) => e.isVerifiedAudit),
        state.requirements
      ),
    [allDateFilteredEpisodes, state.requirements]
  );

  const allDeptMetrics = useMemo(
    () =>
      calculateDepartmentMetricsList(
        state.departments,
        allDateFilteredEpisodes,
        state.requirements,
        state.correctiveActions,
        state.findings
      ),
    [state.departments, allDateFilteredEpisodes, state.requirements, state.correctiveActions, state.findings]
  );

  const monthlyTrend = useMemo(
    () =>
      calculateMonthlyTrend(
        state.episodes.filter((e) => e.departmentId === selectedDept?.id),
        state.requirements,
        state.auditPeriods,
        lang
      ),
    [state.episodes, selectedDept, state.requirements, state.auditPeriods, lang]
  );

  const periodDelta = useMemo(() => {
    const withData = monthlyTrend.filter((m) => m.compliancePct !== null);
    if (withData.length < 2) return null;
    const latest = withData[withData.length - 1].compliancePct!;
    const prev = withData[withData.length - 2].compliancePct!;
    return latest - prev;
  }, [monthlyTrend]);

  const requirementBreakdown = useMemo(
    () => calculateRequirementBreakdown(deptEpisodes, state.requirements),
    [deptEpisodes, state.requirements]
  );

  const deptFindings = useMemo(
    () => state.findings.filter((f) => f.departmentId === selectedDept?.id),
    [state.findings, selectedDept]
  );

  const strengths = deptFindings.filter(
    (f) => f.category === 'strength' || f.category === 'improvement_achieved'
  );
  const deficiencies = deptFindings.filter((f) => f.category === 'deficiency');
  const risksAndOpps = deptFindings.filter(
    (f) => f.category === 'risk' || f.category === 'improvement_opportunity'
  );
  const evidenceRootCauses = deptFindings.filter(
    (f) => f.rootCause && f.rootCauseEvidenceSupported
  );

  const deptActions = useMemo(
    () => state.correctiveActions.filter((a) => a.departmentId === selectedDept?.id),
    [state.correctiveActions, selectedDept]
  );

  const hospitalDiff =
    deptCompliance.compliancePct !== null && hospitalCompliance.compliancePct !== null
      ? deptCompliance.compliancePct - hospitalCompliance.compliancePct
      : null;

  // =========================================================================
  // PRIMARY LIVE VIEW: UPLOADED HOSPITAL DEPARTMENT ANALYSIS (BY CLEANED SPECIALTY)
  // =========================================================================
  if (
    dataSourceMode === 'uploaded' &&
    scopedOverview &&
    scopedOverview.specialtyMatrix.length > 0
  ) {
    const isCumulative = snapshotsInScope.length > 1;
    const specialties = scopedOverview.specialtyMatrix;
    const activeSpec =
      specialties.find((s) => s.specialty === selectedSpecialtyName) || specialties[0];

    const sortedSpecialties = [...specialties].sort((a, b) => {
      let cmp = 0;
      switch (deptSort.key) {
        case 'specialty':
          cmp = compareText(a.specialty, b.specialty, deptSort.direction);
          break;
        case 'beds':
          cmp = compareNumbers(a.patientCount, b.patientCount, deptSort.direction);
          break;
        case 'total_papers':
          cmp = compareNumbers(a.eligibleDocs, b.eligibleDocs, deptSort.direction);
          break;
        case 'los':
          cmp = compareNumbers(a.avgLos, b.avgLos, deptSort.direction);
          break;
        case 'ia':
          cmp = compareNumbers(a.initialPct, b.initialPct, deptSort.direction);
          break;
        case 'vte':
          cmp = compareNumbers(a.vtePct, b.vtePct, deptSort.direction);
          break;
        case 'ho':
          cmp = compareNumbers(a.handoverPct, b.handoverPct, deptSort.direction);
          break;
        case 'pn':
          cmp = compareNumbers(a.progressPct, b.progressPct, deptSort.direction);
          break;
        case 'or_notes':
          cmp = compareNumbers(a.orNotesPct, b.orNotesPct, deptSort.direction);
          break;
        case 'meds':
          cmp = compareNumbers(a.medicationPct, b.medicationPct, deptSort.direction);
          break;
        case 'nutrition':
          cmp = compareNumbers(a.nutritionPct, b.nutritionPct, deptSort.direction);
          break;
        case 'copy_paste':
          cmp = compareNumbers(a.copyPasteRatePct, b.copyPasteRatePct, deptSort.direction);
          break;
        case 'compat':
          cmp = compareNumbers(a.compatibilityFlagsCount, b.compatibilityFlagsCount, deptSort.direction);
          break;
        case 'excl_new':
          cmp = compareNumbers(a.overallPctExclNew, b.overallPctExclNew, deptSort.direction);
          break;
        case 'overall':
          cmp = compareNumbers(a.overallPct, b.overallPct, deptSort.direction);
          break;
      }
      if (cmp !== 0) return cmp;
      return b.patientCount - a.patientCount;
    });

    const specSpecialists = scopedOverview.specialistPerformance.filter(
      (sp) => !sp.isUnassigned && sp.specialties.includes(activeSpec.specialty)
    );

    const deptChartSeries = sortedSpecialties.slice(0, 12).map((s) => ({
      name: s.specialty.length > 18 ? `${s.specialty.slice(0, 17)}…` : s.specialty,
      overallPct: Number(s.overallPct.toFixed(1)),
      beds: s.patientCount,
    }));

    const handleExportDepartmentsExcel = () => {
      exportDepartmentAnalysisExcel({
        overview: scopedOverview,
        snapshotsInScope,
        periodLabel: activePeriodLabel,
        vteStartRule,
      });
    };

    const handleExportDepartmentsCsv = () => {
      exportRowsToCsv(
        sortedSpecialties.map((s) => ({
          Period_Or_Date: activePeriodLabel,
          VteStartRule: vteStartRule,
          Specialty: s.specialty,
          ActiveBeds: s.patientCount,
          TotalPapers_DoneElig: `${s.completeDocs}/${s.eligibleDocs}`,
          AvgLOS: s.avgLos !== null ? s.avgLos.toFixed(2) : 'N/A',
          AvgEliteALOS: s.avgEliteAlos !== null ? s.avgEliteAlos.toFixed(2) : 'N/A',
          LOSVariance: s.losVariance !== null ? s.losVariance.toFixed(2) : 'N/A',
          LOSOutliers: s.losOutliersCount,
          IA_DoneElig: `${s.perDocCounts.initial_assessment.complete}/${s.perDocCounts.initial_assessment.eligible}`,
          IA_Pct: s.initialPct !== null ? `${s.initialPct.toFixed(1)}%` : 'N/A',
          VTE_Pct: s.vtePct !== null ? `${s.vtePct.toFixed(1)}%` : 'N/A',
          HO_DoneElig: `${s.perDocCounts.handover.complete}/${s.perDocCounts.handover.eligible}`,
          HO_Pct: s.handoverPct !== null ? `${s.handoverPct.toFixed(1)}%` : 'N/A',
          PN_DoneElig: `${s.perDocCounts.progress_notes.complete}/${s.perDocCounts.progress_notes.eligible}`,
          PN_Pct: s.progressPct !== null ? `${s.progressPct.toFixed(1)}%` : 'N/A',
          ORNotes_DoneElig: `${s.perDocCounts.or_notes.complete}/${s.perDocCounts.or_notes.eligible}`,
          ORNotes_Pct: s.orNotesPct !== null ? `${s.orNotesPct.toFixed(1)}%` : 'N/A',
          Meds_DoneElig: `${s.perDocCounts.medication_names.complete}/${s.perDocCounts.medication_names.eligible}`,
          Meds_Pct: s.medicationPct !== null ? `${s.medicationPct.toFixed(1)}%` : 'N/A',
          Nutrition_DoneElig: `${s.perDocCounts.nutrition.complete}/${s.perDocCounts.nutrition.eligible}`,
          Nutrition_Pct: s.nutritionPct !== null ? `${s.nutritionPct.toFixed(1)}%` : 'N/A',
          CopiedNotesCount: s.copiedNotesCount,
          CopyPasteRatePct: s.copyPasteRatePct !== null ? `${s.copyPasteRatePct.toFixed(1)}%` : 'N/A',
          CompatibilityAlerts: s.compatibilityFlagsCount,
          OverallCompliancePct: `${s.overallPct.toFixed(1)}%`,
          ExclNew_24h_Pct:
            s.overallPctExclNew !== null ? `${s.overallPctExclNew.toFixed(1)}%` : 'N/A',
          TopSpecialist: s.topSpecialist
            ? `${s.topSpecialist.name} (${s.topSpecialist.appraisalScore.toFixed(1)}/5)`
            : '—',
          LowestSpecialist: s.lowestSpecialist
            ? `${s.lowestSpecialist.name} (${s.lowestSpecialist.appraisalScore.toFixed(1)}/5)`
            : '—',
        })),
        `ELITEComply_Department_Analysis_${activePeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_')}.csv`
      );
    };

    const hospDiffPct =
      scopedOverview.overallCompliancePct !== null
        ? activeSpec.overallPct - scopedOverview.overallCompliancePct
        : null;

    return (
      <div className="space-y-6">
        <PageHeader
          title={isAr ? 'تحليل الأقسام والتخصصات' : 'Department & Specialty Analysis'}
          subtitle={
            isAr
              ? 'استرجاع شيت يوم واحد أو فترة زمنية للأقسام والتخصصات، مع إجمالي الأوراق ونسبة الامتثال بدون الحالات الجديدة.'
              : 'Retrieve single-day or date-period sheets by department, with total papers, compliance excluding new cases, and specialist breakdown.'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeSpec.specialty}
                onChange={(e) => setSelectedSpecialtyName(e.target.value)}
                className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-[#0B1F3A] max-w-[240px]"
                aria-label="Select specialty"
              >
                {specialties.map((s) => (
                  <option key={s.specialty} value={s.specialty}>
                    {s.specialty} ({s.patientCount})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportDepartmentsExcel}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير الأقسام والأطباء Excel' : 'Export Dept & Doctors (.xlsx)'}</span>
              </button>
            </div>
          }
        />

        {/* Single Day OR Date Period Retrieval Bar */}
        <PeriodScopeBar
          value={periodScope}
          onChange={setPeriodScope}
          availableDates={availableReportingDates}
          allDailySummaries={allDailySummaries}
          matchedSheetCount={snapshotsInScope.length}
          loadingCloudDates={loadingCloudDates}
          lang={lang}
          rightSlot={
            <div className="text-[11px] font-mono-data text-slate-600 flex items-center gap-3">
              <span>
                {isAr ? 'الأقسام:' : 'Depts:'}{' '}
                <strong className="text-[#0B1F3A]">{specialties.length}</strong>
              </span>
              <span>
                {isAr ? 'إجمالي الأوراق:' : 'Total Papers:'}{' '}
                <strong className="text-[#0D7377]">
                  {scopedOverview.totalCompletedChecks}/{scopedOverview.totalEligibleChecks}
                </strong>
              </span>
              <span>
                {isAr ? 'بدون الجدد:' : 'Excl. New:'}{' '}
                <strong className="text-[#0B1F3A]">
                  {formatPct(scopedOverview.overallCompliancePctExclNew)}
                </strong>
              </span>
            </div>
          }
        />

        {/* Selected Department Header Strip */}
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0D7377]" />
              <span className="text-lg font-semibold text-[#0B1F3A]">{activeSpec.specialty}</span>
              <span className="text-xs font-mono-data px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                {activeSpec.patientCount} {isAr ? 'سرير نشط' : 'Active Beds'}
              </span>
            </div>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
              {activeSpec.topSpecialist && (
                <span>
                  <strong className="text-emerald-700">
                    {isAr ? 'أعلى أخصائي:' : 'Top Specialist:'}
                  </strong>{' '}
                  {activeSpec.topSpecialist.name} (
                  <span className="font-mono-data">
                    {activeSpec.topSpecialist.compliancePct.toFixed(0)}% ·{' '}
                    {activeSpec.topSpecialist.appraisalScore.toFixed(1)}★
                  </span>
                  )
                </span>
              )}
              {activeSpec.lowestSpecialist &&
                activeSpec.lowestSpecialist.name !== activeSpec.topSpecialist?.name && (
                  <span>
                    <strong className="text-amber-700">
                      {isAr ? 'أدنى أخصائي:' : 'Lowest Specialist:'}
                    </strong>{' '}
                    {activeSpec.lowestSpecialist.name} (
                    <span className="font-mono-data">
                      {activeSpec.lowestSpecialist.compliancePct.toFixed(0)}% ·{' '}
                      {activeSpec.lowestSpecialist.appraisalScore.toFixed(1)}★
                    </span>
                    )
                  </span>
                )}
            </div>
          </div>
          <div className="text-xs text-slate-500 font-mono-data shrink-0">
            {isCumulative
              ? `${scopedOverview.datesCovered[scopedOverview.datesCovered.length - 1]} → ${scopedOverview.datesCovered[0]}`
              : scopedOverview.todayDate}
          </div>
        </div>

        {/* 5 Selected Department KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <KpiCard
            label={isAr ? 'نسبة الامتثال الإجمالية' : 'Department Compliance %'}
            value={`${activeSpec.overallPct.toFixed(1)}%`}
            subtext={`${isAr ? 'بدون الجدد:' : 'Excl. New:'} ${formatPct(
              activeSpec.overallPctExclNew
            )} · ${activeSpec.completeDocs}/${activeSpec.eligibleDocs}${
              hospDiffPct !== null
                ? ` (${hospDiffPct >= 0 ? '+' : ''}${hospDiffPct.toFixed(1)}%)`
                : ''
            }`}
            tone={
              activeSpec.overallPct >= state.targets.overallComplianceTarget
                ? 'positive'
                : 'warning'
            }
          />
          <KpiCard
            label={isAr ? 'الأسرّة النشطة' : 'Active Inpatient Beds'}
            value={activeSpec.patientCount}
            subtext={`${activeSpec.losOutliersCount} ${
              isAr ? 'تجاوز LOS > ALOS' : 'LOS > ALOS outliers'
            }`}
            tone="teal"
          />
          <KpiCard
            label={isAr ? 'متوسط الإقامة مقابل ALOS' : 'Avg LOS vs. Elite ALOS'}
            value={
              activeSpec.avgLos !== null
                ? `${activeSpec.avgLos.toFixed(1)}d / ${
                    activeSpec.avgEliteAlos !== null
                      ? `${activeSpec.avgEliteAlos.toFixed(1)}d`
                      : '—'
                  }`
                : '—'
            }
            subtext={
              activeSpec.losVariance !== null
                ? `${isAr ? 'الفارق:' : 'Variance:'} ${
                    activeSpec.losVariance > 0 ? '+' : ''
                  }${activeSpec.losVariance.toFixed(1)}d`
                : isAr
                ? 'لا يوجد معيار ALOS'
                : 'No ALOS benchmark'
            }
            tone={
              activeSpec.losVariance !== null && activeSpec.losVariance > 0.5
                ? 'danger'
                : 'positive'
            }
          />
          <KpiCard
            label={isAr ? 'معدل النسخ (>85%)' : 'Copy-Paste Rate (>85%)'}
            value={
              activeSpec.copyPasteRatePct !== null
                ? `${activeSpec.copyPasteRatePct.toFixed(1)}%`
                : '—'
            }
            subtext={`${activeSpec.copiedNotesCount}/${activeSpec.copyPasteCheckedCount} ${
              isAr ? 'ملاحظة يومية' : 'daily notes checked'
            }`}
            tone={activeSpec.copiedNotesCount > 0 ? 'warning' : 'positive'}
          />
          <KpiCard
            label={isAr ? 'تنبيهات توافق الحالة' : 'Compatibility Alerts'}
            value={activeSpec.compatibilityFlagsCount}
            subtext={
              activeSpec.compatibilityFlagsCount > 0
                ? isAr
                  ? 'حالات تحتاج مراجعة سريرية'
                  : 'Cross-field flags detected'
                : isAr
                ? 'لا توجد تعارضات'
                : 'No mismatches detected'
            }
            tone={activeSpec.compatibilityFlagsCount > 0 ? 'danger' : 'positive'}
          />
        </div>

        {/* All Departments Analysis Matrix Table (Clickable Sticky Headers) */}
        <SectionCard
          title={
            isAr
              ? `مصفوفة تحليل جميع الأقسام والتخصصات (${sortedSpecialties.length})`
              : `All Departments & Specialties Analysis Matrix (${sortedSpecialties.length})`
          }
          subtitle={
            isAr
              ? 'انقر على أي عنوان عمود للترتيب، أو على أي قسم لاستعراض تفصيل أوراقه وأخصائييه'
              : 'Click any column header to sort, or click any department row to drill into its 8-paper breakdown & Responsible Specialists'
          }
          rightSlot={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportDepartmentsExcel}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير Excel' : 'Export Excel (.xlsx)'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportDepartmentsCsv}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'CSV' : 'CSV'}</span>
              </button>
            </div>
          }
        >
          <div className="overflow-auto max-h-[60vh] border border-slate-200 rounded-md">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead>
                <tr>
                  <SortableTh
                    label={isAr ? 'التخصص / القسم' : 'Specialty / Dept.'}
                    sortKey="specialty"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'الأسرّة' : 'Beds'}
                    sortKey="beds"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'إجمالي الأوراق' : 'Total Papers'}
                    sortKey="total_papers"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'LOS / ALOS' : 'Avg LOS / ALOS'}
                    sortKey="los"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="IA"
                    sortKey="ia"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="VTE"
                    sortKey="vte"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="HO"
                    sortKey="ho"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="PN"
                    sortKey="pn"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="OR"
                    sortKey="or_notes"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'أدوية' : 'Meds'}
                    sortKey="meds"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'تغذية' : 'Nutr.'}
                    sortKey="nutrition"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'نسخ %' : 'Copy %'}
                    sortKey="copy_paste"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'توافق' : 'Compat.'}
                    sortKey="compat"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'بدون الجدد %' : 'Excl. New %'}
                    sortKey="excl_new"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'الإجمالي %' : 'Overall %'}
                    sortKey="overall"
                    activeSortKey={deptSort.key}
                    direction={deptSort.direction}
                    onSort={handleSortDeptCol}
                    lang={lang}
                  />
                  <StaticStickyTh
                    label={isAr ? 'أعلى / أدنى أخصائي' : 'Top / Lowest Specialist'}
                  />
                </tr>
              </thead>
              <tbody>
                {sortedSpecialties.map((s) => {
                  const isSel = s.specialty === activeSpec.specialty;
                  const vteDone =
                    s.perDocCounts.vte_data.complete + s.perDocCounts.vte_summary.complete;
                  const vteElig =
                    s.perDocCounts.vte_data.eligible + s.perDocCounts.vte_summary.eligible;
                  return (
                    <tr
                      key={s.specialty}
                      onClick={() => setSelectedSpecialtyName(s.specialty)}
                      className={`cursor-pointer transition-colors align-top ${
                        isSel ? 'bg-teal-50/70 font-medium' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-2.5 border-b border-slate-100 font-semibold text-[#0B1F3A] whitespace-nowrap">
                        {s.specialty}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data font-semibold text-[#0B1F3A] border-b border-slate-100 whitespace-nowrap">
                        {s.patientCount}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        <div className="font-semibold text-[#0B1F3A]">
                          {s.completeDocs}/{s.eligibleDocs}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {s.blankChecks} {isAr ? 'ناقص' : 'miss'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        {s.avgLos !== null ? (
                          <div>
                            <span
                              className={
                                s.losVariance !== null && s.losVariance > 0.5
                                  ? 'text-red-700 font-semibold'
                                  : 'text-[#0B1F3A]'
                              }
                            >
                              {s.avgLos.toFixed(1)}d
                            </span>
                            <span className="text-slate-400">
                              /{s.avgEliteAlos !== null ? `${s.avgEliteAlos.toFixed(1)}d` : '—'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <DeptPctCell
                          pct={s.initialPct}
                          complete={s.perDocCounts.initial_assessment.complete}
                          eligible={s.perDocCounts.initial_assessment.eligible}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <DeptPctCell pct={s.vtePct} complete={vteDone} eligible={vteElig} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <DeptPctCell
                          pct={s.handoverPct}
                          complete={s.perDocCounts.handover.complete}
                          eligible={s.perDocCounts.handover.eligible}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <DeptPctCell
                          pct={s.progressPct}
                          complete={s.perDocCounts.progress_notes.complete}
                          eligible={s.perDocCounts.progress_notes.eligible}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <DeptPctCell
                          pct={s.orNotesPct}
                          complete={s.perDocCounts.or_notes.complete}
                          eligible={s.perDocCounts.or_notes.eligible}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <DeptPctCell
                          pct={s.medicationPct}
                          complete={s.perDocCounts.medication_names.complete}
                          eligible={s.perDocCounts.medication_names.eligible}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <DeptPctCell
                          pct={s.nutritionPct}
                          complete={s.perDocCounts.nutrition.complete}
                          eligible={s.perDocCounts.nutrition.eligible}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        {s.copiedNotesCount > 0 && s.copyPasteRatePct !== null ? (
                          <span className="inline-flex items-center gap-0.5 text-amber-800 font-semibold">
                            <Copy className="w-3 h-3" />
                            {s.copyPasteRatePct.toFixed(0)}%
                          </span>
                        ) : (
                          <span className="text-slate-300">0%</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        {s.compatibilityFlagsCount > 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-red-700 font-semibold">
                            <ShieldAlert className="w-3 h-3" />
                            {s.compatibilityFlagsCount}
                          </span>
                        ) : (
                          <span className="text-slate-300">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        {s.overallPctExclNew !== null ? (
                          <div>
                            <div
                              className={
                                s.overallPctExclNew >= state.targets.overallComplianceTarget
                                  ? 'text-emerald-700 font-semibold'
                                  : s.overallPctExclNew >= 70
                                  ? 'text-amber-800 font-semibold'
                                  : 'text-rose-700 font-semibold'
                              }
                            >
                              {s.overallPctExclNew.toFixed(1)}%
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {s.completeDocsExclNew}/{s.eligibleDocsExclNew}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 border-b border-slate-100 min-w-[118px]">
                        <ComplianceBar
                          pct={s.overallPct}
                          target={state.targets.overallComplianceTarget}
                        />
                      </td>
                      <td className="py-2.5 px-2.5 border-b border-slate-100 min-w-[170px] text-[11px] leading-snug">
                        {s.topSpecialist ? (
                          <div className="truncate text-emerald-700">
                            ↑ {s.topSpecialist.name} ({s.topSpecialist.appraisalScore.toFixed(1)}★)
                          </div>
                        ) : (
                          <div className="text-slate-300">—</div>
                        )}
                        {s.lowestSpecialist &&
                          s.lowestSpecialist.name !== s.topSpecialist?.name && (
                            <div className="truncate text-amber-800">
                              ↓ {s.lowestSpecialist.name} (
                              {s.lowestSpecialist.appraisalScore.toFixed(1)}★)
                            </div>
                          )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>

        {/* Selected Department Drill-Down: 8-Paper Breakdown + Comparison Bar Chart */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <SectionCard
            title={
              isAr
                ? `تفصيل الأوراق الثمانية — ${activeSpec.specialty}`
                : `8-Paper Documentation Breakdown — ${activeSpec.specialty}`
            }
            subtitle={
              isAr
                ? `${activeSpec.patientCount} سرير نشط · مستثنى غير المنطبق (يوم الدخول / بدون عملية)`
                : `${activeSpec.patientCount} active beds · Excludes Not Applicable denominators`
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pe-3 text-start">
                      {isAr ? 'الورقة التوثيقية' : 'Documentation Paper'}
                    </th>
                    <th className="py-2 px-2 text-end">{isAr ? 'مكتمل/مؤهل' : 'Done/Elig'}</th>
                    <th className="py-2 px-2 text-end">{isAr ? 'فارغ' : 'Blank'}</th>
                    <th className="py-2 ps-2 text-start w-40">{isAr ? 'الامتثال' : 'Compliance'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...SCORED_DOC_PAPER_IDS, 'diagnosis' as const].map((fId) => {
                    const meta = BED_FIELD_TABS.find((tab) => tab.id === fId)!;
                    const stat = activeSpec.perDocCounts[fId];
                    return (
                      <tr key={fId} className={fId === 'diagnosis' ? 'bg-slate-50/60' : ''}>
                        <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">
                          {pickLang(lang, meta.labelEn, meta.labelAr)}
                          {fId === 'diagnosis' && (
                            <span className="ms-1.5 text-[10px] text-slate-400 font-normal">
                              ({isAr ? 'مرجعي' : 'Ref'})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                          {stat.eligible > 0 ? `${stat.complete}/${stat.eligible}` : 'N/A'}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data text-amber-800">
                          {stat.blank}
                        </td>
                        <td className="py-2.5 ps-2">
                          {stat.eligible > 0 ? (
                            <ComplianceBar
                              pct={stat.pct}
                              target={state.targets.overallComplianceTarget}
                            />
                          ) : (
                            <span className="text-slate-400">N/A</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-[#0B1F3A]">
                    <td className="py-2.5 pe-3">
                      {isAr ? 'الإجمالي (8 أوراق مُقيَّمة)' : 'Total Papers (8 Scored)'}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data">
                      {activeSpec.completeDocs}/{activeSpec.eligibleDocs}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data text-rose-700">
                      {activeSpec.blankChecks}
                    </td>
                    <td className="py-2.5 ps-2 font-mono-data text-xs">
                      {activeSpec.overallPct.toFixed(1)}%
                      <span className="text-[10px] text-slate-500 font-normal ms-1.5">
                        ({isAr ? 'بدون الجدد:' : 'Excl. New:'}{' '}
                        {formatPct(activeSpec.overallPctExclNew)})
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </SectionCard>

          <SectionCard
            title={
              isAr
                ? 'مقارنة امتثال الأقسام والتخصصات (%)'
                : 'Specialty Compliance Comparison (%)'
            }
            subtitle={
              isAr
                ? `المستهدف: ${state.targets.overallComplianceTarget}%`
                : `Benchmark Target: ${state.targets.overallComplianceTarget}%`
            }
          >
            <div className="h-[290px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={deptChartSeries}
                  margin={{ top: 10, right: 16, left: 0, bottom: 32 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#475569' }}
                    interval={0}
                    angle={-22}
                    textAnchor="end"
                    height={54}
                  />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    formatter={(value: unknown) => [
                      `${Number(value ?? 0).toFixed(1)}%`,
                      isAr ? 'الامتثال' : 'Compliance',
                    ]}
                    contentStyle={{ fontSize: '12px', borderRadius: '6px', borderColor: '#E2E8F0' }}
                  />
                  <Bar
                    dataKey="overallPct"
                    fill="#0D7377"
                    radius={[4, 4, 0, 0]}
                    barSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        {/* Responsible Documenting Specialists Inside Selected Department */}
        <SectionCard
          title={
            isAr
              ? `الأخصائيون الموثِّقون المسؤولون في قسم ${activeSpec.specialty} (${specSpecialists.length})`
              : `Responsible Documenting Specialists in ${activeSpec.specialty} (${specSpecialists.length})`
          }
          subtitle={
            isAr
              ? 'مُرتّبون وفق تقييم الأداء من 5 نقاط (الاستشاري مرجع فقط)'
              : 'Ranked by 5-Point Appraisal Score (Consultants excluded from ranking)'
          }
          rightSlot={
            <button
              type="button"
              onClick={() => setActiveNav('physician_intelligence')}
              className="text-xs font-medium text-[#0D7377] hover:underline whitespace-nowrap"
            >
              {isAr ? 'فتح ورقة تقييم الأطباء ←' : 'Open Full Doctor Appraisal →'}
            </button>
          }
        >
          {specSpecialists.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isAr
                ? `لا يوجد أخصائيون مستخرجون بعد في ${activeSpec.specialty} (${UNASSIGNED_SPECIALIST_LABEL}).`
                : `No named Responsible Documenting Specialists extracted in ${activeSpec.specialty} yet.`}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pe-3 text-start whitespace-nowrap">
                      {isAr ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                    </th>
                    <th className="py-2 px-2 text-end whitespace-nowrap">n</th>
                    <th className="py-2 px-2 text-end whitespace-nowrap">
                      {isAr ? 'إجمالي الأوراق' : 'Total Papers'}
                    </th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">IA</th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">VTE D.</th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">VTE S.</th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">HO</th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">PN</th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">OR</th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">
                      {isAr ? 'أدوية' : 'Meds'}
                    </th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">
                      {isAr ? 'تغذية' : 'Nutr.'}
                    </th>
                    <th className="py-2 px-1.5 text-end whitespace-nowrap">
                      {isAr ? 'تشخيص' : 'Dx'}
                    </th>
                    <th className="py-2 px-2 text-end whitespace-nowrap">
                      {isAr ? 'بدون الجدد %' : 'Excl. New %'}
                    </th>
                    <th className="py-2 px-2 text-start w-32 whitespace-nowrap">
                      {isAr ? 'الامتثال' : 'Compliance'}
                    </th>
                    <th className="py-2 ps-2 text-end whitespace-nowrap">
                      {isAr ? 'التقييم (5★)' : 'Appraisal'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {specSpecialists
                    .sort((a, b) => b.appraisalScore - a.appraisalScore)
                    .map((sp) => (
                      <tr key={sp.name} className="hover:bg-slate-50">
                        <td className="py-2.5 pe-3 font-medium text-[#0B1F3A] whitespace-nowrap">
                          {sp.name}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data whitespace-nowrap">
                          n={sp.patientCount}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data whitespace-nowrap">
                          <div className="font-semibold text-[#0B1F3A]">
                            {sp.completeDocs}/{sp.eligibleDocs}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {sp.blankDocs} {isAr ? 'ناقص' : 'miss'}
                          </div>
                        </td>
                        {(
                          [
                            'initial_assessment',
                            'vte_data',
                            'vte_summary',
                            'handover',
                            'progress_notes',
                            'or_notes',
                            'medication_names',
                            'nutrition',
                            'diagnosis',
                          ] as const
                        ).map((docId) => {
                          const st = sp.perDoc[docId];
                          return (
                            <td
                              key={docId}
                              className="py-2.5 px-1.5 text-end font-mono-data whitespace-nowrap text-slate-600"
                            >
                              {st.eligible > 0 ? `${st.complete}/${st.eligible}` : '—'}
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-2 text-end font-mono-data whitespace-nowrap font-semibold text-[#0B1F3A]">
                          {sp.compliancePctExclNew !== null
                            ? `${sp.compliancePctExclNew.toFixed(1)}%`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-2">
                          <ComplianceBar
                            pct={sp.compliancePct}
                            target={state.targets.overallComplianceTarget}
                          />
                        </td>
                        <td className="py-2.5 ps-2 text-end font-mono-data font-semibold text-[#0D7377] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3 h-3 fill-current" />
                            {sp.appraisalScore.toFixed(1)}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>
    );
  }

  if (!selectedDept) {
    return <EmptyState message={t.common.noData} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.departmentIntel.title}
        subtitle={t.departmentIntel.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedDept.id}
              onChange={(e) => setSelectedDeptId(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-[#0B1F3A] focus:outline-none focus:border-[#0D7377]"
              aria-label={t.departmentIntel.selectDepartment}
            >
              {activeDepts.map((d) => (
                <option key={d.id} value={d.id}>
                  {pickLang(lang, d.nameEn, d.nameAr)}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-mono-data text-slate-700"
            />
            <span className="text-xs text-slate-400">–</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-mono-data text-slate-700"
            />
          </div>
        }
      />

      {/* Department Profile Header Strip */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-lg font-semibold text-[#0B1F3A]">
            {pickLang(lang, selectedDept.nameEn, selectedDept.nameAr)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
            <span>{selectedDept.code}</span>
            <span aria-hidden="true">·</span>
            <span>
              {t.departmentIntel.specialty}:{' '}
              {pickLang(lang, selectedDept.specialtyEn, selectedDept.specialtyAr)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t.departmentIntel.departmentHead}:{' '}
              {pickLang(lang, selectedDept.headNameEn, selectedDept.headNameAr)}
            </span>
          </div>
        </div>
        <div className="text-xs text-slate-500 font-mono-data">
          {startDate} — {endDate}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={t.dashboard.overallCompliance}
          value={formatPct(deptCompliance.compliancePct)}
          subtext={`${t.common.numeratorDenominator}: ${formatRatio(
            deptCompliance.completed,
            deptCompliance.applicable
          )}`}
          tone={
            (deptCompliance.compliancePct ?? 0) >= state.targets.overallComplianceTarget
              ? 'positive'
              : 'teal'
          }
        />
        <KpiCard
          label={`${t.common.episodes} / ${t.common.audited}`}
          value={`${verifiedDeptEpisodes.length} / ${deptEpisodes.length}`}
          subtext={`${t.common.importedRecord}: ${deptEpisodes.length - verifiedDeptEpisodes.length}`}
        />
        <KpiCard
          label={t.departmentIntel.periodComparison}
          value={
            periodDelta !== null
              ? `${periodDelta >= 0 ? '+' : ''}${periodDelta.toFixed(1)}%`
              : '—'
          }
          subtext={t.common.verifiedAudit}
          tone={periodDelta !== null ? (periodDelta >= 0 ? 'positive' : 'danger') : 'neutral'}
        />
        <KpiCard
          label={t.departmentIntel.hospitalBenchmark}
          value={
            hospitalDiff !== null
              ? `${hospitalDiff >= 0 ? '+' : ''}${hospitalDiff.toFixed(1)}%`
              : '—'
          }
          subtext={`${t.common.allDepartments}: ${formatPct(hospitalCompliance.compliancePct)}`}
          tone={hospitalDiff !== null ? (hospitalDiff >= 0 ? 'positive' : 'warning') : 'neutral'}
        />
      </div>

      {/* Charts + Requirement Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SectionCard
          title={t.departmentIntel.monthlyTrend}
          subtitle={pickLang(lang, selectedDept.nameEn, selectedDept.nameAr)}
        >
          <div className="h-[270px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyTrend} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)}%`, t.common.compliance]}
                />
                <Line
                  type="monotone"
                  dataKey="compliancePct"
                  stroke="#0D7377"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#0D7377' }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title={t.departmentIntel.requirementBreakdown}
          subtitle={`${t.common.verifiedAudit} (n=${verifiedDeptEpisodes.length})`}
        >
          <div className="overflow-x-auto max-h-[270px] overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium sticky top-0 bg-white">
                  <th className="py-2 pe-3 text-start">{t.audit.requirement}</th>
                  <th className="py-2 px-2 text-end">{t.common.numeratorDenominator}</th>
                  <th className="py-2 ps-2 text-start">{t.common.compliance}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requirementBreakdown.map((item) => (
                  <tr key={item.requirement.id}>
                    <td className="py-2 pe-3 text-slate-800">
                      {pickLang(lang, item.requirement.nameEn, item.requirement.nameAr)}
                    </td>
                    <td className="py-2 px-2 text-end font-mono-data text-slate-600">
                      {item.metrics.applicable > 0
                        ? formatRatio(item.metrics.completed, item.metrics.applicable)
                        : t.common.na}
                    </td>
                    <td className="py-2 ps-2">
                      <ComplianceBar
                        pct={item.metrics.compliancePct}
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

      {/* Qualitative Governance Intelligence: Strengths, Deficiencies, Risks & Root Causes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard title={t.departmentIntel.strengths}>
          {strengths.length === 0 ? (
            <p className="text-xs text-slate-500">{t.common.noData}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {strengths.map((f) => (
                <li key={f.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="text-sm font-medium text-[#0B1F3A]">
                    {pickLang(lang, f.titleEn, f.titleAr)}
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {pickLang(lang, f.descriptionEn, f.descriptionAr)}
                  </p>
                  <div className="text-[11px] text-slate-500 mt-1.5">
                    {t.common.evidence}: {f.evidence}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t.departmentIntel.deficiencies}>
          {deficiencies.length === 0 ? (
            <p className="text-xs text-slate-500">{t.common.noData}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {deficiencies.map((f) => (
                <li key={f.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-medium text-[#0B1F3A]">
                      {pickLang(lang, f.titleEn, f.titleAr)}
                    </div>
                    {f.isRepeat && (
                      <span className="text-[11px] font-semibold text-red-700 whitespace-nowrap">
                        {t.common.repeat}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {pickLang(lang, f.descriptionEn, f.descriptionAr)}
                  </p>
                  <div className="text-[11px] text-slate-500 mt-1.5">
                    {t.common.evidence}: {f.evidence}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t.departmentIntel.rootCauses}>
          {evidenceRootCauses.length === 0 ? (
            <p className="text-xs text-slate-500">{t.departmentIntel.noEvidenceRootCause}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {evidenceRootCauses.map((f) => (
                <li key={f.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="text-xs font-medium text-slate-500">
                    {f.code} · {pickLang(lang, f.titleEn, f.titleAr)}
                  </div>
                  <p className="text-sm text-[#0B1F3A] mt-1">{f.rootCause}</p>
                  {f.proposedSolution && (
                    <div className="mt-2 text-xs text-[#0D7377]">
                      <span className="font-medium">{t.departmentIntel.recommendedSolutions}: </span>
                      {f.proposedSolution}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard title={t.departmentIntel.risksOpportunities}>
          {risksAndOpps.length === 0 ? (
            <p className="text-xs text-slate-500">{t.common.noData}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {risksAndOpps.map((f) => (
                <li key={f.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="text-sm font-medium text-[#0B1F3A]">
                    {pickLang(lang, f.titleEn, f.titleAr)}
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {pickLang(lang, f.descriptionEn, f.descriptionAr)}
                  </p>
                  <div className="text-xs text-slate-600 mt-1.5">
                    <span className="font-medium">{t.findings.proposedSolution}: </span>
                    {f.proposedSolution}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      {/* Department Corrective Actions */}
      <SectionCard title={t.departmentIntel.linkedActions}>
        {deptActions.length === 0 ? (
          <p className="text-xs text-slate-500">{t.common.noData}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">ID</th>
                  <th className="py-2 px-3 text-start">{t.capa.correctiveAction}</th>
                  <th className="py-2 px-3 text-start">{t.common.responsible}</th>
                  <th className="py-2 px-3 text-start">{t.common.targetDate}</th>
                  <th className="py-2 ps-3 text-start">{t.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deptActions.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pe-3 font-mono-data text-slate-600">{a.code}</td>
                    <td className="py-2.5 px-3 text-slate-800">{a.correctiveAction}</td>
                    <td className="py-2.5 px-3 text-slate-600">{a.responsiblePerson}</td>
                    <td className="py-2.5 px-3 font-mono-data">
                      <span className={isActionOverdue(a) ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                        {a.targetDate}
                        {isActionOverdue(a) ? ` (${t.common.overdue})` : ''}
                      </span>
                    </td>
                    <td className="py-2.5 ps-3">
                      <ActionStatusText status={a.status} label={t.actionStatuses[a.status]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Cross-Department Comparison Matrix */}
      <SectionCard title={t.departmentIntel.allDeptsRanking}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2 pe-3 text-start">{t.common.department}</th>
                <th className="py-2 px-3 text-end">{t.common.audited} / {t.common.episodes}</th>
                <th className="py-2 px-3 text-end">{t.common.numeratorDenominator}</th>
                <th className="py-2 px-3 text-start">{t.common.compliance}</th>
                <th className="py-2 ps-3 text-end">{t.dashboard.openActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {allDeptMetrics.map((dm) => {
                const isSelected = dm.department.id === selectedDept.id;
                return (
                  <tr
                    key={dm.department.id}
                    onClick={() => setSelectedDeptId(dm.department.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#0D7377]/8 font-medium' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 pe-3 text-[#0B1F3A]">
                      {pickLang(lang, dm.department.nameEn, dm.department.nameAr)}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-data">
                      {dm.verifiedAuditedEpisodes} / {dm.totalEpisodes}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-data text-slate-600">
                      {formatRatio(dm.compliance.completed, dm.compliance.applicable)}
                    </td>
                    <td className="py-2.5 px-3">
                      <ComplianceBar
                        pct={dm.compliance.compliancePct}
                        target={state.targets.overallComplianceTarget}
                      />
                    </td>
                    <td className="py-2.5 ps-3 text-end font-mono-data">{dm.openActions}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
