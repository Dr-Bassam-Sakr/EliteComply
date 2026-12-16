import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileWarning,
  Search,
  UserCheck,
} from 'lucide-react';
import { BedOccupancyRecord, Language } from '../../../types/models';
import {
  BedFieldTabId,
  DAILY_ALERT_FIELD_IDS,
  DailyAlertFieldId,
  DailyPatientMissingAlert,
  formatNeverWrittenDateContext,
  OverviewAuditSummary,
  PatientStayCohort,
  UNASSIGNED_SPECIALIST_LABEL,
} from '../../../utils/bedFieldReviewEngine';
import {
  cleanSortLabel,
  compareBeds,
  compareDates,
  compareNumbers,
  compareText,
  SortDirection,
  TableSortState,
  toggleSortState,
} from '../../../utils/tableSortUtils';
import {
  SortableTh,
  SpecialtyGroupDividerRow,
  StaticStickyTh,
} from '../../ui/SortableTableHeader';
import { PatientQuickPreviewDrawer } from './PatientQuickPreviewDrawer';

interface DailyMissingAlertsPanelProps {
  overview: OverviewAuditSummary;
  lang: Language;
  /** Optional callback to switch directly to a specific documentation paper tab */
  onJumpToField?: (fieldId: BedFieldTabId) => void;
  /** Compact mode caps initial visible rows to 5 with a one-click "Show all" toggle */
  compact?: boolean;
}

type ReasonFilter = 'all' | 'never_written' | 'outdated';
type PaperFilter = 'all' | DailyAlertFieldId;
type AlertSortKey =
  | 'bed'
  | 'patient'
  | 'admission_date'
  | 'los'
  | 'specialty'
  | 'specialist'
  | 'consultant'
  | 'status';

const ALERT_SORT_DEFAULT_DIR: Record<AlertSortKey, SortDirection> = {
  bed: 'asc',
  patient: 'asc',
  admission_date: 'desc',
  los: 'desc',
  specialty: 'asc',
  specialist: 'asc',
  consultant: 'asc',
  status: 'asc',
};

function getAlertSeverityScore(p: DailyPatientMissingAlert): number {
  const neverCount = p.missingItems.filter((m) => m.reason === 'never_written').length;
  const outdatedCount = p.missingItems.filter((m) => m.reason === 'outdated').length;
  // Lower rank = more severe (Never Written first, then more total missing items)
  return -(neverCount * 100 + outdatedCount * 10);
}

const PAPER_SHORT_LABEL: Record<DailyAlertFieldId, { en: string; ar: string }> = {
  handover: { en: 'HO', ar: 'HO التسليم' },
  progress_notes: { en: 'PN', ar: 'PN التقدم' },
  vte_data: { en: 'VTE DATA', ar: 'VTE DATA' },
  vte_summary: { en: 'VTE Summary', ar: 'ملخص VTE' },
};

