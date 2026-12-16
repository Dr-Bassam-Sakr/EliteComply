import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  calculateDepartmentMetricsList,
  calculateEffectivenessSummary,
  calculateEpisodeCompliance,
  calculateExecutiveMetrics,
  calculateMonthlyTrend,
  calculatePhysicianMetricsList,
  filterEpisodes,
  formatPct,
  formatRatio,
  isActionOverdue,
  REFERENCE_TODAY,
} from '../../utils/analytics';
import { exportRowsToCsv, exportRowsToExcel } from '../../utils/excelUtils';
import {
  ActionStatusText,
  ComplianceBar,
  FindingCategoryText,
  PageHeader,
  SectionCard,
} from '../ui/CommonUI';

type ReportType =
  | 'executive_summary'
  | 'department_performance'
  | 'physician_performance'
  | 'documentation_audit'
  | 'benefits_deficiencies'
  | 'corrective_actions'
  | 'monthly_improvement';

const REPORT_TYPES: ReportType[] = [
  'executive_summary',
  'department_performance',
  'physician_performance',
  'documentation_audit',
  'benefits_deficiencies',
  'corrective_actions',
  'monthly_improvement',
];

export function ReportsCenter() {
  const { state, lang, t } = useApp();
  const [reportType, setReportType] = useState<ReportType>('executive_summary');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('2026-07-01');
  const [endDate, setEndDate] = useState<string>('2026-12-31');

  const deptMap = useMemo(() => new Map(state.departments.map((d) => [d.id, d])), [state.departments]);
  const phyMap = useMemo(() => new Map(state.physicians.map((p) => [p.id, p])), [state.physicians]);

  const scopedEpisodes = useMemo(
    () => filterEpisodes(state.episodes, { departmentId: deptFilter, startDate, endDate }),
    [state.episodes, deptFilter, startDate, endDate]
  );

  const scopedActions = useMemo(
    () =>
      state.correctiveActions.filter(
        (a) =>
          (deptFilter === 'all' || a.departmentId === deptFilter) &&
          a.createdDate >= startDate &&
          a.createdDate <= endDate
      ),
    [state.correctiveActions, deptFilter, startDate, endDate]
  );

  const scopedFindings = useMemo(
    () =>
      state.findings.filter(
        (f) =>
          (deptFilter === 'all' || f.departmentId === deptFilter) &&
          f.date >= startDate &&
          f.date <= endDate
      ),
    [state.findings, deptFilter, startDate, endDate]
  );

  const execMetrics = useMemo(
    () =>
      calculateExecutiveMetrics(
        scopedEpisodes,
        state.requirements,
        scopedActions,
        scopedFindings
      ),
    [scopedEpisodes, state.requirements, scopedActions, scopedFindings]
  );

  const deptMetrics = useMemo(
    () =>
      calculateDepartmentMetricsList(
        state.departments,
        scopedEpisodes,
        state.requirements,
        state.correctiveActions,
        state.findings
      ).filter((d) => deptFilter === 'all' || d.department.id === deptFilter),
    [state.departments, scopedEpisodes, state.requirements, state.correctiveActions, state.findings, deptFilter]
  );

  const phyMetrics = useMemo(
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
    [state.physicians, state.departments, scopedEpisodes, state.requirements, state.correctiveActions, state.findings, state.targets, deptFilter]
  );

  const monthlyTrend = useMemo(
    () => calculateMonthlyTrend(scopedEpisodes, state.requirements, state.auditPeriods, lang),
    [scopedEpisodes, state.requirements, state.auditPeriods, lang]
  );

  const effectiveness = useMemo(
    () => calculateEffectivenessSummary(scopedActions, scopedFindings),
    [scopedActions, scopedFindings]
  );

  const buildReportExportRows = (): Record<string, string | number | null>[] => {
    switch (reportType) {
      case 'executive_summary':
        return [
          { Metric: t.dashboard.totalEpisodes, Value: execMetrics.totalEpisodes },
          { Metric: t.dashboard.auditedEpisodes, Value: execMetrics.verifiedAuditedEpisodes },
          { Metric: t.dashboard.importedUnverified, Value: execMetrics.importedUnverifiedEpisodes },
          { Metric: t.dashboard.auditCoverage, Value: formatPct(execMetrics.auditCoveragePct) },
          {
            Metric: t.dashboard.overallCompliance,
            Value: `${formatPct(execMetrics.verifiedCompliance.compliancePct)} (${formatRatio(
              execMetrics.verifiedCompliance.completed,
              execMetrics.verifiedCompliance.applicable
            )})`,
          },
          { Metric: t.dashboard.missingDocs, Value: execMetrics.verifiedCompliance.missing },
          { Metric: t.dashboard.overdueDocs, Value: execMetrics.verifiedCompliance.overdue },
          {
            Metric: t.dashboard.pendingVerification,
            Value: execMetrics.verifiedCompliance.pendingVerification,
          },
          { Metric: t.dashboard.openActions, Value: execMetrics.openActionsCount },
          { Metric: t.dashboard.overdueActions, Value: execMetrics.overdueActionsCount },
          {
            Metric: t.performance.verifiedEffectivenessRate,
            Value: formatPct(effectiveness.effectivenessRatePct),
          },
        ];
      case 'department_performance':
        return deptMetrics.map((d) => ({
          Department: pickLang(lang, d.department.nameEn, d.department.nameAr),
          Total_Episodes: d.totalEpisodes,
          Verified_Audited: d.verifiedAuditedEpisodes,
          Imported_Unverified: d.importedUnverifiedEpisodes,
          Completed: d.compliance.completed,
          Applicable: d.compliance.applicable,
          Compliance_Pct: formatPct(d.compliance.compliancePct),
          Open_Actions: d.openActions,
          Overdue_Actions: d.overdueActions,
        }));
      case 'physician_performance':
        return phyMetrics.map((p) => ({
          Physician: pickLang(lang, p.physician.nameEn, p.physician.nameAr),
          Department: p.department ? pickLang(lang, p.department.nameEn, p.department.nameAr) : '',
          Report_Period: `${startDate} to ${endDate}`,
          Audited_Sample_Size: p.auditedEpisodes,
          Completed: p.compliance.completed,
          Applicable: p.compliance.applicable,
          Compliance_Pct: formatPct(p.compliance.compliancePct),
          Composite_Index_Pct: formatPct(p.compositeScore),
          Below_Min_Sample: p.belowMinSample ? 'Yes' : 'No',
        }));
      case 'documentation_audit':
        return scopedEpisodes.map((ep) => {
          const c = calculateEpisodeCompliance(ep, state.requirements);
          const dept = deptMap.get(ep.departmentId);
          const phy = phyMap.get(ep.physicianId);
          return {
            Episode_ID: ep.episodeId,
            Patient_ID: ep.patientId,
            Department: dept ? pickLang(lang, dept.nameEn, dept.nameAr) : '',
            Physician: phy ? pickLang(lang, phy.nameEn, phy.nameAr) : '',
            Source: ep.isVerifiedAudit ? t.common.verifiedAudit : t.common.importedRecord,
            Last_Audited: ep.lastAuditedDate || '',
            Auditor: ep.lastAuditor || '',
            Completed: c.completed,
            Applicable: c.applicable,
            Missing: c.missing,
            Overdue: c.overdue,
            Pending_Verification: c.pendingVerification,
            Compliance_Pct: formatPct(c.compliancePct),
          };
        });
      case 'benefits_deficiencies':
        return scopedFindings.map((f) => ({
          Code: f.code,
          Classification: t.findingCategories[f.category],
          Title: pickLang(lang, f.titleEn, f.titleAr),
          Department: deptMap.get(f.departmentId)
            ? pickLang(lang, deptMap.get(f.departmentId)!.nameEn, deptMap.get(f.departmentId)!.nameAr)
            : '',
          Evidence: f.evidence,
          Root_Cause: f.rootCause,
          Evidence_Backed_Root_Cause: f.rootCauseEvidenceSupported ? 'Yes' : 'No',
          Follow_Up: t.followUpStatuses[f.followUpStatus],
        }));
      case 'corrective_actions':
        return scopedActions.map((a) => ({
          Code: a.code,
          Department: deptMap.get(a.departmentId)
            ? pickLang(lang, deptMap.get(a.departmentId)!.nameEn, deptMap.get(a.departmentId)!.nameAr)
            : '',
          Original_Finding: a.originalFinding,
          Corrective_Action: a.correctiveAction,
          Responsible: a.responsiblePerson,
          Target_Date: a.targetDate,
          Overdue: isActionOverdue(a) ? 'Yes' : 'No',
          Status: t.actionStatuses[a.status],
          Effectiveness: t.effectivenessOutcomes[a.effectivenessOutcome],
        }));
      case 'monthly_improvement':
        return monthlyTrend.map((m) => ({
          Period: m.label,
          Total_Episodes: m.totalEpisodes,
          Verified_Audited: m.auditedEpisodes,
          Audit_Coverage_Pct: formatPct(m.auditCoveragePct),
          Completed: m.completed,
          Applicable: m.applicable,
          Compliance_Pct: formatPct(m.compliancePct),
        }));
    }
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    const rows = buildReportExportRows();
    const baseName = `ELITEComply_${reportType}_${REFERENCE_TODAY}`;
    if (format === 'xlsx') {
      exportRowsToExcel(rows, reportType, `${baseName}.xlsx`);
    } else {
      exportRowsToCsv(rows, `${baseName}.csv`);
    }
  };

  const hospitalName = pickLang(lang, state.hospital.nameEn, state.hospital.nameAr);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.reports.title}
        subtitle={t.reports.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportExcel}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportCsv}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.common.printReport}</span>
            </button>
          </div>
        }
      />

      {/* Report Selector & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 no-print">
        <div className="flex flex-wrap gap-1.5">
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt}
              type="button"
              onClick={() => setReportType(rt)}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors whitespace-nowrap ${
                reportType === rt
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] font-medium'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.reports[rt]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-8 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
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
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-8 px-2.5 text-xs font-mono-data border border-slate-200 rounded-md"
          />
          <span className="text-xs text-slate-400">–</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-8 px-2.5 text-xs font-mono-data border border-slate-200 rounded-md"
          />
        </div>
      </div>

      {/* Print / PDF-Ready Management Review Document */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        {/* Report Document Header */}
        <div className="pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-[#0D7377]">{hospitalName}</div>
            <h2 className="text-xl font-semibold text-[#0B1F3A] mt-0.5">
              {t.reports[reportType]}
            </h2>
          </div>
          <div className="text-xs text-slate-500 font-mono-data text-start sm:text-end">
            <div>
              {t.reports.scope}: {startDate} — {endDate}
            </div>
            <div>
              {t.reports.generatedAt}: {REFERENCE_TODAY}
            </div>
          </div>
        </div>

        {/* Report Body by Type */}
        {reportType === 'executive_summary' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">{t.dashboard.overallCompliance}</div>
                <div className="text-2xl font-semibold text-[#0D7377] font-mono-data mt-1">
                  {formatPct(execMetrics.verifiedCompliance.compliancePct)}
                </div>
                <div className="text-[11px] text-slate-500 font-mono-data mt-1">
                  {formatRatio(
                    execMetrics.verifiedCompliance.completed,
                    execMetrics.verifiedCompliance.applicable
                  )}
                </div>
              </div>
              <div className="border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">{t.dashboard.auditCoverage}</div>
                <div className="text-2xl font-semibold text-[#0B1F3A] font-mono-data mt-1">
                  {formatPct(execMetrics.auditCoveragePct)}
                </div>
                <div className="text-[11px] text-slate-500 font-mono-data mt-1">
                  {execMetrics.verifiedAuditedEpisodes} / {execMetrics.totalEpisodes}
                </div>
              </div>
              <div className="border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">{t.dashboard.openActions}</div>
                <div className="text-2xl font-semibold text-[#0B1F3A] font-mono-data mt-1">
                  {execMetrics.openActionsCount}
                </div>
                <div className="text-[11px] text-red-700 font-mono-data mt-1">
                  {t.dashboard.overdueActions}: {execMetrics.overdueActionsCount}
                </div>
              </div>
              <div className="border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">{t.performance.verifiedEffectivenessRate}</div>
                <div className="text-2xl font-semibold text-emerald-700 font-mono-data mt-1">
                  {formatPct(effectiveness.effectivenessRatePct)}
                </div>
                <div className="text-[11px] text-slate-500 font-mono-data mt-1">
                  {effectiveness.verifiedEffectiveCount} / {effectiveness.totalActions}
                </div>
              </div>
            </div>

            <div className="h-[240px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={deptMetrics.map((d) => ({
                    name: pickLang(lang, d.department.nameEn, d.department.nameAr),
                    compliance: d.compliance.compliancePct
                      ? Number(d.compliance.compliancePct.toFixed(1))
                      : 0,
                  }))}
                  margin={{ top: 10, right: 16, left: 0, bottom: 24 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={45} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="compliance" fill="#0B1F3A" barSize={26} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {reportType === 'department_performance' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">{t.common.department}</th>
                  <th className="py-2 px-2 text-end">{t.common.episodes}</th>
                  <th className="py-2 px-2 text-end">{t.common.verifiedAudit}</th>
                  <th className="py-2 px-2 text-end">{t.common.numeratorDenominator}</th>
                  <th className="py-2 px-2 text-start">{t.common.compliance}</th>
                  <th className="py-2 ps-2 text-end">{t.dashboard.openActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deptMetrics.map((d) => (
                  <tr key={d.department.id}>
                    <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">
                      {pickLang(lang, d.department.nameEn, d.department.nameAr)}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data">{d.totalEpisodes}</td>
                    <td className="py-2.5 px-2 text-end font-mono-data">{d.verifiedAuditedEpisodes}</td>
                    <td className="py-2.5 px-2 text-end font-mono-data">
                      {formatRatio(d.compliance.completed, d.compliance.applicable)}
                    </td>
                    <td className="py-2.5 px-2">
                      <ComplianceBar pct={d.compliance.compliancePct} />
                    </td>
                    <td className="py-2.5 ps-2 text-end font-mono-data">{d.openActions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'physician_performance' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">{t.physicianIntel.comparisonNotice}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pe-3 text-start">{t.common.physician}</th>
                    <th className="py-2 px-2 text-start">{t.common.department}</th>
                    <th className="py-2 px-2 text-end">{t.common.sampleSize}</th>
                    <th className="py-2 px-2 text-end">{t.common.numeratorDenominator}</th>
                    <th className="py-2 px-2 text-start">{t.common.compliance}</th>
                    <th className="py-2 ps-2 text-end">{t.physicianIntel.compositeTitle}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {phyMetrics.map((p) => (
                    <tr key={p.physician.id}>
                      <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">
                        {pickLang(lang, p.physician.nameEn, p.physician.nameAr)}
                      </td>
                      <td className="py-2.5 px-2 text-slate-600">
                        {p.department ? pickLang(lang, p.department.nameEn, p.department.nameAr) : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data">
                        n={p.auditedEpisodes}
                        {p.belowMinSample ? ' *' : ''}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data">
                        {formatRatio(p.compliance.completed, p.compliance.applicable)}
                      </td>
                      <td className="py-2.5 px-2">
                        <ComplianceBar pct={p.compliance.compliancePct} />
                      </td>
                      <td className="py-2.5 ps-2 text-end font-mono-data">
                        {formatPct(p.compositeScore)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {reportType === 'documentation_audit' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">{t.common.episodeId}</th>
                  <th className="py-2 px-2 text-start">{t.common.department}</th>
                  <th className="py-2 px-2 text-start">{t.common.source}</th>
                  <th className="py-2 px-2 text-end">{t.common.numeratorDenominator}</th>
                  <th className="py-2 px-2 text-end">{t.statuses.missing}</th>
                  <th className="py-2 px-2 text-end">{t.statuses.overdue}</th>
                  <th className="py-2 ps-2 text-end">{t.common.compliance}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedEpisodes.map((ep) => {
                  const c = calculateEpisodeCompliance(ep, state.requirements);
                  const d = deptMap.get(ep.departmentId);
                  return (
                    <tr key={ep.id}>
                      <td className="py-2 pe-3 font-mono-data text-[#0B1F3A]">{ep.episodeId}</td>
                      <td className="py-2 px-2 text-slate-600">
                        {d ? pickLang(lang, d.nameEn, d.nameAr) : '—'}
                      </td>
                      <td className="py-2 px-2">
                        <span className={ep.isVerifiedAudit ? 'text-emerald-700' : 'text-amber-700'}>
                          {ep.isVerifiedAudit ? t.common.verifiedAudit : t.common.importedRecord}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-end font-mono-data">
                        {formatRatio(c.completed, c.applicable)}
                      </td>
                      <td className="py-2 px-2 text-end font-mono-data text-red-700">{c.missing}</td>
                      <td className="py-2 px-2 text-end font-mono-data text-red-800">{c.overdue}</td>
                      <td className="py-2 ps-2 text-end font-mono-data font-medium">
                        {formatPct(c.compliancePct)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'benefits_deficiencies' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">ID</th>
                  <th className="py-2 px-2 text-start">{t.findings.category}</th>
                  <th className="py-2 px-2 text-start">{t.findings.findingTitle}</th>
                  <th className="py-2 px-2 text-start">{t.common.evidence}</th>
                  <th className="py-2 ps-2 text-start">{t.findings.followUpStatus}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedFindings.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2 pe-3 font-mono-data text-slate-500">{f.code}</td>
                    <td className="py-2 px-2">
                      <FindingCategoryText
                        category={f.category}
                        label={t.findingCategories[f.category]}
                      />
                    </td>
                    <td className="py-2 px-2 text-[#0B1F3A] font-medium">
                      {pickLang(lang, f.titleEn, f.titleAr)}
                    </td>
                    <td className="py-2 px-2 text-slate-600">{f.evidence}</td>
                    <td className="py-2 ps-2 text-slate-700">
                      {t.followUpStatuses[f.followUpStatus]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'corrective_actions' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">ID</th>
                  <th className="py-2 px-2 text-start">{t.capa.correctiveAction}</th>
                  <th className="py-2 px-2 text-start">{t.common.responsible}</th>
                  <th className="py-2 px-2 text-start">{t.common.targetDate}</th>
                  <th className="py-2 px-2 text-start">{t.common.status}</th>
                  <th className="py-2 ps-2 text-start">{t.capa.effectivenessOutcome}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedActions.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2 pe-3 font-mono-data text-slate-500">{a.code}</td>
                    <td className="py-2 px-2 text-slate-800">{a.correctiveAction}</td>
                    <td className="py-2 px-2 text-slate-600">{a.responsiblePerson}</td>
                    <td className="py-2 px-2 font-mono-data">{a.targetDate}</td>
                    <td className="py-2 px-2">
                      <ActionStatusText status={a.status} label={t.actionStatuses[a.status]} />
                    </td>
                    <td className="py-2 ps-2 text-slate-700">
                      {t.effectivenessOutcomes[a.effectivenessOutcome]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'monthly_improvement' && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">{t.common.period}</th>
                  <th className="py-2 px-2 text-end">{t.common.episodes}</th>
                  <th className="py-2 px-2 text-end">{t.common.verifiedAudit}</th>
                  <th className="py-2 px-2 text-end">{t.dashboard.auditCoverage}</th>
                  <th className="py-2 px-2 text-end">{t.common.numeratorDenominator}</th>
                  <th className="py-2 ps-2 text-start">{t.common.compliance}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyTrend.map((m) => (
                  <tr key={m.period}>
                    <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">{m.label}</td>
                    <td className="py-2.5 px-2 text-end font-mono-data">{m.totalEpisodes}</td>
                    <td className="py-2.5 px-2 text-end font-mono-data">{m.auditedEpisodes}</td>
                    <td className="py-2.5 px-2 text-end font-mono-data">
                      {formatPct(m.auditCoveragePct)}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data">
                      {formatRatio(m.completed, m.applicable)}
                    </td>
                    <td className="py-2.5 ps-2">
                      <ComplianceBar pct={m.compliancePct} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
