import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  Download,
  FileSpreadsheet,
  Layers,
  Sigma,
} from 'lucide-react';
import {
  AuditRequirement,
  Language,
  PatientEpisode,
  VteStartRule,
} from '../../../types/models';
import { pickLang } from '../../../i18n/translations';
import {
  BED_FIELD_TABS,
  BedFieldTabId,
  OverviewAuditSummary,
  SCORED_DOC_PAPER_IDS,
  TrackingScope,
} from '../../../utils/bedFieldReviewEngine';
import { DailyCloudSnapshotSummary } from '../../../utils/multiDayTrendEngine';
import { formatPct, formatRatio, isRequirementApplicableByRule } from '../../../utils/analytics';

interface CollectiveAndPerSheetCompliancePanelProps {
  /** Active uploaded Bed Occupancy overview (null in Demo mode) */
  bedOverview: OverviewAuditSummary | null;
  /** All uploaded daily sheets (45-day rolling archive) for per-uploaded-sheet calculation */
  allDailySummaries: DailyCloudSnapshotSummary[];
  /** Currently selected reporting dates from header calendar */
  selectedDates: string[];
  /** Active single reporting date */
  selectedReportingDate: string | null;
  trackingScope: TrackingScope;
  vteStartRule: VteStartRule;
  targetPct: number;
  /** Demo / fallback episode-level compliance inputs */
  filteredEpisodes: PatientEpisode[];
  requirements: AuditRequirement[];
  lang: Language;
  onOpenPaperTab: (tabId: BedFieldTabId) => void;
  onSelectSheetDate: (date: string) => void;
  onExportAllSheets?: () => void;
}

function pctToneClass(pct: number | null, target: number): string {
  if (pct === null) return 'text-slate-400';
  if (pct >= target) return 'text-emerald-700';
  if (pct >= target - 15) return 'text-amber-700';
  return 'text-rose-700';
}

function barFillClass(pct: number | null, target: number): string {
  if (pct === null) return 'bg-slate-300';
  if (pct >= target) return 'bg-emerald-600';
  if (pct >= target - 15) return 'bg-amber-500';
  return 'bg-rose-600';
}

function calcPct(complete: number, eligible: number): number | null {
  if (eligible <= 0) return null;
  return (complete / eligible) * 100;
}