function escapeCsv(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export const DailyMissingAlertsPanel: React.FC<DailyMissingAlertsPanelProps> = ({
  overview,
  lang,
  onJumpToField,
  compact = false,
}) => {
  const alerts = overview.dailyAlerts;
  const [expanded, setExpanded] = useState(true);
  const [reasonFilter, setReasonFilter] = useState<ReasonFilter>('all');
  const [paperFilter, setPaperFilter] = useState<PaperFilter>('all');
  const [cohortFilter, setCohortFilter] = useState<'all' | PatientStayCohort>('all');
  const [search, setSearch] = useState('');
  const [showAllRows, setShowAllRows] = useState(!compact);
  const [sortState, setSortState] = useState<TableSortState<AlertSortKey>>({
    key: 'status',
    direction: 'asc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState(true);
  const [previewTarget, setPreviewTarget] = useState<{
    record: BedOccupancyRecord;
    fieldId: BedFieldTabId;
  } | null>(null);

  const handleSortColumn = (key: AlertSortKey) => {
    setSortState((prev) => toggleSortState(prev, key, ALERT_SORT_DEFAULT_DIR[key]));
  };

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.patientAlerts.filter((p) => {
      if (cohortFilter !== 'all' && p.patientStayCohort !== cohortFilter) return false;
      if (reasonFilter === 'never_written' && !p.hasNeverWritten) return false;
      if (reasonFilter === 'outdated' && !p.hasOutdated) return false;
      if (paperFilter !== 'all') {
        const hasMatchPaper = p.missingItems.some(
          (m) =>
            m.fieldId === paperFilter &&
            (reasonFilter === 'all' || m.reason === reasonFilter)
        );
        if (!hasMatchPaper) return false;
      }
      if (q) {
        const hay = [
          p.bedNumber,
          p.patientName,
          p.specialty,
          p.responsibleSpecialist,
          p.consultantName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [alerts.patientAlerts, cohortFilter, reasonFilter, paperFilter, search]);

  const sortedPatients = useMemo(() => {
    const list = [...filteredPatients];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortState.key) {
        case 'bed':
          cmp = compareBeds(a.bedNumber, b.bedNumber, sortState.direction);
          break;
        case 'patient':
          cmp = compareText(a.patientName, b.patientName, sortState.direction);
          break;
        case 'admission_date':
          cmp = compareDates(
            a.record.admissionDateNormalized || a.record.admissionDateRaw,
            b.record.admissionDateNormalized || b.record.admissionDateRaw,
            sortState.direction
          );
          break;
        case 'los':
          cmp = compareNumbers(a.los, b.los, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(a.specialty, b.specialty, sortState.direction);
          break;
        case 'specialist':
          cmp = compareText(
            a.responsibleSpecialist,
            b.responsibleSpecialist,
            sortState.direction,
            [UNASSIGNED_SPECIALIST_LABEL]
          );
          break;
        case 'consultant':
          cmp = compareText(a.consultantName, b.consultantName, sortState.direction);
          break;
        case 'status': {
          const sa = getAlertSeverityScore(a);
          const sb = getAlertSeverityScore(b);
          cmp = sortState.direction === 'asc' ? sa - sb : sb - sa;
          break;
        }
      }
      if (cmp !== 0) return cmp;
      return compareBeds(a.bedNumber, b.bedNumber, 'asc');
    });
    return list;
  }, [filteredPatients, sortState]);

  const visibleLimit = showAllRows ? sortedPatients.length : compact ? 5 : 10;
  const visibleRows = sortedPatients.slice(0, visibleLimit);

  const specialtyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return counts;
    for (const row of visibleRows) {
      const sp = cleanSortLabel(row.specialty) || 'Unspecified';
      counts.set(sp, (counts.get(sp) || 0) + 1);
    }
    return counts;
  }, [visibleRows, sortState.key, showSpecialtyDividers]);

  const handleExportAlertsCsv = () => {
    const headers = [
      'Report Date',
      'Bed#',
      'Patient Name',
      'Patient Cohort',
      'Admission Date',
      'LOS',
      'Specialty',
      'Responsible Documenting Specialist',
      'Consultant (Reference)',
      'Never Written Docs',
      'Outdated / Not Updated Today Docs',
    ];
    const rows = sortedPatients.map((p) => {
      const admDate = p.record.admissionDateNormalized || p.record.admissionDateRaw || '';
      const cohortLabel =
        p.patientStayCohort === 'new_patient' ? 'New Patient (<24h)' : 'Old Patient (>24h)';
      const neverStr = p.missingItems
        .filter((m) => m.reason === 'never_written')
        .map(
          (m) =>
            `${m.shortCode}: ${formatNeverWrittenDateContext(p.snapshotDate, admDate, 'en')}`
        )
        .join('; ');
      const outStr = p.missingItems
        .filter((m) => m.reason === 'outdated')
        .map((m) => `${m.shortCode} (Last: ${m.lastUpdatedDate || 'No Date'})`)
        .join('; ');
      return [
        p.snapshotDate,
        p.bedNumber,
        p.patientName,
        cohortLabel,
        p.record.admissionDateNormalized || p.record.admissionDateRaw || '',
        p.los ?? '',
        p.specialty,
        p.responsibleSpecialist,
        p.consultantName,
        neverStr,
        outStr,
      ]
        .map(escapeCsv)
        .join(',');
    });
    const csv = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ELITEComply_Daily_Missing_Alerts_${alerts.reportDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // All-clear state
  if (alerts.patientsWithAlertsCount === 0) {
    return (
      <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-emerald-950">
              {lang === 'ar'
                ? `جميع الوثائق اليومية محدَّثة لتاريخ ${alerts.reportDate}`
                : `All Daily Documentation Up to Date for ${alerts.reportDate}`}
            </div>
            <p className="text-xs text-emerald-800">
              {lang === 'ar'
                ? `لا توجد تنبيهات ناقصة أو قديمة في التسليم (HO) أو ملاحظات التقدم (PN) أو VTE عبر ${alerts.totalCoreInpatients} مريض منوّم فعلي.`
                : `Zero missing or outdated HO, PN, VTE DATA, or VTE Summary items across all ${alerts.totalCoreInpatients} active core inpatients.`}
            </p>
          </div>
        </div>
        <span className="font-mono-data text-xs font-semibold px-2.5 py-1 rounded-md bg-white border border-emerald-200 text-emerald-800">
          {alerts.reportDate}
        </span>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white border border-rose-200 rounded-lg overflow-hidden">
        {/* Alert Header Bar */}
        <div className="px-4 py-3.5 bg-rose-50/40 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-8 h-8 rounded-md bg-rose-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#0B1F3A]">
                  {lang === 'ar'
                    ? 'تنبيهات التوثيق اليومي الناقص (HO · PN · VTE)'
                    : 'Daily Missing Documentation Alerts (HO · PN · VTE)'}
                </h3>
                <span className="font-mono-data text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {alerts.reportDate}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {lang === 'ar'
                  ? `${alerts.patientsWithAlertsCount} من ${alerts.totalCoreInpatients} مريض منوّم لديهم نواقص يومية (${alerts.totalMissingItems} بند).`
                  : `${alerts.patientsWithAlertsCount} of ${alerts.totalCoreInpatients} inpatients have missing daily updates (${alerts.totalMissingItems} items).`}
              </p>
            </div>
          </div>

          {/* Right KPI Chips & Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                setReasonFilter((prev) => (prev === 'never_written' ? 'all' : 'never_written'));
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                reasonFilter === 'never_written'
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
              }`}
            >
              <FileWarning className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'لم يُكتب مطلقاً' : 'Never Written'}</span>
              <span className="font-mono-data font-bold">{alerts.neverWrittenItemsCount}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                setReasonFilter((prev) => (prev === 'outdated' ? 'all' : 'outdated'));
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                reasonFilter === 'outdated'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar' ? 'قديم / غير محدَّث اليوم' : 'Outdated / Not Updated Today'}
              </span>
              <span className="font-mono-data font-bold">{alerts.outdatedItemsCount}</span>
            </button>

            <button
              type="button"
              onClick={handleExportAlertsCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              title={lang === 'ar' ? 'تصدير قائمة التنبيهات CSV' : 'Export Daily Alerts CSV'}
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'ar' ? 'تصدير' : 'CSV'}</span>
            </button>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0B1F3A] text-white hover:bg-[#132f54] cursor-pointer"
            >
              {expanded ? (
                <>
                  <span>{lang === 'ar' ? 'إخفاء القائمة' : 'Collapse'}</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>
                    {lang === 'ar'
                      ? `عرض (${alerts.patientsWithAlertsCount})`
                      : `Review (${alerts.patientsWithAlertsCount})`}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Per-Paper Quick Filter Strip + Search */}
        {expanded && (
          <>
            <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPaperFilter('all');
                    setReasonFilter('all');
                    setCohortFilter('all');
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition cursor-pointer ${
                    paperFilter === 'all' && reasonFilter === 'all' && cohortFilter === 'all'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {lang === 'ar' ? 'الكل' : 'All Daily Alerts'} (
                  <span className="font-mono-data">{alerts.patientsWithAlertsCount}</span>)
                </button>

                {/* New (<24h) vs Old (>24h) Patient Cohort Toggle */}
                <div className="inline-flex items-center bg-white p-0.5 rounded-md border border-slate-200 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setCohortFilter((prev) => (prev === 'old_patient' ? 'all' : 'old_patient'))
                    }
                    className={`px-2 py-0.5 rounded transition cursor-pointer font-semibold ${
                      cohortFilter === 'old_patient'
                        ? 'bg-rose-700 text-white'
                        : 'text-rose-800 hover:bg-rose-50'
                    }`}
                  >
                    {lang === 'ar' ? 'قديم (>24س)' : 'Old (>24h)'} (
                    <span className="font-mono-data">{alerts.oldPatientsWithAlertsCount}</span>)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCohortFilter((prev) => (prev === 'new_patient' ? 'all' : 'new_patient'))
                    }
                    className={`px-2 py-0.5 rounded transition cursor-pointer font-semibold ${
                      cohortFilter === 'new_patient'
                        ? 'bg-sky-700 text-white'
                        : 'text-sky-800 hover:bg-sky-50'
                    }`}
                  >
                    {lang === 'ar' ? 'جديد (<24س)' : 'New (<24h)'} (
                    <span className="font-mono-data">{alerts.newPatientsWithAlertsCount}</span>)
                  </button>
                </div>

                {DAILY_ALERT_FIELD_IDS.map((fId) => {
                  const counts = alerts.byPaper[fId];
                  const isActive = paperFilter === fId;
                  return (
                    <div key={fId} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => setPaperFilter((prev) => (prev === fId ? 'all' : fId))}
                        className={`px-2.5 py-1 rounded-s-md text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                          onJumpToField ? 'border-e-0' : 'rounded-e-md'
                        } ${
                          isActive
                            ? 'bg-[#0D7377] text-white border-[#0D7377]'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span>{lang === 'ar' ? PAPER_SHORT_LABEL[fId].ar : PAPER_SHORT_LABEL[fId].en}</span>
                        <span
                          className={`font-mono-data text-[11px] px-1.5 py-0.2 rounded ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : counts.total > 0
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {counts.total}
                        </span>
                        {counts.total > 0 && (
                          <span
                            className={`text-[10px] font-normal hidden md:inline ${
                              isActive ? 'text-white/85' : 'text-slate-500'
                            }`}
                          >
                            ({counts.neverWritten} {lang === 'ar' ? 'لم يُكتب' : 'never'} /{' '}
                            {counts.outdated} {lang === 'ar' ? 'منتهي' : 'outdated'})
                          </span>
                        )}
                      </button>
                      {onJumpToField && (
                        <button
                          type="button"
                          onClick={() => onJumpToField(fId)}
                          title={
                            lang === 'ar'
                              ? `فتح تبويب ${PAPER_SHORT_LABEL[fId].ar}`
                              : `Open ${PAPER_SHORT_LABEL[fId].en} Review Tab`
                          }
                          className={`px-1.5 py-1 rounded-e-md border text-xs transition cursor-pointer ${
                            isActive
                              ? 'bg-[#0b5f63] text-white border-[#0D7377]'
                              : 'bg-slate-100 text-slate-500 border-slate-200 hover:text-[#0D7377] hover:bg-white'
                          }`}
                        >
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'بحث بالسرير، المريض، الأخصائي...'
                      : 'Filter bed, patient, specialist...'
                  }
                  className="w-full ps-8 pe-3 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#0D7377]"
                />
              </div>
            </div>

            {/* Interactive Patient Notification List */}
            {filteredPatients.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                {lang === 'ar'
                  ? 'لا توجد حالات مطابقة لمرشحات البحث الحالية.'
                  : 'No patient alerts match the active filter criteria.'}
              </div>
            ) : (
              <div className="overflow-auto max-h-[460px]">
                <table className="w-full text-xs text-start border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <SortableTh
                        label={lang === 'ar' ? 'السرير / الغرفة' : 'Bed / Room'}
                        sortKey="bed"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={lang === 'ar' ? 'المريض' : 'Patient'}
                        sortKey="patient"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={lang === 'ar' ? 'تاريخ الدخول' : 'Admission Date'}
                        sortKey="admission_date"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={lang === 'ar' ? 'الإقامة' : 'LOS'}
                        sortKey="los"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        align="end"
                        lang={lang}
                      />
                      <SortableTh
                        label={lang === 'ar' ? 'التخصص' : 'Specialty'}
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
                        label={lang === 'ar' ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                        sortKey="specialist"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={lang === 'ar' ? 'الاستشاري (مرجع)' : 'Consultant (Ref.)'}
                        sortKey="consultant"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <SortableTh
                        label={
                          lang === 'ar'
                            ? 'الحالة / الوثائق الناقصة اليوم'
                            : 'Status / Missing Daily Docs'
                        }
                        sortKey="status"
                        activeSortKey={sortState.key}
                        direction={sortState.direction}
                        onSort={handleSortColumn}
                        lang={lang}
                      />
                      <StaticStickyTh
                        label={lang === 'ar' ? 'معاينة' : 'Inspect'}
                        align="end"
                      />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((p: DailyPatientMissingAlert, idx) => {
                      const itemsToShow =
                        paperFilter === 'all' && reasonFilter === 'all'
                          ? p.missingItems
                          : p.missingItems.filter(
                              (m) =>
                                (paperFilter === 'all' || m.fieldId === paperFilter) &&
                                (reasonFilter === 'all' || m.reason === reasonFilter)
                            );
                      const firstField = itemsToShow[0]?.fieldId || p.missingItems[0]?.fieldId || 'handover';

                      const cleanSpec = cleanSortLabel(p.specialty) || 'Unspecified';
                      const prevSpec =
                        idx > 0
                          ? cleanSortLabel(visibleRows[idx - 1].specialty) || 'Unspecified'
                          : null;
                      const showDivider =
                        sortState.key === 'specialty' &&
                        showSpecialtyDividers &&
                        cleanSpec !== prevSpec;

                      return (
                        <React.Fragment key={`${p.snapshotDate}-${p.record.id}`}>
                          {showDivider && (
                            <SpecialtyGroupDividerRow
                              specialty={cleanSpec}
                              count={specialtyGroupCounts.get(cleanSpec) || 1}
                              colSpan={9}
                              lang={lang}
                            />
                          )}
                          <tr
                            onClick={() => setPreviewTarget({ record: p.record, fieldId: firstField })}
                            className="hover:bg-slate-50/90 transition cursor-pointer"
                          >
                            <td className="py-2.5 px-2.5 font-mono-data font-bold text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                              {p.bedNumber}
                            </td>
                            <td className="py-2.5 px-2.5 font-semibold text-slate-900 min-w-[155px] border-b border-slate-100">
                              <div>{p.patientName}</div>
                              <div className="mt-0.5">
                                {p.patientStayCohort === 'new_patient' ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                                    {lang === 'ar' ? 'مريض جديد (<24س)' : 'New Patient (<24h)'}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                                    {lang === 'ar' ? 'مريض قديم (>24س)' : 'Old Patient (>24h)'}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                              {p.record.admissionDateNormalized || p.record.admissionDateRaw || '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-end font-mono-data font-semibold text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                              {p.los !== null ? `${p.los}d` : '—'}
                            </td>
                            <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                              <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                                {cleanSpec}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 min-w-[150px] border-b border-slate-100">
                              <div className="flex items-center gap-1.5">
                                <UserCheck
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    p.isUnassignedSpecialist ? 'text-amber-600' : 'text-[#0D7377]'
                                  }`}
                                />
                                <span
                                  className={`font-semibold ${
                                    p.isUnassignedSpecialist ? 'text-amber-800' : 'text-[#0B1F3A]'
                                  }`}
                                >
                                  {p.responsibleSpecialist}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-slate-600 min-w-[125px] border-b border-slate-100">
                              {p.consultantName}
                            </td>
                            <td className="py-2.5 px-2.5 border-b border-slate-100">
                              <div className="flex flex-wrap gap-1.5">
                                {itemsToShow.map((item) =>
                                  item.reason === 'never_written' ? (
                                    <span
                                      key={item.fieldId}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200"
                                    >
                                      <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                                      <span>{item.shortCode}:</span>
                                      <span className="font-mono-data">
                                        {formatNeverWrittenDateContext(
                                          p.snapshotDate,
                                          p.record.admissionDateNormalized ||
                                            p.record.admissionDateRaw,
                                          lang
                                        )}
                                      </span>
                                    </span>
                                  ) : (
                                    <span
                                      key={item.fieldId}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300"
                                    >
                                      <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                                      <span>{item.shortCode}:</span>
                                      <span>
                                        {lang === 'ar' ? 'قديم' : 'Outdated'}
                                        {item.lastUpdatedDate
                                          ? ` (${lang === 'ar' ? 'آخر تحديث' : 'Last'}: ${item.lastUpdatedDate})`
                                          : lang === 'ar'
                                          ? ' (بلا تاريخ)'
                                          : ' (No Date)'}
                                      </span>
                                    </span>
                                  )
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-end whitespace-nowrap border-b border-slate-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewTarget({ record: p.record, fieldId: firstField });
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#0D7377] bg-teal-50 hover:bg-teal-100 border border-teal-200 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                <span>{lang === 'ar' ? 'فحص' : 'View'}</span>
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

            {/* Show More / Less Footer */}
            {filteredPatients.length > (compact ? 5 : 10) && (
              <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {lang === 'ar'
                    ? `عرض ${visibleRows.length} من أصل ${filteredPatients.length} حالة منبَّهة`
                    : `Showing ${visibleRows.length} of ${filteredPatients.length} flagged patients`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllRows((v) => !v)}
                  className="font-semibold text-[#0D7377] hover:underline cursor-pointer"
                >
                  {showAllRows
                    ? lang === 'ar'
                      ? 'عرض أقل'
                      : 'Show fewer rows'
                    : lang === 'ar'
                    ? `عرض جميع الحالات (${filteredPatients.length})`
                    : `Show all ${filteredPatients.length} patients`}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <PatientQuickPreviewDrawer
        record={previewTarget?.record || null}
        reportDate={alerts.reportDate}
        focusedFieldId={previewTarget?.fieldId || null}
        lang={lang}
        onClose={() => setPreviewTarget(null)}
      />
    </>
  );
};
