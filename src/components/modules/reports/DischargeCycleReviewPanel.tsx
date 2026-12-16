import React, { useMemo, useState } from 'react';
import { Download, Filter, Search, Upload } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { DischargeRecord } from '../../../types/models';
import { exportRowsToCsv } from '../../../utils/excelUtils';
import {
  cleanEntityLabel,
  getEffectiveExclusionCategory,
} from '../../../utils/hospitalImportEngine';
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
import { EmptyState, KpiCard, SectionCard } from '../../ui/CommonUI';
import {
  SortableTh,
  SpecialtyGroupDividerRow,
  StaticStickyTh,
} from '../../ui/SortableTableHeader';

type DischargeSortKey =
  | 'bed'
  | 'patient'
  | 'specialty'
  | 'consultant'
  | 'admission_date'
  | 'status'
  | 'hours'
  | 'readm';

const DISCHARGE_SORT_DEFAULT_DIR: Record<DischargeSortKey, SortDirection> = {
  bed: 'asc',
  patient: 'asc',
  specialty: 'asc',
  consultant: 'asc',
  admission_date: 'desc',
  status: 'asc',
  hours: 'desc',
  readm: 'desc',
};

interface DischargeCycleReviewPanelProps {
  records: DischargeRecord[];
  onFocusUploadPortal: () => void;
  onJumpToExcluded: () => void;
}

function isDamaRecord(r: DischargeRecord): boolean {
  const hay = `${r.dischargedCategory} ${r.dischargeType} ${r.reason} ${r.nursingDischarge}`.toLowerCase();
  return /\b(dama|ama|against\s*medical\s*advice|left\s*against|discharge\s*against)\b|ضد\s*النصح/.test(
    hay
  );
}

