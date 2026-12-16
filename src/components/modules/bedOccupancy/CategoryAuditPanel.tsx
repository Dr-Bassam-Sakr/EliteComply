import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { pickLang } from '../../../i18n/translations';
import {
  computeCategoryAuditScorecards,
  DailyBedSnapshot,
  DOC_AUDIT_CATEGORIES,
  DocAuditCategoryId,
} from '../../../utils/bedOccupancyAuditEngine';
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
import { EmptyState, SectionCard } from '../../ui/CommonUI';
import {
  SortableTh,
  SpecialtyGroupDividerRow,
  StaticStickyTh,
} from '../../ui/SortableTableHeader';

type CategoryMissingSortKey =
  | 'bed'
  | 'patient'
  | 'specialty'
  | 'consultant'
  | 'admission_date'
  | 'los';

const CATEGORY_SORT_DEFAULT_DIR: Record<CategoryMissingSortKey, SortDirection> = {
  bed: 'asc',
  patient: 'asc',
  specialty: 'asc',
  consultant: 'asc',
  admission_date: 'desc',
  los: 'desc',
};

interface CategoryAuditPanelProps {
  snapshots: DailyBedSnapshot[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
}

function getComplianceTone(pct: number | null): string {
  if (pct === null) return 'text-slate-500';
  if (pct >= 90) return 'text-emerald-700';
  if (pct >= 75) return 'text-amber-700';
  return 'text-red-700';
}

function getBarColor(pct: number | null): string {
  if (pct === null) return 'bg-slate-300';
  if (pct >= 90) return 'bg-emerald-600';
  if (pct >= 75) return 'bg-amber-500';
  return 'bg-red-600';
}

export function CategoryAuditPanel({
  snapshots,
  selectedDate,
  onSelectDate,
}: CategoryAuditPanelProps) {
  const { lang, t } = useApp();
  const di = t.dataImport;

  const [selectedCategory, setSelectedCategory] =
    useState<DocAuditCategoryId>('initial_assessment');
  const [missingSearch, setMissingSearch] = useState<string>('');
  const [missingSpecialty, setMissingSpecialty] = useState<string>('all');
  const [missingPhysician, setMissingPhysician] = useState<string>('all');
  const [sortState, setSortState] = useState<TableSortState<CategoryMissingSortKey>>({
    key: 'bed',
    direction: 'asc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState(true);

  const handleSortColumn = (key: CategoryMissingSortKey) => {
    setSortState((prev) => toggleSortState(prev, key, CATEGORY_SORT_DEFAULT_DIR[key]));
  };

  const activeSnapshot = useMemo(
    () => snapshots.find((s) => s.date === selectedDate) || snapshots[0] || null,
    [snapshots, selectedDate]
  );

  const scorecards = useMemo(() => {
    if (!activeSnapshot) return null;
    return computeCategoryAuditScorecards(activeSnapshot.coreInpatients);
  }, [activeSnapshot]);

  const activeCard = scorecards ? scorecards[selectedCategory] : null;

  const missingFilterOptions = useMemo(() => {
    if (!activeCard) return { specialties: [] as string[], physicians: [] as string[] };
    const sp = new Set<string>();
    const ph = new Set<string>();
    for (const r of activeCard.missingRecords) {
      if (r.specialty) sp.add(r.specialty);
      if (r.treatingPhysicianName) ph.add(r.treatingPhysicianName);
    }
    return {
      specialties: Array.from(sp).sort(),
      physicians: Array.from(ph).sort(),
    };
  }, [activeCard]);

  const filteredMissingRecords = useMemo(() => {
    if (!activeCard) return [];
    const q = missingSearch.trim().toLowerCase();
    return activeCard.missingRecords.filter((r) => {
      if (missingSpecialty !== 'all' && r.specialty !== missingSpecialty) return false;
      if (missingPhysician !== 'all' && r.treatingPhysicianName !== missingPhysician) {
        return false;
      }
      if (q) {
        const hay = `${r.bedNumber} ${r.patientName} ${r.specialty} ${r.treatingPhysicianName} ${r.documentationFields.operations}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeCard, missingSearch, missingSpecialty, missingPhysician]);

  const sortedMissingRecords = useMemo(() => {
    const list = [...filteredMissingRecords];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortState.key) {
        case 'bed':
          cmp = compareBeds(a.bedNumber, b.bedNumber, sortState.direction);
          break;
        case 'patient':
          cmp = compareText(a.patientName, b.patientName, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(a.specialty || 'Unspecified', b.specialty || 'Unspecified', sortState.direction);
          break;
        case 'consultant':
          cmp = compareText(a.treatingPhysicianName, b.treatingPhysicianName, sortState.direction);
          break;
        case 'admission_date':
          cmp = compareDates(
            a.admissionDateNormalized || a.admissionDateRaw,
            b.admissionDateNormalized || b.admissionDateRaw,
            sortState.direction
          );
          break;
        case 'los':
          cmp = compareNumbers(a.sourceLos, b.sourceLos, sortState.direction);
          break;
      }
      if (cmp !== 0) return cmp;
      return compareBeds(a.bedNumber, b.bedNumber, 'asc');
    });
    return list;
  }, [filteredMissingRecords, sortState]);

  const specialtyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return counts;
    for (const r of sortedMissingRecords) {
      const sp = cleanSortLabel(r.specialty) || 'Unspecified';
      counts.set(sp, (counts.get(sp) || 0) + 1);
    }
    return counts;
  }, [sortedMissingRecords, sortState.key, showSpecialtyDividers]);

  if (!activeSnapshot || !scorecards || !activeCard) {
    return (
      <SectionCard title={di.categoryAuditTitle} subtitle={di.categoryAuditSubtitle}>
        <EmptyState message={di.dailyReviewEmpty} />
      </SectionCard>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Snapshot Date Selector + 8 Individual Category Audit Scorecards */}
      <SectionCard
        title={di.categoryAuditTitle}
        subtitle={di.categoryAuditSubtitle}
        rightSlot={
          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-500 whitespace-nowrap">{di.snapshotDateLabel}:</label>
            <select
              value={activeSnapshot.date}
              onChange={(e) => onSelectDate(e.target.value)}
              className="h-8 px-2.5 font-mono-data border border-slate-200 rounded bg-white text-[#0B1F3A]"
            >
              {snapshots.map((s) => (
                <option key={s.date} value={s.date}>
                  {s.date} ({s.coreInpatients.length} inpatients)
                </option>
              ))}
            </select>
          </div>
        }
      >
        <div className="space-y-5">
          {/* 8 Individual Category Scorecards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {DOC_AUDIT_CATEGORIES.map((meta) => {
              const card = scorecards[meta.id];
              const isSelected = selectedCategory === meta.id;
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(meta.id);
                    setMissingSpecialty('all');
                    setMissingPhysician('all');
                    setMissingSearch('');
                  }}
                  className={`text-start p-4 rounded-lg border transition-colors flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-[#0B1F3A] bg-slate-50/90 ring-1 ring-[#0B1F3A]/15'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0B1F3A]">
                        {pickLang(lang, meta.labelEn, meta.labelAr)}
                      </span>
                      <span
                        className={`text-lg font-semibold font-mono-data ${getComplianceTone(
                          card.compliancePct
                        )}`}
                      >
                        {card.compliancePct !== null ? `${card.compliancePct.toFixed(1)}%` : 'N/A'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {pickLang(lang, meta.columnsEn, meta.columnsAr)}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${getBarColor(card.compliancePct)} transition-all`}
                        style={{ width: `${card.compliancePct ?? 0}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono-data text-slate-600">
                      <span>
                        <strong className="text-emerald-700">{card.completeCount}</strong> /{' '}
                        {card.eligibleCount} {di.statusComplete}
                      </span>
                      <span className={card.blankCount > 0 ? 'text-amber-700 font-medium' : 'text-slate-400'}>
                        {card.blankCount} {di.statusBlankUnverified.split('/')[0].trim()}
                      </span>
                    </div>
                    {card.notApplicableCount > 0 && (
                      <div className="text-[10px] text-slate-500">
                        {card.notApplicableCount} {di.statusNotApplicable} (excluded from denominator)
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Category Filter Tabs */}
          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
            {DOC_AUDIT_CATEGORIES.map((meta) => {
              const card = scorecards[meta.id];
              const isSelected = selectedCategory === meta.id;
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(meta.id);
                    setMissingSpecialty('all');
                    setMissingPhysician('all');
                    setMissingSearch('');
                  }}
                  className={`px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#0D7377] text-white font-medium'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {pickLang(lang, meta.labelEn, meta.labelAr)}{' '}
                  <span className="font-mono-data opacity-85">
                    ({card.blankCount} missing)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </SectionCard>

      {/* Selected Category Deep-Dive: Exact Missing Patients Today */}
      <SectionCard
        title={`${pickLang(lang, activeCard.meta.labelEn, activeCard.meta.labelAr)} — ${di.missingTodayTitle} (${activeCard.blankCount})`}
        subtitle={`${pickLang(lang, activeCard.meta.ruleEn, activeCard.meta.ruleAr)} · ${di.eligibleInpatientsLabel}: ${activeCard.eligibleCount} · ${di.statusComplete}: ${activeCard.completeCount} (${activeCard.compliancePct !== null ? `${activeCard.compliancePct.toFixed(1)}%` : 'N/A'}) · ${di.statusBlankUnverified}: ${activeCard.blankCount} (${activeCard.blankPct !== null ? `${activeCard.blankPct.toFixed(1)}%` : 'N/A'})${activeCard.notApplicableCount > 0 ? ` · ${di.statusNotApplicable}: ${activeCard.notApplicableCount}` : ''}`}
        rightSlot={
          activeCard.missingRecords.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  sortedMissingRecords.map((r) => ({
                    Snapshot_Date: activeSnapshot.date,
                    Category: activeCard.meta.labelEn,
                    Bed: r.bedNumber,
                    Patient_Name: r.patientName,
                    Specialty: r.specialty,
                    Treating_Physician: r.treatingPhysicianName,
                    Admission_Date: r.admissionDateNormalized || r.admissionDateRaw,
                    Source_LOS: r.sourceLos ?? di.unverifiedNa,
                    Operations: r.documentationFields.operations || '',
                    Status: di.statusBlankUnverified,
                  })),
                  `ELITEComply_Missing_${activeCard.meta.id}_${activeSnapshot.date}.csv`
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
        {activeCard.missingRecords.length === 0 ? (
          <div className="py-6 text-center text-xs text-emerald-700 font-medium">
            All {activeCard.eligibleCount} eligible Core Inpatient beds have{' '}
            {pickLang(lang, activeCard.meta.labelEn, activeCard.meta.labelAr)} documented on{' '}
            {activeSnapshot.date}.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={missingSearch}
                  onChange={(e) => setMissingSearch(e.target.value)}
                  placeholder="Filter by Bed#, Patient, Physician..."
                  className="w-full h-8 ps-8 pe-2.5 border border-slate-200 rounded bg-white"
                />
              </div>
              <select
                value={missingSpecialty}
                onChange={(e) => setMissingSpecialty(e.target.value)}
                className="h-8 px-2 border border-slate-200 rounded bg-white"
              >
                <option value="all">{t.common.allDepartments}</option>
                {missingFilterOptions.specialties.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={missingPhysician}
                onChange={(e) => setMissingPhysician(e.target.value)}
                className="h-8 px-2 border border-slate-200 rounded bg-white"
              >
                <option value="all">{t.common.allPhysicians}</option>
                {missingFilterOptions.physicians.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-auto max-h-[60vh] border border-slate-200 rounded-md">
              <table className="w-full text-xs border-separate border-spacing-0">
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
                      label={lang === 'ar' ? 'اسم المريض' : 'Patient Name'}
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
                      label="LOS"
                      sortKey="los"
                      activeSortKey={sortState.key}
                      direction={sortState.direction}
                      onSort={handleSortColumn}
                      align="end"
                      lang={lang}
                    />
                    {selectedCategory === 'operative_notes' && (
                      <StaticStickyTh label={lang === 'ar' ? 'العمليات' : 'Operations'} />
                    )}
                    <StaticStickyTh label={t.common.status} />
                  </tr>
                </thead>
                <tbody>
                  {sortedMissingRecords.map((r, idx) => {
                    const cleanSpec = cleanSortLabel(r.specialty) || 'Unspecified';
                    const prevSpec =
                      idx > 0
                        ? cleanSortLabel(sortedMissingRecords[idx - 1].specialty) || 'Unspecified'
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
                            colSpan={selectedCategory === 'operative_notes' ? 8 : 7}
                            lang={lang}
                          />
                        )}
                        <tr className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-2.5 font-mono-data font-semibold text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                            {r.bedNumber}
                          </td>
                          <td className="py-2.5 px-2.5 font-medium text-[#0B1F3A] border-b border-slate-100">
                            {r.patientName}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-700 border-b border-slate-100">
                            {cleanSpec}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-700 border-b border-slate-100">
                            {r.treatingPhysicianName || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                            {r.admissionDateNormalized || r.admissionDateRaw || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-700 border-b border-slate-100">
                            {r.sourceLos !== null ? `${r.sourceLos.toFixed(1)}d` : di.unverifiedNa}
                          </td>
                          {selectedCategory === 'operative_notes' && (
                            <td className="py-2.5 px-2.5 text-slate-700 border-b border-slate-100">
                              {r.documentationFields.operations}
                            </td>
                          )}
                          <td className="py-2.5 px-2.5 text-amber-800 font-medium whitespace-nowrap border-b border-slate-100">
                            {di.statusBlankUnverified}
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

      {/* Breakdown by Specialty & Breakdown by Treating Physician (Side-by-Side) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          title={`${pickLang(lang, activeCard.meta.labelEn, activeCard.meta.labelAr)} — Breakdown by Specialty`}
          subtitle="Core Inpatient eligible episodes only (excluding Not Applicable, Home Care, Dialysis, ER, OPD, Pharmacy, Cafeteria, Test/Dummy)."
        >
          {activeCard.bySpecialty.length === 0 ? (
            <EmptyState message={t.common.noData} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pe-3 text-start">Specialty</th>
                    <th className="py-2 px-2 text-end">Eligible (n)</th>
                    <th className="py-2 px-2 text-end">{di.statusComplete}</th>
                    <th className="py-2 px-2 text-end">Blank</th>
                    <th className="py-2 ps-2 text-end">Compliance %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeCard.bySpecialty.map((s) => (
                    <tr key={s.specialty} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">{s.specialty}</td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                        {s.eligibleCount}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-emerald-700">
                        {s.completeCount}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-end font-mono-data ${
                          s.blankCount > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {s.blankCount}
                      </td>
                      <td
                        className={`py-2.5 ps-2 text-end font-mono-data font-semibold ${getComplianceTone(
                          s.compliancePct
                        )}`}
                      >
                        {s.compliancePct !== null ? `${s.compliancePct.toFixed(1)}%` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title={`${pickLang(lang, activeCard.meta.labelEn, activeCard.meta.labelAr)} — Breakdown by Treating Physician`}
          subtitle="Always displays eligible sample size (n) alongside completion percentage. Measures documentation completeness only."
        >
          {activeCard.byPhysician.length === 0 ? (
            <EmptyState message={t.common.noData} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pe-3 text-start">TreatingPhysicianName</th>
                    <th className="py-2 px-2 text-end">Sample (n)</th>
                    <th className="py-2 px-2 text-end">Complete / Elig.</th>
                    <th className="py-2 px-2 text-end">Blank</th>
                    <th className="py-2 ps-2 text-end">Compliance %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeCard.byPhysician.map((p) => (
                    <tr key={p.physician} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pe-3">
                        <div className="font-medium text-[#0B1F3A]">{p.physician}</div>
                        <div className="text-[10px] text-slate-500">{p.specialty}</div>
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                        n={p.eligibleCount}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-slate-700">
                        {p.completeCount} / {p.eligibleCount}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-end font-mono-data ${
                          p.blankCount > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        {p.blankCount}
                      </td>
                      <td
                        className={`py-2.5 ps-2 text-end font-mono-data font-semibold ${getComplianceTone(
                          p.compliancePct
                        )}`}
                      >
                        {p.compliancePct !== null ? `${p.compliancePct.toFixed(1)}%` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
