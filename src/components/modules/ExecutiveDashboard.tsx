import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  calculateDepartmentMetricsList,
  calculateExecutiveMetrics,
  calculateMonthlyTrend,
  calculatePhysicianMetricsList,
  filterEpisodes,
  formatPct,
  formatRatio,
} from '../../utils/analytics';
import { Download } from 'lucide-react';
import { exportAllAuditSheetsExcel } from '../../utils/workbookExportBuilder';
import { DailyMissingAlertsPanel } from './bedOccupancy/DailyMissingAlertsPanel';
import { DocumentationGraphsPanel } from './bedOccupancy/DocumentationGraphsPanel';
import { DayToDayDiffCards } from './bedOccupancy/DayToDayDiffCards';
import { MultiDayTrendPanel } from './bedOccupancy/MultiDayTrendPanel';
import { CollectiveAndPerSheetCompliancePanel } from './bedOccupancy/CollectiveAndPerSheetCompliancePanel';
import { AllAdmittedPatientsTable } from './bedOccupancy/AllAdmittedPatientsTable';
import {
  ComplianceBar,
  KpiCard,
  PageHeader,
  SectionCard,
} from '../ui/CommonUI';

export function ExecutiveDashboard() {
  const {
    state,
    dataSourceMode,
    trackingScope,
    uploadedSummary,
    uploadedBedOverview,
    allBedSnapshots,
    activeBedSnapshot,
    previousBedSnapshot,
    selectedReportingDate,
    selectedDates,
    availableReportingDates,
    allDailySummaries,
    dayToDayDiff,
    multiDayTrend,
    diffCompareMode,
    setDiffCompareMode,
    selectSingleDate,
    applyDatePreset,
    vteStartRule,
    lang,
    t,
    setActiveNav,
    openAuditPaperTab,
  } = useApp();
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');

  const bedOverview = dataSourceMode === 'uploaded' ? uploadedBedOverview : null;

  const safePeriodFilter =
    periodFilter === 'all' || state.auditPeriods.some((p) => p.code === periodFilter)
      ? periodFilter
      : 'all';
  const safeDeptFilter =
    deptFilter === 'all' || state.departments.some((d) => d.id === deptFilter)
      ? deptFilter
      : 'all';

  const filteredEpisodes = useMemo(
    () =>
      filterEpisodes(state.episodes, {
        period: safePeriodFilter,
        departmentId: safeDeptFilter,
      }),
    [state.episodes, safePeriodFilter, safeDeptFilter]
  );

  const filteredActions = useMemo(
    () =>
      safeDeptFilter === 'all'
        ? state.correctiveActions
        : state.correctiveActions.filter((a) => a.departmentId === safeDeptFilter),
    [state.correctiveActions, safeDeptFilter]
  );

  const filteredFindings = useMemo(
    () =>
      safeDeptFilter === 'all'
        ? state.findings
        : state.findings.filter((f) => f.departmentId === safeDeptFilter),
    [state.findings, safeDeptFilter]
  );

  const execMetrics = useMemo(
    () =>
      calculateExecutiveMetrics(
        filteredEpisodes,
        state.requirements,
        filteredActions,
        filteredFindings
      ),
    [filteredEpisodes, state.requirements, filteredActions, filteredFindings]
  );

  const deptMetrics = useMemo(
    () =>
      calculateDepartmentMetricsList(
        state.departments,
        filteredEpisodes,
        state.requirements,
        state.correctiveActions,
        state.findings
      ),
    [state.departments, filteredEpisodes, state.requirements, state.correctiveActions, state.findings]
  );

  const physicianMetrics = useMemo(
    () =>
      calculatePhysicianMetricsList(
        state.physicians,
        state.departments,
        filteredEpisodes,
        state.requirements,
        state.correctiveActions,
        state.findings,
        state.targets.compositeWeights,
        state.targets.minimumSampleSizeForComparison
      ).filter((p) => safeDeptFilter === 'all' || p.physician.departmentId === safeDeptFilter),
    [
      state.physicians,
      state.departments,
      filteredEpisodes,
      state.requirements,
      state.correctiveActions,
      state.findings,
      state.targets,
      safeDeptFilter,
    ]
  );

  const monthlyTrend = useMemo(
    () =>
      calculateMonthlyTrend(
        safeDeptFilter === 'all'
          ? state.episodes
          : state.episodes.filter((e) => e.departmentId === safeDeptFilter),
        state.requirements,
        state.auditPeriods,
        lang
      ),
    [state.episodes, state.requirements, state.auditPeriods, safeDeptFilter, lang]
  );

  const deptChartData = useMemo(
    () =>
      deptMetrics.map((d) => ({
        name: pickLang(lang, d.department.nameEn, d.department.nameAr),
        compliance: d.compliance.compliancePct ? Number(d.compliance.compliancePct.toFixed(1)) : 0,
        coverage: d.auditCoveragePct ? Number(d.auditCoveragePct.toFixed(1)) : 0,
        audited: d.verifiedAuditedEpisodes,
        total: d.totalEpisodes,
      })),
    [deptMetrics, lang]
  );

  const periodLabel = useMemo(() => {
    if (safePeriodFilter === 'all') return t.common.allPeriods;
    const found = state.auditPeriods.find((p) => p.code === safePeriodFilter);
    return found ? pickLang(lang, found.labelEn, found.labelAr) : safePeriodFilter;
  }, [safePeriodFilter, state.auditPeriods, lang, t]);

  if (!uploadedSummary.hasAnyUploadedData) {
    return (
      <div className="space-y-6">
        <PageHeader title={t.dashboard.title} subtitle={t.dashboard.subtitle} />
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center space-y-4">
          <div className="text-base font-semibold text-[#0B1F3A]">
            {lang === 'ar'
              ? 'ابدأ برفع ملف إشغال الأسرّة اليومي'
              : 'Upload a Daily Bed Occupancy Sheet to Get Started'}
          </div>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            {lang === 'ar'
              ? 'ارفع ملف إكسل لإشغال الأسرّة ليتم عرض نسب الامتثال اليومية، النواقص، مقارنات الأيام، وأداء الأقسام والأخصائيين.'
              : 'Upload your Excel bed occupancy sheet to view daily compliance percentages, missing documents, day-to-day changes, and department and specialist performance.'}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setActiveNav('data_import_validation')}
              className="h-10 px-5 text-xs font-semibold text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md transition-colors"
            >
              {lang === 'ar' ? 'رفع ملف إشغال الأسرّة' : 'Upload Bed Occupancy Sheet'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.dashboard.title}
        subtitle={t.dashboard.subtitle}
        actions={
          <>
            <select
              value={safePeriodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:outline-none focus:border-[#0D7377]"
              aria-label={t.common.period}
            >
              <option value="all">{t.common.allPeriods}</option>
              {state.auditPeriods.map((p) => (
                <option key={p.id} value={p.code}>
                  {pickLang(lang, p.labelEn, p.labelAr)}
                </option>
              ))}
            </select>

            <select
              value={safeDeptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:outline-none focus:border-[#0D7377]"
              aria-label={t.common.department}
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

            {bedOverview && activeBedSnapshot && (
              <button
                type="button"
                onClick={() => {
                  const snapshotsInScope =
                    trackingScope === 'cumulative' && allBedSnapshots.length > 0
                      ? allBedSnapshots
                      : [activeBedSnapshot];
                  exportAllAuditSheetsExcel({
                    overview: bedOverview,
                    snapshotsInScope,
                    allDailySummaries,
                    selectedDates,
                    vteStartRule,
                    lang,
                  });
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#0D7377]" />
                <span>{lang === 'ar' ? 'تصدير جميع الشيتات (Excel)' : 'Export All Sheets (.xlsx)'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveNav('clinical_audit')}
              className="h-9 px-3.5 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
            >
              {lang === 'ar' ? 'فتح التدقيق اليومي' : 'Open Daily Audit'}
            </button>
          </>
        }
      />

      {/* Day-to-Day Diff Stat Cards & Multi-Day Trend Workspace (Powered by Header Calendar) */}
      {dataSourceMode === 'uploaded' && dayToDayDiff && (
        <div className="space-y-6">
          <DayToDayDiffCards
            diff={dayToDayDiff}
            lang={lang}
            vteStartRule={vteStartRule}
            selectedDaysCount={selectedDates.length}
            compareMode={diffCompareMode}
            onChangeCompareMode={setDiffCompareMode}
            onJumpToPaper={(tabId) => openAuditPaperTab(tabId)}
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

      {/* Prominent Daily Missing Documentation Alerts (HO · PN · VTE) */}
      {bedOverview && (
        <DailyMissingAlertsPanel
          overview={bedOverview}
          lang={lang}
          compact
          onJumpToField={(tabId) => openAuditPaperTab(tabId)}
        />
      )}

      {/* Row 1: Primary Governance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={t.dashboard.overallCompliance}
          value={formatPct(execMetrics.verifiedCompliance.compliancePct)}
          subtext={`${t.common.numeratorDenominator}: ${formatRatio(
            execMetrics.verifiedCompliance.completed,
            execMetrics.verifiedCompliance.applicable
          )} · ${t.common.target}: ${state.targets.overallComplianceTarget}%`}
          tone={
            (execMetrics.verifiedCompliance.compliancePct ?? 0) >=
            state.targets.overallComplianceTarget
              ? 'positive'
              : 'teal'
          }
        />
        <KpiCard
          label={t.dashboard.auditCoverage}
          value={formatPct(execMetrics.auditCoveragePct)}
          subtext={`${execMetrics.verifiedAuditedEpisodes} ${t.common.audited} / ${execMetrics.totalEpisodes} ${t.common.episodes} · ${t.common.target}: ${state.targets.auditCoverageTarget}%`}
          tone="teal"
        />
        <KpiCard
          label={t.dashboard.totalEpisodes}
          value={execMetrics.totalEpisodes}
          subtext={`${t.common.verifiedAudit}: ${execMetrics.verifiedAuditedEpisodes} · ${t.common.importedRecord}: ${execMetrics.importedUnverifiedEpisodes}`}
        />
        <KpiCard
          label={t.dashboard.openActions}
          value={execMetrics.openActionsCount}
          subtext={`${t.dashboard.overdueActions}: ${execMetrics.overdueActionsCount} · ${t.common.repeat}: ${execMetrics.repeatFindingsCount}`}
          tone={execMetrics.overdueActionsCount > 0 ? 'danger' : 'neutral'}
        />
      </div>

      {/* Collective & Individual Sheet Compliance Breakdown */}
      {bedOverview && (
        <CollectiveAndPerSheetCompliancePanel
          bedOverview={bedOverview}
          allDailySummaries={allDailySummaries}
          selectedDates={selectedDates}
          selectedReportingDate={selectedReportingDate}
          trackingScope={trackingScope}
          vteStartRule={vteStartRule}
          targetPct={state.targets.overallComplianceTarget}
          filteredEpisodes={filteredEpisodes}
          requirements={state.requirements}
          lang={lang}
          onOpenPaperTab={(tabId) => openAuditPaperTab(tabId)}
          onSelectSheetDate={(date) => selectSingleDate(date)}
          onExportAllSheets={
            activeBedSnapshot
              ? () => {
                  const snapshotsInScope =
                    trackingScope === 'cumulative' && allBedSnapshots.length > 0
                      ? allBedSnapshots
                      : [activeBedSnapshot];
                  exportAllAuditSheetsExcel({
                    overview: bedOverview,
                    snapshotsInScope,
                    allDailySummaries,
                    selectedDates,
                    vteStartRule,
                    lang,
                  });
                }
              : undefined
          }
        />
      )}

      {/* Full Admitted Patients Bed Occupancy Table (with Date of Admission, LOS, Specialist & Doc Status) */}
      {dataSourceMode === 'uploaded' && activeBedSnapshot && (
        <AllAdmittedPatientsTable
          snapshot={activeBedSnapshot}
          yesterdaySnapshot={previousBedSnapshot}
          vteStartRule={vteStartRule}
          targetPct={state.targets.overallComplianceTarget}
          lang={lang}
          onJumpToPaper={(tabId) => openAuditPaperTab(tabId)}
        />
      )}

      {/* Row 2: Documentation Deficit & Verification Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={t.dashboard.missingDocs}
          value={execMetrics.verifiedCompliance.missing}
          subtext={`${t.common.verifiedAudit} (${periodLabel})`}
          tone={execMetrics.verifiedCompliance.missing > 0 ? 'danger' : 'positive'}
        />
        <KpiCard
          label={t.dashboard.overdueDocs}
          value={execMetrics.verifiedCompliance.overdue}
          subtext={`${t.common.verifiedAudit} (${periodLabel})`}
          tone={execMetrics.verifiedCompliance.overdue > 0 ? 'danger' : 'positive'}
        />
        <KpiCard
          label={t.dashboard.pendingVerification}
          value={execMetrics.verifiedCompliance.pendingVerification}
          subtext={t.dashboard.verifiedNote.slice(0, 72)}
          tone={execMetrics.verifiedCompliance.pendingVerification > 0 ? 'warning' : 'neutral'}
        />
        <KpiCard
          label={t.dashboard.importedUnverified}
          value={execMetrics.importedUnverifiedEpisodes}
          subtext={
            execMetrics.importedUnverifiedEpisodes > 0
              ? `${t.common.importedRecord} — ${t.nav.clinical_audit}`
              : t.common.verifiedAudit
          }
          tone={execMetrics.importedUnverifiedEpisodes > 0 ? 'warning' : 'positive'}
        />
      </div>

      {/* Interactive Bed Occupancy Documentation Graphs */}
      {bedOverview && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0B1F3A]">
                {lang === 'ar'
                  ? 'الرسوم البيانية للتوثيق السريري اليومي'
                  : 'Daily Documentation Compliance Charts'}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === 'ar'
                  ? `${bedOverview.todayDate} · ${bedOverview.coreInpatientsCount} مريض منوّم`
                  : `${bedOverview.todayDate} · ${bedOverview.coreInpatientsCount} admitted inpatients`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('clinical_audit')}
              className="h-8 px-3.5 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
            >
              {lang === 'ar'
                ? 'فتح لوحة التدقيق اليومية الكاملة ←'
                : 'Open Full Clinical Audit Workspace →'}
            </button>
          </div>
          <DocumentationGraphsPanel
            overview={bedOverview}
            lang={lang}
            onSelectDocTab={(tabId) => openAuditPaperTab(tabId)}
            onUploadSecondDay={() => setActiveNav('data_import_validation')}
          />
        </div>
      )}

      {/* Charts Row: Monthly Improvement Trend & Department Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SectionCard
          title={t.dashboard.monthlyTrend}
          subtitle={`${t.common.verifiedAudit} · ${t.common.numeratorDenominator}`}
        >
          <div className="h-[290px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyTrend} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)}%`, '']}
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '6px',
                    borderColor: '#E2E8F0',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="compliancePct"
                  name={t.dashboard.overallCompliance}
                  stroke="#0D7377"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#0D7377' }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="auditCoveragePct"
                  name={t.dashboard.auditCoverage}
                  stroke="#0B1F3A"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={{ r: 3, fill: '#0B1F3A' }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title={t.dashboard.deptComparison}
          subtitle={periodLabel}
          rightSlot={
            <button
              type="button"
              onClick={() => setActiveNav('department_intelligence')}
              className="text-xs font-medium text-[#0D7377] hover:underline whitespace-nowrap"
            >
              {t.nav.department_intelligence}
            </button>
          }
        >
          <div className="h-[290px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptChartData} margin={{ top: 10, right: 16, left: 0, bottom: 24 }}>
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
                <Tooltip
                  formatter={(value: unknown) => [`${Number(value ?? 0).toFixed(1)}%`, '']}
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '6px',
                    borderColor: '#E2E8F0',
                  }}
                />
                <Bar
                  dataKey="compliance"
                  name={t.common.compliance}
                  fill="#0B1F3A"
                  radius={[4, 4, 0, 0]}
                  barSize={26}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Department Performance Summary Table */}
      <SectionCard
        title={t.departmentIntel.allDeptsRanking}
        subtitle={`${periodLabel} · ${t.common.verifiedAudit}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium">
                <th className="py-2.5 pe-4 text-start">{t.common.department}</th>
                <th className="py-2.5 px-3 text-end">{t.common.episodes}</th>
                <th className="py-2.5 px-3 text-end">{t.common.verifiedAudit}</th>
                <th className="py-2.5 px-3 text-end">{t.common.importedRecord}</th>
                <th className="py-2.5 px-3 text-end">{t.common.numeratorDenominator}</th>
                <th className="py-2.5 px-3 text-start">{t.common.compliance}</th>
                <th className="py-2.5 ps-3 text-end">{t.dashboard.openActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deptMetrics.map((dm) => (
                <tr key={dm.department.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pe-4">
                    <div className="font-medium text-[#0B1F3A]">
                      {pickLang(lang, dm.department.nameEn, dm.department.nameAr)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {pickLang(lang, dm.department.specialtyEn, dm.department.specialtyAr)}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono-data">{dm.totalEpisodes}</td>
                  <td className="py-2.5 px-3 text-end font-mono-data text-[#0B1F3A]">
                    {dm.verifiedAuditedEpisodes}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono-data text-amber-700">
                    {dm.importedUnverifiedEpisodes}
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
                  <td className="py-2.5 ps-3 text-end font-mono-data">
                    <span className={dm.overdueActions > 0 ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                      {dm.openActions}
                      {dm.overdueActions > 0 ? ` (${dm.overdueActions} ${t.common.overdue})` : ''}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Responsible Specialist Performance Overview */}
      <SectionCard
        title={
          lang === 'ar'
            ? 'ملخص أداء الأخصائيين المسؤولين'
            : 'Responsible Specialist Overview'
        }
        subtitle={`${t.common.auditPeriod}: ${periodLabel}`}
        rightSlot={
          <button
            type="button"
            onClick={() => setActiveNav('physician_intelligence')}
            className="text-xs font-medium text-[#0D7377] hover:underline whitespace-nowrap"
          >
            {t.nav.physician_intelligence}
          </button>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 font-medium">
                <th className="py-2.5 pe-4 text-start">
                  {lang === 'ar' ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                </th>
                <th className="py-2.5 px-3 text-start">{t.common.department}</th>
                <th className="py-2.5 px-3 text-end">{t.common.sampleSize}</th>
                <th className="py-2.5 px-3 text-end">{t.common.numeratorDenominator}</th>
                <th className="py-2.5 px-3 text-start">{t.common.compliance}</th>
                <th className="py-2.5 ps-3 text-end">{t.dashboard.openActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {physicianMetrics.slice(0, 8).map((pm) => (
                <tr key={pm.physician.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 pe-4">
                    <div className="font-medium text-[#0B1F3A]">
                      {pickLang(lang, pm.physician.nameEn, pm.physician.nameAr)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {pm.physician.employeeCode}
                      {pm.belowMinSample && (
                        <>
                          {' · '}
                          <span className="text-amber-700">{t.common.insufficientSample}</span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 text-xs">
                    {pm.department
                      ? pickLang(lang, pm.department.nameEn, pm.department.nameAr)
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono-data">
                    n={pm.auditedEpisodes}
                  </td>
                  <td className="py-2.5 px-3 text-end font-mono-data text-slate-600">
                    {formatRatio(pm.compliance.completed, pm.compliance.applicable)}
                  </td>
                  <td className="py-2.5 px-3">
                    <ComplianceBar
                      pct={pm.compliance.compliancePct}
                      target={state.targets.overallComplianceTarget}
                    />
                  </td>
                  <td className="py-2.5 ps-3 text-end font-mono-data text-slate-700">
                    {pm.openActionsCount}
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
