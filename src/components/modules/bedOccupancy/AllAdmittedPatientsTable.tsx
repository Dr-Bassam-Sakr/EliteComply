import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  Search,
  UserCheck,
} from 'lucide-react';
import { BedOccupancyRecord, Language, VteStartRule } from '../../../types/models';
import { DailyBedSnapshot } from '../../../utils/bedOccupancyAuditEngine';
import {
  BedFieldTabId,
  classifyPatientStayAge,
  evaluateSingleBedField,
  isSameDayAdmission,
  PatientStayCohort,
  resolveResponsibleSpecialist,
  SCORED_DOC_PAPER_IDS,
} from '../../../utils/bedFieldReviewEngine';
import { extractPatientSpecialists } from '../../../utils/clinicalTextParsers';
import { buildYesterdayRecordIndex, findYesterdayRecordMatch } from '../../../utils/dailyComparisonAudit';
import { cleanEntityLabel } from '../../../utils/hospitalImportEngine';
import { exportRowsToCsv } from '../../../utils/excelUtils';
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

interface AllAdmittedPatientsTableProps {
  snapshot: DailyBedSnapshot;
  yesterdaySnapshot?: DailyBedSnapshot | null;
  vteStartRule: VteStartRule;
  targetPct: number;
  lang: Language;
  onJumpToPaper?: (tabId: BedFieldTabId) => void;
}

type OccupancySortKey =
  | 'bed'
  | 'patient'
  | 'admission_date'
  | 'los'
  | 'specialty'
  | 'specialist'
  | 'consultant'
  | 'compliance';

const PAPER_SHORT_CODE: Record<BedFieldTabId, string> = {
  diagnosis: 'Dx',
  initial_assessment: 'IA',
  vte_data: 'VTE-D',
  vte_summary: 'VTE-S',
  handover: 'HO',
  progress_notes: 'PN',
  operations: 'Op',
  or_notes: 'OR',
  medication_names: 'Med',
  nutrition: 'Nut',
  los_billing: 'LOS',
};

interface AdmittedPatientRow {
  record: BedOccupancyRecord;
  bedNumber: string;
  patientName: string;
  admissionDate: string;
  isRecentAdmission: boolean;
  stayCohort: PatientStayCohort;
  los: number | null;
  eliteAlos: number | null;
  losOverAlos: boolean;
  specialty: string;
  diagnosisLabel: string;
  icd10: string;
  responsibleSpecialist: string;
  isUnassignedSpecialist: boolean;
  consultantName: string;
  completeCount: number;
  eligibleCount: number;
  missingCount: number;
  compliancePct: number | null;
  missingPapers: { id: BedFieldTabId; code: string; isNeverWritten: boolean }[];
}

