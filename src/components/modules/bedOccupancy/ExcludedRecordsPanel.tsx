import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import {
  BedOccupancyRecord,
  DischargeRecord,
  DrgRecord,
  RecordExclusionCategory,
} from '../../../types/models';
import { exportRowsToCsv } from '../../../utils/excelUtils';
import {
  cleanEntityLabel,
  getEffectiveExclusionCategory,
} from '../../../utils/hospitalImportEngine';
import {
  cleanSortLabel,
  compareBeds,
  compareDates,
  compareText,
  SortDirection,
  TableSortState,
  toggleSortState,
} from '../../../utils/tableSortUtils';
import { EmptyState, SectionCard } from '../../ui/CommonUI';
import {
  SortableTh,
  SpecialtyGroupDividerRow,
} from '../../ui/SortableTableHeader';

type ExcludedSortKey =
  | 'reason'
  | 'date'
  | 'bed'
  | 'patient'
  | 'visit_type'
  | 'specialty'
  | 'consultant';

const EXCLUDED_SORT_DEFAULT_DIR: Record<ExcludedSortKey, SortDirection> = {
  reason: 'asc',
  date: 'desc',
  bed: 'asc',
  patient: 'asc',
  visit_type: 'asc',
  specialty: 'asc',
  consultant: 'asc',
};

interface ExcludedRecordsPanelProps {
  bedRecords: BedOccupancyRecord[];
  dischargeRecords: DischargeRecord[];
  drgRecords: DrgRecord[];
}

export interface UnifiedExcludedRow {
  id: string;
  source: 'Bed Occupancy' | 'Discharge' | 'DRG';
  date: string;
  reason: Exclude<RecordExclusionCategory, 'inpatient'>;
  bedOrLocation: string;
  patientName: string;
  visitType: string;
  specialty: string;
  physician: string;
  excelRowNumber: number;
}

const REASON_LABELS: Record<Exclude<RecordExclusionCategory, 'inpatient'>, string> = {
  home_care: 'Home Care',
  dialysis: 'Dialysis',
  er: 'ER / Emergency',
  outpatient: 'Outpatient (OPD)',
  pharmacy: 'Pharmacy',
  cafeteria: 'Cafeteria',
  test_dummy: 'Test / Dummy Record',
};

const ALL_REASONS: Array<Exclude<RecordExclusionCategory, 'inpatient'>> = [
  'home_care',
  'dialysis',
  'er',
  'outpatient',
  'pharmacy',
  'cafeteria',
  'test_dummy',
];

