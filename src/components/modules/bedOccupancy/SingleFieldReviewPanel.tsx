import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  LayoutGrid,
  Minus,
  Search,
  Settings2,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { BedOccupancyRecord, Language, VteStartRule } from '../../../types/models';
import { pickLang } from '../../../i18n/translations';
import { DailyBedSnapshot } from '../../../utils/bedOccupancyAuditEngine';
import {
  BED_FIELD_TABS,
  BedFieldTabId,
  BedWorkspaceTabId,
  computeOverviewAuditSummary,
  computeSingleFieldAudit,
  formatNeverWrittenDateContext,
  SingleFieldPatientRow,
  TrackingScope,
  UNASSIGNED_SPECIALIST_LABEL,
} from '../../../utils/bedFieldReviewEngine';
import {
  buildYesterdayRecordIndex,
  findYesterdayRecordMatch,
} from '../../../utils/dailyComparisonAudit';
import { exportRowsToCsv } from '../../../utils/excelUtils';
import {
  cleanSortLabel,
  compareBeds,
  compareDates,
  compareNumbers,
  compareStatusRank,
  compareText,
  SortDirection,
  TableSortState,
  toggleSortState,
} from '../../../utils/tableSortUtils';
import { ComplianceBar, EmptyState, SectionCard } from '../../ui/CommonUI';
import {
  SortableTh,
  SpecialtyGroupDividerRow,
  StaticStickyTh,
} from '../../ui/SortableTableHeader';
import { DailyMissingAlertsPanel } from './DailyMissingAlertsPanel';
import {
  DocumentationGraphsPanel,
  SingleDocumentGraphsStrip,
} from './DocumentationGraphsPanel';
import { AllAdmittedPatientsTable } from './AllAdmittedPatientsTable';
import { PatientQuickPreviewDrawer } from './PatientQuickPreviewDrawer';

type PatientAuditSortKey =
  | 'bed'
  | 'specialty'
  | 'patient'
  | 'admission_date'
  | 'los'
  | 'specialist'
  | 'consultant'
  | 'status';

const PATIENT_SORT_DEFAULT_DIR: Record<PatientAuditSortKey, SortDirection> = {
  bed: 'asc',
  specialty: 'asc',
  patient: 'asc',
  admission_date: 'desc',
  los: 'desc',
  specialist: 'asc',
  consultant: 'asc',
  status: 'asc',
};

function getPatientRowStatusRank(row: SingleFieldPatientRow): number {
  if (row.status === 'not_applicable') return 4;
  if (row.status === 'complete') return 3;
  // status === 'blank' (missing / outdated / flagged)
  if (row.evaluation.dailyFreshness === 'never_written') return 0;
  if (row.isCarriedOverBlank || row.evaluation.orQuality?.qualityTier === 'missing') return 0;
  if (row.evaluation.dailyFreshness === 'outdated') return 2;
  return 1;
}

interface SingleFieldReviewPanelProps {
  todaySnapshot: DailyBedSnapshot | null;
  yesterdaySnapshot: DailyBedSnapshot | null;
  allSnapshots?: DailyBedSnapshot[];
  trackingScope?: TrackingScope;
  onChangeTrackingScope?: (scope: TrackingScope) => void;
  vteStartRule?: VteStartRule;
  onChangeVteStartRule?: (rule: VteStartRule) => void;
  activeTab: BedWorkspaceTabId;
  onSelectTab: (tab: BedWorkspaceTabId) => void;
  targetPct?: number;
  lang: Language;
  onFocusUploadPortal?: () => void;
}

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `${v.toFixed(1)}%`;
}

function getComplianceToneClasses(pct: number | null, target: number): {
  text: string;
  bar: string;
  badgeBg: string;
  labelEn: string;
  labelAr: string;
} {
  if (pct === null) {
    return {
      text: 'text-slate-400',
      bar: 'bg-slate-300',
      badgeBg: 'bg-slate-100 text-slate-600 border-slate-200',
      labelEn: 'N/A',
      labelAr: 'غير منطبق',
    };
  }
  if (pct >= target) {
    return {
      text: 'text-emerald-700',
      bar: 'bg-emerald-600',
      badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      labelEn: 'On Target',
      labelAr: 'محقق للمستهدف',
    };
  }
  if (pct >= Math.max(0, target - 15)) {
    return {
      text: 'text-amber-700',
      bar: 'bg-amber-500',
      badgeBg: 'bg-amber-50 text-amber-900 border-amber-200',
      labelEn: 'Needs Attention',
      labelAr: 'يحتاج متابعة',
    };
  }
  return {
    text: 'text-red-700',
    bar: 'bg-red-600',
    badgeBg: 'bg-red-50 text-red-800 border-red-200',
    labelEn: 'Below Target',
    labelAr: 'دون المستهدف',
  };
}

function DeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null || !Number.isFinite(delta)) {
    return <span className="text-slate-400 font-mono-data text-xs">—</span>;
  }
  if (delta > 0.05) {
    return (
      <span className="inline-flex items-center gap-0.5 text-emerald-700 font-mono-data font-semibold text-xs">
        <ArrowUpRight className="w-3.5 h-3.5" />+{delta.toFixed(1)}%
      </span>
    );
  }
  if (delta < -0.05) {
    return (
      <span className="inline-flex items-center gap-0.5 text-red-700 font-mono-data font-semibold text-xs">
        <ArrowDownRight className="w-3.5 h-3.5" />
        {delta.toFixed(1)}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-slate-500 font-mono-data text-xs">
      <Minus className="w-3 h-3" />
      0.0%
    </span>
  );
}