export function DischargeCycleReviewPanel({
  records,
  onFocusUploadPortal,
  onJumpToExcluded,
}: DischargeCycleReviewPanelProps) {
  const { lang, t } = useApp();
  const di = t.dataImport;

  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [quickMode, setQuickMode] = useState<'all' | 'dama' | 'readmission' | 'surgical'>('all');
  const [sortState, setSortState] = useState<TableSortState<DischargeSortKey>>({
    key: 'status',
    direction: 'asc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState(true);

  const handleSortColumn = (key: DischargeSortKey) => {
    setSortState((prev) => toggleSortState(prev, key, DISCHARGE_SORT_DEFAULT_DIR[key]));
  };

  const { coreDischarges, excludedCount } = useMemo(() => {
    const core: DischargeRecord[] = [];
    let excluded = 0;
    for (const r of records) {
      if (getEffectiveExclusionCategory(r) === 'inpatient') {
        core.push({
          ...r,
          patientName: cleanEntityLabel(r.patientName || ''),
          physicianName: cleanEntityLabel(r.physicianName || ''),
          specialtyName: cleanEntityLabel(r.specialtyName || ''),
          location: cleanEntityLabel(r.location || ''),
          admissionBed: cleanEntityLabel(r.admissionBed || ''),
        });
      } else {
        excluded++;
      }
    }
    return { coreDischarges: core, excludedCount: excluded };
  }, [records]);

  const metrics = useMemo(() => {
    let damaCount = 0;
    let readmissionCases = 0;
    let totalReadmissions = 0;
    let surgicalCount = 0;
    let surgicalWithOrNotes = 0;
    let sumHours = 0;
    let cntHours = 0;

    const categoryMap = new Map<string, { label: string; count: number; isDama: boolean }>();
    const locationMap = new Map<
      string,
      { location: string; total: number; dama: number; readmissions: number; surgical: number }
    >();

    for (const r of coreDischarges) {
      const dama = isDamaRecord(r);
      if (dama) damaCount++;

      const hasReadm = (r.readmission30Days ?? 0) > 0;
      if (hasReadm) {
        readmissionCases++;
        totalReadmissions += r.readmission30Days ?? 0;
      }

      const hasOps = Boolean(r.operations?.trim());
      if (hasOps) {
        surgicalCount++;
        if (r.orNotesCreationDateRaw?.trim()) surgicalWithOrNotes++;
      }

      if (r.hoursSinceLastAdmission !== null && Number.isFinite(r.hoursSinceLastAdmission)) {
        sumHours += r.hoursSinceLastAdmission;
        cntHours++;
      }

      const catLabel =
        cleanEntityLabel(r.dischargeType || r.dischargedCategory) || 'Unspecified';
      const curCat = categoryMap.get(catLabel) || { label: catLabel, count: 0, isDama: dama };
      curCat.count++;
      if (dama) curCat.isDama = true;
      categoryMap.set(catLabel, curCat);

      const locLabel = r.location || 'Unspecified Unit';
      const curLoc = locationMap.get(locLabel) || {
        location: locLabel,
        total: 0,
        dama: 0,
        readmissions: 0,
        surgical: 0,
      };
      curLoc.total++;
      if (dama) curLoc.dama++;
      if (hasReadm) curLoc.readmissions++;
      if (hasOps) curLoc.surgical++;
      locationMap.set(locLabel, curLoc);
    }

    const total = coreDischarges.length;
    return {
      total,
      damaCount,
      damaPct: total > 0 ? (damaCount / total) * 100 : null,
      readmissionCases,
      totalReadmissions,
      readmissionPct: total > 0 ? (readmissionCases / total) * 100 : null,
      surgicalCount,
      surgicalWithOrNotes,
      avgHoursSinceLast: cntHours > 0 ? sumHours / cntHours : null,
      categories: Array.from(categoryMap.values()).sort((a, b) => b.count - a.count),
      locations: Array.from(locationMap.values()).sort((a, b) => b.total - a.total),
    };
  }, [coreDischarges]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coreDischarges.filter((r) => {
      if (quickMode === 'dama' && !isDamaRecord(r)) return false;
      if (quickMode === 'readmission' && !((r.readmission30Days ?? 0) > 0)) return false;
      if (quickMode === 'surgical' && !r.operations?.trim()) return false;
      if (locationFilter !== 'all' && (r.location || 'Unspecified Unit') !== locationFilter) {
        return false;
      }
      if (categoryFilter !== 'all') {
        const catLabel =
          cleanEntityLabel(r.dischargeType || r.dischargedCategory) || 'Unspecified';
        if (catLabel !== categoryFilter) return false;
      }
      if (q) {
        const hay = `${r.patientAdmissionGuid} ${r.patientName} ${r.admissionBed} ${r.location} ${r.dischargedCategory} ${r.dischargeType} ${r.reason} ${r.nursingDischarge} ${r.operations}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [coreDischarges, quickMode, locationFilter, categoryFilter, search]);

  const sortedRecords = useMemo(() => {
    const list = [...filteredRecords];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortState.key) {
        case 'bed':
          cmp = compareBeds(a.admissionBed || a.location, b.admissionBed || b.location, sortState.direction);
          break;
        case 'patient':
          cmp = compareText(a.patientName, b.patientName, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(
            a.specialtyName || a.location || 'Unspecified',
            b.specialtyName || b.location || 'Unspecified',
            sortState.direction
          );
          break;
        case 'consultant':
          cmp = compareText(a.physicianName, b.physicianName, sortState.direction);
          break;
        case 'admission_date':
          cmp = compareDates(
            a.admissionDateNormalized || a.admissionDateRaw,
            b.admissionDateNormalized || b.admissionDateRaw,
            sortState.direction
          );
          break;
        case 'status': {
          // Ascending: DAMA & readmissions first; Descending: normal discharges first
          const scoreA = (isDamaRecord(a) ? 0 : 2) + ((a.readmission30Days ?? 0) > 0 ? 0 : 1);
          const scoreB = (isDamaRecord(b) ? 0 : 2) + ((b.readmission30Days ?? 0) > 0 ? 0 : 1);
          cmp = sortState.direction === 'asc' ? scoreA - scoreB : scoreB - scoreA;
          break;
        }
        case 'hours':
          cmp = compareNumbers(a.hoursSinceLastAdmission, b.hoursSinceLastAdmission, sortState.direction);
          break;
        case 'readm':
          cmp = compareNumbers(a.readmission30Days ?? 0, b.readmission30Days ?? 0, sortState.direction);
          break;
      }
      if (cmp !== 0) return cmp;
      return compareBeds(a.admissionBed || a.location, b.admissionBed || b.location, 'asc');
    });
    return list;
  }, [filteredRecords, sortState]);

  const specialtyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return counts;
    for (const r of sortedRecords) {
      const sp = cleanSortLabel(r.specialtyName || r.location) || 'Unspecified';
      counts.set(sp, (counts.get(sp) || 0) + 1);
    }
    return counts;
  }, [sortedRecords, sortState.key, showSpecialtyDividers]);

  if (coreDischarges.length === 0) {
    return (
      <SectionCard
        title={lang === 'ar' ? 'مراجعة دورة الخروج والخروج ضد النصح الطبي (DAMA)' : 'Discharge Cycle & DAMA Review'}
        subtitle={
          lang === 'ar'
            ? 'تحليل مستقل لملف الخروج: أوقات الخروج، أسباب الخروج، حالات DAMA، وإعادة التنويم خلال 30 يوماً.'
            : 'Standalone review of the uploaded Discharge sheet: discharge timing, reasons, DAMA/AMA cases, OR notes timing, and 30-day readmissions.'
        }
      >
        <div className="py-10 text-center space-y-4">
          <EmptyState
            message={
              lang === 'ar'
                ? 'لم يتم رفع ملف الخروج (Discharge Sheet) بعد.'
                : 'No Core Inpatient Discharge sheet has been uploaded yet.'
            }
          />
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onFocusUploadPortal}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? 'رفع ملف الخروج من البوابة الموحدة'
                  : 'Upload Discharge Sheet in Unified Portal'}
              </span>
            </button>
          </div>
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-5">
      {/* Standalone Discharge KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard
          label={lang === 'ar' ? 'إجمالي حالات خروج المنوّمين' : 'Core Inpatient Discharges'}
          value={metrics.total}
          subtext={
            excludedCount > 0
              ? `${excludedCount} non-inpatient / test excluded`
              : '100% Core Inpatient scope'
          }
          tone="teal"
        />
        <KpiCard
          label={lang === 'ar' ? 'الخروج ضد النصح الطبي (DAMA)' : 'DAMA / AMA Cases'}
          value={metrics.damaCount}
          subtext={
            metrics.damaPct !== null
              ? `${metrics.damaPct.toFixed(1)}% of Core Discharges`
              : '0.0%'
          }
          tone={metrics.damaCount > 0 ? 'danger' : 'positive'}
        />
        <KpiCard
          label={lang === 'ar' ? 'إعادة التنويم خلال 30 يوماً' : '30-Day Readmissions'}
          value={metrics.readmissionCases}
          subtext={
            metrics.readmissionPct !== null
              ? `${metrics.readmissionPct.toFixed(1)}% · Sum=${metrics.totalReadmissions}`
              : '0.0%'
          }
          tone={metrics.readmissionCases > 0 ? 'warning' : 'positive'}
        />
        <KpiCard
          label={lang === 'ar' ? 'حالات جراحية / تقارير OR' : 'Surgical Discharges / OR Notes'}
          value={`${metrics.surgicalWithOrNotes} / ${metrics.surgicalCount}`}
          subtext={
            metrics.surgicalCount > 0
              ? `${((metrics.surgicalWithOrNotes / metrics.surgicalCount) * 100).toFixed(0)}% with OR Notes timestamp`
              : 'No surgical discharges'
          }
        />
        <KpiCard
          label={lang === 'ar' ? 'متوسط الساعات منذ آخر تنويم' : 'Avg Hours Since Last Adm'}
          value={
            metrics.avgHoursSinceLast !== null
              ? `${metrics.avgHoursSinceLast.toFixed(0)}h`
              : di.unverifiedNa
          }
          subtext="HoursSinceLastAdmission"
        />
      </div>

      {/* Category / DAMA & Location Breakdowns */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <SectionCard
          title={lang === 'ar' ? 'توزيع أنواع وأسباب الخروج (بما فيها DAMA)' : 'Discharge Type & DAMA Distribution'}
          subtitle={
            lang === 'ar'
              ? 'اضغط على أي نوع لتصفية جدول حالات الخروج'
              : 'Click any discharge type to filter the episodes below'
          }
        >
          <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium sticky top-0 bg-white">
                  <th className="py-2 pe-3 text-start">Discharge Type / Category</th>
                  <th className="py-2 px-2 text-end">Count (n)</th>
                  <th className="py-2 ps-2 text-end">Share %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.categories.map((cat) => {
                  const pct = metrics.total > 0 ? (cat.count / metrics.total) * 100 : 0;
                  const active = categoryFilter === cat.label;
                  return (
                    <tr
                      key={cat.label}
                      onClick={() =>
                        setCategoryFilter((c) => (c === cat.label ? 'all' : cat.label))
                      }
                      className={`cursor-pointer ${
                        active ? 'bg-[#0D7377]/10 font-medium' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 pe-3">
                        <span
                          className={
                            cat.isDama ? 'text-red-700 font-semibold' : 'text-[#0B1F3A] font-medium'
                          }
                        >
                          {cat.label}
                        </span>
                        {cat.isDama && (
                          <span className="ms-2 text-[10px] font-semibold text-red-700">
                            · DAMA
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-end font-mono-data font-semibold text-[#0B1F3A]">
                        {cat.count}
                      </td>
                      <td className="py-2 ps-2 text-end font-mono-data text-slate-600">
                        {pct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <SectionCard
          title={lang === 'ar' ? 'ملخص الخروج حسب الوحدة / الموقع' : 'Discharge & Readmission Breakdown by Location'}
          subtitle={
            lang === 'ar'
              ? 'اضغط على أي وحدة لتصفية الجدول'
              : 'Click any location/unit to filter discharge episodes'
          }
        >
          <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium sticky top-0 bg-white">
                  <th className="py-2 pe-3 text-start">Location / Unit</th>
                  <th className="py-2 px-2 text-end">Discharges</th>
                  <th className="py-2 px-2 text-end">DAMA</th>
                  <th className="py-2 px-2 text-end">30d Readm</th>
                  <th className="py-2 ps-2 text-end">Surgical</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.locations.map((loc) => {
                  const active = locationFilter === loc.location;
                  return (
                    <tr
                      key={loc.location}
                      onClick={() =>
                        setLocationFilter((l) => (l === loc.location ? 'all' : loc.location))
                      }
                      className={`cursor-pointer ${
                        active ? 'bg-[#0D7377]/10 font-medium' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 pe-3 font-medium text-[#0B1F3A]">{loc.location}</td>
                      <td className="py-2 px-2 text-end font-mono-data font-semibold">
                        {loc.total}
                      </td>
                      <td
                        className={`py-2 px-2 text-end font-mono-data ${
                          loc.dama > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {loc.dama}
                      </td>
                      <td
                        className={`py-2 px-2 text-end font-mono-data ${
                          loc.readmissions > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {loc.readmissions}
                      </td>
                      <td className="py-2 ps-2 text-end font-mono-data text-slate-600">
                        {loc.surgical}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      {/* Standalone Discharge Episode Table */}
      <SectionCard
        title={
          lang === 'ar'
            ? `سجل حالات الخروج للمنوّمين (${filteredRecords.length} من ${coreDischarges.length})`
            : `Core Inpatient Discharge Episodes (${filteredRecords.length} of ${coreDischarges.length})`
        }
        subtitle={
          lang === 'ar'
            ? 'يحفظ التواريخ والأوقات الأصلية للعمليات والخروج دون تعديل'
            : 'Preserves exact original dates, discharge reasons, OR timestamps, and 30-day readmission counts'
        }
        rightSlot={
          <div className="flex items-center gap-2">
            {excludedCount > 0 && (
              <button
                type="button"
                onClick={onJumpToExcluded}
                className="text-xs text-[#0D7377] font-medium hover:underline whitespace-nowrap"
              >
                {excludedCount} Excluded →
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  sortedRecords.map((r) => ({
                    PatientAdmissionGUID: r.patientAdmissionGuid,
                    Patient_Name: r.patientName,
                    Admission_Bed: r.admissionBed,
                    Location: r.location,
                    DischargedCategory: r.dischargedCategory,
                    Discharge_Type: r.dischargeType,
                    DAMA_Flag: isDamaRecord(r) ? 'DAMA' : 'No',
                    Reason: r.reason,
                    Nursing_Discharge: r.nursingDischarge || '',
                    HoursSinceLastAdmission: r.hoursSinceLastAdmission ?? di.unverifiedNa,
                    Readmission_30_Days: r.readmission30Days ?? 0,
                    Operations: r.operations,
                    OR_Creation_Date: r.orCreationDateRaw,
                    OR_Notes_Creation_Date: r.orNotesCreationDateRaw,
                    OperationEndTime: r.operationEndTimeRaw,
                  })),
                  'ELITEComply_Discharge_Cycle_DAMA_Review.csv'
                )
              }
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportCsv}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Quick Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                ['all', `All Discharges (${coreDischarges.length})`],
                ['dama', `DAMA Only (${metrics.damaCount})`],
                ['readmission', `30d Readmissions (${metrics.readmissionCases})`],
                ['surgical', `Surgical / OR (${metrics.surgicalCount})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setQuickMode(id)}
                className={`inline-flex items-center gap-1 h-8 px-3 rounded-md border font-medium whitespace-nowrap ${
                  quickMode === id
                    ? id === 'dama'
                      ? 'bg-red-700 text-white border-red-700'
                      : 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {id !== 'all' && <Filter className="w-3 h-3" />}
                <span>{label}</span>
              </button>
            ))}

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="GUID, Patient, Bed, Reason, Operations..."
                className="w-full h-8 ps-8 pe-2.5 border border-slate-200 rounded bg-white"
              />
            </div>

            {(locationFilter !== 'all' || categoryFilter !== 'all' || quickMode !== 'all' || search) && (
              <button
                type="button"
                onClick={() => {
                  setLocationFilter('all');
                  setCategoryFilter('all');
                  setQuickMode('all');
                  setSearch('');
                }}
                className="text-xs text-[#0D7377] font-medium hover:underline whitespace-nowrap"
              >
                {t.common.resetFilters}
              </button>
            )}
          </div>

          <div className="overflow-auto max-h-[65vh] border border-slate-200 rounded-md">
            <table className="w-full text-[11px] border-separate border-spacing-0">
              <thead>
                <tr>
                  <SortableTh
                    label={lang === 'ar' ? 'السرير / المعرّف' : 'Bed / Room'}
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
                    label={lang === 'ar' ? 'الاستشاري' : 'Consultant'}
                    sortKey="consultant"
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
                    label={lang === 'ar' ? 'حالة الخروج / DAMA' : 'Status / Discharge Type'}
                    sortKey="status"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    lang={lang}
                  />
                  <StaticStickyTh label={lang === 'ar' ? 'السبب وتمريض الخروج' : 'Reason & Nursing'} />
                  <SortableTh
                    label={lang === 'ar' ? 'ساعات منذ آخر دخول' : 'Hrs Since Last'}
                    sortKey="hours"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={lang === 'ar' ? 'إعادة 30 يوم' : '30d Readm'}
                    sortKey="readm"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                  <StaticStickyTh label={lang === 'ar' ? 'العمليات وأوقات OR' : 'Operations & OR'} />
                </tr>
              </thead>
              <tbody>
                {sortedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-500">
                      {t.common.noData}
                    </td>
                  </tr>
                ) : (
                  sortedRecords.map((r, idx) => {
                    const dama = isDamaRecord(r);
                    const readm = r.readmission30Days ?? 0;
                    const cleanSpec = cleanSortLabel(r.specialtyName || r.location) || 'Unspecified';
                    const prevSpec =
                      idx > 0
                        ? cleanSortLabel(
                            sortedRecords[idx - 1].specialtyName || sortedRecords[idx - 1].location
                          ) || 'Unspecified'
                        : null;
                    const showDivider =
                      sortState.key === 'specialty' &&
                      showSpecialtyDividers &&
                      cleanSpec !== prevSpec;

                    return (
                      <React.Fragment key={r.id}>
                        {showDivider && (
                          <SpecialtyGroupDividerRow
                            specialty={cleanSpec}
                            count={specialtyGroupCounts.get(cleanSpec) || 1}
                            colSpan={10}
                            lang={lang}
                          />
                        )}
                        <tr
                          className={dama ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-2.5 px-2.5 font-mono-data whitespace-nowrap border-b border-slate-100">
                            <div className="font-semibold text-[#0B1F3A]">
                              {r.admissionBed || '—'}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {r.patientAdmissionGuid || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 border-b border-slate-100">
                            <div className="font-medium text-[#0B1F3A]">
                              {r.patientName || '—'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {r.location || '—'} · {r.visitType || 'Inpatient'}
                              {r.age !== null ? ` · Age ${r.age}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                            <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                              {cleanSpec}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-700 whitespace-nowrap border-b border-slate-100">
                            {r.physicianName || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                            {r.admissionDateNormalized || r.admissionDateRaw || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                            <div
                              className={
                                dama ? 'font-semibold text-red-700' : 'font-medium text-slate-800'
                              }
                            >
                              {r.dischargeType || r.dischargedCategory || '—'}
                            </div>
                            {r.dischargedCategory && r.dischargeType && (
                              <div className="text-[10px] text-slate-500">
                                {r.dischargedCategory}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 min-w-[160px] text-slate-700 border-b border-slate-100">
                            <div>{r.reason || '—'}</div>
                            {r.nursingDischarge && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                Nursing: {r.nursingDischarge}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-slate-700 whitespace-nowrap border-b border-slate-100">
                            {r.hoursSinceLastAdmission !== null
                              ? `${r.hoursSinceLastAdmission.toFixed(0)}h`
                              : di.unverifiedNa}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-end font-mono-data whitespace-nowrap border-b border-slate-100 ${
                              readm > 0 ? 'text-amber-700 font-bold' : 'text-slate-400'
                            }`}
                          >
                            {readm}
                          </td>
                          <td className="py-2.5 px-2.5 min-w-[165px] border-b border-slate-100">
                            {r.operations?.trim() ? (
                              <div className="space-y-0.5">
                                <div className="font-medium text-slate-800">{r.operations}</div>
                                <div className="text-[10px] font-mono-data text-slate-500">
                                  OR: {r.orCreationDateRaw || '—'} · Notes:{' '}
                                  {r.orNotesCreationDateRaw || 'Blank'}
                                </div>
                                {r.operationEndTimeRaw && (
                                  <div className="text-[10px] font-mono-data text-slate-400">
                                    End: {r.operationEndTimeRaw}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