export function AllAdmittedPatientsTable({
  snapshot,
  yesterdaySnapshot = null,
  vteStartRule,
  targetPct,
  lang,
  onJumpToPaper,
}: AllAdmittedPatientsTableProps) {
  const isAr = lang === 'ar';
  const [search, setSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'new_patient' | 'old_patient' | 'missing' | 'complete'
  >('all');
  const [sortState, setSortState] = useState<TableSortState<OccupancySortKey>>({
    key: 'bed',
    direction: 'asc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState(true);
  const [previewRecord, setPreviewRecord] = useState<BedOccupancyRecord | null>(null);

  const yesterdayIndex = useMemo(
    () => (yesterdaySnapshot ? buildYesterdayRecordIndex(yesterdaySnapshot) : null),
    [yesterdaySnapshot]
  );

  // Build enriched admitted patient rows (all core inpatients on active Bed Occupancy sheet)
  const allRows: AdmittedPatientRow[] = useMemo(() => {
    return snapshot.coreInpatients.map((rec) => {
      const specs = extractPatientSpecialists(rec.documentationFields);
      const admDate = rec.admissionDateNormalized || rec.admissionDateRaw || '';
      const isRecentAdmission = isSameDayAdmission(rec, snapshot.date);
      const stayCohort = classifyPatientStayAge(rec, snapshot.date);

      let completeCount = 0;
      let eligibleCount = 0;
      const missingPapers: { id: BedFieldTabId; code: string; isNeverWritten: boolean }[] = [];

      for (const fId of SCORED_DOC_PAPER_IDS) {
        const ev = evaluateSingleBedField(rec, fId, snapshot.date, vteStartRule);
        if (ev.status === 'not_applicable') continue;
        eligibleCount += 1;
        if (ev.status === 'complete') {
          completeCount += 1;
        } else {
          missingPapers.push({
            id: fId,
            code: PAPER_SHORT_CODE[fId],
            isNeverWritten: ev.dailyFreshness === 'never_written',
          });
        }
      }

      const missingCount = eligibleCount - completeCount;
      const resolved = resolveResponsibleSpecialist(rec, null, specs, {
        excludeDoneOnlySpecialists: missingCount > 0,
      });
      const compliancePct = eligibleCount > 0 ? (completeCount / eligibleCount) * 100 : null;
      const los = rec.sourceLos;
      const eliteAlos = rec.eliteAlos;
      const losOverAlos = los !== null && eliteAlos !== null && los > eliteAlos;

      return {
        record: rec,
        bedNumber: cleanEntityLabel(rec.bedNumber) || '—',
        patientName: cleanEntityLabel(rec.patientName) || '—',
        admissionDate: admDate,
        isRecentAdmission,
        stayCohort,
        los,
        eliteAlos,
        losOverAlos,
        specialty: cleanSortLabel(rec.specialty) || 'Unspecified',
        diagnosisLabel:
          cleanEntityLabel(rec.drgDiagnosis || rec.documentationFields.diagnosisHistory || '') || '—',
        icd10: (rec.icd10 || '').trim(),
        responsibleSpecialist: resolved.name,
        isUnassignedSpecialist: resolved.isUnassigned,
        consultantName: cleanEntityLabel(rec.treatingPhysicianName) || '—',
        completeCount,
        eligibleCount,
        missingCount,
        compliancePct,
        missingPapers,
      };
    });
  }, [snapshot, vteStartRule]);

  const specialties = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) set.add(r.specialty);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allRows]);

  const summaryStats = useMemo(() => {
    const total = allRows.length;
    const newCount = allRows.filter((r) => r.stayCohort === 'new_patient').length;
    const oldCount = total - newCount;
    const withMissing = allRows.filter((r) => r.missingCount > 0).length;
    const losValues = allRows.map((r) => r.los).filter((n): n is number => n !== null);
    const avgLos =
      losValues.length > 0 ? losValues.reduce((s, v) => s + v, 0) / losValues.length : null;
    return { total, newCount, oldCount, withMissing, avgLos, specialtyCount: specialties.length };
  }, [allRows, specialties.length]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((r) => {
      if (specialtyFilter !== 'all' && r.specialty !== specialtyFilter) return false;
      if (statusFilter === 'new_patient' && r.stayCohort !== 'new_patient') return false;
      if (statusFilter === 'old_patient' && r.stayCohort !== 'old_patient') return false;
      if (statusFilter === 'missing' && r.missingCount === 0) return false;
      if (statusFilter === 'complete' && r.missingCount > 0) return false;
      if (!q) return true;
      return (
        r.bedNumber.toLowerCase().includes(q) ||
        r.patientName.toLowerCase().includes(q) ||
        r.admissionDate.toLowerCase().includes(q) ||
        r.specialty.toLowerCase().includes(q) ||
        r.diagnosisLabel.toLowerCase().includes(q) ||
        r.icd10.toLowerCase().includes(q) ||
        r.responsibleSpecialist.toLowerCase().includes(q) ||
        r.consultantName.toLowerCase().includes(q)
      );
    });
  }, [allRows, specialtyFilter, statusFilter, search]);

  const handleSort = (key: OccupancySortKey) => {
    const defaultDir: SortDirection =
      key === 'admission_date' || key === 'los' ? 'desc' : 'asc';
    setSortState((prev) => toggleSortState(prev, key, defaultDir));
  };

  const sortedRows = useMemo(() => {
    const list = [...filteredRows];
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
          cmp = compareDates(a.admissionDate, b.admissionDate, sortState.direction);
          break;
        case 'los':
          cmp = compareNumbers(a.los, b.los, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(a.specialty, b.specialty, sortState.direction);
          break;
        case 'specialist':
          cmp = compareText(a.responsibleSpecialist, b.responsibleSpecialist, sortState.direction);
          break;
        case 'consultant':
          cmp = compareText(a.consultantName, b.consultantName, sortState.direction);
          break;
        case 'compliance':
          cmp = compareNumbers(a.compliancePct, b.compliancePct, sortState.direction);
          break;
      }
      if (cmp !== 0) return cmp;
      return compareBeds(a.bedNumber, b.bedNumber, 'asc');
    });
    return list;
  }, [filteredRows, sortState]);

  const specialtyGroupCounts = useMemo(() => {
    const map = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return map;
    for (const r of sortedRows) {
      map.set(r.specialty, (map.get(r.specialty) || 0) + 1);
    }
    return map;
  }, [sortedRows, sortState.key, showSpecialtyDividers]);

  const handleExportCsv = () => {
    exportRowsToCsv(
      sortedRows.map((r) => ({
        ReportDate: snapshot.date,
        BedNumber: r.bedNumber,
        PatientName: r.patientName,
        DateOfAdmission: r.admissionDate || '',
        PatientCohort:
          r.stayCohort === 'new_patient' ? 'New Patient (<24h)' : 'Old Patient (>24h)',
        LOS: r.los ?? '',
        EliteALOS: r.eliteAlos ?? '',
        Specialty: r.specialty,
        ICD10: r.icd10,
        Diagnosis: r.diagnosisLabel,
        ResponsibleDocumentingSpecialist: r.responsibleSpecialist,
        Consultant_ReferenceOnly: r.consultantName,
        DocsCompleted: r.completeCount,
        DocsEligible: r.eligibleCount,
        CompliancePct: r.compliancePct !== null ? `${r.compliancePct.toFixed(1)}%` : 'N/A',
        MissingPapers: r.missingPapers.map((m) => m.code).join('; '),
      })),
      `ELITEComply_All_Admitted_Patients_${snapshot.date}.csv`
    );
  };

  const previewYesterdayRecord = useMemo(() => {
    if (!previewRecord || !yesterdayIndex) return null;
    return findYesterdayRecordMatch(previewRecord, yesterdayIndex);
  }, [previewRecord, yesterdayIndex]);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <BedDouble className="w-4 h-4 text-[#0D7377]" />
            <h2 className="text-sm font-semibold text-[#0B1F3A]">
              {isAr
                ? `جدول جميع المرضى المنوّمين (إشغال الأسرّة — ${snapshot.date})`
                : `All Admitted Patients — Bed Occupancy (${snapshot.date})`}
            </h2>
            <span className="font-mono-data text-xs font-semibold text-[#0D7377]">
              · {summaryStats.total} {isAr ? 'مريض منوّم' : 'Admitted'}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {isAr
              ? `يعرض كافة المرضى المنوّمين الفعليين مع تاريخ الدخول، مدة الإقامة، التخصص، الأخصائي الموثِّق المسؤول، وحالة التوثيق (بعد استبعاد الرعاية المنزلية والطوارئ والغسيل).`
              : `Complete active inpatient occupancy roster with Date of Admission, LOS, Specialty, Responsible Documenting Specialist, and per-patient documentation status (Home Care, ER, Dialysis & Test excluded).`}
          </p>
        </div>

        {/* Occupancy Summary Metrics + CSV Export */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 text-xs">
          <div className="px-3 py-1.5 rounded-md bg-white border border-slate-200 font-mono-data text-slate-700 flex items-center gap-3">
            <span>
              {isAr ? 'جديد (<24س):' : 'New (<24h):'}{' '}
              <strong className="text-sky-700">{summaryStats.newCount}</strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              {isAr ? 'قديم (>24س):' : 'Old (>24h):'}{' '}
              <strong className="text-[#0B1F3A]">{summaryStats.oldCount}</strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              {isAr ? 'متوسط الإقامة:' : 'Avg LOS:'}{' '}
              <strong className="text-[#0B1F3A]">
                {summaryStats.avgLos !== null ? `${summaryStats.avgLos.toFixed(1)}d` : '—'}
              </strong>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              {isAr ? 'بنواقص:' : 'W/ Gaps:'}{' '}
              <strong className={summaryStats.withMissing > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                {summaryStats.withMissing}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="h-8 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#0B1F3A] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#0D7377]" />
            <span>{isAr ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isAr
                  ? 'بحث بالسرير، المريض، تاريخ الدخول، التخصص، الأخصائي...'
                  : 'Search bed, patient, admission date, specialty, specialist...'
              }
              className="w-full h-8 ps-8 pe-3 text-xs rounded-md border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:border-[#0D7377]"
            />
          </div>

          <select
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:outline-none focus:border-[#0D7377]"
            aria-label={isAr ? 'تصفية بالتخصص' : 'Filter by specialty'}
          >
            <option value="all">
              {isAr
                ? `جميع التخصصات (${summaryStats.specialtyCount})`
                : `All Specialties (${summaryStats.specialtyCount})`}
            </option>
            {specialties.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-[11px]">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                statusFilter === 'all'
                  ? 'bg-[#0B1F3A] text-white font-semibold'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {isAr ? `الكل (${summaryStats.total})` : `All (${summaryStats.total})`}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('old_patient')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                statusFilter === 'old_patient'
                  ? 'bg-[#0B1F3A] text-white font-semibold'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {isAr ? `قديم (>24س) (${summaryStats.oldCount})` : `Old >24h (${summaryStats.oldCount})`}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('new_patient')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                statusFilter === 'new_patient'
                  ? 'bg-sky-700 text-white font-semibold'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {isAr ? `جديد (<24س) (${summaryStats.newCount})` : `New <24h (${summaryStats.newCount})`}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('missing')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                statusFilter === 'missing'
                  ? 'bg-rose-700 text-white font-semibold'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {isAr ? `بنواقص (${summaryStats.withMissing})` : `Missing Docs (${summaryStats.withMissing})`}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('complete')}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                statusFilter === 'complete'
                  ? 'bg-emerald-700 text-white font-semibold'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {isAr
                ? `مكتمل (${summaryStats.total - summaryStats.withMissing})`
                : `Complete (${summaryStats.total - summaryStats.withMissing})`}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono-data">
          {sortState.key === 'specialty' && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-sans text-slate-600">
              <input
                type="checkbox"
                checked={showSpecialtyDividers}
                onChange={(e) => setShowSpecialtyDividers(e.target.checked)}
                className="rounded border-slate-300 text-[#0D7377] focus:ring-[#0D7377]"
              />
              <span>{isAr ? 'فواصل التخصص' : 'Specialty dividers'}</span>
            </label>
          )}
          <span>
            {isAr
              ? `عرض ${sortedRows.length} من ${allRows.length}`
              : `Showing ${sortedRows.length} of ${allRows.length}`}
          </span>
        </div>
      </div>

      {/* Full-Width Scrollable Table with Sticky Clickable Column Headers */}
      <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr>
              <SortableTh
                label={isAr ? 'السرير / الغرفة' : 'Bed / Room'}
                sortKey="bed"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                lang={lang}
              />
              <SortableTh
                label={isAr ? 'اسم المريض' : 'Patient Name'}
                sortKey="patient"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                lang={lang}
              />
              <SortableTh
                label={isAr ? 'تاريخ الدخول' : 'Date of Admission'}
                sortKey="admission_date"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                lang={lang}
              />
              <SortableTh
                label={isAr ? 'الإقامة (LOS)' : 'LOS'}
                sortKey="los"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                align="end"
                lang={lang}
              />
              <SortableTh
                label={isAr ? 'التخصص' : 'Specialty'}
                sortKey="specialty"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                lang={lang}
              />
              <StaticStickyTh label={isAr ? 'التشخيص / ICD-10' : 'Diagnosis / ICD-10'} />
              <SortableTh
                label={isAr ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                sortKey="specialist"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                lang={lang}
              />
              <SortableTh
                label={isAr ? 'الاستشاري (مرجع)' : 'Consultant (Ref.)'}
                sortKey="consultant"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                lang={lang}
              />
              <SortableTh
                label={isAr ? 'حالة التوثيق' : 'Documentation Status'}
                sortKey="compliance"
                activeSortKey={sortState.key}
                direction={sortState.direction}
                onSort={handleSort}
                lang={lang}
              />
              <StaticStickyTh label={isAr ? 'معاينة' : 'View'} align="end" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-slate-400 text-xs">
                  {isAr
                    ? 'لا توجد حالات مطابقة لمرشحات البحث الحالية.'
                    : 'No admitted patients match the active filters.'}
                </td>
              </tr>
            ) : (
              sortedRows.map((row, idx) => {
                const prevSpec = idx > 0 ? sortedRows[idx - 1].specialty : null;
                const showDivider =
                  sortState.key === 'specialty' &&
                  showSpecialtyDividers &&
                  row.specialty !== prevSpec;

                return (
                  <React.Fragment key={row.record.id}>
                    {showDivider && (
                      <SpecialtyGroupDividerRow
                        specialty={row.specialty}
                        count={specialtyGroupCounts.get(row.specialty) || 1}
                        colSpan={10}
                        lang={lang}
                      />
                    )}
                    <tr
                      onClick={() => setPreviewRecord(row.record)}
                      className="hover:bg-teal-50/40 cursor-pointer transition-colors align-top"
                    >
                      {/* Bed / Room */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap font-mono-data font-semibold text-[#0B1F3A] border-b border-slate-100">
                        {row.bedNumber}
                      </td>

                      {/* Patient Name */}
                      <td className="py-2.5 px-2.5 min-w-[165px] border-b border-slate-100">
                        <div className="font-medium text-[#0B1F3A]">{row.patientName}</div>
                        <div className="text-[10px] font-mono-data text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                          {row.record.age !== null && (
                            <span>
                              {row.record.age} {isAr ? 'سنة' : 'yrs'}
                            </span>
                          )}
                          {row.stayCohort === 'new_patient' ? (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded font-sans font-semibold bg-sky-50 text-sky-800 border border-sky-200">
                              {isAr ? 'جديد (<24س)' : 'New (<24h)'}
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.2 rounded font-sans font-semibold border ${
                                row.missingCount > 0
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {isAr ? 'قديم (>24س)' : 'Old (>24h)'}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Date of Admission */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                        <div className="inline-flex items-center gap-1.5 font-mono-data font-medium text-[#0B1F3A]">
                          <Calendar className="w-3 h-3 text-[#0D7377] shrink-0" />
                          <span>{row.admissionDate || '—'}</span>
                        </div>
                      </td>

                      {/* LOS */}
                      <td className="py-2.5 px-2.5 text-end whitespace-nowrap font-mono-data border-b border-slate-100">
                        <div
                          className={`font-semibold ${
                            row.losOverAlos ? 'text-amber-700' : 'text-[#0B1F3A]'
                          }`}
                        >
                          {row.los !== null ? `${row.los.toFixed(0)}d` : '—'}
                        </div>
                        {row.eliteAlos !== null && (
                          <div className="text-[10px] text-slate-400">
                            ALOS {row.eliteAlos.toFixed(1)}d
                          </div>
                        )}
                      </td>

                      {/* Specialty */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                        <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                          {row.specialty}
                        </span>
                      </td>

                      {/* Diagnosis / ICD-10 */}
                      <td className="py-2.5 px-2.5 min-w-[160px] max-w-[230px] border-b border-slate-100">
                        {row.icd10 && (
                          <div className="font-mono-data text-[10px] font-semibold text-[#0D7377]">
                            {row.icd10}
                          </div>
                        )}
                        <div className="text-slate-700 line-clamp-2 leading-snug">
                          {row.diagnosisLabel}
                        </div>
                      </td>

                      {/* Responsible Specialist */}
                      <td className="py-2.5 px-2.5 min-w-[155px] border-b border-slate-100">
                        <div className="flex items-start gap-1.5">
                          <UserCheck
                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                              row.isUnassignedSpecialist ? 'text-amber-600' : 'text-[#0D7377]'
                            }`}
                          />
                          <span
                            className={`font-medium leading-snug ${
                              row.isUnassignedSpecialist
                                ? 'text-amber-800 italic'
                                : 'text-[#0B1F3A]'
                            }`}
                          >
                            {row.responsibleSpecialist}
                          </span>
                        </div>
                      </td>

                      {/* Consultant (Reference Only) */}
                      <td className="py-2.5 px-2.5 min-w-[130px] text-slate-600 border-b border-slate-100">
                        {row.consultantName}
                      </td>

                      {/* Per-Patient Documentation Status */}
                      <td className="py-2.5 px-2.5 min-w-[155px] border-b border-slate-100">
                        <div className="flex items-center gap-1.5 font-mono-data">
                          {row.missingCount === 0 ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                          <span
                            className={`font-semibold ${
                              (row.compliancePct ?? 0) >= targetPct
                                ? 'text-emerald-700'
                                : (row.compliancePct ?? 0) >= targetPct - 20
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {row.compliancePct !== null ? `${row.compliancePct.toFixed(0)}%` : 'N/A'}
                          </span>
                          <span className="text-slate-500 text-[11px]">
                            ({row.completeCount}/{row.eligibleCount})
                          </span>
                        </div>
                        {row.missingPapers.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {row.missingPapers.map((mp) => (
                              <button
                                key={mp.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onJumpToPaper?.(mp.id);
                                }}
                                title={
                                  mp.isNeverWritten
                                    ? `${mp.code}: Never Written (${snapshot.date})`
                                    : `${mp.code}: Missing / Outdated`
                                }
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono-data font-semibold border transition-colors ${
                                  mp.isNeverWritten
                                    ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                                    : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                                }`}
                              >
                                {mp.code}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Quick Preview Button */}
                      <td className="py-2.5 px-2.5 text-end whitespace-nowrap border-b border-slate-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewRecord(row.record);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0D7377] hover:bg-teal-50 rounded transition-colors"
                          aria-label={`Preview ${row.patientName}`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{isAr ? 'عرض' : 'Open'}</span>
                        </button>
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Slide-Over Quick Preview Drawer */}
      <PatientQuickPreviewDrawer
        record={previewRecord}
        reportDate={snapshot.date}
        vteStartRule={vteStartRule}
        yesterdayRecord={previewYesterdayRecord}
        yesterdayDate={yesterdaySnapshot?.date || null}
        lang={lang}
        onClose={() => setPreviewRecord(null)}
      />
    </section>
  );
}
