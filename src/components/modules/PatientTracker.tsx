import React, { useMemo, useState } from 'react';
import { Download, Plus, Search, Upload, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import { PatientEpisode, RequirementStatus } from '../../types/models';
import { calculateEpisodeCompliance, formatRatio } from '../../utils/analytics';
import { exportRowsToCsv, exportRowsToExcel } from '../../utils/excelUtils';
import {
  cleanSortLabel,
  compareBeds,
  compareDates,
  compareNumbers,
  compareText,
  parseSortableDateMs,
  SortDirection,
  TableSortState,
  toggleSortState,
} from '../../utils/tableSortUtils';
import {
  ComplianceBar,
  EmptyState,
  PageHeader,
  RequirementStatusText,
  SectionCard,
} from '../ui/CommonUI';
import {
  SortableTh,
  SpecialtyGroupDividerRow,
  StaticStickyTh,
} from '../ui/SortableTableHeader';

type TrackerSortKey =
  | 'bed'
  | 'patient'
  | 'specialty'
  | 'specialist'
  | 'admission_date'
  | 'los'
  | 'status';

const TRACKER_SORT_DEFAULT_DIR: Record<TrackerSortKey, SortDirection> = {
  bed: 'asc',
  patient: 'asc',
  specialty: 'asc',
  specialist: 'asc',
  admission_date: 'desc',
  los: 'desc',
  status: 'asc',
};

function computeEpisodeLosDays(ep: PatientEpisode): number | null {
  const admMs = parseSortableDateMs(ep.admissionDate);
  if (admMs === null) return null;
  const endMs = ep.dischargeDate
    ? parseSortableDateMs(ep.dischargeDate)
    : Date.UTC(2026, 11, 8);
  if (endMs === null) return null;
  return Math.max(0, Math.round((endMs - admMs) / 86_400_000));
}

export function PatientTracker() {
  const {
    state,
    lang,
    t,
    addEpisode,
    openEpisodeInAudit,
    setActiveNav,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'verified' | 'imported'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'discharged'>('all');
  const [sortState, setSortState] = useState<TableSortState<TrackerSortKey>>({
    key: 'status',
    direction: 'asc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState(true);

  const [drawerEpisodeId, setDrawerEpisodeId] = useState<string | null>(null);

  const handleSortColumn = (key: TrackerSortKey) => {
    setSortState((prev) => toggleSortState(prev, key, TRACKER_SORT_DEFAULT_DIR[key]));
  };
  const [showAddForm, setShowAddForm] = useState(false);

  // Add Episode Form State
  const [newPatientId, setNewPatientId] = useState('MRN-80501');
  const [newEpisodeId, setNewEpisodeId] = useState('EP-2612-099');
  const [newDeptId, setNewDeptId] = useState(state.departments[0]?.id || 'dept-gm');
  const [newWardId, setNewWardId] = useState(state.wards[0]?.id || 'ward-gm-a');
  const [newPhyId, setNewPhyId] = useState(state.physicians[0]?.id || 'phy-101');
  const [newAdmissionDate, setNewAdmissionDate] = useState('2026-12-08');
  const [newDischargeDate, setNewDischargeDate] = useState('');
  const [newHasSurgery, setNewHasSurgery] = useState(false);

  const deptMap = useMemo(() => new Map(state.departments.map((d) => [d.id, d])), [state.departments]);
  const wardMap = useMemo(() => new Map(state.wards.map((w) => [w.id, w])), [state.wards]);
  const phyMap = useMemo(() => new Map(state.physicians.map((p) => [p.id, p])), [state.physicians]);

  const filteredEpisodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.episodes.filter((ep) => {
      if (deptFilter !== 'all' && ep.departmentId !== deptFilter) return false;
      if (periodFilter !== 'all' && ep.period !== periodFilter) return false;
      if (sourceFilter === 'verified' && !ep.isVerifiedAudit) return false;
      if (sourceFilter === 'imported' && ep.isVerifiedAudit) return false;
      if (statusFilter !== 'all' && ep.episodeStatus !== statusFilter) return false;

      if (q) {
        const dept = deptMap.get(ep.departmentId);
        const ward = wardMap.get(ep.wardId);
        const phy = phyMap.get(ep.physicianId);
        const haystack = [
          ep.patientId,
          ep.episodeId,
          dept?.nameEn,
          dept?.nameAr,
          ward?.nameEn,
          ward?.nameAr,
          phy?.nameEn,
          phy?.nameAr,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    state.episodes,
    searchQuery,
    deptFilter,
    periodFilter,
    sourceFilter,
    statusFilter,
    deptMap,
    wardMap,
    phyMap,
  ]);

  const sortedEpisodes = useMemo(() => {
    const decorated = filteredEpisodes.map((ep) => {
      const dept = deptMap.get(ep.departmentId);
      const ward = wardMap.get(ep.wardId);
      const phy = phyMap.get(ep.physicianId);
      const comp = calculateEpisodeCompliance(ep, state.requirements);
      const deptLabel = dept ? cleanSortLabel(pickLang(lang, dept.nameEn, dept.nameAr)) : 'Unspecified';
      const wardLabel = ward ? cleanSortLabel(pickLang(lang, ward.nameEn, ward.nameAr)) : '';
      const phyLabel = phy ? cleanSortLabel(pickLang(lang, phy.nameEn, phy.nameAr)) : '';
      const losDays = computeEpisodeLosDays(ep);
      return { ep, dept, ward, phy, comp, deptLabel, wardLabel, phyLabel, losDays };
    });

    decorated.sort((a, b) => {
      let cmp = 0;
      switch (sortState.key) {
        case 'bed':
          cmp = compareBeds(a.wardLabel || a.ep.episodeId, b.wardLabel || b.ep.episodeId, sortState.direction);
          break;
        case 'patient':
          cmp = compareText(a.ep.patientId, b.ep.patientId, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(a.deptLabel, b.deptLabel, sortState.direction);
          break;
        case 'specialist':
          cmp = compareText(a.phyLabel, b.phyLabel, sortState.direction);
          break;
        case 'admission_date':
          cmp = compareDates(a.ep.admissionDate, b.ep.admissionDate, sortState.direction);
          break;
        case 'los':
          cmp = compareNumbers(a.losDays, b.losDays, sortState.direction);
          break;
        case 'status': {
          // Ascending: lowest compliance / missing gaps first; Descending: complete first
          const pctA = a.comp.compliancePct ?? 101;
          const pctB = b.comp.compliancePct ?? 101;
          cmp = compareNumbers(pctA, pctB, sortState.direction);
          break;
        }
      }
      if (cmp !== 0) return cmp;
      return compareBeds(a.wardLabel || a.ep.episodeId, b.wardLabel || b.ep.episodeId, 'asc');
    });

    return decorated;
  }, [filteredEpisodes, deptMap, wardMap, phyMap, state.requirements, lang, sortState]);

  const specialtyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return counts;
    for (const item of sortedEpisodes) {
      counts.set(item.deptLabel, (counts.get(item.deptLabel) || 0) + 1);
    }
    return counts;
  }, [sortedEpisodes, sortState.key, showSpecialtyDividers]);

  const drawerEpisode = useMemo(
    () => state.episodes.find((e) => e.id === drawerEpisodeId) || null,
    [state.episodes, drawerEpisodeId]
  );

  const buildExportData = () =>
    sortedEpisodes.map(({ ep, dept, ward, phy, comp }) => {
      return {
        Patient_ID: ep.patientId,
        Episode_ID: ep.episodeId,
        Department: dept ? pickLang(lang, dept.nameEn, dept.nameAr) : '',
        Ward: ward ? pickLang(lang, ward.nameEn, ward.nameAr) : '',
        Physician: phy ? pickLang(lang, phy.nameEn, phy.nameAr) : '',
        Admission_Date: ep.admissionDate,
        Discharge_Date: ep.dischargeDate || '',
        Episode_Status: ep.episodeStatus === 'active' ? t.common.activeInpatient : t.common.discharged,
        Record_Source: ep.isVerifiedAudit ? t.common.verifiedAudit : t.common.importedRecord,
        Completed_Items: comp.completed,
        Applicable_Items: comp.applicable,
        Completion_Pct: comp.compliancePct !== null ? Number(comp.compliancePct.toFixed(1)) : 0,
      };
    });

  const handleCreateEpisode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPatientId.trim() || !newEpisodeId.trim() || !newAdmissionDate) return;

    const epStatus = newDischargeDate ? 'discharged' : 'active';
    const reqs: PatientEpisode['requirements'] = {};
    for (const r of state.requirements) {
      let status: RequirementStatus = 'missing';
      if (r.applicability === 'surgical_only' && !newHasSurgery) status = 'not_applicable';
      if (r.applicability === 'discharged_only' && epStatus === 'active') status = 'not_applicable';
      reqs[r.id] = {
        status,
        auditorName: 'New Episode Entry',
        auditDate: newAdmissionDate,
        comments: 'Awaiting initial clinical documentation audit.',
        evidenceRef: '',
        source: 'imported',
      };
    }

    const created: PatientEpisode = {
      id: `ep-manual-${Date.now()}`,
      patientId: newPatientId.trim(),
      episodeId: newEpisodeId.trim(),
      departmentId: newDeptId,
      wardId: newWardId,
      physicianId: newPhyId,
      admissionDate: newAdmissionDate,
      dischargeDate: newDischargeDate || null,
      episodeStatus: epStatus,
      hasSurgery: newHasSurgery,
      recordSource: 'imported',
      isVerifiedAudit: false,
      lastAuditedDate: null,
      lastAuditor: null,
      period: newAdmissionDate.slice(0, 7),
      requirements: reqs,
      auditHistory: [],
    };
    addEpisode(created);
    setShowAddForm(false);
    setNewPatientId(`MRN-${Math.floor(80510 + Math.random() * 400)}`);
    setNewEpisodeId(`EP-2612-${Math.floor(110 + Math.random() * 800)}`);
  };

  const deptWards = state.wards.filter((w) => w.departmentId === newDeptId);
  const deptPhys = state.physicians.filter((p) => p.departmentId === newDeptId);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.tracker.title}
        subtitle={t.tracker.subtitle}
        actions={
          <>
            <button
              type="button"
              onClick={() => setActiveNav('data_import_validation')}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#0D7377]" />
              <span>{t.common.importExcel}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(buildExportData(), 'Patient_Episodes', 'ELITEComply_Episodes.xlsx')
              }
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportExcel}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(buildExportData(), 'ELITEComply_Episodes.csv')
              }
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportCsv}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.tracker.addEpisode}</span>
            </button>
          </>
        }
      />

      {/* Add Episode Inline Form */}
      {showAddForm && (
        <SectionCard title={t.tracker.addEpisode}>
          <form onSubmit={handleCreateEpisode} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.patientId} *
              </label>
              <input
                type="text"
                required
                value={newPatientId}
                onChange={(e) => setNewPatientId(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono-data border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.episodeId} *
              </label>
              <input
                type="text"
                required
                value={newEpisodeId}
                onChange={(e) => setNewEpisodeId(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono-data border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.department} *
              </label>
              <select
                value={newDeptId}
                onChange={(e) => {
                  const nextDept = e.target.value;
                  setNewDeptId(nextDept);
                  const w = state.wards.find((x) => x.departmentId === nextDept);
                  if (w) setNewWardId(w.id);
                  const p = state.physicians.find((x) => x.departmentId === nextDept);
                  if (p) setNewPhyId(p.id);
                  const d = state.departments.find((x) => x.id === nextDept);
                  if (d) setNewHasSurgery(d.isSurgical);
                }}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
              >
                {state.departments
                  .filter((d) => d.active)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {pickLang(lang, d.nameEn, d.nameAr)}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.ward}
              </label>
              <select
                value={newWardId}
                onChange={(e) => setNewWardId(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
              >
                {(deptWards.length > 0 ? deptWards : state.wards).map((w) => (
                  <option key={w.id} value={w.id}>
                    {pickLang(lang, w.nameEn, w.nameAr)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.physician}
              </label>
              <select
                value={newPhyId}
                onChange={(e) => setNewPhyId(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
              >
                {(deptPhys.length > 0 ? deptPhys : state.physicians).map((p) => (
                  <option key={p.id} value={p.id}>
                    {pickLang(lang, p.nameEn, p.nameAr)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.tracker.admissionDate} *
              </label>
              <input
                type="date"
                required
                value={newAdmissionDate}
                onChange={(e) => setNewAdmissionDate(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono-data border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.tracker.dischargeDate}
              </label>
              <input
                type="date"
                value={newDischargeDate}
                onChange={(e) => setNewDischargeDate(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono-data border border-slate-200 rounded-md"
              />
            </div>
            <div className="flex items-end gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 h-9">
                <input
                  type="checkbox"
                  checked={newHasSurgery}
                  onChange={(e) => setNewHasSurgery(e.target.checked)}
                />
                <span>{t.common.surgicalCase}</span>
              </label>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="h-9 px-4 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.common.searchPlaceholder}
            className="w-full h-9 ps-9 pe-3 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#0D7377]"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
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
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
        >
          <option value="all">{t.common.allPeriods}</option>
          {state.auditPeriods.map((p) => (
            <option key={p.id} value={p.code}>
              {pickLang(lang, p.labelEn, p.labelAr)}
            </option>
          ))}
        </select>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'all' | 'verified' | 'imported')}
          className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
        >
          <option value="all">{t.common.source}: {t.common.allStatuses}</option>
          <option value="verified">{t.common.verifiedAudit}</option>
          <option value="imported">{t.common.importedRecord}</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'discharged')}
          className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
        >
          <option value="all">{t.tracker.episodeStatus}: {t.common.allStatuses}</option>
          <option value="active">{t.common.activeInpatient}</option>
          <option value="discharged">{t.common.discharged}</option>
        </select>

        {(searchQuery || deptFilter !== 'all' || periodFilter !== 'all' || sourceFilter !== 'all' || statusFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setDeptFilter('all');
              setPeriodFilter('all');
              setSourceFilter('all');
              setStatusFilter('all');
            }}
            className="text-xs text-[#0D7377] font-medium hover:underline whitespace-nowrap"
          >
            {t.common.resetFilters}
          </button>
        )}
      </div>

      {/* Patient Episode Registry Table */}
      <SectionCard
        title={`${t.common.showing} ${filteredEpisodes.length} ${t.common.of} ${state.episodes.length} ${t.common.records}`}
      >
        {sortedEpisodes.length === 0 ? (
          <EmptyState message={t.common.noData} />
        ) : (
          <div className="overflow-auto max-h-[68vh] border border-slate-200 rounded-md">
            <table className="w-full text-xs border-separate border-spacing-0">
              <thead>
                <tr>
                  <SortableTh
                    label={lang === 'ar' ? 'السرير / الجناح' : 'Bed / Room'}
                    sortKey="bed"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    lang={lang}
                  />
                  <SortableTh
                    label={t.common.patientId}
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
                    label={lang === 'ar' ? 'الأخصائي المسؤول' : 'Responsible Specialist'}
                    sortKey="specialist"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    lang={lang}
                  />
                  <SortableTh
                    label={t.tracker.admissionDate}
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
                  <StaticStickyTh label={t.tracker.episodeStatus} />
                  <SortableTh
                    label={lang === 'ar' ? 'الحالة / الإنجاز' : 'Status / Completion'}
                    sortKey="status"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    lang={lang}
                  />
                  <StaticStickyTh label={t.common.actions} align="end" />
                </tr>
              </thead>
              <tbody>
                {sortedEpisodes.map(({ ep, comp, deptLabel, wardLabel, phyLabel, losDays }, idx) => {
                  const prevSpec = idx > 0 ? sortedEpisodes[idx - 1].deptLabel : null;
                  const showDivider =
                    sortState.key === 'specialty' &&
                    showSpecialtyDividers &&
                    deptLabel !== prevSpec;

                  return (
                    <React.Fragment key={ep.id}>
                      {showDivider && (
                        <SpecialtyGroupDividerRow
                          specialty={deptLabel}
                          count={specialtyGroupCounts.get(deptLabel) || 1}
                          colSpan={9}
                          lang={lang}
                        />
                      )}
                      <tr className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-2.5 font-mono-data font-semibold text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                          <div>{wardLabel || '—'}</div>
                          <div className="text-[10px] font-normal text-slate-400">
                            {ep.episodeId}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono-data font-medium text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                          {ep.patientId}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                          <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                            {deptLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-[#0D7377] font-medium border-b border-slate-100">
                          {phyLabel || '—'}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                          <div>{ep.admissionDate}</div>
                          {ep.dischargeDate && (
                            <div className="text-[10px] text-slate-400">→ {ep.dischargeDate}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 text-end font-mono-data font-semibold text-[#0B1F3A] whitespace-nowrap border-b border-slate-100">
                          {losDays !== null ? `${losDays}d` : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                          <div className="text-slate-700">
                            {ep.episodeStatus === 'active'
                              ? t.common.activeInpatient
                              : t.common.discharged}
                          </div>
                          <div
                            className={`text-[10px] ${
                              ep.isVerifiedAudit
                                ? 'text-emerald-700 font-medium'
                                : 'text-amber-700 font-medium'
                            }`}
                          >
                            {ep.isVerifiedAudit ? t.common.verifiedAudit : t.common.importedRecord}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 border-b border-slate-100">
                          <div className="flex flex-col gap-0.5">
                            <ComplianceBar
                              pct={comp.compliancePct}
                              target={state.targets.overallComplianceTarget}
                            />
                            <span className="text-[11px] font-mono-data text-slate-400">
                              {formatRatio(comp.completed, comp.applicable)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-end whitespace-nowrap border-b border-slate-100">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setDrawerEpisodeId(ep.id)}
                              className="text-[#0B1F3A] font-medium hover:underline"
                            >
                              {t.tracker.viewRequirements}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEpisodeInAudit(ep.id)}
                              className="text-[#0D7377] font-medium hover:underline"
                            >
                              {t.tracker.openAudit}
                            </button>
                          </div>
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

      {/* Episode Documentation Detail Slide-Over */}
      {drawerEpisode && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#0B1F3A]/40">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h2 className="text-base font-semibold text-[#0B1F3A]">
                  {t.tracker.drawerTitle} · {drawerEpisode.episodeId}
                </h2>
                <div className="text-xs text-slate-500 font-mono-data mt-0.5">
                  {drawerEpisode.patientId} ·{' '}
                  {drawerEpisode.isVerifiedAudit ? t.common.verifiedAudit : t.common.importedRecord}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerEpisodeId(null)}
                className="p-1.5 text-slate-500 hover:text-[#0B1F3A]"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 flex-1">
              {(() => {
                const comp = calculateEpisodeCompliance(drawerEpisode, state.requirements);
                const dept = deptMap.get(drawerEpisode.departmentId);
                const phy = phyMap.get(drawerEpisode.physicianId);
                return (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
                      <div>
                        <div className="text-slate-500">{t.common.department}</div>
                        <div className="font-medium text-[#0B1F3A] mt-0.5">
                          {dept ? pickLang(lang, dept.nameEn, dept.nameAr) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">{t.common.physician}</div>
                        <div className="font-medium text-[#0B1F3A] mt-0.5">
                          {phy ? pickLang(lang, phy.nameEn, phy.nameAr) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">{t.common.numeratorDenominator}</div>
                        <div className="font-mono-data font-semibold text-[#0D7377] mt-0.5">
                          {formatRatio(comp.completed, comp.applicable)} (
                          {comp.compliancePct !== null ? `${comp.compliancePct.toFixed(1)}%` : '—'})
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">{t.tracker.admissionDate}</div>
                        <div className="font-mono-data text-slate-700 mt-0.5">
                          {drawerEpisode.admissionDate}
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 font-medium">
                            <th className="py-2 pe-3 text-start">{t.audit.requirement}</th>
                            <th className="py-2 px-2 text-start">{t.common.status}</th>
                            <th className="py-2 px-2 text-start">{t.common.evidence}</th>
                            <th className="py-2 ps-2 text-start">{t.common.comments}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {state.requirements
                            .filter((r) => r.active)
                            .map((req) => {
                              const entry = drawerEpisode.requirements[req.id];
                              const status: RequirementStatus = entry?.status || 'missing';
                              return (
                                <tr key={req.id}>
                                  <td className="py-2.5 pe-3">
                                    <div className="font-medium text-slate-800">
                                      {pickLang(lang, req.nameEn, req.nameAr)}
                                    </div>
                                    <div className="text-[11px] text-slate-400">
                                      {t.requirementCategories[req.category]}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-2">
                                    <RequirementStatusText
                                      status={status}
                                      label={t.statuses[status]}
                                    />
                                  </td>
                                  <td className="py-2.5 px-2 font-mono-data text-slate-500">
                                    {entry?.evidenceRef || '—'}
                                  </td>
                                  <td className="py-2.5 ps-2 text-slate-600">
                                    {entry?.comments || '—'}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setDrawerEpisodeId(null)}
                className="h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
              >
                {t.common.close}
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = drawerEpisode.id;
                  setDrawerEpisodeId(null);
                  openEpisodeInAudit(id);
                }}
                className="h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
              >
                {t.tracker.goToAudit}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