export function ExcludedRecordsPanel({
  bedRecords,
  dischargeRecords,
  drgRecords,
}: ExcludedRecordsPanelProps) {
  const { lang, t } = useApp();
  const di = t.dataImport;

  const [reasonFilter, setReasonFilter] = useState<'all' | Exclude<RecordExclusionCategory, 'inpatient'>>('all');
  const [search, setSearch] = useState<string>('');
  const [sortState, setSortState] = useState<TableSortState<ExcludedSortKey>>({
    key: 'reason',
    direction: 'asc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState(true);

  const handleSortColumn = (key: ExcludedSortKey) => {
    setSortState((prev) => toggleSortState(prev, key, EXCLUDED_SORT_DEFAULT_DIR[key]));
  };

  const excludedRows = useMemo<UnifiedExcludedRow[]>(() => {
    const list: UnifiedExcludedRow[] = [];

    for (const r of bedRecords) {
      const cat = getEffectiveExclusionCategory(r);
      if (cat === 'inpatient') continue;
      list.push({
        id: r.id,
        source: 'Bed Occupancy',
        date: r.censusDate,
        reason: cat,
        bedOrLocation: cleanEntityLabel(r.bedNumber),
        patientName: cleanEntityLabel(r.patientName),
        visitType: cleanEntityLabel(r.visitType),
        specialty: cleanEntityLabel(r.specialty),
        physician: cleanEntityLabel(r.treatingPhysicianName),
        excelRowNumber: r.excelRowNumber,
      });
    }

    for (const r of dischargeRecords) {
      const cat = getEffectiveExclusionCategory(r);
      if (cat === 'inpatient') continue;
      list.push({
        id: r.id,
        source: 'Discharge',
        date: r.admissionDateNormalized || r.admissionDateRaw || '—',
        reason: cat,
        bedOrLocation: cleanEntityLabel(r.admissionBed || r.location),
        patientName: cleanEntityLabel(r.patientName || r.patientAdmissionGuid),
        visitType: cleanEntityLabel(r.visitType),
        specialty: cleanEntityLabel(r.location),
        physician: '—',
        excelRowNumber: r.excelRowNumber,
      });
    }

    for (const r of drgRecords) {
      const cat = getEffectiveExclusionCategory(r);
      if (cat === 'inpatient') continue;
      list.push({
        id: r.id,
        source: 'DRG',
        date: '—',
        reason: cat,
        bedOrLocation: r.drg || '—',
        patientName: cleanEntityLabel(r.patientName),
        visitType: cleanEntityLabel(r.visitType),
        specialty: cleanEntityLabel(r.parentSpecialty),
        physician: cleanEntityLabel(r.physician),
        excelRowNumber: r.excelRowNumber,
      });
    }

    return list;
  }, [bedRecords, dischargeRecords, drgRecords]);

  const countsByReason = useMemo(() => {
    const map: Record<Exclude<RecordExclusionCategory, 'inpatient'>, number> = {
      home_care: 0,
      dialysis: 0,
      er: 0,
      outpatient: 0,
      pharmacy: 0,
      cafeteria: 0,
      test_dummy: 0,
    };
    for (const row of excludedRows) {
      map[row.reason]++;
    }
    return map;
  }, [excludedRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return excludedRows.filter((r) => {
      if (reasonFilter !== 'all' && r.reason !== reasonFilter) return false;
      if (q) {
        const hay = `${r.bedOrLocation} ${r.patientName} ${r.visitType} ${r.specialty} ${r.physician} ${REASON_LABELS[r.reason]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [excludedRows, reasonFilter, search]);

  const sortedRows = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortState.key) {
        case 'reason':
          cmp = compareText(REASON_LABELS[a.reason], REASON_LABELS[b.reason], sortState.direction);
          break;
        case 'date':
          cmp = compareDates(a.date, b.date, sortState.direction);
          break;
        case 'bed':
          cmp = compareBeds(a.bedOrLocation, b.bedOrLocation, sortState.direction);
          break;
        case 'patient':
          cmp = compareText(a.patientName, b.patientName, sortState.direction);
          break;
        case 'visit_type':
          cmp = compareText(a.visitType, b.visitType, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(
            a.specialty || 'Unspecified',
            b.specialty || 'Unspecified',
            sortState.direction
          );
          break;
        case 'consultant':
          cmp = compareText(a.physician, b.physician, sortState.direction);
          break;
      }
      if (cmp !== 0) return cmp;
      return compareBeds(a.bedOrLocation, b.bedOrLocation, 'asc');
    });
    return list;
  }, [filtered, sortState]);

  const specialtyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return counts;
    for (const r of sortedRows) {
      const sp = cleanSortLabel(r.specialty) || 'Unspecified';
      counts.set(sp, (counts.get(sp) || 0) + 1);
    }
    return counts;
  }, [sortedRows, sortState.key, showSpecialtyDividers]);

  return (
    <div className="space-y-5">
      <SectionCard
        title={`${di.excludedIsolationTitle} (${excludedRows.length})`}
        subtitle="Non-inpatient rows (Home Care, Dialysis, ER, Outpatient, Pharmacy, Cafeteria, Test) excluded from inpatient scoring."
        rightSlot={
          excludedRows.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  sortedRows.map((r) => ({
                    Source: r.source,
                    Date: r.date,
                    Exclusion_Reason: REASON_LABELS[r.reason],
                    Bed_Or_Location: r.bedOrLocation,
                    Patient_Name: r.patientName,
                    VisitType: r.visitType,
                    Specialty: r.specialty,
                    Physician: r.physician,
                    Excel_Row: r.excelRowNumber,
                  })),
                  'ELITEComply_Excluded_NonInpatient_Records.csv'
                )
              }
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportCsv}</span>
            </button>
          ) : undefined
        }
      >
        {excludedRows.length === 0 ? (
          <EmptyState message="No Home Care, Dialysis, ER, Outpatient, Pharmacy, Cafeteria, or Test/Dummy rows found in uploaded files." />
        ) : (
          <div className="space-y-4">
            {/* Reason Breakdown Interactive Filter Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setReasonFilter('all')}
                  className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                    reasonFilter === 'all'
                      ? 'bg-[#0B1F3A] text-white font-medium'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All Excluded ({excludedRows.length})
                </button>
                {ALL_REASONS.map((rKey) => (
                  <button
                    key={rKey}
                    type="button"
                    onClick={() => setReasonFilter(rKey)}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                      reasonFilter === rKey
                        ? 'bg-[#0D7377] text-white font-medium'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {REASON_LABELS[rKey]}{' '}
                    <span className="font-mono-data opacity-85">({countsByReason[rKey]})</span>
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64 text-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search excluded rows..."
                  className="w-full h-8 ps-8 pe-2.5 border border-slate-200 rounded bg-white"
                />
              </div>
            </div>

            <div className="overflow-auto max-h-[62vh] border border-slate-200 rounded-md">
              <table className="w-full text-xs border-separate border-spacing-0">
                <thead>
                  <tr>
                    <SortableTh
                      label={lang === 'ar' ? 'سبب الاستبعاد' : 'Status / Exclusion'}
                      sortKey="reason"
                      activeSortKey={sortState.key}
                      direction={sortState.direction}
                      onSort={handleSortColumn}
                      lang={lang}
                    />
                    <SortableTh
                      label={lang === 'ar' ? 'المصدر / التاريخ' : 'Source / Date'}
                      sortKey="date"
                      activeSortKey={sortState.key}
                      direction={sortState.direction}
                      onSort={handleSortColumn}
                      lang={lang}
                    />
                    <SortableTh
                      label={lang === 'ar' ? 'السرير / الموقع' : 'Bed / Room'}
                      sortKey="bed"
                      activeSortKey={sortState.key}
                      direction={sortState.direction}
                      onSort={handleSortColumn}
                      lang={lang}
                    />
                    <SortableTh
                      label={lang === 'ar' ? 'اسم المريض' : 'Patient Name'}
                      sortKey="patient"
                      activeSortKey={sortState.key}
                      direction={sortState.direction}
                      onSort={handleSortColumn}
                      lang={lang}
                    />
                    <SortableTh
                      label={lang === 'ar' ? 'نوع الزيارة' : 'VisitType'}
                      sortKey="visit_type"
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
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row, idx) => {
                    const cleanSpec = cleanSortLabel(row.specialty) || 'Unspecified';
                    const prevSpec =
                      idx > 0
                        ? cleanSortLabel(sortedRows[idx - 1].specialty) || 'Unspecified'
                        : null;
                    const showDivider =
                      sortState.key === 'specialty' &&
                      showSpecialtyDividers &&
                      cleanSpec !== prevSpec;

                    return (
                      <React.Fragment key={row.id}>
                        {showDivider && (
                          <SpecialtyGroupDividerRow
                            specialty={cleanSpec}
                            count={specialtyGroupCounts.get(cleanSpec) || 1}
                            colSpan={7}
                            lang={lang}
                          />
                        )}
                        <tr className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                            <span
                              className={
                                row.reason === 'test_dummy'
                                  ? 'text-red-700 font-semibold'
                                  : row.reason === 'home_care' || row.reason === 'dialysis'
                                  ? 'text-amber-700 font-medium'
                                  : 'text-slate-700 font-medium'
                              }
                            >
                              {REASON_LABELS[row.reason]}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-600 whitespace-nowrap border-b border-slate-100">
                            <span>{row.source}</span>
                            <span className="text-slate-400 mx-1">·</span>
                            <span className="font-mono-data">{row.date}</span>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono-data text-slate-700 whitespace-nowrap border-b border-slate-100">
                            {row.bedOrLocation || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 font-medium text-[#0B1F3A] border-b border-slate-100">
                            {row.patientName || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-600 border-b border-slate-100">
                            {row.visitType || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-600 border-b border-slate-100">
                            {cleanSpec}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-600 border-b border-slate-100">
                            {row.physician || '—'}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