export function CollectiveAndPerSheetCompliancePanel({
  bedOverview,
  allDailySummaries,
  selectedDates,
  selectedReportingDate,
  trackingScope,
  vteStartRule,
  targetPct,
  filteredEpisodes,
  requirements,
  lang,
  onOpenPaperTab,
  onSelectSheetDate,
  onExportAllSheets,
}: CollectiveAndPerSheetCompliancePanelProps) {
  const isAr = lang === 'ar';
  const [sheetViewMode, setSheetViewMode] = useState<'both' | 'papers' | 'daily_sheets'>('both');

  // Per-uploaded daily sheet calculations (each uploaded Excel sheet calculated independently + collective sum)
  const uploadedSheetsBreakdown = useMemo(() => {
    if (!allDailySummaries.length) return null;

    const selectedSet = new Set(selectedDates);
    const ordered = [...allDailySummaries].sort((a, b) =>
      b.snapshotDate.localeCompare(a.snapshotDate)
    );

    const rows = ordered.map((s) => {
      const m = vteStartRule === 'admission_day' ? s.metricsAdmissionDay : s.metricsNextDay;
      const pct = calcPct(m.completedDocs, m.eligibleDocs);
      const completedExclNew = m.completedDocsExclNew ?? null;
      const eligibleExclNew = m.eligibleDocsExclNew ?? null;
      const pctExclNew =
        m.compliancePctExclNew !== undefined
          ? m.compliancePctExclNew
          : completedExclNew !== null && eligibleExclNew !== null
          ? calcPct(completedExclNew, eligibleExclNew)
          : null;
      const isSelected = selectedSet.size === 0 || selectedSet.has(s.snapshotDate);
      const isActiveDay = s.snapshotDate === selectedReportingDate;
      return {
        date: s.snapshotDate,
        fileName: s.fileName,
        source: s.source,
        coreInpatientCount: s.coreInpatientCount,
        completedDocs: m.completedDocs,
        eligibleDocs: m.eligibleDocs,
        missingDocs: m.missingDocs,
        compliancePct: pct,
        completedDocsExclNew: completedExclNew,
        eligibleDocsExclNew: eligibleExclNew,
        compliancePctExclNew: pctExclNew,
        initialPct: calcPct(m.initialAssessmentComplete, m.initialAssessmentEligible),
        initialRatio: `${m.initialAssessmentComplete}/${m.initialAssessmentEligible}`,
        vtePct: calcPct(m.vteComplete, m.vteEligible),
        vteRatio: `${m.vteComplete}/${m.vteEligible}`,
        hoPct: calcPct(m.handOverComplete, m.handOverEligible),
        hoRatio: `${m.handOverComplete}/${m.handOverEligible}`,
        pnPct: calcPct(m.progressNotesComplete, m.progressNotesEligible),
        pnRatio: `${m.progressNotesComplete}/${m.progressNotesEligible}`,
        isSelected,
        isActiveDay,
      };
    });

    const inScopeRows = rows.filter((r) => r.isSelected);
    const scopeTarget = inScopeRows.length > 0 ? inScopeRows : rows;

    const collectiveCompleted = scopeTarget.reduce((acc, r) => acc + r.completedDocs, 0);
    const collectiveEligible = scopeTarget.reduce((acc, r) => acc + r.eligibleDocs, 0);
    const collectiveMissing = scopeTarget.reduce((acc, r) => acc + r.missingDocs, 0);
    const collectiveInpatients = scopeTarget.reduce((acc, r) => acc + r.coreInpatientCount, 0);
    const hasExclNewData = scopeTarget.every(
      (r) => r.completedDocsExclNew !== null && r.eligibleDocsExclNew !== null
    );
    const collectiveCompletedExclNew = hasExclNewData
      ? scopeTarget.reduce((acc, r) => acc + (r.completedDocsExclNew ?? 0), 0)
      : null;
    const collectiveEligibleExclNew = hasExclNewData
      ? scopeTarget.reduce((acc, r) => acc + (r.eligibleDocsExclNew ?? 0), 0)
      : null;

    return {
      rows,
      selectedSheetCount: scopeTarget.length,
      totalSheetCount: rows.length,
      collectiveCompleted,
      collectiveEligible,
      collectiveMissing,
      collectiveInpatients,
      collectivePct: calcPct(collectiveCompleted, collectiveEligible),
      collectiveCompletedExclNew,
      collectiveEligibleExclNew,
      collectivePctExclNew:
        collectiveCompletedExclNew !== null && collectiveEligibleExclNew !== null
          ? calcPct(collectiveCompletedExclNew, collectiveEligibleExclNew)
          : null,
    };
  }, [allDailySummaries, selectedDates, selectedReportingDate, vteStartRule]);

  // Demo mode fallback: per-requirement standalone percentages reconciling strictly with collective total
  const demoRequirementBreakdown = useMemo(() => {
    if (bedOverview) return null;
    const verifiedEps = filteredEpisodes.filter((e) => e.isVerifiedAudit);
    const activeReqs = requirements.filter((r) => r.active);

    const perReq = activeReqs.map((req) => {
      let complete = 0;
      let applicable = 0;
      let missing = 0;
      let na = 0;
      for (const ep of verifiedEps) {
        if (!isRequirementApplicableByRule(req, ep)) {
          na += 1;
          continue;
        }
        const entry = ep.requirements[req.id];
        if (!entry || entry.status === 'not_applicable') {
          na += 1;
          continue;
        }
        applicable += 1;
        if (entry.status === 'complete') {
          complete += 1;
        } else {
          missing += 1;
        }
      }
      return {
        req,
        complete,
        applicable,
        missing,
        na,
        pct: calcPct(complete, applicable),
      };
    });

    const totalComplete = perReq.reduce((s, r) => s + r.complete, 0);
    const totalApplicable = perReq.reduce((s, r) => s + r.applicable, 0);
    const totalMissing = perReq.reduce((s, r) => s + r.missing, 0);

    return {
      perReq,
      totalComplete,
      totalApplicable,
      totalMissing,
      collectivePct: calcPct(totalComplete, totalApplicable),
    };
  }, [bedOverview, filteredEpisodes, requirements]);

  // Active scored documentation papers in Uploaded mode
  const scoredPaperReports = useMemo(() => {
    if (!bedOverview) return [];
    return SCORED_DOC_PAPER_IDS.map((id) => bedOverview.docReports[id]).filter(Boolean);
  }, [bedOverview]);

  const diagnosisReport = bedOverview ? bedOverview.docReports.diagnosis : null;

  const collectiveCompleted = bedOverview
    ? bedOverview.totalCompletedChecks
    : demoRequirementBreakdown?.totalComplete ?? 0;
  const collectiveEligible = bedOverview
    ? bedOverview.totalEligibleChecks
    : demoRequirementBreakdown?.totalApplicable ?? 0;
  const collectiveMissing = bedOverview
    ? bedOverview.totalBlankChecks
    : demoRequirementBreakdown?.totalMissing ?? 0;
  const collectivePct = bedOverview
    ? bedOverview.overallCompliancePct
    : demoRequirementBreakdown?.collectivePct ?? null;

  const hasMultipleUploadedSheets = (uploadedSheetsBreakdown?.totalSheetCount ?? 0) > 0;
  const showPapersSection = !hasMultipleUploadedSheets || sheetViewMode === 'both' || sheetViewMode === 'papers';
  const showDailySheetsSection =
    hasMultipleUploadedSheets && (sheetViewMode === 'both' || sheetViewMode === 'daily_sheets');

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header: Collective Total + View Mode Selector */}
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Sigma className="w-4 h-4 text-[#0D7377]" />
            <h2 className="text-sm font-semibold text-[#0B1F3A]">
              {isAr
                ? 'حساب الالتزام الجماعي ونسبة كل ورقة على حدة'
                : 'Collective & Individual Sheet Compliance Breakdown'}
            </h2>
            {bedOverview && (
              <span className="text-[11px] font-mono-data text-slate-500">
                ·{' '}
                {trackingScope === 'cumulative' && bedOverview.datesCovered.length > 1
                  ? `${bedOverview.datesCovered[bedOverview.datesCovered.length - 1]} → ${bedOverview.datesCovered[0]} (${bedOverview.datesCovered.length}d)`
                  : bedOverview.todayDate}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {isAr
              ? 'النسبة الإجمالية ونسبة كل ورقة توثيق وكل ملف يومي على حدة.'
              : 'Overall compliance alongside each document type and each uploaded daily sheet.'}
          </p>
        </div>

        {/* Collective Compliance Summary Strip */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-md bg-white border border-slate-200 flex flex-wrap items-center gap-3">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                {isAr ? 'النسبة الجماعية (الكل)' : 'Collective Compliance'}
              </div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span
                  className={`text-xl font-bold font-mono-data leading-none ${pctToneClass(
                    collectivePct,
                    targetPct
                  )}`}
                >
                  {formatPct(collectivePct)}
                </span>
                <span className="text-xs font-mono-data text-slate-600">
                  {formatRatio(collectiveCompleted, collectiveEligible)}
                </span>
              </div>
            </div>
            {bedOverview && (
              <>
                <div className="h-7 w-px bg-slate-200" aria-hidden="true" />
                <div>
                  <div className="text-[10px] font-medium uppercase tracking-wide text-[#0D7377]">
                    {isAr ? 'بدون الجدد (<24س)' : 'Excl. New (<24h)'}
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span
                      className={`text-lg font-bold font-mono-data leading-none ${pctToneClass(
                        bedOverview.overallCompliancePctExclNew,
                        targetPct
                      )}`}
                    >
                      {formatPct(bedOverview.overallCompliancePctExclNew)}
                    </span>
                    <span className="text-[11px] font-mono-data text-slate-500">
                      {formatRatio(
                        bedOverview.totalCompletedChecksExclNew,
                        bedOverview.totalEligibleChecksExclNew
                      )}
                    </span>
                  </div>
                </div>
              </>
            )}
            <div className="h-7 w-px bg-slate-200" aria-hidden="true" />
            <div className="text-[11px] text-slate-600 font-mono-data leading-tight">
              <div>
                {isAr ? 'الناقص:' : 'Missing:'}{' '}
                <strong className={collectiveMissing > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                  {collectiveMissing}
                </strong>
              </div>
              <div className="text-slate-400">
                {isAr ? 'الهدف:' : 'Target:'} {targetPct}%
              </div>
            </div>
          </div>

          {onExportAllSheets && bedOverview && (
            <button
              type="button"
              onClick={onExportAllSheets}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير جميع الشيتات (Excel)' : 'Export All Sheets (.xlsx)'}</span>
            </button>
          )}

          {hasMultipleUploadedSheets && (
            <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[11px]">
              <button
                type="button"
                onClick={() => setSheetViewMode('both')}
                className={`px-2.5 py-1.5 rounded transition-colors font-medium whitespace-nowrap ${
                  sheetViewMode === 'both'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {isAr ? 'الكل' : 'Both Views'}
              </button>
              <button
                type="button"
                onClick={() => setSheetViewMode('papers')}
                className={`px-2.5 py-1.5 rounded transition-colors font-medium whitespace-nowrap ${
                  sheetViewMode === 'papers'
                    ? 'bg-[#0D7377] text-white'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {isAr ? 'حسب ورقة التوثيق' : 'By Doc Sheet'}
              </button>
              <button
                type="button"
                onClick={() => setSheetViewMode('daily_sheets')}
                className={`px-2.5 py-1.5 rounded transition-colors font-medium whitespace-nowrap ${
                  sheetViewMode === 'daily_sheets'
                    ? 'bg-[#0D7377] text-white'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {isAr
                  ? `حسب الشيت اليومي (${uploadedSheetsBreakdown?.totalSheetCount})`
                  : `By Daily Sheet (${uploadedSheetsBreakdown?.totalSheetCount})`}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="p-5 space-y-6">
        {/* SECTION A: EACH DOCUMENTATION PAPER / SHEET PERCENTAGE ALONE */}
        {showPapersSection && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                <Layers className="w-3.5 h-3.5 text-[#0D7377]" />
                <span>
                  {bedOverview
                    ? isAr
                      ? `نسبة كل ورقة توثيق على حدة (${scoredPaperReports.length} أوراق مُقيَّمة + التشخيص)`
                      : `Each Documentation Sheet Percentage Alone (${scoredPaperReports.length} Scored Papers + Diagnosis)`
                    : isAr
                    ? `نسبة كل بند توثيق على حدة (${demoRequirementBreakdown?.perReq.length ?? 0} بنود)`
                    : `Each Documentation Requirement Percentage Alone (${demoRequirementBreakdown?.perReq.length ?? 0} Items)`}
                </span>
              </div>
              <span className="text-[11px] font-mono-data text-slate-500">
                {isAr
                  ? `المجموع الجماعي = ${collectiveCompleted} ÷ ${collectiveEligible} = ${formatPct(
                      collectivePct
                    )}`
                  : `Collective Sum = ${collectiveCompleted} ÷ ${collectiveEligible} = ${formatPct(
                      collectivePct
                    )}`}
              </span>
            </div>

            {bedOverview ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                {/* Collective Card First for Side-by-Side Comparison */}
                <div className="rounded-lg border-2 border-[#0B1F3A]/20 bg-[#0B1F3A]/[0.03] p-3.5 flex flex-col justify-between gap-2.5">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#0B1F3A]">
                        {isAr ? 'الإجمالي الجماعي' : 'Collective (All 8 Papers)'}
                      </span>
                      <Sigma className="w-3.5 h-3.5 text-[#0D7377] shrink-0" />
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {isAr ? 'مجموع جميع الأوراق المُقيَّمة' : 'Combined across all scored sheets'}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-2xl font-bold font-mono-data tracking-tight ${pctToneClass(
                          collectivePct,
                          targetPct
                        )}`}
                      >
                        {formatPct(collectivePct)}
                      </span>
                      <span className="text-xs font-mono-data font-medium text-[#0B1F3A]">
                        {formatRatio(collectiveCompleted, collectiveEligible)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barFillClass(collectivePct, targetPct)}`}
                        style={{
                          width: `${Math.min(100, Math.max(0, collectivePct ?? 0))}%`,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-data bg-white/80 border border-slate-200/80 rounded px-2 py-1">
                      <span className="text-slate-600">
                        {isAr ? 'بدون الجدد:' : 'Excl. New:'}
                      </span>
                      <span
                        className={`font-bold ${pctToneClass(
                          bedOverview.overallCompliancePctExclNew,
                          targetPct
                        )}`}
                      >
                        {formatPct(bedOverview.overallCompliancePctExclNew)}{' '}
                        <span className="font-normal text-slate-400">
                          ({bedOverview.totalCompletedChecksExclNew}/
                          {bedOverview.totalEligibleChecksExclNew})
                        </span>
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 font-mono-data">
                      <span>
                        {isAr ? 'ناقص:' : 'Missing:'}{' '}
                        <strong className="text-rose-700">{collectiveMissing}</strong>
                      </span>
                      <span>
                        {isAr ? 'غير منطبق:' : 'N/A:'} {bedOverview.totalNotApplicableChecks}
                      </span>
                    </div>
                    {collectiveMissing > 0 && (
                      <div className="mt-1 pt-1 border-t border-slate-200/70 flex items-center justify-between gap-1 text-[10px] font-mono-data">
                        <span className="text-sky-700">
                          {isAr ? 'جديد (<24س):' : 'New (<24h):'}{' '}
                          <strong>{bedOverview.totalMissingNewPatientChecks}</strong>
                        </span>
                        <span
                          className={
                            bedOverview.totalMissingOldPatientChecks > 0
                              ? 'text-rose-700 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {isAr ? 'قديم (>24س):' : 'Old (>24h):'}{' '}
                          <strong>{bedOverview.totalMissingOldPatientChecks}</strong>
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Each Scored Documentation Paper Alone */}
                {scoredPaperReports.map((rep) => {
                  const pct = rep.completePct;
                  const meta = BED_FIELD_TABS.find((t) => t.id === rep.field.id) || rep.field;
                  return (
                    <button
                      key={rep.field.id}
                      type="button"
                      onClick={() => onOpenPaperTab(rep.field.id)}
                      className="text-start rounded-lg border border-slate-200 bg-white hover:border-[#0D7377] hover:bg-teal-50/20 transition-colors p-3.5 flex flex-col justify-between gap-2.5 group"
                    >
                      <div className="w-full">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-[#0B1F3A] truncate">
                            {isAr ? meta.shortLabelAr : meta.labelEn}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#0D7377] shrink-0 transition-colors" />
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {rep.isDailyFreshnessTracked
                            ? isAr
                              ? 'تحديث يومي مطلوب'
                              : 'Daily Freshness Required'
                            : rep.isEpisodeDeduplicated
                            ? isAr
                              ? 'مرة لكل تنويم / عملية'
                              : 'Once per Episode / Op'
                            : isAr
                            ? 'توثيق يومي'
                            : 'Daily Sheet Column'}
                        </div>
                      </div>

                      <div className="w-full">
                        <div className="flex items-baseline justify-between gap-2">
                          <span
                            className={`text-2xl font-bold font-mono-data tracking-tight ${pctToneClass(
                              pct,
                              targetPct
                            )}`}
                          >
                            {pct !== null ? `${pct.toFixed(1)}%` : 'N/A'}
                          </span>
                          <span className="text-xs font-mono-data text-slate-600">
                            {formatRatio(rep.completeCount, rep.eligibleCount)}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barFillClass(pct, targetPct)}`}
                            style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-data bg-slate-50 border border-slate-100 rounded px-2 py-0.5">
                          <span className="text-slate-500">
                            {isAr ? 'بدون الجدد:' : 'Excl. New:'}
                          </span>
                          <span
                            className={`font-semibold ${pctToneClass(
                              rep.completePctExclNew,
                              targetPct
                            )}`}
                          >
                            {rep.completePctExclNew !== null
                              ? `${rep.completePctExclNew.toFixed(1)}%`
                              : 'N/A'}{' '}
                            <span className="font-normal text-slate-400">
                              ({rep.completeExclNewCount}/{rep.eligibleExclNewCount})
                            </span>
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] font-mono-data text-slate-500">
                          {rep.isDailyFreshnessTracked ? (
                            <span className="truncate">
                              <strong className="text-rose-700">{rep.neverWrittenCount}</strong>{' '}
                              {isAr ? 'لم يُكتب' : 'never'} ·{' '}
                              <strong className="text-amber-700">{rep.outdatedCount}</strong>{' '}
                              {isAr ? 'منتهي' : 'outdated'}
                            </span>
                          ) : (
                            <span>
                              {isAr ? 'ناقص:' : 'Missing:'}{' '}
                              <strong
                                className={
                                  rep.blankCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                                }
                              >
                                {rep.blankCount}
                              </strong>
                            </span>
                          )}
                          {rep.notApplicableCount > 0 && (
                            <span className="shrink-0 text-slate-400">
                              N/A: {rep.notApplicableCount}
                            </span>
                          )}
                        </div>
                        {rep.blankCount > 0 && (
                          <div className="mt-1 pt-1 border-t border-slate-100 flex items-center justify-between gap-1 text-[10px] font-mono-data">
                            <span className="text-sky-700">
                              {isAr ? 'جديد (<24س):' : 'New (<24h):'}{' '}
                              <strong>{rep.missingNewPatientCount}</strong>
                            </span>
                            <span
                              className={
                                rep.missingOldPatientCount > 0
                                  ? 'text-rose-700 font-semibold'
                                  : 'text-slate-500'
                              }
                            >
                              {isAr ? 'قديم (>24س):' : 'Old (>24h):'}{' '}
                              <strong>{rep.missingOldPatientCount}</strong>
                            </span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}

                {/* Diagnosis Coding Reference Sheet */}
                {diagnosisReport && (
                  <button
                    type="button"
                    onClick={() => onOpenPaperTab('diagnosis')}
                    className="text-start rounded-lg border border-dashed border-slate-300 bg-slate-50/50 hover:border-[#0D7377] hover:bg-teal-50/20 transition-colors p-3.5 flex flex-col justify-between gap-2.5 group"
                  >
                    <div className="w-full">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-[#0B1F3A] truncate">
                          {isAr ? 'التشخيص (ICD-10 / DRG)' : 'Diagnosis (ICD-10 / DRG)'}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#0D7377] shrink-0" />
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        {isAr ? 'مرجع ترميز (خارج الـ 8 أوراق)' : 'Coding Reference Sheet'}
                      </div>
                    </div>
                    <div className="w-full">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-2xl font-bold font-mono-data tracking-tight ${pctToneClass(
                            diagnosisReport.completePct,
                            targetPct
                          )}`}
                        >
                          {diagnosisReport.completePct !== null
                            ? `${diagnosisReport.completePct.toFixed(1)}%`
                            : 'N/A'}
                        </span>
                        <span className="text-xs font-mono-data text-slate-600">
                          {formatRatio(diagnosisReport.completeCount, diagnosisReport.eligibleCount)}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full bg-slate-200/80 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barFillClass(
                            diagnosisReport.completePct,
                            targetPct
                          )}`}
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, diagnosisReport.completePct ?? 0)
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-data bg-white/80 border border-slate-200/70 rounded px-2 py-0.5">
                        <span className="text-slate-500">
                          {isAr ? 'بدون الجدد:' : 'Excl. New:'}
                        </span>
                        <span
                          className={`font-semibold ${pctToneClass(
                            diagnosisReport.completePctExclNew,
                            targetPct
                          )}`}
                        >
                          {diagnosisReport.completePctExclNew !== null
                            ? `${diagnosisReport.completePctExclNew.toFixed(1)}%`
                            : 'N/A'}{' '}
                          <span className="font-normal text-slate-400">
                            ({diagnosisReport.completeExclNewCount}/
                            {diagnosisReport.eligibleExclNewCount})
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono-data text-slate-500">
                        <span>
                          {isAr ? 'ناقص:' : 'Missing:'}{' '}
                          <strong
                            className={
                              diagnosisReport.blankCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                            }
                          >
                            {diagnosisReport.blankCount}
                          </strong>
                        </span>
                        <span className="text-slate-400">
                          {isAr ? 'فتح التبويب' : 'Open tab'}
                        </span>
                      </div>
                      {diagnosisReport.blankCount > 0 && (
                        <div className="mt-1 pt-1 border-t border-slate-200/70 flex items-center justify-between gap-1 text-[10px] font-mono-data">
                          <span className="text-sky-700">
                            {isAr ? 'جديد (<24س):' : 'New (<24h):'}{' '}
                            <strong>{diagnosisReport.missingNewPatientCount}</strong>
                          </span>
                          <span
                            className={
                              diagnosisReport.missingOldPatientCount > 0
                                ? 'text-rose-700 font-semibold'
                                : 'text-slate-500'
                            }
                          >
                            {isAr ? 'قديم (>24س):' : 'Old (>24h):'}{' '}
                            <strong>{diagnosisReport.missingOldPatientCount}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                )}
              </div>
            ) : (
              /* Demo Mode Per-Requirement Cards */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                {demoRequirementBreakdown?.perReq.map((item) => (
                  <div
                    key={item.req.id}
                    className="rounded-lg border border-slate-200 bg-white p-3.5 flex flex-col justify-between gap-2"
                  >
                    <div className="text-xs font-semibold text-[#0B1F3A] line-clamp-2">
                      {pickLang(lang, item.req.nameEn, item.req.nameAr)}
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-xl font-bold font-mono-data ${pctToneClass(
                            item.pct,
                            targetPct
                          )}`}
                        >
                          {item.pct !== null ? `${item.pct.toFixed(1)}%` : 'N/A'}
                        </span>
                        <span className="text-xs font-mono-data text-slate-600">
                          {formatRatio(item.complete, item.applicable)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barFillClass(item.pct, targetPct)}`}
                          style={{ width: `${Math.min(100, Math.max(0, item.pct ?? 0))}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] font-mono-data text-slate-500">
                        <span>
                          {isAr ? 'ناقص:' : 'Missing:'}{' '}
                          <strong className={item.missing > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                            {item.missing}
                          </strong>
                        </span>
                        {item.na > 0 && <span className="text-slate-400">N/A: {item.na}</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SECTION B: EACH UPLOADED DAILY SHEET PERCENTAGE ALONE vs COLLECTIVE TOTAL */}
        {showDailySheetsSection && uploadedSheetsBreakdown && (
          <div className="space-y-3 pt-4 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3A]">
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#0D7377]" />
                <span>
                  {isAr
                    ? `نسبة كل شيت يومي مرفوع على حدة مقابل الإجمالي الجماعي (${uploadedSheetsBreakdown.totalSheetCount} شيتات)`
                    : `Each Uploaded Daily Sheet Percentage Alone vs. Collective Total (${uploadedSheetsBreakdown.totalSheetCount} Sheets)`}
                </span>
              </div>
              <span className="text-[11px] font-mono-data text-slate-500">
                {isAr
                  ? `المحدد (${uploadedSheetsBreakdown.selectedSheetCount} شيت): ${formatPct(
                      uploadedSheetsBreakdown.collectivePct
                    )} (${formatRatio(
                      uploadedSheetsBreakdown.collectiveCompleted,
                      uploadedSheetsBreakdown.collectiveEligible
                    )})`
                  : `Selected Collective (${uploadedSheetsBreakdown.selectedSheetCount} ${
                      uploadedSheetsBreakdown.selectedSheetCount === 1 ? 'sheet' : 'sheets'
                    }): ${formatPct(uploadedSheetsBreakdown.collectivePct)} (${formatRatio(
                      uploadedSheetsBreakdown.collectiveCompleted,
                      uploadedSheetsBreakdown.collectiveEligible
                    )})`}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 font-semibold">
                    <th className="py-2.5 px-3 text-start whitespace-nowrap">
                      {isAr ? 'تاريخ الشيت / الملف' : 'Uploaded Sheet / Date'}
                    </th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">
                      {isAr ? 'المنوّمون' : 'Inpatients'}
                    </th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">
                      {isAr ? 'مكتمل / منطبق' : 'Done / Eligible'}
                    </th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">
                      {isAr ? 'نسبة الشيت وحده' : 'Sheet % Alone'}
                    </th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">
                      {isAr ? 'بدون الجدد (<24س)' : 'Excl. New (<24h) %'}
                    </th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">
                      {isAr ? 'التقييم الأولي' : 'Intial Assess.'}
                    </th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">VTE</th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">
                      {isAr ? 'التسليم (HO)' : 'HandOver'}
                    </th>
                    <th className="py-2.5 px-2.5 text-end whitespace-nowrap">
                      {isAr ? 'التقدم (PN)' : 'PrograssNotes'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {/* Pinned Collective Row */}
                  <tr className="bg-[#0B1F3A]/[0.04] font-semibold">
                    <td className="py-2.5 px-3 text-[#0B1F3A]">
                      <div className="flex items-center gap-1.5">
                        <Sigma className="w-3.5 h-3.5 text-[#0D7377] shrink-0" />
                        <span>
                          {isAr
                            ? `الإجمالي الجماعي (${uploadedSheetsBreakdown.selectedSheetCount} شيتات محددة)`
                            : `Collective Total (${uploadedSheetsBreakdown.selectedSheetCount} Selected ${
                                uploadedSheetsBreakdown.selectedSheetCount === 1
                                  ? 'Sheet'
                                  : 'Sheets'
                              })`}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-end font-mono-data text-[#0B1F3A]">
                      {uploadedSheetsBreakdown.collectiveInpatients}
                    </td>
                    <td className="py-2.5 px-2.5 text-end font-mono-data text-[#0B1F3A]">
                      {formatRatio(
                        uploadedSheetsBreakdown.collectiveCompleted,
                        uploadedSheetsBreakdown.collectiveEligible
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-end font-mono-data text-sm font-bold ${pctToneClass(
                        uploadedSheetsBreakdown.collectivePct,
                        targetPct
                      )}`}
                    >
                      {formatPct(uploadedSheetsBreakdown.collectivePct)}
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-end font-mono-data text-sm font-bold ${pctToneClass(
                        uploadedSheetsBreakdown.collectivePctExclNew ??
                          bedOverview?.overallCompliancePctExclNew ??
                          null,
                        targetPct
                      )}`}
                    >
                      {uploadedSheetsBreakdown.collectivePctExclNew !== null
                        ? formatPct(uploadedSheetsBreakdown.collectivePctExclNew)
                        : bedOverview?.overallCompliancePctExclNew !== null &&
                          bedOverview?.overallCompliancePctExclNew !== undefined
                        ? formatPct(bedOverview.overallCompliancePctExclNew)
                        : '—'}
                    </td>
                    <td colSpan={4} className="py-2.5 px-2.5 text-end text-[11px] text-slate-500 font-normal">
                      {isAr
                        ? `إجمالي النواقص الجماعي: ${uploadedSheetsBreakdown.collectiveMissing} · انقر على أي تاريخ لعرض الشيت منفرداً`
                        : `Collective Missing: ${uploadedSheetsBreakdown.collectiveMissing} · Click any sheet row to inspect that date`}
                    </td>
                  </tr>

                  {/* Individual Uploaded Sheet Rows */}
                  {uploadedSheetsBreakdown.rows.map((row) => (
                    <tr
                      key={row.date}
                      onClick={() => onSelectSheetDate(row.date)}
                      className={`cursor-pointer transition-colors ${
                        row.isActiveDay
                          ? 'bg-teal-50/60 hover:bg-teal-50'
                          : row.isSelected
                          ? 'bg-white hover:bg-slate-50'
                          : 'bg-slate-50/40 text-slate-400 hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-[#0D7377] shrink-0" />
                          <span className="font-mono-data font-semibold text-[#0B1F3A]">
                            {row.date}
                          </span>
                          {row.isActiveDay && (
                            <span className="text-[10px] font-semibold text-[#0D7377]">
                              {isAr ? '· النشط' : '· Active'}
                            </span>
                          )}
                        </div>
                        {row.fileName && (
                          <div className="text-[10px] text-slate-500 truncate max-w-[240px] ps-5">
                            {row.fileName}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-700">
                        {row.coreInpatientCount}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-600">
                        {formatRatio(row.completedDocs, row.eligibleDocs)}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-end font-mono-data font-bold ${pctToneClass(
                          row.compliancePct,
                          targetPct
                        )}`}
                      >
                        {formatPct(row.compliancePct)}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data">
                        {row.compliancePctExclNew !== null ? (
                          <div>
                            <div
                              className={`font-semibold ${pctToneClass(
                                row.compliancePctExclNew,
                                targetPct
                              )}`}
                            >
                              {row.compliancePctExclNew.toFixed(1)}%
                            </div>
                            {row.completedDocsExclNew !== null &&
                              row.eligibleDocsExclNew !== null && (
                                <div className="text-[10px] text-slate-400">
                                  {row.completedDocsExclNew}/{row.eligibleDocsExclNew}
                                </div>
                              )}
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data">
                        <div className={pctToneClass(row.initialPct, targetPct)}>
                          {row.initialPct !== null ? `${row.initialPct.toFixed(1)}%` : 'N/A'}
                        </div>
                        <div className="text-[10px] text-slate-400">{row.initialRatio}</div>
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data">
                        <div className={pctToneClass(row.vtePct, targetPct)}>
                          {row.vtePct !== null ? `${row.vtePct.toFixed(1)}%` : 'N/A'}
                        </div>
                        <div className="text-[10px] text-slate-400">{row.vteRatio}</div>
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data">
                        <div className={pctToneClass(row.hoPct, targetPct)}>
                          {row.hoPct !== null ? `${row.hoPct.toFixed(1)}%` : 'N/A'}
                        </div>
                        <div className="text-[10px] text-slate-400">{row.hoRatio}</div>
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data">
                        <div className={pctToneClass(row.pnPct, targetPct)}>
                          {row.pnPct !== null ? `${row.pnPct.toFixed(1)}%` : 'N/A'}
                        </div>
                        <div className="text-[10px] text-slate-400">{row.pnRatio}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
