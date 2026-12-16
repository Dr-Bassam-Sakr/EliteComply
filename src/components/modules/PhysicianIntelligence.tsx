import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Copy, Download, Eye, FileSpreadsheet, ShieldAlert, Star, UserCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import { BedOccupancyRecord } from '../../types/models';
import {
  calculateMonthlyTrend,
  calculatePhysicianMetricsList,
  filterEpisodes,
  formatPct,
  formatRatio,
} from '../../utils/analytics';
import {
  BED_FIELD_TABS,
  computeOverviewAuditSummary,
  PerDocCountMetric,
  SCORED_DOC_PAPER_IDS,
  SpecialistAppraisalTier,
  UNASSIGNED_SPECIALIST_LABEL,
} from '../../utils/bedFieldReviewEngine';
import { exportRowsToCsv } from '../../utils/excelUtils';
import { exportDoctorAnalysisExcel } from '../../utils/workbookExportBuilder';
import { PatientQuickPreviewDrawer } from './bedOccupancy/PatientQuickPreviewDrawer';
import {
  formatPeriodScopeLabel,
  PeriodScopeBar,
  PeriodScopeValue,
  resolvePeriodScopeDates,
} from './bedOccupancy/PeriodScopeBar';
import {
  cleanSortLabel,
  compareBeds,
  compareDates,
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
import {
  SortableTh,
  SpecialtyGroupDividerRow,
  StaticStickyTh,
} from '../ui/SortableTableHeader';

type SpecialistPatientSortKey =
  | 'date'
  | 'bed'
  | 'patient'
  | 'specialty'
  | 'admission_date'
  | 'los'
  | 'consultant';

const SPEC_PATIENT_DEFAULT_DIR: Record<SpecialistPatientSortKey, SortDirection> = {
  date: 'desc',
  bed: 'asc',
  patient: 'asc',
  specialty: 'asc',
  admission_date: 'desc',
  los: 'desc',
  consultant: 'asc',
};

type AppraisalSortKey =
  | 'name'
  | 'specialty'
  | 'sample'
  | 'total_papers'
  | 'ia'
  | 'vte_data'
  | 'vte_summary'
  | 'ho'
  | 'pn'
  | 'or_notes'
  | 'meds'
  | 'nutrition'
  | 'diagnosis'
  | 'copied'
  | 'compat'
  | 'excl_new'
  | 'compliance'
  | 'appraisal';

const APPRAISAL_DEFAULT_DIR: Record<AppraisalSortKey, SortDirection> = {
  name: 'asc',
  specialty: 'asc',
  sample: 'desc',
  total_papers: 'desc',
  ia: 'desc',
  vte_data: 'desc',
  vte_summary: 'desc',
  ho: 'desc',
  pn: 'desc',
  or_notes: 'desc',
  meds: 'desc',
  nutrition: 'desc',
  diagnosis: 'desc',
  copied: 'desc',
  compat: 'desc',
  excl_new: 'desc',
  compliance: 'desc',
  appraisal: 'desc',
};

function getAppraisalTierBadge(
  tier: SpecialistAppraisalTier,
  isAr: boolean
): { label: string; classes: string } {
  switch (tier) {
    case 'exemplary':
      return {
        label: isAr ? 'متميز' : 'Exemplary',
        classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'strong':
      return {
        label: isAr ? 'قوي' : 'Strong',
        classes: 'bg-teal-50 text-[#0D7377] border-teal-200',
      };
    case 'satisfactory':
      return {
        label: isAr ? 'مرضٍ' : 'Satisfactory',
        classes: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    case 'needs_improvement':
      return {
        label: isAr ? 'يحتاج تحسيناً' : 'Needs Improvement',
        classes: 'bg-amber-50 text-amber-900 border-amber-300',
      };
    case 'critical':
      return {
        label: isAr ? 'حرج' : 'Critical',
        classes: 'bg-red-50 text-red-800 border-red-200',
      };
  }
}

function CompactDocCell({ stat }: { stat: PerDocCountMetric }) {
  if (!stat || stat.eligible === 0) {
    return <span className="text-slate-300 font-mono-data">—</span>;
  }
  const pct = stat.pct ?? 0;
  const tone =
    pct >= 95
      ? 'text-emerald-700 font-semibold'
      : pct >= 70
      ? 'text-amber-800 font-medium'
      : 'text-red-700 font-semibold';
  return (
    <span className={`font-mono-data whitespace-nowrap ${tone}`} title={`${pct.toFixed(0)}%`}>
      {stat.complete}/{stat.eligible}
    </span>
  );
}

export function PhysicianIntelligence() {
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

  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [selectedPhysicianId, setSelectedPhysicianId] = useState<string>(
    state.physicians[0]?.id || 'phy-101'
  );
  const [selectedSpecialistName, setSelectedSpecialistName] = useState<string>('');
  const [specFilterName, setSpecFilterName] = useState<string>('all');
  const [patientListScope, setPatientListScope] = useState<'selected' | 'all_doctors'>('selected');

  // Local Day / Date-Period retrieval state (works across all uploaded & cloud-archived dates)
  const [periodScope, setPeriodScope] = useState<PeriodScopeValue>(() => ({
    mode: trackingScope === 'cumulative' && availableReportingDates.length > 1 ? 'period' : 'single_day',
    singleDate: selectedReportingDate || availableReportingDates[0] || '',
    fromDate: availableReportingDates[availableReportingDates.length - 1] || availableReportingDates[0] || '',
    toDate: availableReportingDates[0] || '',
  }));

  const [appraisalSort, setAppraisalSort] = useState<TableSortState<AppraisalSortKey>>({
    key: 'appraisal',
    direction: 'desc',
  });
  const [patientSortState, setPatientSortState] = useState<
    TableSortState<SpecialistPatientSortKey>
  >({
    key: 'bed',
    direction: 'asc',
  });
  const [showPatientSpecDividers, setShowPatientSpecDividers] = useState<boolean>(true);
  const [previewItem, setPreviewItem] = useState<{
    record: BedOccupancyRecord;
    date: string;
  } | null>(null);

  const handleSortPatientCol = (key: SpecialistPatientSortKey) => {
    setPatientSortState((prev) => toggleSortState(prev, key, SPEC_PATIENT_DEFAULT_DIR[key]));
  };

  const handleSortAppraisalCol = (key: AppraisalSortKey) => {
    setAppraisalSort((prev) => toggleSortState(prev, key, APPRAISAL_DEFAULT_DIR[key]));
  };

  // Resolve dates matching the chosen single day or date range & hydrate any missing cloud dates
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

  // Build exact snapshots & overview for the retrieved day or period
  const { bedOverview, snapshotsInScope } = useMemo(() => {
    if (dataSourceMode !== 'uploaded') {
      return { bedOverview: null, snapshotsInScope: [] };
    }
    if (allBedSnapshots.length === 0) {
      return { bedOverview: uploadedBedOverview, snapshotsInScope: [] };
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
      bedOverview: computeOverviewAuditSummary(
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

  const specialtyNames = useMemo(() => {
    if (!bedOverview) return [];
    return bedOverview.specialtyMatrix.map((s) => s.specialty);
  }, [bedOverview]);

  const filteredSpecialists = useMemo(() => {
    if (!bedOverview) return [];
    const list = bedOverview.specialistPerformance;
    if (specFilterName === 'all') return list;
    return list.filter((s) => s.specialties.includes(specFilterName));
  }, [bedOverview, specFilterName]);

  const selectedSpecialist = useMemo(() => {
    if (filteredSpecialists.length === 0) return null;
    const hit = filteredSpecialists.find((s) => s.name === selectedSpecialistName);
    if (hit) return hit;
    return filteredSpecialists.find((s) => !s.isUnassigned) || filteredSpecialists[0];
  }, [filteredSpecialists, selectedSpecialistName]);

  const specialistChartData = useMemo(
    () =>
      filteredSpecialists
        .filter((s) => !s.isUnassigned)
        .slice(0, 12)
        .map((s) => ({
          name: `${s.name.length > 22 ? s.name.slice(0, 21) + '…' : s.name} (n=${s.patientCount})`,
          fullName: s.name,
          complete: s.completeDocs,
          blank: s.blankDocs,
          pct: s.compliancePct !== null ? Number(s.compliancePct.toFixed(1)) : 0,
        })),
    [filteredSpecialists]
  );

  // Linked findings & corrective actions for the selected Responsible Documenting Specialist
  const specialistLinkedFindings = useMemo(() => {
    if (!selectedSpecialist) return [];
    const lowerName = selectedSpecialist.name.toLowerCase();
    return state.findings.filter((f) => {
      const p = state.physicians.find((phy) => phy.id === f.physicianId);
      return p?.nameEn.toLowerCase() === lowerName;
    });
  }, [selectedSpecialist, state.findings, state.physicians]);

  const specialistLinkedActions = useMemo(() => {
    if (!selectedSpecialist) return [];
    const lowerName = selectedSpecialist.name.toLowerCase();
    return state.correctiveActions.filter((a) => {
      const p = state.physicians.find((phy) => phy.id === a.physicianId);
      return p?.nameEn.toLowerCase() === lowerName;
    });
  }, [selectedSpecialist, state.correctiveActions, state.physicians]);

  // =========================================================================
  // PRIMARY LIVE VIEW: RESPONSIBLE DOCUMENTING SPECIALIST INTELLIGENCE ONLY
  // (TreatingPhysicianName / Consultant is NEVER scored or ranked)
  // =========================================================================
  if (dataSourceMode === 'uploaded' && bedOverview && selectedSpecialist) {
    const isCumulative = snapshotsInScope.length > 1;
    const selectedTier = getAppraisalTierBadge(selectedSpecialist.appraisalTier, isAr);

    const sortedAppraisalSpecialists = [...filteredSpecialists].sort((a, b) => {
      // Keep Unassigned Specialist (Pending) at bottom unless explicitly sorted by name
      if (appraisalSort.key !== 'name') {
        if (a.isUnassigned && !b.isUnassigned) return 1;
        if (!a.isUnassigned && b.isUnassigned) return -1;
      }
      let cmp = 0;
      switch (appraisalSort.key) {
        case 'name':
          cmp = compareText(a.name, b.name, appraisalSort.direction, [UNASSIGNED_SPECIALIST_LABEL]);
          break;
        case 'specialty':
          cmp = compareText(a.specialties.join(', '), b.specialties.join(', '), appraisalSort.direction);
          break;
        case 'sample':
          cmp = compareNumbers(a.patientCount, b.patientCount, appraisalSort.direction);
          break;
        case 'total_papers':
          cmp = compareNumbers(a.eligibleDocs, b.eligibleDocs, appraisalSort.direction);
          break;
        case 'ia':
          cmp = compareNumbers(a.perDoc.initial_assessment.pct, b.perDoc.initial_assessment.pct, appraisalSort.direction);
          break;
        case 'vte_data':
          cmp = compareNumbers(a.perDoc.vte_data.pct, b.perDoc.vte_data.pct, appraisalSort.direction);
          break;
        case 'vte_summary':
          cmp = compareNumbers(a.perDoc.vte_summary.pct, b.perDoc.vte_summary.pct, appraisalSort.direction);
          break;
        case 'ho':
          cmp = compareNumbers(a.perDoc.handover.pct, b.perDoc.handover.pct, appraisalSort.direction);
          break;
        case 'pn':
          cmp = compareNumbers(a.perDoc.progress_notes.pct, b.perDoc.progress_notes.pct, appraisalSort.direction);
          break;
        case 'or_notes':
          cmp = compareNumbers(a.perDoc.or_notes.pct, b.perDoc.or_notes.pct, appraisalSort.direction);
          break;
        case 'meds':
          cmp = compareNumbers(a.perDoc.medication_names.pct, b.perDoc.medication_names.pct, appraisalSort.direction);
          break;
        case 'nutrition':
          cmp = compareNumbers(a.perDoc.nutrition.pct, b.perDoc.nutrition.pct, appraisalSort.direction);
          break;
        case 'diagnosis':
          cmp = compareNumbers(a.perDoc.diagnosis.pct, b.perDoc.diagnosis.pct, appraisalSort.direction);
          break;
        case 'copied':
          cmp = compareNumbers(a.copiedNotesCount, b.copiedNotesCount, appraisalSort.direction);
          break;
        case 'compat':
          cmp = compareNumbers(a.compatibilityFlagsCount, b.compatibilityFlagsCount, appraisalSort.direction);
          break;
        case 'excl_new':
          cmp = compareNumbers(a.compliancePctExclNew, b.compliancePctExclNew, appraisalSort.direction);
          break;
        case 'compliance':
          cmp = compareNumbers(a.compliancePct, b.compliancePct, appraisalSort.direction);
          break;
        case 'appraisal':
          cmp = compareNumbers(a.appraisalScore, b.appraisalScore, appraisalSort.direction);
          break;
      }
      if (cmp !== 0) return cmp;
      return b.patientCount - a.patientCount;
    });

    const handleExportAllDoctorsExcel = () => {
      exportDoctorAnalysisExcel({
        overview: bedOverview,
        snapshotsInScope,
        periodLabel: activePeriodLabel,
        vteStartRule,
      });
    };

    const handleExportAppraisalCsv = () => {
      exportRowsToCsv(
        sortedAppraisalSpecialists.map((sp) => ({
          Period_Or_Date: activePeriodLabel,
          VteStartRule: vteStartRule,
          ResponsibleDocumentingSpecialist: sp.name,
          Specialties: sp.specialties.join(' | '),
          Consultants_ReferenceOnly: sp.consultantNames.join(' | '),
          DaysActive: sp.daysActive,
          Patients_n: sp.patientCount,
          TotalPapers_Eligible: sp.eligibleDocs,
          CompletedPapers: sp.completeDocs,
          MissingPapers: sp.blankDocs,
          InitialAssessment: `${sp.perDoc.initial_assessment.complete}/${sp.perDoc.initial_assessment.eligible}`,
          VTE_DATA: `${sp.perDoc.vte_data.complete}/${sp.perDoc.vte_data.eligible}`,
          VTE_Summary: `${sp.perDoc.vte_summary.complete}/${sp.perDoc.vte_summary.eligible}`,
          HandOver: `${sp.perDoc.handover.complete}/${sp.perDoc.handover.eligible}`,
          PrograssNotes: `${sp.perDoc.progress_notes.complete}/${sp.perDoc.progress_notes.eligible}`,
          OR_Notes: `${sp.perDoc.or_notes.complete}/${sp.perDoc.or_notes.eligible}`,
          Medications: `${sp.perDoc.medication_names.complete}/${sp.perDoc.medication_names.eligible}`,
          Nutrition: `${sp.perDoc.nutrition.complete}/${sp.perDoc.nutrition.eligible}`,
          Diagnosis: `${sp.perDoc.diagnosis.complete}/${sp.perDoc.diagnosis.eligible}`,
          CopiedFromYesterdayCount: sp.copiedNotesCount,
          CopiedRatePct: sp.copiedNotesRatePct !== null ? `${sp.copiedNotesRatePct.toFixed(1)}%` : 'N/A',
          CompatibilityAlerts: sp.compatibilityFlagsCount,
          CompliancePct: sp.compliancePct !== null ? `${sp.compliancePct.toFixed(1)}%` : 'N/A',
          ExclNew_24h_Pct:
            sp.compliancePctExclNew !== null ? `${sp.compliancePctExclNew.toFixed(1)}%` : 'N/A',
          AppraisalScore_5Pt: sp.isUnassigned ? 'Pending' : sp.appraisalScore.toFixed(1),
          AppraisalTier: sp.isUnassigned ? 'Pending' : sp.appraisalTier,
        })),
        `ELITEComply_Doctor_Appraisal_${activePeriodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_')}.csv`
      );
    };

    return (
      <div className="space-y-6">
        <PageHeader
          title={
            isAr
              ? 'ورقة تقييم الأطباء الأخصائيين (Doctor Appraisal Sheet)'
              : 'Doctor Appraisal Sheet (Responsible Documenting Specialists)'
          }
          subtitle={
            isAr
              ? 'استرجاع شيت يوم واحد أو فترة زمنية لجميع الأطباء، مع إجمالي الأوراق وعدد كل نوع توثيق لكل طبيب.'
              : 'Retrieve single-day or date-period sheets for all doctors, with total papers count and each documentation type per doctor.'
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={specFilterName}
                onChange={(e) => setSpecFilterName(e.target.value)}
                className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700"
                aria-label="Filter specialty"
              >
                <option value="all">{t.common.allDepartments}</option>
                {specialtyNames.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={selectedSpecialist.name}
                onChange={(e) => setSelectedSpecialistName(e.target.value)}
                className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-[#0B1F3A] max-w-[240px]"
                aria-label="Select responsible specialist"
              >
                {filteredSpecialists.map((sp) => (
                  <option key={sp.name} value={sp.name}>
                    {sp.name} (n={sp.patientCount})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportAllDoctorsExcel}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير جميع الأطباء Excel' : 'Export All Doctors (.xlsx)'}</span>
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
                {isAr ? 'الأطباء:' : 'Doctors:'}{' '}
                <strong className="text-[#0B1F3A]">{filteredSpecialists.length}</strong>
              </span>
              <span>
                {isAr ? 'إجمالي الأوراق:' : 'Total Papers:'}{' '}
                <strong className="text-[#0D7377]">
                  {bedOverview.totalCompletedChecks}/{bedOverview.totalEligibleChecks}
                </strong>
              </span>
              <span>
                {isAr ? 'بدون الجدد:' : 'Excl. New:'}{' '}
                <strong className="text-[#0B1F3A]">
                  {formatPct(bedOverview.overallCompliancePctExclNew)}
                </strong>
              </span>
            </div>
          }
        />

        {/* Selected Specialist Profile Header */}
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#0D7377]" />
              <span className="text-lg font-semibold text-[#0B1F3A]">
                {selectedSpecialist.name}
              </span>
              {!selectedSpecialist.isUnassigned ? (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-full border ${selectedTier.classes}`}
                >
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span className="font-mono-data">{selectedSpecialist.appraisalScore.toFixed(1)} / 5.0</span>
                  <span>· {selectedTier.label}</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 text-[11px] font-medium rounded-full border bg-amber-50 text-amber-800 border-amber-200">
                  {isAr ? 'قيد تحديد الأخصائي' : 'Pending Attribution'}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
              <span>
                {isAr ? 'التخصصات:' : 'Specialties:'}{' '}
                <strong className="text-slate-700">
                  {selectedSpecialist.specialties.join(', ') || '—'}
                </strong>
              </span>
              {selectedSpecialist.consultantNames.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isAr ? 'الاستشاريون (مرجع فقط):' : 'Consultants (Reference Only):'}{' '}
                    <span className="text-slate-600">
                      {selectedSpecialist.consultantNames.slice(0, 4).join(', ')}
                      {selectedSpecialist.consultantNames.length > 4
                        ? ` +${selectedSpecialist.consultantNames.length - 4}`
                        : ''}
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>
          <div className="text-xs text-slate-600 font-mono-data shrink-0">
            {isCumulative
              ? `${bedOverview.datesCovered[bedOverview.datesCovered.length - 1]} → ${bedOverview.datesCovered[0]}`
              : bedOverview.todayDate}{' '}
            · n={selectedSpecialist.patientCount} · {selectedSpecialist.daysActive}d
          </div>
        </div>

        {/* 5 KPI Cards for Selected Responsible Specialist */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <KpiCard
            label={isAr ? 'تقييم الأداء (5 نقاط)' : '5-Point Appraisal Score'}
            value={
              selectedSpecialist.isUnassigned
                ? '—'
                : `${selectedSpecialist.appraisalScore.toFixed(1)} / 5.0`
            }
            subtext={
              selectedSpecialist.isUnassigned
                ? isAr
                  ? 'غير منسوب لأخصائي بعد'
                  : 'Pending attribution'
                : selectedTier.label
            }
            tone={
              selectedSpecialist.appraisalScore >= 4.0
                ? 'positive'
                : selectedSpecialist.appraisalScore >= 3.0
                ? 'teal'
                : 'danger'
            }
          />
          <KpiCard
            label={isAr ? 'نسبة امتثال التوثيق' : 'Documentation Compliance %'}
            value={formatPct(selectedSpecialist.compliancePct)}
            subtext={`${isAr ? 'بدون الجدد:' : 'Excl. New:'} ${formatPct(
              selectedSpecialist.compliancePctExclNew
            )} · ${selectedSpecialist.completeDocs}/${selectedSpecialist.eligibleDocs}`}
            tone={
              (selectedSpecialist.compliancePct ?? 0) >= state.targets.overallComplianceTarget
                ? 'positive'
                : 'warning'
            }
          />
          <KpiCard
            label={isAr ? 'إجمالي الأوراق والمرضى' : 'Total Papers & Cases'}
            value={`${selectedSpecialist.completeDocs}/${selectedSpecialist.eligibleDocs}`}
            subtext={`n=${selectedSpecialist.patientCount} · ${selectedSpecialist.blankDocs} ${
              isAr ? 'ناقص' : 'missing'
            } · ${selectedSpecialist.daysActive}d`}
            tone="teal"
          />
          <KpiCard
            label={isAr ? 'النسخ من الأمس (>85%)' : 'Copied Notes (>85%)'}
            value={selectedSpecialist.copiedNotesCount}
            subtext={
              selectedSpecialist.copiedNotesRatePct !== null
                ? `${selectedSpecialist.copiedNotesRatePct.toFixed(1)}% ${
                    isAr ? 'من الملاحظات اليومية' : 'of daily notes'
                  }`
                : isAr
                ? 'بلا مقارنة سابقة'
                : 'No prior day'
            }
            tone={selectedSpecialist.copiedNotesCount > 0 ? 'warning' : 'positive'}
          />
          <KpiCard
            label={isAr ? 'تنبيهات توافق الحالة' : 'Compatibility Alerts'}
            value={selectedSpecialist.compatibilityFlagsCount}
            subtext={
              selectedSpecialist.compatibilityFlagsCount > 0
                ? isAr
                  ? 'تعارض سريري يحتاج مراجعة'
                  : 'Cross-field clinical flags'
                : isAr
                ? 'متوافق سريرياً'
                : 'Clinically aligned'
            }
            tone={selectedSpecialist.compatibilityFlagsCount > 0 ? 'danger' : 'positive'}
          />
        </div>

        {/* Per-Document Breakdown + Horizontal Bar Chart of All Responsible Specialists */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <SectionCard
            title={
              isAr
                ? `تفصيل جميع أنواع التوثيق — ${selectedSpecialist.name}`
                : `All Documentation Types & Counts — ${selectedSpecialist.name}`
            }
            subtitle={
              isAr
                ? `إجمالي الأوراق المُقيَّمة: ${selectedSpecialist.completeDocs}/${selectedSpecialist.eligibleDocs} مكتمل (${selectedSpecialist.blankDocs} ناقص) + التشخيص`
                : `Total Scored Papers: ${selectedSpecialist.completeDocs}/${selectedSpecialist.eligibleDocs} done (${selectedSpecialist.blankDocs} missing) + Diagnosis`
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pe-3 text-start">
                      {isAr ? 'نوع الورقة التوثيقية' : 'Documentation Type'}
                    </th>
                    <th className="py-2 px-2 text-end">{isAr ? 'مكتمل/مؤهل' : 'Done/Elig'}</th>
                    <th className="py-2 px-2 text-end">{isAr ? 'ناقص' : 'Missing'}</th>
                    <th className="py-2 ps-2 text-start w-40">{isAr ? 'الامتثال' : 'Compliance'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...SCORED_DOC_PAPER_IDS, 'diagnosis' as const].map((fId) => {
                    const meta = BED_FIELD_TABS.find((tab) => tab.id === fId)!;
                    const stat = selectedSpecialist.perDoc[fId];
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
                      {selectedSpecialist.completeDocs}/{selectedSpecialist.eligibleDocs}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data text-rose-700">
                      {selectedSpecialist.blankDocs}
                    </td>
                    <td className="py-2.5 ps-2 font-mono-data text-xs">
                      {formatPct(selectedSpecialist.compliancePct)}
                      <span className="text-[10px] text-slate-500 font-normal ms-1.5">
                        ({isAr ? 'بدون الجدد:' : 'Excl. New:'}{' '}
                        {formatPct(selectedSpecialist.compliancePctExclNew)})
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
                ? 'مقارنة الأخصائيين الموثِّقين (مكتمل مقابل فارغ)'
                : 'Responsible Specialists (Completed vs. Blank)'
            }
            subtitle={
              isAr
                ? 'الأخصائيون المستخرجون من الملاحظات مع حجم العينة (n) — بدون الاستشاريين'
                : 'Extracted documenting specialists with sample size (n) — Consultants excluded'
            }
          >
            <div className="h-[310px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={specialistChartData}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={165}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    contentStyle={{ fontSize: '12px', borderRadius: '6px', borderColor: '#E2E8F0' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="complete"
                    stackId="a"
                    name={isAr ? 'مكتمل' : 'Completed'}
                    fill="#0D7377"
                    barSize={15}
                  />
                  <Bar
                    dataKey="blank"
                    stackId="a"
                    name={isAr ? 'فارغ' : 'Blank'}
                    fill="#F59E0B"
                    barSize={15}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        {/* Auto-Populated Findings & Actions Linked to This Specialist */}
        {(specialistLinkedFindings.length > 0 || specialistLinkedActions.length > 0) && (
          <SectionCard
            title={
              isAr
                ? `الملاحظات والإجراءات التصحيحية المرتبطة — ${selectedSpecialist.name}`
                : `Auto-Detected Findings & CAPA — ${selectedSpecialist.name}`
            }
          >
            <div className="space-y-3">
              {specialistLinkedFindings.map((f) => (
                <div
                  key={f.id}
                  className="pb-2.5 border-b border-slate-100 last:border-0 last:pb-0 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={
                        f.category === 'strength' || f.category === 'improvement_achieved'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-amber-800 font-semibold'
                      }
                    >
                      {t.findingCategories[f.category]}
                    </span>
                    <span className="font-mono-data text-slate-400">{f.date}</span>
                  </div>
                  <div className="text-sm font-medium text-[#0B1F3A] mt-0.5">
                    {pickLang(lang, f.titleEn, f.titleAr)}
                  </div>
                  <div className="text-slate-500 mt-0.5">{f.evidence}</div>
                </div>
              ))}
              {specialistLinkedActions.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs"
                >
                  <span className="text-slate-700 truncate">
                    <strong className="font-mono-data">{a.code}</strong>: {a.correctiveAction}
                  </span>
                  <ActionStatusText status={a.status} label={t.actionStatuses[a.status]} />
                </div>
              ))}
            </div>
          </SectionCard>
        )}

        {/* Full Doctor Appraisal Sheet Matrix (8 Papers + Copy-Paste + Compatibility + 5-Point Score) */}
        <SectionCard
          title={
            isAr
              ? `مصفوفة تقييم الأطباء الأخصائيين الكاملة (${sortedAppraisalSpecialists.length})`
              : `Full Doctor Appraisal Sheet Matrix (${sortedAppraisalSpecialists.length})`
          }
          subtitle={
            isAr
              ? 'انقر على أي عمود للترتيب الفوري، أو على أي صف لاستعراض مرضى الأخصائي وتفاصيله'
              : 'Click any column header to sort instantly, or click any specialist row to inspect their attributed patients & findings'
          }
          rightSlot={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportAllDoctorsExcel}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير Excel' : 'Export Excel (.xlsx)'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportAppraisalCsv}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'CSV' : 'CSV'}</span>
              </button>
            </div>
          }
        >
          <div className="overflow-auto max-h-[62vh] border border-slate-200 rounded-md">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead>
                <tr>
                  <SortableTh
                    label={isAr ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                    sortKey="name"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'التخصص' : 'Specialty'}
                    sortKey="specialty"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    lang={lang}
                  />
                  <SortableTh
                    label="n"
                    sortKey="sample"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'إجمالي الأوراق' : 'Total Papers'}
                    sortKey="total_papers"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="IA"
                    sortKey="ia"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="VTE D."
                    sortKey="vte_data"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="VTE S."
                    sortKey="vte_summary"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="HO"
                    sortKey="ho"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="PN"
                    sortKey="pn"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="OR"
                    sortKey="or_notes"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'أدوية' : 'Meds'}
                    sortKey="meds"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'تغذية' : 'Nutr.'}
                    sortKey="nutrition"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'تشخيص' : 'Dx'}
                    sortKey="diagnosis"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'منسوخ' : 'Copied'}
                    sortKey="copied"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'توافق' : 'Compat.'}
                    sortKey="compat"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'بدون الجدد %' : 'Excl. New %'}
                    sortKey="excl_new"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'الامتثال %' : 'Compliance'}
                    sortKey="compliance"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    lang={lang}
                  />
                  <SortableTh
                    label={isAr ? 'التقييم (5★)' : 'Appraisal (5★)'}
                    sortKey="appraisal"
                    activeSortKey={appraisalSort.key}
                    direction={appraisalSort.direction}
                    onSort={handleSortAppraisalCol}
                    align="end"
                    lang={lang}
                  />
                </tr>
              </thead>
              <tbody>
                {sortedAppraisalSpecialists.map((sp) => {
                  const isSel = sp.name === selectedSpecialist.name;
                  const tierBadge = getAppraisalTierBadge(sp.appraisalTier, isAr);
                  return (
                    <tr
                      key={sp.name}
                      onClick={() => setSelectedSpecialistName(sp.name)}
                      className={`cursor-pointer transition-colors ${
                        isSel ? 'bg-teal-50/70 font-medium' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-2.5 border-b border-slate-100 min-w-[175px]">
                        <div
                          className={
                            sp.name === UNASSIGNED_SPECIALIST_LABEL
                              ? 'text-amber-700 font-medium'
                              : 'text-[#0B1F3A] font-semibold'
                          }
                        >
                          {sp.name}
                        </div>
                        {sp.consultantNames.length > 0 && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[190px]">
                            {isAr ? 'استشاري:' : 'Ref:'} {sp.consultantNames.slice(0, 2).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 border-b border-slate-100 text-slate-600 whitespace-nowrap">
                        {sp.specialties.slice(0, 2).join(' · ') || '—'}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        n={sp.patientCount}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        <div className="font-semibold text-[#0B1F3A]">
                          {sp.completeDocs}/{sp.eligibleDocs}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {sp.blankDocs > 0 ? (
                            <span className="text-rose-700">
                              {sp.blankDocs} {isAr ? 'ناقص' : 'miss'}
                            </span>
                          ) : (
                            <span className="text-emerald-700">{isAr ? 'كامل' : '0 miss'}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.initial_assessment} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.vte_data} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.vte_summary} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.handover} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.progress_notes} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.or_notes} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.medication_names} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.nutrition} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100">
                        <CompactDocCell stat={sp.perDoc.diagnosis} />
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100 whitespace-nowrap">
                        {sp.copiedNotesCount > 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-amber-800 font-mono-data font-semibold">
                            <Copy className="w-3 h-3" />
                            {sp.copiedNotesCount}
                          </span>
                        ) : (
                          <span className="text-slate-300 font-mono-data">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-end border-b border-slate-100 whitespace-nowrap">
                        {sp.compatibilityFlagsCount > 0 ? (
                          <span className="inline-flex items-center gap-0.5 text-red-700 font-mono-data font-semibold">
                            <ShieldAlert className="w-3 h-3" />
                            {sp.compatibilityFlagsCount}
                          </span>
                        ) : (
                          <span className="text-slate-300 font-mono-data">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data border-b border-slate-100 whitespace-nowrap">
                        {sp.compliancePctExclNew !== null ? (
                          <div>
                            <div
                              className={
                                sp.compliancePctExclNew >= state.targets.overallComplianceTarget
                                  ? 'text-emerald-700 font-semibold'
                                  : sp.compliancePctExclNew >= 70
                                  ? 'text-amber-800 font-semibold'
                                  : 'text-rose-700 font-semibold'
                              }
                            >
                              {sp.compliancePctExclNew.toFixed(1)}%
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {sp.completeDocsExclNew}/{sp.eligibleDocsExclNew}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 border-b border-slate-100 min-w-[120px]">
                        <ComplianceBar
                          pct={sp.compliancePct}
                          target={state.targets.overallComplianceTarget}
                        />
                      </td>
                      <td className="py-2.5 px-2.5 text-end border-b border-slate-100 whitespace-nowrap">
                        {sp.isUnassigned ? (
                          <span className="text-slate-400 text-[11px]">—</span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono-data font-semibold border ${tierBadge.classes}`}
                          >
                            <Star className="w-3 h-3 fill-current" />
                            {sp.appraisalScore.toFixed(1)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>

        {/* Retrieved Patient Sheets — Selected Doctor OR All Doctors in Day/Period */}
        {(() => {
          const allDoctorPatients = filteredSpecialists.flatMap((sp) =>
            sp.patientRecords.map((pr) => ({ ...pr, specialistName: sp.name }))
          );
          const selectedDoctorPatients = selectedSpecialist.patientRecords.map((pr) => ({
            ...pr,
            specialistName: selectedSpecialist.name,
          }));
          const activePatientRows =
            patientListScope === 'all_doctors' ? allDoctorPatients : selectedDoctorPatients;

          const sortedSpecPatients = [...activePatientRows].sort((a, b) => {
            let cmp = 0;
            switch (patientSortState.key) {
              case 'date':
                cmp = compareDates(a.snapshotDate, b.snapshotDate, patientSortState.direction);
                break;
              case 'bed':
                cmp = compareBeds(a.record.bedNumber, b.record.bedNumber, patientSortState.direction);
                break;
              case 'patient':
                cmp = compareText(a.record.patientName, b.record.patientName, patientSortState.direction);
                break;
              case 'specialty':
                cmp = compareText(
                  a.record.specialty || 'Unspecified',
                  b.record.specialty || 'Unspecified',
                  patientSortState.direction
                );
                break;
              case 'admission_date':
                cmp = compareDates(
                  a.record.admissionDateNormalized || a.record.admissionDateRaw,
                  b.record.admissionDateNormalized || b.record.admissionDateRaw,
                  patientSortState.direction
                );
                break;
              case 'los':
                cmp = compareNumbers(a.record.sourceLos, b.record.sourceLos, patientSortState.direction);
                break;
              case 'consultant':
                cmp = compareText(
                  a.record.treatingPhysicianName,
                  b.record.treatingPhysicianName,
                  patientSortState.direction
                );
                break;
            }
            if (cmp !== 0) return cmp;
            return compareBeds(a.record.bedNumber, b.record.bedNumber, 'asc');
          });

          const specCounts = new Map<string, number>();
          if (patientSortState.key === 'specialty' && showPatientSpecDividers) {
            for (const item of sortedSpecPatients) {
              const sp = cleanSortLabel(item.record.specialty) || 'Unspecified';
              specCounts.set(sp, (specCounts.get(sp) || 0) + 1);
            }
          }

          const showSpecialistCol = patientListScope === 'all_doctors';
          const totalCols = (isCumulative ? 8 : 7) + (showSpecialistCol ? 1 : 0);

          return (
            <SectionCard
              title={
                patientListScope === 'all_doctors'
                  ? isAr
                    ? `جميع الشيتات المسترجعة لكل الأطباء (${allDoctorPatients.length})`
                    : `All Retrieved Patient Sheets — All Doctors (${allDoctorPatients.length})`
                  : isAr
                  ? `مرضى ${selectedSpecialist.name} (${selectedSpecialist.patientRecords.length})`
                  : `Patients Attributed to ${selectedSpecialist.name} (${selectedSpecialist.patientRecords.length})`
              }
              subtitle={
                isAr
                  ? `الفترة: ${activePeriodLabel} · انقر على أي مريض لمعاينة تفاصيل أوراقه الكاملة`
                  : `Scope: ${activePeriodLabel} · Click any patient row to open the full Quick Preview Drawer`
              }
              rightSlot={
                <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setPatientListScope('selected')}
                    className={`px-2.5 py-1 rounded whitespace-nowrap ${
                      patientListScope === 'selected'
                        ? 'bg-[#0B1F3A] text-white font-medium'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {isAr
                      ? `الطبيب المحدد (${selectedSpecialist.patientRecords.length})`
                      : `Selected Doctor (${selectedSpecialist.patientRecords.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPatientListScope('all_doctors')}
                    className={`px-2.5 py-1 rounded whitespace-nowrap ${
                      patientListScope === 'all_doctors'
                        ? 'bg-[#0D7377] text-white font-medium'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {isAr
                      ? `جميع الأطباء (${allDoctorPatients.length})`
                      : `All Doctors (${allDoctorPatients.length})`}
                  </button>
                </div>
              }
            >
              <div className="overflow-auto max-h-[55vh] border border-slate-200 rounded-md">
                <table className="w-full text-xs border-separate border-spacing-0">
                  <thead>
                    <tr>
                      {isCumulative && (
                        <SortableTh
                          label={isAr ? 'التاريخ' : 'Date'}
                          sortKey="date"
                          activeSortKey={patientSortState.key}
                          direction={patientSortState.direction}
                          onSort={handleSortPatientCol}
                          lang={lang}
                        />
                      )}
                      <SortableTh
                        label={isAr ? 'السرير / الغرفة' : 'Bed / Room'}
                        sortKey="bed"
                        activeSortKey={patientSortState.key}
                        direction={patientSortState.direction}
                        onSort={handleSortPatientCol}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'المريض' : 'Patient'}
                        sortKey="patient"
                        activeSortKey={patientSortState.key}
                        direction={patientSortState.direction}
                        onSort={handleSortPatientCol}
                        lang={lang}
                      />
                      {showSpecialistCol && (
                        <StaticStickyTh
                          label={isAr ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                        />
                      )}
                      <SortableTh
                        label={isAr ? 'التخصص' : 'Specialty'}
                        sortKey="specialty"
                        activeSortKey={patientSortState.key}
                        direction={patientSortState.direction}
                        onSort={handleSortPatientCol}
                        showDividerToggle
                        dividersEnabled={showPatientSpecDividers}
                        onToggleDividers={() => setShowPatientSpecDividers((v) => !v)}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'تاريخ الدخول' : 'Admission Date'}
                        sortKey="admission_date"
                        activeSortKey={patientSortState.key}
                        direction={patientSortState.direction}
                        onSort={handleSortPatientCol}
                        lang={lang}
                      />
                      <SortableTh
                        label="LOS"
                        sortKey="los"
                        activeSortKey={patientSortState.key}
                        direction={patientSortState.direction}
                        onSort={handleSortPatientCol}
                        align="end"
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'الاستشاري (مرجع فقط)' : 'Consultant (Ref.)'}
                        sortKey="consultant"
                        activeSortKey={patientSortState.key}
                        direction={patientSortState.direction}
                        onSort={handleSortPatientCol}
                        lang={lang}
                      />
                      <StaticStickyTh label={isAr ? 'معاينة' : 'Preview'} align="end" />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedSpecPatients.map(({ record: rec, snapshotDate, specialistName }, idx) => {
                      const cleanSpec = cleanSortLabel(rec.specialty) || 'Unspecified';
                      const prevSpec =
                        idx > 0
                          ? cleanSortLabel(sortedSpecPatients[idx - 1].record.specialty) ||
                            'Unspecified'
                          : null;
                      const showDivider =
                        patientSortState.key === 'specialty' &&
                        showPatientSpecDividers &&
                        cleanSpec !== prevSpec;

                      return (
                        <React.Fragment key={`${snapshotDate}-${rec.id}-${specialistName}-${idx}`}>
                          {showDivider && (
                            <SpecialtyGroupDividerRow
                              specialty={cleanSpec}
                              count={specCounts.get(cleanSpec) || 1}
                              colSpan={totalCols}
                              lang={lang}
                            />
                          )}
                          <tr
                            onClick={() => setPreviewItem({ record: rec, date: snapshotDate })}
                            className="hover:bg-teal-50/40 cursor-pointer"
                          >
                            {isCumulative && (
                              <td className="py-2.5 px-2.5 font-mono-data text-[#0D7377] whitespace-nowrap border-b border-slate-100">
                                {snapshotDate}
                              </td>
                            )}
                            <td className="py-2.5 px-2.5 font-mono-data font-semibold text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                              {rec.bedNumber || '—'}
                            </td>
                            <td className="py-2.5 px-2.5 font-medium text-[#0B1F3A] border-b border-slate-100">
                              {rec.patientName}
                            </td>
                            {showSpecialistCol && (
                              <td className="py-2.5 px-2.5 font-medium text-[#0D7377] whitespace-nowrap border-b border-slate-100">
                                {specialistName}
                              </td>
                            )}
                            <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                              <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                                {cleanSpec}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                              {rec.admissionDateNormalized || rec.admissionDateRaw || '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-end font-mono-data font-semibold text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                              {rec.sourceLos !== null ? `${rec.sourceLos.toFixed(0)}d` : '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-slate-500 border-b border-slate-100">
                              {rec.treatingPhysicianName}
                            </td>
                            <td className="py-2.5 px-2.5 text-end whitespace-nowrap border-b border-slate-100">
                              <span className="inline-flex items-center gap-1 text-[#0D7377] font-medium">
                                <Eye className="w-3.5 h-3.5" />
                                {isAr ? 'عرض' : 'Open'}
                              </span>
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          );
        })()}

        <PatientQuickPreviewDrawer
          record={previewItem?.record || null}
          reportDate={previewItem?.date || bedOverview.todayDate}
          vteStartRule={vteStartRule}
          lang={lang}
          onClose={() => setPreviewItem(null)}
        />
      </div>
    );
  }

  // =========================================================================
  // FALLBACK VIEW FOR DEMO SAMPLE MODE (no Bed Occupancy uploaded yet)
  // =========================================================================
  const safeDeptFilter =
    deptFilter === 'all' || state.departments.some((d) => d.id === deptFilter)
      ? deptFilter
      : 'all';
  const safePeriodFilter =
    periodFilter === 'all' || state.auditPeriods.some((p) => p.code === periodFilter)
      ? periodFilter
      : 'all';

  const filteredEpisodes = filterEpisodes(state.episodes, {
    departmentId: safeDeptFilter,
    period: safePeriodFilter,
  });

  const physicianList = calculatePhysicianMetricsList(
    state.physicians,
    state.departments,
    filteredEpisodes,
    state.requirements,
    state.correctiveActions,
    state.findings,
    state.targets.compositeWeights,
    state.targets.minimumSampleSizeForComparison
  ).filter((p) => safeDeptFilter === 'all' || p.physician.departmentId === safeDeptFilter);

  const selectedMetrics =
    physicianList.find((p) => p.physician.id === selectedPhysicianId) || physicianList[0];

  if (!selectedMetrics) {
    return (
      <EmptyState
        message={
          isAr
            ? 'ارفع ملف إشغال الأسرّة اليومي لتفعيل تحليل الأخصائيين الموثِّقين المسؤولين.'
            : 'Upload a Daily Bed Occupancy Excel sheet to activate Responsible Documenting Specialist intelligence.'
        }
        action={
          <button
            type="button"
            onClick={() => setActiveNav('data_import_validation')}
            className="h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
          >
            {isAr ? 'رفع ملف إشغال الأسرّة' : 'Upload Daily Bed Occupancy'}
          </button>
        }
      />
    );
  }

  const physicianTrend = calculateMonthlyTrend(
    state.episodes.filter((e) => e.physicianId === selectedMetrics.physician.id),
    state.requirements,
    state.auditPeriods,
    lang
  );

  const periodLabel =
    safePeriodFilter === 'all'
      ? t.common.allPeriods
      : (() => {
          const found = state.auditPeriods.find((p) => p.code === safePeriodFilter);
          return found ? pickLang(lang, found.labelEn, found.labelAr) : safePeriodFilter;
        })();

  const domainRows = [
    {
      key: 'initialAssessment',
      label: t.physicianIntel.domainInitial,
      m: selectedMetrics.domains.initialAssessment,
    },
    { key: 'vte', label: t.physicianIntel.domainVte, m: selectedMetrics.domains.vte },
    {
      key: 'progressNotes',
      label: t.physicianIntel.domainProgress,
      m: selectedMetrics.domains.progressNotes,
    },
    {
      key: 'operativeNotes',
      label: t.physicianIntel.domainOperative,
      m: selectedMetrics.domains.operativeNotes,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.physicianIntel.title}
        subtitle={t.physicianIntel.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={safeDeptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700"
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

            <select
              value={safePeriodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700"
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
              value={selectedMetrics.physician.id}
              onChange={(e) => setSelectedPhysicianId(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-[#0B1F3A]"
              aria-label={t.physicianIntel.selectPhysician}
            >
              {physicianList.map((p) => (
                <option key={p.physician.id} value={p.physician.id}>
                  {pickLang(lang, p.physician.nameEn, p.physician.nameAr)} (n={p.auditedEpisodes})
                </option>
              ))}
            </select>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={t.common.sampleSize}
          value={`n = ${selectedMetrics.auditedEpisodes}`}
          subtext={`${t.common.episodes}: ${selectedMetrics.totalEpisodes}`}
        />
        <KpiCard
          label={t.dashboard.overallCompliance}
          value={formatPct(selectedMetrics.compliance.compliancePct)}
          subtext={`${t.common.numeratorDenominator}: ${formatRatio(
            selectedMetrics.compliance.completed,
            selectedMetrics.compliance.applicable
          )}`}
          tone="teal"
        />
        <KpiCard
          label={t.physicianIntel.compositeTitle}
          value={formatPct(selectedMetrics.compositeScore)}
          subtext={`${t.common.auditPeriod}: ${periodLabel}`}
          tone="teal"
        />
        <KpiCard
          label={t.physicianIntel.linkedActions}
          value={selectedMetrics.openActionsCount}
          subtext={`${t.physicianIntel.repeatedDeficiencies}: ${selectedMetrics.repeatedDeficienciesCount}`}
          tone={selectedMetrics.repeatedDeficienciesCount > 0 ? 'warning' : 'neutral'}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SectionCard title={t.departmentIntel.requirementBreakdown}>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2 pe-3 text-start">{t.audit.requirement}</th>
                <th className="py-2 px-2 text-end">{t.common.numeratorDenominator}</th>
                <th className="py-2 ps-2 text-start">{t.common.compliance}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {domainRows.map((row) => (
                <tr key={row.key}>
                  <td className="py-2.5 pe-3 font-medium text-slate-800">{row.label}</td>
                  <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                    {row.m.applicable > 0
                      ? formatRatio(row.m.completed, row.m.applicable)
                      : t.common.na}
                  </td>
                  <td className="py-2.5 ps-2">
                    <ComplianceBar
                      pct={row.m.compliancePct}
                      target={state.targets.overallComplianceTarget}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>

        <SectionCard title={t.physicianIntel.monthlyTrend}>
          <div className="h-[240px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={physicianTrend} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(value: unknown) => [
                    `${Number(value ?? 0).toFixed(1)}%`,
                    t.common.compliance,
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="compliancePct"
                  stroke="#0B1F3A"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#0B1F3A' }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