function PatientStatusPill({
  row,
  isLosBilling,
  isDailyFreshness,
  lang,
}: {
  row: SingleFieldPatientRow;
  isLosBilling: boolean;
  isDailyFreshness?: boolean;
  lang: Language;
}) {
  const isAr = lang === 'ar';
  if (row.status === 'complete') {
    return (
      <div className="inline-flex flex-col items-start gap-0.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          {isLosBilling ? (isAr ? 'طبيعي' : 'Normal') : isAr ? 'مكتمل' : 'Complete'}
        </span>
        {row.evaluation.isEpisodeUpgraded && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap">
            <Sparkles className="w-2.5 h-2.5 shrink-0" />
            {isAr
              ? `مكتمل لاحقاً (${row.evaluation.resolvedOnDate || ''})`
              : `Upgraded (${row.evaluation.resolvedOnDate || ''})`}
          </span>
        )}
      </div>
    );
  }
  if (row.status === 'not_applicable') {
    const label =
      row.notApplicableReason === 'vte_next_day'
        ? isAr
          ? 'غير منطبق (يبدأ اليوم التالي)'
          : 'Not Applicable (Starts Next Day)'
        : row.notApplicableReason === 'admission_day'
        ? isAr
          ? 'غير منطبق (يوم الدخول)'
          : 'Not Applicable (Admission Day)'
        : row.notApplicableReason === 'no_operation'
        ? isAr
          ? 'غير منطبق (بدون عملية)'
          : 'Not Applicable (No Operation)'
        : isAr
        ? 'غير منطبق'
        : 'Not Applicable';
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
        {label}
      </span>
    );
  }
  if (isDailyFreshness && row.evaluation.dailyFreshness === 'outdated') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap">
        <Clock className="w-3 h-3 shrink-0 text-amber-600" />
        {isAr
          ? `قديم (${row.evaluation.lastUpdatedDate || 'بلا تاريخ'})`
          : `Outdated (Last: ${row.evaluation.lastUpdatedDate || 'No Date'})`}
      </span>
    );
  }
  if (isDailyFreshness && row.evaluation.dailyFreshness === 'never_written') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-800 border border-rose-200 whitespace-nowrap font-mono-data">
        <AlertTriangle className="w-3 h-3 shrink-0 text-rose-600" />
        {formatNeverWrittenDateContext(
          row.snapshotDate,
          row.record.admissionDateNormalized || row.record.admissionDateRaw,
          lang
        )}
      </span>
    );
  }
  const isCriticalMissing =
    row.isCarriedOverBlank || row.evaluation.orQuality?.qualityTier === 'missing';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${
        isCriticalMissing
          ? 'bg-red-50 text-red-800 border-red-200'
          : 'bg-amber-50 text-amber-900 border-amber-300'
      }`}
    >
      <AlertTriangle className="w-3 h-3 shrink-0" />
      {isLosBilling
        ? isAr
          ? 'تنبيه / تجاوز'
          : 'Flagged Alert'
        : isAr
        ? 'فارغ / غير موثّق'
        : 'Blank / Unverified'}
    </span>
  );
}

export function SingleFieldReviewPanel({
  todaySnapshot,
  yesterdaySnapshot,
  allSnapshots,
  trackingScope = 'daily',
  onChangeTrackingScope,
  vteStartRule = 'next_day',
  onChangeVteStartRule,
  activeTab,
  onSelectTab,
  targetPct = 90,
  lang,
  onFocusUploadPortal,
}: SingleFieldReviewPanelProps) {
  const isAr = lang === 'ar';

  const [tableScope, setTableScope] = useState<'eligible' | 'blank_only' | 'all_with_na'>(
    'eligible'
  );
  const [stayCohortFilter, setStayCohortFilter] = useState<'all' | 'old_patient' | 'new_patient'>(
    'all'
  );
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all');
  const [specialistFilter, setSpecialistFilter] = useState<string>('all');
  const [dodFilter, setDodFilter] = useState<'all' | 'newly_completed' | 'still_blank'>('all');
  const [qualityFilter, setQualityFilter] = useState<
    'all' | 'copied_only' | 'new_updated' | 'compat_alerts'
  >('all');
  const [losBillingMode, setLosBillingMode] = useState<
    'all' | 'los_outliers' | 'remaining_alerts'
  >('all');
  const [search, setSearch] = useState<string>('');
  const [sortState, setSortState] = useState<TableSortState<PatientAuditSortKey>>({
    key: 'status',
    direction: 'asc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState<boolean>(true);
  const [previewItem, setPreviewItem] = useState<{
    record: BedOccupancyRecord;
    date: string;
  } | null>(null);
  const [liveTarget, setLiveTarget] = useState<number>(targetPct);

  const handleSortColumn = (key: PatientAuditSortKey) => {
    setSortState((prev) => toggleSortState(prev, key, PATIENT_SORT_DEFAULT_DIR[key]));
  };

  const effectiveSnapshots = useMemo(() => {
    if (allSnapshots && allSnapshots.length > 0) return allSnapshots;
    return todaySnapshot ? [todaySnapshot] : [];
  }, [allSnapshots, todaySnapshot]);

  const yesterdayIndex = useMemo(
    () => buildYesterdayRecordIndex(yesterdaySnapshot),
    [yesterdaySnapshot]
  );

  const overview = useMemo(() => {
    if (!todaySnapshot) return null;
    return computeOverviewAuditSummary(
      todaySnapshot,
      yesterdaySnapshot,
      liveTarget,
      effectiveSnapshots,
      trackingScope,
      vteStartRule
    );
  }, [todaySnapshot, yesterdaySnapshot, liveTarget, effectiveSnapshots, trackingScope, vteStartRule]);

  const activeFieldId: BedFieldTabId | null = activeTab === 'overview' ? null : activeTab;

  const report = useMemo(() => {
    if (!todaySnapshot || !activeFieldId) return null;
    if (overview?.docReports[activeFieldId]) return overview.docReports[activeFieldId];
    return computeSingleFieldAudit(
      activeFieldId,
      todaySnapshot,
      yesterdaySnapshot,
      trackingScope === 'cumulative' ? effectiveSnapshots : undefined,
      undefined,
      vteStartRule
    );
  }, [
    todaySnapshot,
    yesterdaySnapshot,
    activeFieldId,
    overview,
    trackingScope,
    effectiveSnapshots,
    vteStartRule,
  ]);

  const filteredPatientRows = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.patientRows.filter((row) => {
      if (tableScope === 'eligible' && row.status === 'not_applicable') return false;
      if (tableScope === 'blank_only' && row.status !== 'blank') return false;
      if (stayCohortFilter !== 'all' && row.patientStayCohort !== stayCohortFilter) return false;

      if (activeFieldId === 'los_billing') {
        if (losBillingMode === 'los_outliers' && !row.evaluation.losOverAlos) return false;
        if (losBillingMode === 'remaining_alerts' && !row.evaluation.hasRemainingAlert)
          return false;
      }

      if (qualityFilter === 'copied_only' && row.dailyComparison.tag !== 'copied_from_yesterday') {
        return false;
      }
      if (qualityFilter === 'new_updated' && row.dailyComparison.tag !== 'new_updated') {
        return false;
      }
      if (qualityFilter === 'compat_alerts' && row.compatibility.status === 'compatible') {
        return false;
      }

      if (specialtyFilter !== 'all' && (row.record.specialty || 'Unspecified') !== specialtyFilter) {
        return false;
      }

      if (specialistFilter !== 'all' && row.documentingSpecialist !== specialistFilter) {
        return false;
      }

      if (dodFilter === 'newly_completed' && !row.wasNewlyCompletedToday) return false;
      if (dodFilter === 'still_blank' && !row.isCarriedOverBlank) return false;

      if (q) {
        const hay = [
          row.snapshotDate,
          row.record.bedNumber,
          row.record.patientName,
          row.documentingSpecialist,
          row.consultantName,
          row.record.specialty,
          row.record.icd10,
          row.record.drgDiagnosis,
          row.record.drg,
          row.displayValue,
          row.secondaryMeta,
          row.parsedBadge,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    report,
    tableScope,
    stayCohortFilter,
    activeFieldId,
    losBillingMode,
    qualityFilter,
    specialtyFilter,
    specialistFilter,
    dodFilter,
    search,
  ]);

  const sortedPatientRows = useMemo(() => {
    const rows = [...filteredPatientRows];
    rows.sort((a, b) => {
      let cmp = 0;
      switch (sortState.key) {
        case 'bed':
          cmp = compareBeds(a.record.bedNumber, b.record.bedNumber, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(
            a.record.specialty || 'Unspecified',
            b.record.specialty || 'Unspecified',
            sortState.direction
          );
          break;
        case 'patient':
          cmp = compareText(a.record.patientName, b.record.patientName, sortState.direction);
          break;
        case 'admission_date':
          cmp = compareDates(
            a.record.admissionDateNormalized || a.record.admissionDateRaw,
            b.record.admissionDateNormalized || b.record.admissionDateRaw,
            sortState.direction
          );
          break;
        case 'los':
          cmp = compareNumbers(a.record.sourceLos, b.record.sourceLos, sortState.direction);
          break;
        case 'specialist':
          cmp = compareText(
            a.documentingSpecialist,
            b.documentingSpecialist,
            sortState.direction,
            [UNASSIGNED_SPECIALIST_LABEL]
          );
          break;
        case 'consultant':
          cmp = compareText(a.consultantName, b.consultantName, sortState.direction);
          break;
        case 'status':
          cmp = compareStatusRank(
            getPatientRowStatusRank(a),
            getPatientRowStatusRank(b),
            sortState.direction
          );
          break;
      }
      if (cmp !== 0) return cmp;
      // Natural bed tie-breaker so rows stay cleanly ordered within any group
      const bedTie = compareBeds(a.record.bedNumber, b.record.bedNumber, 'asc');
      if (bedTie !== 0) return bedTie;
      return b.snapshotDate.localeCompare(a.snapshotDate);
    });
    return rows;
  }, [filteredPatientRows, sortState]);

  const specialtyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return counts;
    for (const row of sortedPatientRows) {
      const sp = cleanSortLabel(row.record.specialty) || 'Unspecified';
      counts.set(sp, (counts.get(sp) || 0) + 1);
    }
    return counts;
  }, [sortedPatientRows, sortState.key, showSpecialtyDividers]);

  if (!todaySnapshot || !overview) {
    return (
      <EmptyState
        message={
          isAr
            ? 'لا توجد بيانات إشغال أسرّة مرفوعة بعد — ارفع ملف إشغال الأسرّة اليومي لتفعيل لوحة التدقيق والرسوم البيانية فوراً.'
            : 'No Daily Bed Occupancy Excel sheet uploaded yet — upload a Bed Occupancy file to activate the 9-paper audit workspace and graphs.'
        }
        action={
          onFocusUploadPortal ? (
            <button
              type="button"
              onClick={onFocusUploadPortal}
              className="h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
            >
              {isAr ? 'رفع ملف إشغال الأسرّة' : 'Upload Daily Bed Occupancy'}
            </button>
          ) : undefined
        }
      />
    );
  }

  const primaryDocTabs = BED_FIELD_TABS.filter((tab) => tab.group === 'core_docs');
  const secondaryOpsTabs = BED_FIELD_TABS.filter((tab) => tab.group === 'clinical_ops');

  const handleTabSwitch = (nextTab: BedWorkspaceTabId) => {
    onSelectTab(nextTab);
    setStayCohortFilter('all');
    setSpecialtyFilter('all');
    setSpecialistFilter('all');
    setDodFilter('all');
    setQualityFilter('all');
    setSearch('');
  };

  const handleExportCurrentTable = () => {
    if (!report) return;
    exportRowsToCsv(
      sortedPatientRows.map((row) => ({
        SnapshotDate: row.snapshotDate,
        Field: report.field.excelColumn,
        VteStartRule: vteStartRule,
        Bed: row.record.bedNumber,
        Specialty: row.record.specialty,
        PatientName: row.record.patientName,
        AdmissionDate: row.record.admissionDateNormalized || row.record.admissionDateRaw || '',
        LOS: row.record.sourceLos ?? '',
        EliteALOS: row.record.eliteAlos ?? '',
        ICD10: row.record.icd10 || '',
        DRG: row.record.drg || '',
        DRGDiagnosis: row.record.drgDiagnosis || '',
        ResponsibleDocumentingSpecialist: row.documentingSpecialist,
        Consultant_ReferenceOnly: row.consultantName,
        PatientCohort:
          row.patientStayCohort === 'new_patient' ? 'New Patient (<24h)' : 'Old Patient (>24h)',
        AdmissionDay: row.isAdmissionDay ? 'Yes' : 'No',
        Status:
          row.status === 'complete'
            ? row.evaluation.isEpisodeUpgraded
              ? `Complete (Upgraded ${row.evaluation.resolvedOnDate || ''})`
              : 'Complete'
            : row.status === 'not_applicable'
            ? row.notApplicableReason === 'vte_next_day'
              ? 'Not Applicable (Starts Next Day)'
              : row.notApplicableReason === 'admission_day'
              ? 'Not Applicable (Admission Day)'
              : 'Not Applicable (No Operation)'
            : row.evaluation.dailyFreshness === 'outdated'
            ? `Outdated (Last: ${row.evaluation.lastUpdatedDate || 'No Date'})`
            : row.evaluation.dailyFreshness === 'never_written'
            ? formatNeverWrittenDateContext(
                row.snapshotDate,
                row.record.admissionDateNormalized || row.record.admissionDateRaw,
                'en'
              )
            : 'Blank / Unverified',
        DailyComparison:
          row.dailyComparison.tag === 'copied_from_yesterday'
            ? `Copied from Yesterday (${row.dailyComparison.similarityPct ?? 100}%)`
            : row.dailyComparison.tag === 'new_updated'
            ? 'New / Updated Info'
            : row.dailyComparison.tag,
        SimilarityPct: row.dailyComparison.similarityPct ?? '',
        CompatibilityStatus: row.compatibility.status,
        CompatibilityFlags: row.compatibility.flags.map((f) => f.titleEn).join(' | '),
        ExtractedTimestamp: row.evaluation.extractedTimestamp || '',
        NotePreview: row.displayValue,
      })),
      `ELITEComply_${report.field.id}_${trackingScope}_${todaySnapshot.date}.csv`
    );
  };

  // Top 4 KPI strip values depend on whether we are on Overview or an Individual Paper Tab
  const activeCompliancePct =
    activeTab === 'overview' ? overview.overallCompliancePct : report?.completePct ?? null;
  const activeTone = getComplianceToneClasses(activeCompliancePct, liveTarget);

  const activeTopSpecialty =
    activeTab === 'overview' ? overview.topSpecialty : report?.topSpecialty ?? null;
  const activeLowestSpecialty =
    activeTab === 'overview' ? overview.lowestSpecialty : report?.lowestSpecialty ?? null;
  const activeTopSpecialist =
    activeTab === 'overview' ? overview.topSpecialist : report?.topSpecialist ?? null;
  const activeLowestSpecialist =
    activeTab === 'overview' ? overview.lowestSpecialist : report?.lowestSpecialist ?? null;

  const isCumulative = trackingScope === 'cumulative' && effectiveSnapshots.length > 1;
  const recurringSpecialists = overview.specialistPerformance.filter(
    (s) => !s.isUnassigned && s.daysWithBlanks >= 2
  );
  const recurringSpecialties = overview.specialtyMatrix.filter((s) => s.daysWithBlanks >= 2);

  return (
    <div className="space-y-5">
      {/* 0. PROMINENT DAILY MISSING DOCUMENTATION ALERTS CENTER (HO · PN · VTE) */}
      <DailyMissingAlertsPanel
        overview={overview}
        lang={lang}
        onJumpToField={(fId) => handleTabSwitch(fId)}
      />

      {/* 1. TOP KPI STRIP — 4 Large, High-Contrast Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Compliance Rate % vs Target */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              {activeTab === 'overview'
                ? isCumulative
                  ? isAr
                    ? `الامتثال التراكمي (${overview.datesCovered.length} أيام)`
                    : `Cumulative Compliance (${overview.datesCovered.length}d)`
                  : isAr
                  ? 'نسبة الامتثال التوثيقي الإجمالية'
                  : 'Overall Documentation Compliance'
                : `${pickLang(lang, report!.field.shortLabelEn, report!.field.shortLabelAr)} ${
                    isAr ? '— الامتثال' : 'Compliance'
                  }`}
            </span>
            <span
              className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border whitespace-nowrap ${activeTone.badgeBg}`}
            >
              {isAr ? activeTone.labelAr : activeTone.labelEn}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div className={`text-3xl font-bold font-mono-data tracking-tight ${activeTone.text}`}>
              {fmtPct(activeCompliancePct)}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <span>{isAr ? 'المستهدف:' : 'Target:'}</span>
              <select
                value={liveTarget}
                onChange={(e) => setLiveTarget(Number(e.target.value))}
                className="h-6 px-1.5 rounded border border-slate-200 bg-slate-50 font-mono-data font-semibold text-[#0B1F3A] text-xs"
                aria-label={isAr ? 'المستهدف' : 'Target threshold'}
              >
                {[80, 85, 90, 95, 100].map((val) => (
                  <option key={val} value={val}>
                    {val}%
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${activeTone.bar}`}
                style={{ width: `${Math.min(100, Math.max(0, activeCompliancePct ?? 0))}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 font-mono-data flex items-center justify-between">
              <span>
                {activeTab === 'overview'
                  ? `${overview.totalCompletedChecks} / ${overview.totalEligibleChecks} checks`
                  : `${report!.completeCount} / ${report!.eligibleCount} eligible`}
              </span>
              <span>{isAr ? 'باستثناء غير المنطبق' : 'Excl. N/A'}</span>
            </div>
          </div>
        </div>

        {/* Card 2: Eligible vs Completed vs Blank / Unverified (+ N/A isolated) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-2.5">
          <div className="text-xs font-semibold text-slate-600">
            {activeTab === 'overview'
              ? isCumulative
                ? isAr
                  ? 'إجمالي حالات التنويم التراكمية'
                  : 'Collective Inpatient Volume'
                : isAr
                ? 'المنوّمون الفعليون وحالة التوثيق'
                : 'Core Inpatients & Audit Volume'
              : isAr
              ? 'المؤهلون مقابل المكتمل والفارغ'
              : 'Eligible vs. Completed vs. Blank'}
          </div>
          {activeTab === 'overview' ? (
            <>
              <div className="flex items-baseline gap-2.5">
                <span className="text-3xl font-bold font-mono-data text-[#0B1F3A]">
                  {overview.coreInpatientsCount}
                </span>
                <span className="text-xs text-slate-500">
                  {isCumulative
                    ? isAr
                      ? `سجل تنويم (${overview.datesCovered.length} أيام)`
                      : `Patient-Days (${overview.datesCovered.length}d)`
                    : isAr
                    ? 'منوّم فعلي'
                    : 'Active Core Inpatients'}
                </span>
              </div>
              <div className="text-xs text-slate-600 font-mono-data space-y-0.5">
                <div>
                  <span className="text-emerald-700 font-semibold">
                    {overview.totalCompletedChecks}
                  </span>{' '}
                  {isAr ? 'مكتمل' : 'Complete'} ·{' '}
                  <span className="text-amber-700 font-semibold">{overview.totalBlankChecks}</span>{' '}
                  {isAr ? 'فارغ' : 'Blank'} ·{' '}
                  <span className="text-slate-500">{overview.totalNotApplicableChecks} N/A</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {overview.admissionDayCount} {isAr ? 'يوم دخول' : 'Adm Day'} ·{' '}
                  {overview.surgicalCasesCount} {isAr ? 'جراحة' : 'Surgical'} ·{' '}
                  {overview.excludedCount} {isAr ? 'مستبعد' : 'Excluded'}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-3 font-mono-data">
                <div>
                  <span className="text-3xl font-bold text-[#0B1F3A]">{report!.eligibleCount}</span>
                  <span className="text-[11px] text-slate-500 ms-1">
                    {isAr ? 'مؤهل' : 'Eligible'}
                  </span>
                </div>
                <span className="text-slate-300">|</span>
                <div>
                  <span className="text-xl font-bold text-emerald-700">
                    {report!.completeCount}
                  </span>
                  <span className="text-[11px] text-emerald-700 ms-1">
                    {isAr ? 'مكتمل' : 'Done'}
                  </span>
                </div>
                <div>
                  <span className="text-xl font-bold text-amber-700">{report!.blankCount}</span>
                  <span className="text-[11px] text-amber-700 ms-1">
                    {isAr ? 'فارغ' : 'Blank'}
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-slate-500 font-mono-data space-y-0.5">
                {report!.isDailyFreshnessTracked && report!.blankCount > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-rose-700 font-semibold">
                      {isAr ? 'لم يُكتب:' : 'Never Written:'} {report!.neverWrittenCount}
                    </span>
                    <span>·</span>
                    <span className="text-amber-800 font-semibold">
                      {isAr ? 'قديم اليوم:' : 'Outdated:'} {report!.outdatedCount}
                    </span>
                  </div>
                )}
                {report!.isEpisodeDeduplicated && (
                  <div className="text-[#0D7377] font-semibold">
                    {isAr
                      ? 'تنويمات فريدة (دون تكرار بالأيام)'
                      : 'Unique Episodes (Deduplicated — No LOS Double-Count)'}
                    {report!.upgradedCount > 0
                      ? ` · +${report!.upgradedCount} ${isAr ? 'مرقّى' : 'Upgraded'}`
                      : ''}
                  </div>
                )}
                <div>
                  {isAr ? 'غير منطبق مستبعد من المقام:' : 'Not Applicable (excl.):'}{' '}
                  <strong className="text-slate-700">{report!.notApplicableCount}</strong>
                  {report!.admissionDayNaCount > 0 &&
                    ` (${report!.admissionDayNaCount} ${isAr ? 'يوم دخول' : 'Admission Day'})`}
                  {report!.noOperationNaCount > 0 &&
                    ` (${report!.noOperationNaCount} ${isAr ? 'بدون عملية' : 'No Op'})`}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Card 3: Day-over-Day Change (+/- %, Newly Resolved, Persistent 2+d Blanks) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              {isAr ? 'التغير اليومي (مقابل السابق)' : 'Day-over-Day Delta'}
            </span>
            <span className="text-[11px] font-mono-data text-slate-400">
              {overview.hasPreviousSnapshot ? `vs ${overview.yesterdayDate}` : overview.todayDate}
            </span>
          </div>

          {overview.hasPreviousSnapshot ? (
            <>
              <div className="flex items-baseline gap-2.5">
                {(() => {
                  const delta =
                    activeTab === 'overview'
                      ? overview.overallDeltaPct
                      : report?.dayOverDay.deltaPct ?? null;
                  return (
                    <span
                      className={`text-3xl font-bold font-mono-data ${
                        delta === null
                          ? 'text-slate-400'
                          : delta > 0.05
                          ? 'text-emerald-700'
                          : delta < -0.05
                          ? 'text-red-700'
                          : 'text-slate-700'
                      }`}
                    >
                      {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`}
                    </span>
                  );
                })()}
                <span className="text-xs text-slate-500 font-mono-data">
                  {isAr ? 'السابق:' : 'Prev:'}{' '}
                  {fmtPct(
                    activeTab === 'overview'
                      ? overview.yesterdayOverallPct
                      : report?.dayOverDay.yesterdayPct ?? null
                  )}
                </span>
              </div>
              <div className="text-xs font-mono-data flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="text-emerald-700 font-medium">
                  +
                  {activeTab === 'overview'
                    ? overview.totalNewlyResolvedCount
                    : report?.dayOverDay.newlyCompletedToday.length ?? 0}{' '}
                  {isAr ? 'أُغلقت' : 'Resolved'}
                </span>
                <span className="text-red-700 font-medium">
                  {activeTab === 'overview'
                    ? overview.totalPersistentTwoPlusDaysCount
                    : report?.dayOverDay.stillBlankTwoPlusDays.length ?? 0}{' '}
                  {isAr ? 'مستمرة +2 يوم' : 'Persistent 2+d'}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="text-xl font-semibold text-slate-400 font-mono-data">
                {isAr ? 'يوم واحد مرفوع' : '1 Day Loaded'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isAr
                  ? 'ارفع ملف إشغال أسرّة ليوم آخر لتفعيل الاتجاه اليومي والتتبع التراكمي.'
                  : 'Upload additional daily Bed Occupancy sheets for multi-day delta & cumulative trends.'}
              </div>
            </>
          )}
        </div>

        {/* Card 4: Top & Lowest Performing Specialty & Responsible Documenting Specialist */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-2">
          <div className="text-xs font-semibold text-slate-600">
            {isAr ? 'الأعلى والأدنى (التخصص والأخصائي)' : 'Top & Lowest (Unit & Specialist)'}
          </div>
          <div className="space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">
                <strong className="text-emerald-700">{isAr ? 'أعلى تخصص:' : 'Top Unit:'}</strong>{' '}
                {activeTopSpecialty ? activeTopSpecialty.name : '—'}
              </span>
              <span className="font-mono-data font-semibold text-emerald-700 shrink-0">
                {activeTopSpecialty ? `${activeTopSpecialty.compliancePct.toFixed(0)}%` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">
                <strong className="text-red-700">{isAr ? 'أدنى تخصص:' : 'Low Unit:'}</strong>{' '}
                {activeLowestSpecialty ? activeLowestSpecialty.name : '—'}
              </span>
              <span className="font-mono-data font-semibold text-red-700 shrink-0">
                {activeLowestSpecialty ? `${activeLowestSpecialty.compliancePct.toFixed(0)}%` : '—'}
              </span>
            </div>
            <div className="border-t border-slate-100 pt-1.5 flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">
                <strong className="text-[#0D7377]">{isAr ? 'أعلى أخصائي:' : 'Top Spec.:'}</strong>{' '}
                {activeTopSpecialist ? activeTopSpecialist.name : '—'}
              </span>
              <span className="font-mono-data font-semibold text-[#0D7377] shrink-0">
                {activeTopSpecialist ? `${activeTopSpecialist.compliancePct.toFixed(0)}%` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 truncate">
                <strong className="text-amber-700">{isAr ? 'أدنى أخصائي:' : 'Low Spec.:'}</strong>{' '}
                {activeLowestSpecialist ? activeLowestSpecialist.name : '—'}
              </span>
              <span className="font-mono-data font-semibold text-amber-700 shrink-0">
                {activeLowestSpecialist ? `${activeLowestSpecialist.compliancePct.toFixed(0)}%` : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. CLEAN HORIZONTAL TAB BAR + SPECIALIST GOVERNANCE NOTE + DAILY/CUMULATIVE TOGGLE */}
      <div className="bg-white border border-slate-200 rounded-lg px-3 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-teal-50 border border-teal-200 text-[#0D7377] font-medium text-[11px]">
              <UserCheck className="w-3.5 h-3.5" />
              <span>
                {isAr
                  ? 'التقييم حصراً على الأخصائي الموثِّق المسؤول (الاستشاري مرجع فقط)'
                  : 'Scored by Responsible Documenting Specialist (Consultant = Reference Only)'}
              </span>
            </span>

            {onChangeTrackingScope && (
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => onChangeTrackingScope('daily')}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                    trackingScope === 'daily'
                      ? 'bg-[#0B1F3A] text-white font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {isAr ? `يومي (${todaySnapshot.date})` : `Daily (${todaySnapshot.date})`}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTrackingScope('cumulative')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                    trackingScope === 'cumulative'
                      ? 'bg-[#0D7377] text-white font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <CalendarRange className="w-3 h-3" />
                  <span>
                    {isAr
                      ? `تراكمي جماعي (${effectiveSnapshots.length} أيام)`
                      : `Collective & Cumulative (${effectiveSnapshots.length}d)`}
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-500 font-mono-data">
            {isCumulative
              ? `${overview.datesCovered[overview.datesCovered.length - 1]} → ${overview.datesCovered[0]}`
              : todaySnapshot.date}{' '}
            · {overview.coreInpatientsCount} {isAr ? 'سجل فعلي' : 'Core Rows'}
          </div>
        </div>

        {/* One-Click Horizontal Tab Bar for Overview + All Documentation Papers */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => handleTabSwitch('overview')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 border ${
              activeTab === 'overview'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{isAr ? 'نظرة عامة والرسوم' : 'Overview & Graphs'}</span>
          </button>

          <span className="h-5 w-px bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />

          {/* 9 Core Documentation Paper Tabs */}
          {primaryDocTabs.map((tab) => {
            const tabRep = overview.docReports[tab.id];
            const isActive = activeTab === tab.id;
            const pct = tabRep?.completePct ?? null;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabSwitch(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 border ${
                  isActive
                    ? 'bg-[#0D7377] text-white border-[#0D7377] font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium'
                }`}
              >
                <span>{isAr ? tab.shortLabelAr : tab.labelEn}</span>
                {tab.id !== 'operations' ? (
                  <span
                    className={`font-mono-data text-[11px] ${
                      isActive
                        ? 'text-teal-100'
                        : pct === null
                        ? 'text-slate-400'
                        : pct >= liveTarget
                        ? 'text-emerald-700'
                        : pct >= liveTarget - 15
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                  >
                    {pct !== null ? `${pct.toFixed(0)}%` : 'N/A'}
                  </span>
                ) : (
                  <span
                    className={`font-mono-data text-[11px] ${
                      isActive ? 'text-teal-100' : 'text-slate-500'
                    }`}
                  >
                    {tabRep?.completeCount ?? 0}
                  </span>
                )}
              </button>
            );
          })}

          <span className="h-5 w-px bg-slate-200 mx-0.5 shrink-0" aria-hidden="true" />

          {/* Secondary Coding & Billing Tabs */}
          {secondaryOpsTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabSwitch(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 border ${
                  isActive
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] font-semibold'
                    : 'bg-slate-50/70 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{isAr ? tab.shortLabelAr : tab.shortLabelEn}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* VIEW A: OVERVIEW & GRAPHS                                           */}
      {/* =================================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Day-over-Day Copy-Paste, Clinical Compatibility & VTE Timing Governance Strip */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-50/70 border border-slate-200/80 rounded-md p-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  {isAr ? 'ملاحظات جديدة / محدَّثة' : 'New / Updated Notes'}
                </div>
                <div className="text-xl font-bold font-mono-data text-emerald-700 mt-0.5">
                  {overview.totalNewUpdatedNotesCount}
                </div>
              </div>
              <Sparkles className="w-5 h-5 text-emerald-600 shrink-0" />
            </div>

            <button
              type="button"
              onClick={() => {
                handleTabSwitch('handover');
                setQualityFilter('copied_only');
              }}
              className={`text-start border rounded-md p-3 flex items-center justify-between gap-2 transition-colors ${
                overview.totalCopiedNotesCount > 0
                  ? 'bg-amber-50/70 border-amber-300 hover:bg-amber-50'
                  : 'bg-slate-50/70 border-slate-200/80 hover:bg-slate-100'
              }`}
            >
              <div>
                <div className="text-[11px] font-medium text-slate-600">
                  {isAr ? 'منسوخ من الأمس (>85%)' : 'Copied from Yesterday (>85%)'}
                </div>
                <div
                  className={`text-xl font-bold font-mono-data mt-0.5 ${
                    overview.totalCopiedNotesCount > 0 ? 'text-amber-800' : 'text-slate-600'
                  }`}
                >
                  {overview.totalCopiedNotesCount}
                </div>
              </div>
              <Copy
                className={`w-5 h-5 shrink-0 ${
                  overview.totalCopiedNotesCount > 0 ? 'text-amber-600' : 'text-slate-400'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                handleTabSwitch('diagnosis');
                setQualityFilter('compat_alerts');
              }}
              className={`text-start border rounded-md p-3 flex items-center justify-between gap-2 transition-colors ${
                overview.totalCompatibilityFlaggedPatients > 0
                  ? 'bg-red-50/70 border-red-200 hover:bg-red-50'
                  : 'bg-slate-50/70 border-slate-200/80 hover:bg-slate-100'
              }`}
            >
              <div>
                <div className="text-[11px] font-medium text-slate-600">
                  {isAr ? 'تنبيهات توافق الحالة السريرية' : 'Condition Compatibility Alerts'}
                </div>
                <div
                  className={`text-xl font-bold font-mono-data mt-0.5 ${
                    overview.totalCompatibilityFlaggedPatients > 0
                      ? 'text-red-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {overview.totalCompatibilityFlaggedPatients}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({overview.totalCompatibilityFlagsCount} {isAr ? 'تنبيه' : 'flags'})
                  </span>
                </div>
              </div>
              <ShieldAlert
                className={`w-5 h-5 shrink-0 ${
                  overview.totalCompatibilityFlaggedPatients > 0
                    ? 'text-red-600'
                    : 'text-emerald-600'
                }`}
              />
            </button>

            <div className="bg-teal-50/50 border border-teal-200/80 rounded-md p-3 flex flex-col justify-between gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#0D7377] inline-flex items-center gap-1">
                  <Settings2 className="w-3.5 h-3.5" />
                  {isAr ? 'قاعدة بدء VTE' : 'VTE Timing Rule'}
                </span>
                {onChangeVteStartRule && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeVteStartRule(
                        vteStartRule === 'next_day' ? 'admission_day' : 'next_day'
                      )
                    }
                    className="text-[10px] font-semibold text-[#0B1F3A] underline hover:text-[#0D7377]"
                  >
                    {isAr ? 'تبديل' : 'Switch'}
                  </button>
                )}
              </div>
              <div className="text-xs font-semibold text-[#0B1F3A]">
                {vteStartRule === 'next_day'
                  ? isAr
                    ? 'أمس (دخول سابق) · اليوم (دخول حديث)'
                    : 'Yesterday (Prior Adm) · Today (Recent Adm)'
                  : isAr
                  ? 'اليوم فقط (جميع المنوّمين)'
                  : 'Today Only (All Inpatients)'}
              </div>
            </div>
          </div>

          {/* Dedicated KPI Summary Grid for Every Documentation Paper */}
          <SectionCard
            title={
              isAr
                ? 'بطاقات مؤشرات الأداء المستقلة لكل ورقة توثيقية (8 أوراق)'
                : 'Dedicated KPI Summary by Documentation Paper (8 Scored Papers)'
            }
            subtitle={
              isAr
                ? 'انقر على أي بطاقة لفتح تبويب الورقة مع رسومها البيانية وجدول المرضى الكامل'
                : 'Click any paper card to open its standalone tab with dedicated KPIs, interactive graphs & patient audit table'
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {overview.scoredDocSummaries.map((docRep) => {
                const tone = getComplianceToneClasses(docRep.completePct, liveTarget);
                return (
                  <button
                    key={docRep.field.id}
                    type="button"
                    onClick={() => handleTabSwitch(docRep.field.id)}
                    className="text-start bg-slate-50/50 hover:bg-white border border-slate-200 hover:border-[#0D7377] rounded-lg p-4 transition-colors flex flex-col justify-between gap-3 group"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold text-[#0B1F3A] group-hover:text-[#0D7377]">
                          {pickLang(lang, docRep.field.labelEn, docRep.field.labelAr)}
                        </div>
                        <DeltaBadge delta={docRep.dayOverDay.deltaPct} />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pickLang(lang, docRep.field.frequencyEn, docRep.field.frequencyAr)}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between">
                        <span className={`text-2xl font-bold font-mono-data ${tone.text}`}>
                          {fmtPct(docRep.completePct)}
                        </span>
                        <span className="text-xs font-mono-data text-slate-600">
                          {docRep.completeCount}/{docRep.eligibleCount}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${tone.bar}`}
                          style={{
                            width: `${Math.min(100, Math.max(0, docRep.completePct ?? 0))}%`,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono-data bg-white border border-slate-200/70 rounded px-2 py-0.5">
                        <span className="text-slate-500">
                          {isAr ? 'بدون الجدد (<24س):' : 'Excl. New (<24h):'}
                        </span>
                        <span className="font-semibold text-[#0B1F3A]">
                          {fmtPct(docRep.completePctExclNew)}{' '}
                          <span className="font-normal text-slate-400">
                            ({docRep.completeExclNewCount}/{docRep.eligibleExclNewCount})
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono-data text-slate-500">
                        <span className={docRep.blankCount > 0 ? 'text-amber-800 font-medium' : ''}>
                          {docRep.isDailyFreshnessTracked
                            ? isAr
                              ? `لم يُكتب ${docRep.neverWrittenCount} · منتهي ${docRep.outdatedCount}`
                              : `Never ${docRep.neverWrittenCount} · Outdated ${docRep.outdatedCount}`
                            : `${isAr ? 'ناقص:' : 'Missing:'} ${docRep.blankCount}`}
                        </span>
                        <span>
                          {docRep.isEpisodeDeduplicated
                            ? isAr
                              ? 'فريد'
                              : 'Unique Ep.'
                            : `${isAr ? 'غير منطبق:' : 'N/A:'} ${docRep.notApplicableCount}`}
                        </span>
                      </div>
                      {docRep.blankCount > 0 && (
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono-data pt-1 border-t border-slate-200/60">
                          <span className="text-sky-700">
                            {isAr ? 'جديد (<24س):' : 'New (<24h):'}{' '}
                            <strong>{docRep.missingNewPatientCount}</strong>
                          </span>
                          <span
                            className={
                              docRep.missingOldPatientCount > 0
                                ? 'text-rose-700 font-semibold'
                                : 'text-slate-500'
                            }
                          >
                            {isAr ? 'قديم (>24س):' : 'Old (>24h):'}{' '}
                            <strong>{docRep.missingOldPatientCount}</strong>
                          </span>
                        </div>
                      )}
                      {docRep.upgradedCount > 0 && (
                        <div className="text-[10px] font-semibold text-teal-700 flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          {isAr
                            ? `+${docRep.upgradedCount} مكتمل في رفع لاحق`
                            : `+${docRep.upgradedCount} upgraded via later upload`}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-slate-200/80 pt-2 text-[11px] text-slate-500 space-y-0.5">
                      <div className="truncate">
                        <span className="text-emerald-700 font-medium">
                          {isAr ? 'أعلى تخصص:' : 'Top Unit:'}
                        </span>{' '}
                        {docRep.topSpecialty
                          ? `${docRep.topSpecialty.name} (${docRep.topSpecialty.compliancePct.toFixed(0)}%)`
                          : '—'}
                      </div>
                      <div className="truncate">
                        <span className="text-red-700 font-medium">
                          {isAr ? 'أدنى تخصص:' : 'Low Unit:'}
                        </span>{' '}
                        {docRep.lowestSpecialty
                          ? `${docRep.lowestSpecialty.name} (${docRep.lowestSpecialty.compliancePct.toFixed(0)}%)`
                          : '—'}
                      </div>
                      {(docRep.lowestSpecialist || docRep.topSpecialist) && (
                        <div className="truncate text-slate-400">
                          {isAr ? 'الأخصائي:' : 'Specialist:'}{' '}
                          {docRep.lowestSpecialist
                            ? `${docRep.lowestSpecialist.name} (${docRep.lowestSpecialist.compliancePct.toFixed(0)}%)`
                            : docRep.topSpecialist?.name}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </SectionCard>

          {/* 4 Interactive Documentation Graphs (Specialist-Only + Daily Trend) */}
          <DocumentationGraphsPanel
            overview={overview}
            lang={lang}
            onSelectDocTab={(fId) => handleTabSwitch(fId)}
            onUploadSecondDay={onFocusUploadPortal}
          />

          {/* Full Admitted Patients (Bed Occupancy) Table with Date of Admission */}
          <AllAdmittedPatientsTable
            snapshot={todaySnapshot}
            yesterdaySnapshot={yesterdaySnapshot}
            vteStartRule={vteStartRule}
            targetPct={liveTarget}
            lang={lang}
            onJumpToPaper={(fId) => handleTabSwitch(fId)}
          />

          {/* Collective & Cumulative Multi-Day Recurring Gaps Highlight */}
          {isCumulative && (recurringSpecialists.length > 0 || recurringSpecialties.length > 0) && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <SectionCard
                title={
                  isAr
                    ? `فجوات التخصصات المتكررة عبر عدة أيام (${recurringSpecialties.length})`
                    : `Recurring Multi-Day Specialty Gaps (${recurringSpecialties.length})`
                }
                subtitle={
                  isAr
                    ? `التخصصات التي سجلت أوراقاً فارغة في يومين أو أكثر عبر ${overview.datesCovered.length} أيام`
                    : `Specialties with blank documentation across 2+ uploaded days (${overview.datesCovered.length}d cumulative)`
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">{isAr ? 'التخصص' : 'Specialty'}</th>
                        <th className="py-2 px-2 text-end">{isAr ? 'أيام الفجوات' : 'Days w/ Blanks'}</th>
                        <th className="py-2 px-2 text-end">{isAr ? 'إجمالي الفارغ' : 'Total Blanks'}</th>
                        <th className="py-2 ps-2 text-start w-36">{isAr ? 'الامتثال' : 'Compliance'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recurringSpecialties.slice(0, 8).map((s) => (
                        <tr key={s.specialty}>
                          <td className="py-2 pe-3 font-medium text-[#0B1F3A]">{s.specialty}</td>
                          <td className="py-2 px-2 text-end font-mono-data text-red-700 font-semibold">
                            {s.daysWithBlanks}/{overview.datesCovered.length}d
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data text-amber-800">
                            {s.blankChecks}
                          </td>
                          <td className="py-2 ps-2">
                            <ComplianceBar pct={s.overallPct} target={liveTarget} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>

              <SectionCard
                title={
                  isAr
                    ? `الأخصائيون ذوو الفجوات المتكررة (${recurringSpecialists.length})`
                    : `Recurring Multi-Day Specialist Gaps (${recurringSpecialists.length})`
                }
                subtitle={
                  isAr
                    ? 'الأخصائيون الموثِّقون ذوو الأوراق الفارغة في يومين أو أكثر'
                    : 'Responsible Documenting Specialists with blank papers across 2+ uploaded days'
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">
                          {isAr ? 'الأخصائي الموثِّق' : 'Responsible Specialist'}
                        </th>
                        <th className="py-2 px-2 text-end">{isAr ? 'أيام الفجوات' : 'Days w/ Blanks'}</th>
                        <th className="py-2 px-2 text-end">{isAr ? 'الفارغ' : 'Blank'}</th>
                        <th className="py-2 ps-2 text-start w-36">{isAr ? 'الامتثال' : 'Compliance'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {recurringSpecialists.slice(0, 8).map((sp) => (
                        <tr key={sp.name}>
                          <td className="py-2 pe-3">
                            <div className="font-medium text-[#0B1F3A]">{sp.name}</div>
                            <div className="text-[10px] text-slate-400">
                              {sp.specialties.join(' · ')}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data text-red-700 font-semibold">
                            {sp.daysWithBlanks}/{sp.daysActive}d
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data text-amber-800">
                            {sp.blankDocs}
                          </td>
                          <td className="py-2 ps-2">
                            <ComplianceBar pct={sp.compliancePct} target={liveTarget} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW B: INDIVIDUAL DOCUMENTATION PAPER STANDALONE AUDIT WORKSPACE   */}
      {/* =================================================================== */}
      {activeTab !== 'overview' && report && (
        <div className="space-y-5">
          {/* Frequency Rule & Column Description Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-[#0B1F3A] flex flex-wrap items-center gap-2">
                <span>{pickLang(lang, report.field.labelEn, report.field.labelAr)}</span>
                <span className="text-slate-400 font-normal">·</span>
                <span className="text-[#0D7377] font-medium">
                  {pickLang(lang, report.field.frequencyEn, report.field.frequencyAr)}
                </span>
              </div>
              <div className="text-slate-600">
                {pickLang(lang, report.field.subtitleEn, report.field.subtitleAr)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(activeFieldId === 'vte_data' || activeFieldId === 'vte_summary') &&
                onChangeVteStartRule && (
                  <div className="inline-flex items-center bg-white p-0.5 rounded-md border border-teal-200">
                    <button
                      type="button"
                      onClick={() => onChangeVteStartRule('next_day')}
                      className={`px-2.5 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                        vteStartRule === 'next_day'
                          ? 'bg-[#0D7377] text-white font-semibold'
                          : 'text-slate-600 hover:text-[#0B1F3A]'
                      }`}
                    >
                      {isAr
                        ? 'أمس (دخول سابق) / اليوم (حديث)'
                        : 'Yesterday (Prior) / Today (Recent)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeVteStartRule('admission_day')}
                      className={`px-2.5 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                        vteStartRule === 'admission_day'
                          ? 'bg-[#0B1F3A] text-white font-semibold'
                          : 'text-slate-600 hover:text-[#0B1F3A]'
                      }`}
                    >
                      {isAr ? 'اليوم فقط (الكل)' : 'Today Only (All)'}
                    </button>
                  </div>
                )}
              {report.isDailyFreshnessTracked && (
                <div className="text-[11px] font-mono-data bg-white border border-slate-200 rounded px-2.5 py-1 flex items-center gap-2">
                  <span className="text-rose-700 font-semibold">
                    {isAr ? 'لم يُكتب:' : 'Never Written:'} {report.neverWrittenCount}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="text-amber-800 font-semibold">
                    {isAr ? 'منتهي / غير محدَّث:' : 'Outdated:'} {report.outdatedCount}
                  </span>
                </div>
              )}
              <div className="text-[11px] font-mono-data bg-white border border-teal-200 rounded px-2.5 py-1 flex items-center gap-1.5">
                <span className="text-[#0D7377] font-sans font-medium">
                  {isAr ? 'بدون الجدد (<24س):' : 'Excl. New (<24h):'}
                </span>
                <strong className="text-[#0B1F3A]">{fmtPct(report.completePctExclNew)}</strong>
                <span className="text-slate-400">
                  ({report.completeExclNewCount}/{report.eligibleExclNewCount})
                </span>
              </div>
              {report.blankCount > 0 && (
                <div className="text-[11px] font-mono-data bg-white border border-slate-200 rounded px-2.5 py-1 flex items-center gap-2">
                  <span className="text-slate-500 font-sans">
                    {isAr ? 'الناقص:' : 'Missing:'}
                  </span>
                  <span className="text-sky-700 font-semibold">
                    {isAr ? 'جديد (<24س)' : 'New (<24h)'} {report.missingNewPatientCount}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-rose-700 font-semibold">
                    {isAr ? 'قديم (>24س)' : 'Old (>24h)'} {report.missingOldPatientCount}
                  </span>
                </div>
              )}
              {report.copiedFromYesterdayCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setQualityFilter((prev) => (prev === 'copied_only' ? 'all' : 'copied_only'))
                  }
                  className="text-[11px] font-semibold text-amber-900 bg-amber-100 border border-amber-300 rounded px-2.5 py-1 inline-flex items-center gap-1 hover:bg-amber-200/70"
                >
                  <Copy className="w-3 h-3" />
                  <span>
                    {isAr
                      ? `منسوخ من الأمس (>85%): ${report.copiedFromYesterdayCount}`
                      : `Copied >85%: ${report.copiedFromYesterdayCount}`}
                  </span>
                </button>
              )}
              {report.isEpisodeDeduplicated && (
                <div className="text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded px-2.5 py-1">
                  {isAr
                    ? `تراكمي موحد: ${report.eligibleCount} حالة فريدة (بدون تكرار)`
                    : `Cumulative Deduplicated: ${report.eligibleCount} Unique Episode(s)`}
                  {report.upgradedCount > 0
                    ? ` · +${report.upgradedCount} ${isAr ? 'مرقّى' : 'Upgraded'}`
                    : ''}
                </div>
              )}
              {report.notApplicableCount > 0 && (
                <div className="text-[11px] font-mono-data text-slate-600 bg-white border border-slate-200 rounded px-2.5 py-1">
                  {report.vteNextDayNaCount > 0
                    ? `${report.vteNextDayNaCount} ${
                        isAr
                          ? 'يوم دخول مستبعد (VTE يبدأ اليوم التالي)'
                          : 'Admission Day excluded (VTE starts Next Day)'
                      }`
                    : report.admissionDayNaCount > 0
                    ? `${report.admissionDayNaCount} ${
                        isAr ? 'يوم دخول مستبعد من المقام' : 'Admission Day (LOS=0) excluded'
                      }`
                    : `${report.noOperationNaCount} ${
                        isAr ? 'حالة بدون عملية مستبعدة' : 'No-Operation cases excluded'
                      }`}
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Diagnosis, DRG, LOS vs Elite ALOS & Compatibility Insights Strip */}
          {activeFieldId === 'diagnosis' && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <div className="text-slate-500">
                  {isAr ? 'رموز ICD-10 صالحة' : 'Valid ICD-10 Codes'}
                </div>
                <div className="text-lg font-bold font-mono-data text-emerald-700">
                  {report.insights.validIcd10Count}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  {isAr ? 'ICD-10 غير محدد' : 'Unspecified ICD-10'}
                </div>
                <div className="text-lg font-bold font-mono-data text-amber-700">
                  {report.insights.unspecifiedIcd10Count}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  {isAr ? 'تجاوز LOS > Elite ALOS' : 'LOS > Elite ALOS Outliers'}
                </div>
                <div className="text-lg font-bold font-mono-data text-red-700">
                  {report.insights.losOutlierCount}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  {isAr ? 'متوسط فرق الإقامة' : 'Avg LOS Variance'}
                </div>
                <div className="text-lg font-bold font-mono-data text-[#0B1F3A]">
                  {report.insights.avgLosVariance !== null
                    ? `${report.insights.avgLosVariance > 0 ? '+' : ''}${report.insights.avgLosVariance.toFixed(1)}d`
                    : '—'}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setQualityFilter((prev) => (prev === 'compat_alerts' ? 'all' : 'compat_alerts'))
                }
                className="text-start hover:bg-red-50/50 rounded p-1 -m-1 transition-colors"
              >
                <div className="text-slate-500">
                  {isAr ? 'تنبيهات توافق الحالة' : 'Compatibility Alerts'}
                </div>
                <div
                  className={`text-lg font-bold font-mono-data ${
                    report.compatibilityFlaggedCount > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {report.compatibilityFlaggedCount}
                </div>
              </button>
            </div>
          )}

          {/* Dedicated Interactive Charts for THIS Documentation Paper */}
          <SingleDocumentGraphsStrip report={report} overview={overview} lang={lang} />

          {/* Structured Column Clinical Insights (VTE / SBAR / Author / Meds / OR Notes) */}
          {activeFieldId === 'vte_summary' && report.completeCount > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <div className="text-slate-500">
                  {isAr ? 'خطورة عالية / عالية جداً' : 'High / Very High Risk'}
                </div>
                <div className="text-lg font-bold font-mono-data text-red-700">
                  {report.insights.vteHigh + report.insights.vteVeryHigh}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isAr ? 'خطورة متوسطة' : 'Moderate Risk'}</div>
                <div className="text-lg font-bold font-mono-data text-amber-700">
                  {report.insights.vteModerate}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isAr ? 'خطورة منخفضة' : 'Low Risk'}</div>
                <div className="text-lg font-bold font-mono-data text-emerald-700">
                  {report.insights.vteLow}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isAr ? 'متوسط درجة VTE' : 'Avg VTE Score'}</div>
                <div className="text-lg font-bold font-mono-data text-[#0B1F3A]">
                  {report.insights.vteAvgScore !== null
                    ? report.insights.vteAvgScore.toFixed(1)
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  {isAr ? 'أخصائي مستخرج' : 'Specialist Extracted'}
                </div>
                <div className="text-lg font-bold font-mono-data text-[#0D7377]">
                  {report.insights.withAuthorCount}
                </div>
              </div>
            </div>
          )}

          {activeFieldId === 'handover' && report.completeCount > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <div className="text-slate-500">
                  {isAr ? 'SBAR مكتمل (4/4)' : 'Complete SBAR (4/4)'}
                </div>
                <div className="text-lg font-bold font-mono-data text-emerald-700">
                  {report.insights.sbarComplete}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isAr ? 'SBAR جزئي' : 'Partial SBAR'}</div>
                <div className="text-lg font-bold font-mono-data text-amber-700">
                  {report.insights.sbarPartial}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{isAr ? 'نص غير مهيكل' : 'Unstructured'}</div>
                <div className="text-lg font-bold font-mono-data text-slate-600">
                  {report.insights.sbarUnstructured}
                </div>
              </div>
              <div className="col-span-2 flex items-center gap-3 font-mono-data text-slate-700">
                <span>
                  S: <strong>{report.insights.sbarHasS}</strong>
                </span>
                <span>
                  B: <strong>{report.insights.sbarHasB}</strong>
                </span>
                <span>
                  A: <strong>{report.insights.sbarHasA}</strong>
                </span>
                <span>
                  R: <strong>{report.insights.sbarHasR}</strong>
                </span>
              </div>
            </div>
          )}

          {(activeFieldId === 'initial_assessment' || activeFieldId === 'progress_notes') &&
            report.completeCount > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <span>
                  {isAr ? 'أخصائي موثِّق مستخرج:' : 'Responsible Specialist Extracted:'}{' '}
                  <strong className="font-mono-data text-[#0D7377]">
                    {report.insights.withAuthorCount}/{report.completeCount}
                  </strong>
                </span>
                <span>
                  {isAr ? 'طابع زمني مستخرج:' : 'Timestamp Extracted:'}{' '}
                  <strong className="font-mono-data text-[#0B1F3A]">
                    {report.insights.withTimestampCount}/{report.completeCount}
                  </strong>
                </span>
                <span>
                  {isAr ? 'موثِّق + وقت معاً:' : 'Complete Author + Timestamp:'}{' '}
                  <strong className="font-mono-data text-emerald-700">
                    {report.insights.withBothAuthorAndTs}
                  </strong>
                </span>
              </div>
            )}

          {activeFieldId === 'medication_names' && report.completeCount > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <span>
                {isAr ? 'متوسط الأدوية لكل مريض:' : 'Avg Meds / Patient:'}{' '}
                <strong className="font-mono-data text-[#0B1F3A]">
                  {report.insights.avgMedCount !== null
                    ? report.insights.avgMedCount.toFixed(1)
                    : '—'}
                </strong>
              </span>
              <span>
                {isAr ? 'أدوية عالية الخطورة:' : 'High-Alert Meds:'}{' '}
                <strong className="font-mono-data text-red-700">
                  {report.insights.highAlertMedCases}
                </strong>
              </span>
              <span>
                {isAr ? 'مضادات التخثر:' : 'Anticoagulants:'}{' '}
                <strong className="font-mono-data text-[#0D7377]">
                  {report.insights.anticoagulantCases}
                </strong>
              </span>
              <span>
                {isAr ? 'مضادات حيوية:' : 'Antibiotics:'}{' '}
                <strong className="font-mono-data text-amber-700">
                  {report.insights.antibioticCases}
                </strong>
              </span>
            </div>
          )}

          {/* Deep OR Notes 5-Element Quality & Missing Alerts */}
          {activeFieldId === 'or_notes' && report.insights.orNotesDeep && (
            <div className="space-y-4">
              {report.insights.orNotesDeep.missingNotesCount > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs text-red-900 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>
                      <strong>
                        {report.insights.orNotesDeep.missingNotesCount}{' '}
                        {isAr
                          ? 'حالة جراحية بدون تقرير عملية!'
                          : 'Surgical Case(s) Missing OR Notes!'}
                      </strong>{' '}
                      {isAr
                        ? 'حقل العمليات مسجل بينما تقرير العملية فارغ.'
                        : 'Operations field is populated while OR Notes is blank.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTableScope('blank_only')}
                    className="h-7 px-3 text-xs font-medium bg-red-700 hover:bg-red-800 text-white rounded"
                  >
                    {isAr ? 'عرض الحالات الناقصة فقط' : 'Filter Missing OR Notes'}
                  </button>
                </div>
              )}

              <SectionCard
                title={
                  isAr
                    ? 'تدقيق جودة تقارير العمليات (5 عناصر جراحية إلزامية)'
                    : '5-Element Operative Note Quality Audit'
                }
                subtitle={
                  report.insights.orNotesDeep.avgQualityPct !== null
                    ? `${
                        isAr ? 'متوسط جودة التقارير المكتوبة:' : 'Average Written OR Note Quality:'
                      } ${report.insights.orNotesDeep.avgQualityPct.toFixed(1)}%`
                    : isAr
                    ? 'لا توجد تقارير عمليات مكتوبة للتقييم'
                    : 'No written OR Notes available to score'
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {report.insights.orNotesDeep.elementRates.map((el) => (
                    <div
                      key={el.key}
                      className="border border-slate-200 rounded-md p-3 bg-slate-50/50 space-y-1.5"
                    >
                      <div className="text-xs font-medium text-[#0B1F3A]">
                        {pickLang(lang, el.labelEn, el.labelAr)}
                      </div>
                      <div className="flex items-baseline justify-between font-mono-data">
                        <span className="text-lg font-bold text-[#0D7377]">{fmtPct(el.pct)}</span>
                        <span className="text-[11px] text-slate-500">
                          {el.presentCount}/{el.applicableCount}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          )}

          {/* 3. COMPACT, FULL-WIDTH PATIENT TABLE + ONE-CLICK FILTERS */}
          <SectionCard
            title={`${pickLang(lang, report.field.labelEn, report.field.labelAr)} — ${
              isAr ? 'جدول تدقيق المرضى' : 'Patient Audit Table'
            } (${filteredPatientRows.length})`}
            subtitle={
              isAr
                ? 'انقر على أي صف لفتح بطاقة المعاينة الجانبية وقراءة كافة الملاحظات كاملة.'
                : 'Click any row to open the Slide-Over Quick Preview Drawer with full uncropped notes, Responsible Specialist & Consultant (Reference).'
            }
            rightSlot={
              <button
                type="button"
                onClick={handleExportCurrentTable}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير CSV' : 'Export CSV'}</span>
              </button>
            }
          >
            {/* Compact Filter Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setTableScope('eligible')}
                    className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                      tableScope === 'eligible'
                        ? 'bg-white text-[#0B1F3A] font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {isAr
                      ? `جميع المؤهلين (${report.eligibleCount})`
                      : `All Eligible (${report.eligibleCount})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTableScope('blank_only')}
                    className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                      tableScope === 'blank_only'
                        ? 'bg-amber-600 text-white font-semibold shadow-xs'
                        : 'text-amber-800 hover:text-amber-950'
                    }`}
                  >
                    {isAr
                      ? `الفارغ / الناقص فقط (${report.blankCount})`
                      : `Show Missing / Blank Only (${report.blankCount})`}
                  </button>
                  {report.notApplicableCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setTableScope('all_with_na')}
                      className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                        tableScope === 'all_with_na'
                          ? 'bg-slate-700 text-white font-semibold shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isAr
                        ? `الكل شامل N/A (${report.totalCoreInpatients})`
                        : `All incl. N/A (${report.totalCoreInpatients})`}
                    </button>
                  )}
                </div>

                {/* New (<24h) vs Old (>24h) Patient Cohort Filter */}
                <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setStayCohortFilter('all')}
                    className={`px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                      stayCohortFilter === 'all'
                        ? 'bg-white text-[#0B1F3A] font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {isAr ? 'كل المرضى' : 'All Stay'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setStayCohortFilter((prev) =>
                        prev === 'old_patient' ? 'all' : 'old_patient'
                      )
                    }
                    className={`px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                      stayCohortFilter === 'old_patient'
                        ? 'bg-rose-700 text-white font-semibold shadow-xs'
                        : 'text-rose-800 hover:text-rose-950'
                    }`}
                  >
                    {isAr ? 'قديم (>24س)' : 'Old (>24h)'}
                    {report.missingOldPatientCount > 0 && tableScope === 'blank_only'
                      ? ` (${report.missingOldPatientCount})`
                      : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setStayCohortFilter((prev) =>
                        prev === 'new_patient' ? 'all' : 'new_patient'
                      )
                    }
                    className={`px-2.5 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                      stayCohortFilter === 'new_patient'
                        ? 'bg-sky-700 text-white font-semibold shadow-xs'
                        : 'text-sky-800 hover:text-sky-950'
                    }`}
                  >
                    {isAr ? 'جديد (<24س)' : 'New (<24h)'}
                    {report.missingNewPatientCount > 0 && tableScope === 'blank_only'
                      ? ` (${report.missingNewPatientCount})`
                      : ''}
                  </button>
                </div>

                {activeFieldId === 'los_billing' && (
                  <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                    {(
                      [
                        { id: 'all', label: isAr ? 'الكل' : 'All' },
                        {
                          id: 'los_outliers',
                          label: `LOS > ALOS (${report.insights.losOutlierCount})`,
                        },
                        {
                          id: 'remaining_alerts',
                          label: `Remaining > 0 (${report.insights.remainingBalanceAlertCount})`,
                        },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setLosBillingMode(m.id)}
                        className={`px-2.5 py-1 text-xs rounded whitespace-nowrap ${
                          losBillingMode === m.id
                            ? 'bg-white text-[#0B1F3A] font-medium shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}

                {(report.copiedFromYesterdayCount > 0 || report.compatibilityFlaggedCount > 0) && (
                  <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setQualityFilter('all')}
                      className={`px-2.5 py-1 text-xs rounded whitespace-nowrap ${
                        qualityFilter === 'all'
                          ? 'bg-white text-[#0B1F3A] font-medium shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {isAr ? 'الكل' : 'All Audit'}
                    </button>
                    {report.copiedFromYesterdayCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setQualityFilter('copied_only')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded whitespace-nowrap ${
                          qualityFilter === 'copied_only'
                            ? 'bg-amber-600 text-white font-semibold shadow-xs'
                            : 'text-amber-800'
                        }`}
                      >
                        <Copy className="w-3 h-3" />
                        <span>
                          {isAr ? 'منسوخ >85%' : 'Copied >85%'} ({report.copiedFromYesterdayCount})
                        </span>
                      </button>
                    )}
                    {report.isDailyFreshnessTracked && report.newUpdatedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setQualityFilter('new_updated')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded whitespace-nowrap ${
                          qualityFilter === 'new_updated'
                            ? 'bg-emerald-700 text-white font-semibold shadow-xs'
                            : 'text-emerald-800'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>
                          {isAr ? 'جديد / محدَّث' : 'New / Updated'} ({report.newUpdatedCount})
                        </span>
                      </button>
                    )}
                    {report.compatibilityFlaggedCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setQualityFilter('compat_alerts')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded whitespace-nowrap ${
                          qualityFilter === 'compat_alerts'
                            ? 'bg-red-700 text-white font-semibold shadow-xs'
                            : 'text-red-700'
                        }`}
                      >
                        <ShieldAlert className="w-3 h-3" />
                        <span>
                          {isAr ? 'توافق الحالة' : 'Compat. Alerts'} (
                          {report.compatibilityFlaggedCount})
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Search + Specialty + Responsible Specialist + DoD filters */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      isAr
                        ? 'بحث بالسرير، المريض، الأخصائي، الملاحظة...'
                        : 'Search bed, patient, specialist...'
                    }
                    className="h-8 ps-8 pe-3 text-xs border border-slate-200 rounded-md bg-white w-52 focus:outline-none focus:border-[#0D7377]"
                  />
                </div>

                <select
                  value={specialtyFilter}
                  onChange={(e) => setSpecialtyFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700 max-w-[170px]"
                  aria-label="Specialty filter"
                >
                  <option value="all">{isAr ? 'كل التخصصات' : 'All Specialties'}</option>
                  {report.bySpecialty.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.eligibleCount})
                    </option>
                  ))}
                </select>

                <select
                  value={specialistFilter}
                  onChange={(e) => setSpecialistFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700 max-w-[205px]"
                  aria-label="Responsible specialist filter"
                >
                  <option value="all">
                    {isAr ? 'كل الأخصائيين الموثِّقين' : 'All Responsible Specialists'}
                  </option>
                  {report.bySpecialist.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.eligibleCount})
                    </option>
                  ))}
                </select>

                {overview.hasPreviousSnapshot && (
                  <select
                    value={dodFilter}
                    onChange={(e) =>
                      setDodFilter(e.target.value as 'all' | 'newly_completed' | 'still_blank')
                    }
                    className="h-8 px-2.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
                    aria-label="Day over day filter"
                  >
                    <option value="all">{isAr ? 'كل التغييرات' : 'All DoD'}</option>
                    <option value="newly_completed">
                      {isAr ? 'أُغلقت اليوم' : 'Newly Resolved'} (
                      {report.dayOverDay.newlyCompletedToday.length})
                    </option>
                    <option value="still_blank">
                      {isAr ? 'فارغة +2 يوم' : 'Persistent 2+d'} (
                      {report.dayOverDay.stillBlankTwoPlusDays.length})
                    </option>
                  </select>
                )}
              </div>
            </div>

            {/* Full-Width Scannable Patient Table with Interactive Sticky Column Headers */}
            {sortedPatientRows.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                {tableScope === 'blank_only'
                  ? isAr
                    ? 'ممتاز — لا توجد حالات فارغة أو غير موثّقة مطابقة للفلتر الحالي.'
                    : 'No blank / unverified patients match the current filters.'
                  : isAr
                  ? 'لا توجد سجلات مطابقة للفلاتر المحددة.'
                  : 'No patient rows match the selected filters.'}
              </div>
            ) : (
              <div className="overflow-auto max-h-[68vh] border border-slate-200 rounded-md">
                <table className="w-full text-xs border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <SortableTh
                        label={isAr ? 'السرير / الغرفة' : 'Bed / Room'}
                        sortKey="bed"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'التخصص' : 'Specialty'}
                        sortKey="specialty"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        showDividerToggle
                        dividersEnabled={showSpecialtyDividers}
                        onToggleDividers={() => setShowSpecialtyDividers((v) => !v)}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'المريض' : 'Patient'}
                        sortKey="patient"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'تاريخ الدخول' : 'Admission Date'}
                        sortKey="admission_date"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'مدة الإقامة' : 'LOS'}
                        sortKey="los"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        align="end"
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                        sortKey="specialist"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'الاستشاري (مرجع)' : 'Consultant (Ref.)'}
                        sortKey="consultant"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={isAr ? 'الحالة' : 'Status'}
                        sortKey="status"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <StaticStickyTh
                        label={isAr ? 'محتوى التوثيق والمؤشرات' : 'Readable Note Preview'}
                      />
                      <StaticStickyTh
                        label={isAr ? 'معاينة' : 'View'}
                        align="end"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedPatientRows.map((row, idx) => {
                      const cleanSpec = cleanSortLabel(row.record.specialty) || 'Unspecified';
                      const prevSpec =
                        idx > 0
                          ? cleanSortLabel(sortedPatientRows[idx - 1].record.specialty) ||
                            'Unspecified'
                          : null;
                      const showDivider =
                        sortState.key === 'specialty' &&
                        showSpecialtyDividers &&
                        cleanSpec !== prevSpec;

                      return (
                        <React.Fragment key={`${row.snapshotDate}-${row.record.id}`}>
                          {showDivider && (
                            <SpecialtyGroupDividerRow
                              specialty={cleanSpec}
                              count={specialtyGroupCounts.get(cleanSpec) || 1}
                              colSpan={10}
                              lang={lang}
                            />
                          )}
                          <tr
                            onClick={() =>
                              setPreviewItem({ record: row.record, date: row.snapshotDate })
                            }
                            className="hover:bg-teal-50/40 cursor-pointer transition-colors align-top"
                          >
                            {/* Bed / Room */}
                            <td className="py-3 px-2.5 whitespace-nowrap border-b border-slate-100">
                              <div className="font-mono-data font-semibold text-[#0B1F3A]">
                                {row.record.bedNumber || '—'}
                              </div>
                              {isCumulative && (
                                <div className="text-[10px] font-mono-data text-[#0D7377] mt-0.5">
                                  {row.snapshotDate}
                                </div>
                              )}
                            </td>

                            {/* Specialty */}
                            <td className="py-3 px-2.5 whitespace-nowrap border-b border-slate-100">
                              <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                                {cleanSpec}
                              </span>
                            </td>

                            {/* Patient */}
                            <td className="py-3 px-2.5 min-w-[165px] border-b border-slate-100">
                              <div className="font-medium text-[#0B1F3A]">
                                {row.record.patientName || '—'}
                              </div>
                              <div className="text-[10px] flex flex-wrap items-center gap-1.5 mt-1">
                                {row.patientStayCohort === 'new_patient' ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                                    {isAr ? 'مريض جديد (<24س)' : 'New (<24h)'}
                                  </span>
                                ) : (
                                  <span
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded font-semibold border ${
                                      row.status === 'blank'
                                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                                        : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    {isAr ? 'مريض قديم (>24س)' : 'Old (>24h)'}
                                  </span>
                                )}
                                {row.wasNewlyCompletedToday && (
                                  <span className="font-mono-data text-emerald-700 font-semibold">
                                    {isAr ? 'أُغلقت اليوم' : 'Resolved Today'}
                                  </span>
                                )}
                                {row.isCarriedOverBlank && (
                                  <span className="font-mono-data text-red-700 font-semibold">
                                    {isAr ? 'مستمرة +2 يوم' : '2+d Blank'}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Admission Date */}
                            <td className="py-3 px-2.5 whitespace-nowrap font-mono-data text-slate-600 border-b border-slate-100">
                              {row.record.admissionDateNormalized ||
                                row.record.admissionDateRaw ||
                                '—'}
                            </td>

                            {/* LOS */}
                            <td className="py-3 px-2.5 text-end whitespace-nowrap font-mono-data font-semibold text-[#0B1F3A] border-b border-slate-100">
                              {row.record.sourceLos !== null
                                ? `${row.record.sourceLos.toFixed(0)}d`
                                : '—'}
                            </td>

                            {/* Responsible Documenting Specialist (Primary Accountable Clinician) */}
                            <td className="py-3 px-2.5 min-w-[160px] border-b border-slate-100">
                              {row.isUnassignedSpecialist ? (
                                <span className="text-amber-700 font-medium text-[11px]">
                                  {UNASSIGNED_SPECIALIST_LABEL}
                                </span>
                              ) : (
                                <>
                                  <div className="text-[#0D7377] font-semibold">
                                    {row.documentingSpecialist}
                                  </div>
                                  {row.evaluation.extractedTimestamp && (
                                    <div className="text-[10px] font-mono-data text-slate-400 mt-0.5">
                                      {row.evaluation.extractedTimestamp}
                                    </div>
                                  )}
                                </>
                              )}
                            </td>

                            {/* Consultant (Secondary Reference Column Only — NOT Scored) */}
                            <td className="py-3 px-2.5 min-w-[130px] border-b border-slate-100">
                              <div className="text-slate-600">{row.consultantName}</div>
                            </td>

                            {/* Color-Coded Status Pill + Copy-Paste / Compatibility Badges */}
                            <td className="py-3 px-2.5 whitespace-nowrap border-b border-slate-100">
                              <div className="flex flex-col items-start gap-1">
                                <PatientStatusPill
                                  row={row}
                                  isLosBilling={activeFieldId === 'los_billing'}
                                  isDailyFreshness={report.isDailyFreshnessTracked}
                                  lang={lang}
                                />
                                {row.dailyComparison.tag === 'copied_from_yesterday' && (
                                  <span
                                    title={
                                      isAr
                                        ? `النص مطابق بنسبة ${row.dailyComparison.similarityPct ?? 100}% لتقرير ${row.dailyComparison.comparedToDate}`
                                        : `Clinical text is ${row.dailyComparison.similarityPct ?? 100}% unchanged vs ${row.dailyComparison.comparedToDate}`
                                    }
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300"
                                  >
                                    <Copy className="w-2.5 h-2.5 shrink-0" />
                                    {isAr
                                      ? `منسوخ ${row.dailyComparison.similarityPct ?? 100}%`
                                      : `Copied ${row.dailyComparison.similarityPct ?? 100}%`}
                                  </span>
                                )}
                                {report.isDailyFreshnessTracked &&
                                  row.dailyComparison.tag === 'new_updated' &&
                                  row.dailyComparison.comparedToDate && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                      {isAr ? 'جديد / محدَّث' : 'New / Updated'}
                                    </span>
                                  )}
                                {row.compatibility.status !== 'compatible' && (
                                  <span
                                    title={row.compatibility.flags
                                      .map((f) => pickLang(lang, f.detailEn, f.detailAr))
                                      .join(' • ')}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                      row.compatibility.status === 'mismatch'
                                        ? 'bg-red-50 text-red-800 border-red-200'
                                        : 'bg-amber-50 text-amber-900 border-amber-200'
                                    }`}
                                  >
                                    <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                                    {isAr
                                      ? `توافق (${row.compatibility.flags.length})`
                                      : `Compat. (${row.compatibility.flags.length})`}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Full Readable Note Preview */}
                            <td className="py-3 px-2.5 min-w-[250px] max-w-xl border-b border-slate-100">
                              {activeFieldId === 'diagnosis' ? (
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {row.record.icd10 && (
                                      <span className="font-mono-data font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-[#0B1F3A] text-[11px]">
                                        {row.record.icd10}
                                      </span>
                                    )}
                                    {row.record.drg && (
                                      <span className="font-mono-data px-1.5 py-0.5 rounded bg-teal-50 text-[#0D7377] border border-teal-200 text-[10px] font-semibold">
                                        DRG {row.record.drg}
                                      </span>
                                    )}
                                    {row.record.sourceLos !== null && row.record.eliteAlos !== null && (
                                      <span
                                        className={`font-mono-data px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                          row.record.sourceLos > row.record.eliteAlos
                                            ? 'bg-red-50 text-red-700 border border-red-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        }`}
                                      >
                                        LOS {row.record.sourceLos.toFixed(1)}d / ALOS{' '}
                                        {row.record.eliteAlos.toFixed(1)}d
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-slate-800 font-medium leading-snug">
                                    {row.record.drgDiagnosis || row.displayValue || '—'}
                                  </div>
                                  {row.record.documentationFields.diagnosisHistory && (
                                    <p className="text-[11px] text-slate-500 line-clamp-2">
                                      <span className="text-slate-400">History:</span>{' '}
                                      {row.record.documentationFields.diagnosisHistory}
                                    </p>
                                  )}
                                  {row.compatibility.flags.length > 0 && (
                                    <div className="text-[11px] font-medium text-red-700">
                                      {pickLang(
                                        lang,
                                        row.compatibility.flags[0].titleEn,
                                        row.compatibility.flags[0].titleAr
                                      )}
                                    </div>
                                  )}
                                </div>
                              ) : row.displayValue ? (
                                <div className="space-y-1">
                                  <p className="text-slate-800 leading-relaxed line-clamp-3 whitespace-pre-wrap break-words">
                                    {row.displayValue}
                                  </p>
                                  {row.parsedBadge && (
                                    <div
                                      className={`text-[11px] font-medium ${
                                        row.evaluation.dailyFreshness === 'outdated'
                                          ? 'text-amber-800'
                                          : 'text-[#0D7377]'
                                      }`}
                                    >
                                      {row.evaluation.dailyFreshness === 'outdated'
                                        ? row.secondaryMeta || row.parsedBadge
                                        : row.parsedBadge}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400 italic">
                                  {row.status === 'not_applicable'
                                    ? row.secondaryMeta
                                    : row.evaluation.dailyFreshness === 'never_written'
                                    ? `${formatNeverWrittenDateContext(
                                        row.snapshotDate,
                                        row.record.admissionDateNormalized ||
                                          row.record.admissionDateRaw,
                                        lang
                                      )} — ${
                                        isAr
                                          ? 'فارغ في تقرير إشغال الأسرّة'
                                          : 'blank in uploaded Bed Occupancy report'
                                      }`
                                    : isAr
                                    ? 'لا يوجد نص مسجل في هذا العمود'
                                    : 'Blank in uploaded Bed Occupancy report'}
                                </span>
                              )}
                            </td>

                            {/* Quick Preview Affordance */}
                            <td className="py-3 px-2 text-end whitespace-nowrap border-b border-slate-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewItem({ record: row.record, date: row.snapshotDate });
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0D7377] hover:bg-teal-50 rounded transition-colors"
                                aria-label={`Preview ${row.record.patientName}`}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">{isAr ? 'عرض' : 'Open'}</span>
                              </button>
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          {/* 4. SPECIALTY & RESPONSIBLE SPECIALIST BREAKDOWN TABLES */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <SectionCard
              title={`${isAr ? 'الأداء حسب التخصص' : 'Breakdown by Specialty'} (${report.bySpecialty.length})`}
              subtitle={pickLang(lang, report.field.labelEn, report.field.labelAr)}
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pe-3 text-start">{isAr ? 'التخصص' : 'Specialty'}</th>
                      <th className="py-2 px-2 text-end">{isAr ? 'مؤهل' : 'Eligible'}</th>
                      <th className="py-2 px-2 text-end">{isAr ? 'مكتمل' : 'Done'}</th>
                      <th className="py-2 px-2 text-end">{isAr ? 'فارغ' : 'Blank'}</th>
                      <th className="py-2 ps-2 text-start w-40">{isAr ? 'الامتثال' : 'Compliance'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.bySpecialty.map((s) => (
                      <tr
                        key={s.name}
                        onClick={() =>
                          setSpecialtyFilter((prev) => (prev === s.name ? 'all' : s.name))
                        }
                        className={`cursor-pointer transition-colors ${
                          specialtyFilter === s.name
                            ? 'bg-teal-50/70 font-medium'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 pe-3 font-medium text-[#0B1F3A]">{s.name}</td>
                        <td className="py-2 px-2 text-end font-mono-data">{s.eligibleCount}</td>
                        <td className="py-2 px-2 text-end font-mono-data text-emerald-700">
                          {s.completeCount}
                        </td>
                        <td className="py-2 px-2 text-end font-mono-data text-amber-800 font-medium">
                          {s.blankCount}
                        </td>
                        <td className="py-2 ps-2">
                          <ComplianceBar pct={s.compliancePct} target={liveTarget} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <SectionCard
              title={`${
                isAr
                  ? 'الأداء حسب الأخصائي الموثِّق المسؤول'
                  : 'Breakdown by Responsible Documenting Specialist'
              } (${report.bySpecialist.length})`}
              subtitle={pickLang(lang, report.field.labelEn, report.field.labelAr)}
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pe-3 text-start">
                        {isAr ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                      </th>
                      <th className="py-2 px-2 text-end">{isAr ? 'مؤهل' : 'Eligible'}</th>
                      <th className="py-2 px-2 text-end">{isAr ? 'مكتمل' : 'Done'}</th>
                      <th className="py-2 px-2 text-end">{isAr ? 'فارغ' : 'Blank'}</th>
                      <th className="py-2 ps-2 text-start w-40">{isAr ? 'الامتثال' : 'Compliance'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.bySpecialist.map((c) => (
                      <tr
                        key={c.name}
                        onClick={() =>
                          setSpecialistFilter((prev) => (prev === c.name ? 'all' : c.name))
                        }
                        className={`cursor-pointer transition-colors ${
                          specialistFilter === c.name
                            ? 'bg-teal-50/70 font-medium'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 pe-3">
                          <div
                            className={`font-medium ${
                              c.name === UNASSIGNED_SPECIALIST_LABEL
                                ? 'text-amber-700'
                                : 'text-[#0B1F3A]'
                            }`}
                          >
                            {c.name}
                          </div>
                          {c.secondaryLabel && (
                            <div className="text-[10px] text-slate-400">{c.secondaryLabel}</div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-end font-mono-data">{c.eligibleCount}</td>
                        <td className="py-2 px-2 text-end font-mono-data text-emerald-700">
                          {c.completeCount}
                        </td>
                        <td className="py-2 px-2 text-end font-mono-data text-amber-800 font-medium">
                          {c.blankCount}
                        </td>
                        <td className="py-2 ps-2">
                          <ComplianceBar pct={c.compliancePct} target={liveTarget} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* Slide-Over Quick Preview Drawer */}
      <PatientQuickPreviewDrawer
        record={previewItem?.record || null}
        reportDate={previewItem?.date || todaySnapshot.date}
        focusedFieldId={activeFieldId}
        vteStartRule={vteStartRule}
        yesterdayRecord={
          previewItem ? findYesterdayRecordMatch(previewItem.record, yesterdayIndex) : null
        }
        yesterdayDate={yesterdaySnapshot?.date || null}
        lang={lang}
        onClose={() => setPreviewItem(null)}
      />
    </div>
  );
}
