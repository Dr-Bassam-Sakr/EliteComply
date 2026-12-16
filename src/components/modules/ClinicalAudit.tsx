import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, Download, LayoutDashboard, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  AuditRequirementEntry,
  RequirementCategory,
  RequirementStatus,
} from '../../types/models';
import {
  calculateEpisodeCompliance,
  formatPct,
  formatRatio,
  isRequirementApplicableByRule,
  REFERENCE_TODAY,
} from '../../utils/analytics';
import { buildDailyBedSnapshots } from '../../utils/bedOccupancyAuditEngine';
import { BedWorkspaceTabId } from '../../utils/bedFieldReviewEngine';
import { exportAllAuditSheetsExcel } from '../../utils/workbookExportBuilder';
import { SingleFieldReviewPanel } from './bedOccupancy/SingleFieldReviewPanel';
import { DayToDayDiffCards } from './bedOccupancy/DayToDayDiffCards';
import {
  ComplianceBar,
  EmptyState,
  PageHeader,
  RequirementStatusText,
  SectionCard,
} from '../ui/CommonUI';

const CATEGORY_ORDER: RequirementCategory[] = [
  'admission',
  'clinical',
  'treatment',
  'surgical',
  'discharge',
  'administrative',
];

const ALL_STATUSES: RequirementStatus[] = [
  'complete',
  'missing',
  'overdue',
  'pending_verification',
  'not_applicable',
];

export function ClinicalAudit() {
  const {
    state,
    dataSourceMode,
    trackingScope,
    setTrackingScope,
    selectedReportingDate,
    setSelectedReportingDate,
    selectedDates,
    allDailySummaries,
    uploadedBedOverview,
    dayToDayDiff,
    diffCompareMode,
    setDiffCompareMode,
    vteStartRule,
    setVteStartRule,
    lang,
    t,
    selectedEpisodeForAudit,
    requestedAuditPaperTab,
    clearRequestedAuditPaperTab,
    saveEpisodeAudit,
    setActiveNav,
  } = useApp();

  const isAr = lang === 'ar';

  // Build daily snapshots from uploaded Bed Occupancy reports
  const bedSnapshots = useMemo(
    () =>
      buildDailyBedSnapshots(
        state.hospitalImports.bedOccupancyRecords,
        state.hospitalImports.batches
      ),
    [state.hospitalImports.bedOccupancyRecords, state.hospitalImports.batches]
  );

  const hasBedSnapshots = dataSourceMode === 'uploaded' && bedSnapshots.length > 0;

  const [auditViewMode, setAuditViewMode] = useState<'executive_workspace' | 'manual_checklist'>(
    () => (hasBedSnapshots && !selectedEpisodeForAudit ? 'executive_workspace' : 'manual_checklist')
  );
  const [activeDocTab, setActiveDocTab] = useState<BedWorkspaceTabId>('overview');

  // Switch automatically into the fast executive workspace as soon as hospital Bed Occupancy data is active
  useEffect(() => {
    if (hasBedSnapshots && !selectedEpisodeForAudit) {
      setAuditViewMode('executive_workspace');
    } else if (!hasBedSnapshots) {
      setAuditViewMode('manual_checklist');
    }
  }, [hasBedSnapshots, selectedEpisodeForAudit]);

  // Honor deep-link jumps from Executive Dashboard per-sheet cards
  useEffect(() => {
    if (requestedAuditPaperTab && hasBedSnapshots) {
      setAuditViewMode('executive_workspace');
      setActiveDocTab(requestedAuditPaperTab);
      clearRequestedAuditPaperTab();
    }
  }, [requestedAuditPaperTab, hasBedSnapshots, clearRequestedAuditPaperTab]);

  const effectiveDate =
    selectedReportingDate && bedSnapshots.some((s) => s.date === selectedReportingDate)
      ? selectedReportingDate
      : bedSnapshots[0]?.date || '';

  const todaySnapshotIndex = bedSnapshots.findIndex((s) => s.date === effectiveDate);
  const todaySnapshot = todaySnapshotIndex >= 0 ? bedSnapshots[todaySnapshotIndex] : null;
  const yesterdaySnapshot =
    todaySnapshotIndex >= 0 && todaySnapshotIndex + 1 < bedSnapshots.length
      ? bedSnapshots[todaySnapshotIndex + 1]
      : null;

  // Manual Episode Checklist state (preserved for single-episode sign-off & demo mode)
  const [quickFilter, setQuickFilter] = useState<'all' | 'unverified' | 'incomplete'>('all');
  const [episodeId, setEpisodeId] = useState<string>(
    selectedEpisodeForAudit || state.episodes[0]?.id || ''
  );

  useEffect(() => {
    if (selectedEpisodeForAudit) {
      setEpisodeId(selectedEpisodeForAudit);
      setQuickFilter('all');
      setAuditViewMode('manual_checklist');
    }
  }, [selectedEpisodeForAudit]);

  const filteredList = useMemo(() => {
    return state.episodes.filter((ep) => {
      if (quickFilter === 'unverified') return !ep.isVerifiedAudit;
      if (quickFilter === 'incomplete') {
        const comp = calculateEpisodeCompliance(ep, state.requirements);
        return comp.compliancePct !== null && comp.compliancePct < 100;
      }
      return true;
    });
  }, [state.episodes, state.requirements, quickFilter]);

  const currentEpisode = useMemo(
    () =>
      state.episodes.find((e) => e.id === episodeId) ||
      filteredList[0] ||
      state.episodes[0] ||
      null,
    [state.episodes, filteredList, episodeId]
  );

  const [auditorName, setAuditorName] = useState('Clinical Governance Auditor');
  const [auditDate, setAuditDate] = useState(REFERENCE_TODAY);
  const [draftReqs, setDraftReqs] = useState<Record<string, AuditRequirementEntry>>({});

  useEffect(() => {
    if (!currentEpisode) return;
    setAuditorName(currentEpisode.lastAuditor || 'Clinical Governance Auditor');
    setAuditDate(currentEpisode.lastAuditedDate || REFERENCE_TODAY);
    const cloned: Record<string, AuditRequirementEntry> = {};
    for (const req of state.requirements) {
      cloned[req.id] = currentEpisode.requirements[req.id]
        ? { ...currentEpisode.requirements[req.id] }
        : {
            status: 'missing',
            auditorName: 'Clinical Governance Auditor',
            auditDate: REFERENCE_TODAY,
            comments: '',
            evidenceRef: '',
            source: currentEpisode.recordSource,
          };
    }
    setDraftReqs(cloned);
  }, [currentEpisode, state.requirements]);

  const activeReqs = useMemo(
    () => state.requirements.filter((r) => r.active),
    [state.requirements]
  );

  const livePreviewEpisode = useMemo(() => {
    if (!currentEpisode) return null;
    return { ...currentEpisode, requirements: draftReqs };
  }, [currentEpisode, draftReqs]);

  const liveMetrics = useMemo(
    () =>
      livePreviewEpisode
        ? calculateEpisodeCompliance(livePreviewEpisode, activeReqs)
        : null,
    [livePreviewEpisode, activeReqs]
  );

  const dept = currentEpisode
    ? state.departments.find((d) => d.id === currentEpisode.departmentId)
    : undefined;
  const ward = currentEpisode
    ? state.wards.find((w) => w.id === currentEpisode.wardId)
    : undefined;
  const physician = currentEpisode
    ? state.physicians.find((p) => p.id === currentEpisode.physicianId)
    : undefined;

  const updateDraftField = (
    reqId: string,
    field: keyof AuditRequirementEntry,
    value: string
  ) => {
    setDraftReqs((prev) => ({
      ...prev,
      [reqId]: {
        ...(prev[reqId] || {
          status: 'missing',
          auditorName,
          auditDate,
          comments: '',
          evidenceRef: '',
          source: 'verified_audit',
        }),
        [field]: value,
      },
    }));
  };

  const handleSaveAudit = (markVerified: boolean) => {
    if (!currentEpisode) return;
    saveEpisodeAudit(
      currentEpisode.id,
      draftReqs,
      auditorName.trim() || 'Clinical Auditor',
      auditDate || REFERENCE_TODAY,
      markVerified
    );
  };

  // Primary Executive Bed Occupancy Audit Workspace (replaces cramped 14-row vertical form)
  if (hasBedSnapshots && auditViewMode === 'executive_workspace') {
    return (
      <div className="space-y-5">
        <PageHeader
          title={t.audit.title}
          subtitle={t.audit.subtitle}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {bedSnapshots.length > 1 && (
                <select
                  value={effectiveDate}
                  onChange={(e) => setSelectedReportingDate(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-mono-data text-[#0B1F3A]"
                  aria-label="Snapshot date"
                >
                  {bedSnapshots.map((s) => (
                    <option key={s.date} value={s.date}>
                      {s.date} ({s.coreInpatients.length})
                    </option>
                  ))}
                </select>
              )}

              {uploadedBedOverview && todaySnapshot && (
                <button
                  type="button"
                  onClick={() => {
                    const snapshotsInScope =
                      trackingScope === 'cumulative' && bedSnapshots.length > 0
                        ? bedSnapshots
                        : [todaySnapshot];
                    exportAllAuditSheetsExcel({
                      overview: uploadedBedOverview,
                      snapshotsInScope,
                      allDailySummaries,
                      selectedDates,
                      vteStartRule,
                      lang,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصدير جميع الشيتات (Excel)' : 'Export All Sheets (.xlsx)'}</span>
                </button>
              )}

              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setAuditViewMode('executive_workspace')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded bg-white text-[#0B1F3A] font-medium shadow-xs whitespace-nowrap"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-[#0D7377]" />
                  <span>{isAr ? 'لوحة التدقيق اليومية' : 'Daily Audit Workspace'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuditViewMode('manual_checklist')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded text-slate-600 hover:text-[#0B1F3A] whitespace-nowrap"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تحقق يدوي لحالة' : 'Manual Sign-Off'}</span>
                </button>
              </div>
            </div>
          }
        />

        {dayToDayDiff && (
          <DayToDayDiffCards
            diff={dayToDayDiff}
            lang={lang}
            vteStartRule={vteStartRule}
            selectedDaysCount={selectedDates.length}
            compareMode={diffCompareMode}
            onChangeCompareMode={setDiffCompareMode}
            onJumpToPaper={(tabId) => setActiveDocTab(tabId)}
            onUploadDay={() => setActiveNav('data_import_validation')}
          />
        )}

        <SingleFieldReviewPanel
          todaySnapshot={todaySnapshot}
          yesterdaySnapshot={yesterdaySnapshot}
          allSnapshots={bedSnapshots}
          trackingScope={trackingScope}
          onChangeTrackingScope={setTrackingScope}
          vteStartRule={vteStartRule}
          onChangeVteStartRule={setVteStartRule}
          activeTab={activeDocTab}
          onSelectTab={setActiveDocTab}
          targetPct={state.targets.overallComplianceTarget}
          lang={lang}
          onFocusUploadPortal={() => setActiveNav('data_import_validation')}
        />
      </div>
    );
  }

  if (!currentEpisode || !liveMetrics) {
    return (
      <div className="space-y-5">
        <PageHeader title={t.audit.title} subtitle={t.audit.subtitle} />
        <EmptyState
          message={
            isAr
              ? 'ارفع ملف إشغال الأسرّة من صفحة استيراد البيانات لتفعيل مساحة التدقيق التنفيذية.'
              : 'Upload a Bed Occupancy Excel report from Data Import to open the Executive Documentation Audit Workspace.'
          }
          action={
            <button
              type="button"
              onClick={() => setActiveNav('data_import_validation')}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
            >
              <Upload className="w-4 h-4" />
              <span>{t.nav.data_import_validation}</span>
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.audit.title}
        subtitle={t.audit.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasBedSnapshots && (
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setAuditViewMode('executive_workspace')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded text-slate-600 hover:text-[#0B1F3A] whitespace-nowrap"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-[#0D7377]" />
                  <span>{isAr ? 'لوحة التدقيق اليومية' : 'Daily Audit Workspace'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuditViewMode('manual_checklist')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded bg-white text-[#0B1F3A] font-medium shadow-xs whitespace-nowrap"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تحقق يدوي لحالة' : 'Manual Sign-Off'}</span>
                </button>
              </div>
            )}

            <div className="flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
              {(['all', 'unverified', 'incomplete'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setQuickFilter(mode)}
                  className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                    quickFilter === mode
                      ? 'bg-white text-[#0B1F3A] font-medium shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {mode === 'all'
                    ? t.audit.allEpisodes
                    : mode === 'unverified'
                    ? t.audit.unverifiedOnly
                    : t.audit.incompleteOnly}
                </button>
              ))}
            </div>

            <select
              value={currentEpisode.id}
              onChange={(e) => setEpisodeId(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-mono-data text-[#0B1F3A] max-w-[260px]"
              aria-label={t.audit.selectEpisode}
            >
              {filteredList.map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.episodeId} · {ep.patientId}{' '}
                  {ep.isVerifiedAudit ? '✓' : `(${t.common.importedRecord})`}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Episode Metadata & Live Calculation Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 space-y-1">
          <div className="text-base font-semibold text-[#0B1F3A] font-mono-data">
            {currentEpisode.episodeId} · {currentEpisode.patientId}
          </div>
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
            <span>{dept ? pickLang(lang, dept.nameEn, dept.nameAr) : '—'}</span>
            <span aria-hidden="true">·</span>
            <span>{ward ? pickLang(lang, ward.nameEn, ward.nameAr) : '—'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {isAr ? 'الاستشاري:' : 'Consultant:'}{' '}
              {physician ? pickLang(lang, physician.nameEn, physician.nameAr) : '—'}
            </span>
          </div>
          <div className="text-xs text-slate-500 font-mono-data">
            {t.tracker.admissionDate}: {currentEpisode.admissionDate} · {t.tracker.dischargeDate}:{' '}
            {currentEpisode.dischargeDate || t.common.activeInpatient} ·{' '}
            {currentEpisode.hasSurgery ? t.common.surgicalCase : t.common.medicalCase}
          </div>
        </div>

        <div className="lg:col-span-4 grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {t.audit.auditorName}
            </label>
            <input
              type="text"
              value={auditorName}
              onChange={(e) => setAuditorName(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-md"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {t.audit.auditDate}
            </label>
            <input
              type="date"
              value={auditDate}
              onChange={(e) => setAuditDate(e.target.value)}
              className="w-full h-9 px-2.5 text-xs font-mono-data border border-slate-200 rounded-md"
            />
          </div>
        </div>

        <div className="lg:col-span-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">{t.audit.summaryBar}</span>
            <span className="font-mono-data font-semibold text-[#0B1F3A]">
              {formatRatio(liveMetrics.completed, liveMetrics.applicable)} (
              {formatPct(liveMetrics.compliancePct)})
            </span>
          </div>
          <ComplianceBar
            pct={liveMetrics.compliancePct}
            target={state.targets.overallComplianceTarget}
          />
          <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 font-mono-data">
            <span className="text-red-700">
              {t.statuses.missing}: {liveMetrics.missing}
            </span>
            <span className="text-red-800">
              {t.statuses.overdue}: {liveMetrics.overdue}
            </span>
            <span className="text-amber-700">
              {t.statuses.pending_verification}: {liveMetrics.pendingVerification}
            </span>
          </div>
        </div>
      </div>

      {/* Audit Checklist Grouped by Category */}
      <SectionCard
        title={`${t.audit.requirement} (${activeReqs.length})`}
        subtitle={t.dashboard.complianceFormula}
        rightSlot={
          <button
            type="button"
            onClick={() => handleSaveAudit(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{t.audit.markVerified}</span>
          </button>
        }
      >
        <div className="space-y-6">
          {CATEGORY_ORDER.map((cat) => {
            const catReqs = activeReqs.filter((r) => r.category === cat);
            if (catReqs.length === 0) return null;
            return (
              <div key={cat}>
                <h3 className="text-xs font-semibold text-[#0B1F3A] pb-2 mb-2 border-b border-slate-200">
                  {t.requirementCategories[cat]}
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="text-slate-500 font-medium border-b border-slate-100">
                        <th className="py-2 pe-3 text-start w-[26%]">{t.audit.requirement}</th>
                        <th className="py-2 px-2 text-start w-[18%]">{t.common.status}</th>
                        <th className="py-2 px-2 text-start w-[20%]">{t.audit.evidenceRef}</th>
                        <th className="py-2 ps-2 text-start w-[36%]">{t.common.comments}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {catReqs.map((req) => {
                        const entry = draftReqs[req.id] || {
                          status: 'missing' as RequirementStatus,
                          auditorName,
                          auditDate,
                          comments: '',
                          evidenceRef: '',
                          source: 'verified_audit' as const,
                        };
                        const ruleApplicable = isRequirementApplicableByRule(
                          req,
                          currentEpisode,
                          dept
                        );
                        return (
                          <tr key={req.id} className="align-top">
                            <td className="py-2.5 pe-3">
                              <div className="font-medium text-slate-900">
                                {pickLang(lang, req.nameEn, req.nameAr)}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                <span className="font-mono-data">{req.code}</span>
                                {' · '}
                                {t.applicabilityRules[req.applicability]}
                                {!ruleApplicable && (
                                  <span className="text-amber-700 ms-1">
                                    ({t.audit.notApplicableAuto})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2">
                              <select
                                value={entry.status}
                                onChange={(e) =>
                                  updateDraftField(req.id, 'status', e.target.value)
                                }
                                className="w-full h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-800"
                              >
                                {ALL_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {t.statuses[st]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 px-2">
                              <input
                                type="text"
                                value={entry.evidenceRef}
                                onChange={(e) =>
                                  updateDraftField(req.id, 'evidenceRef', e.target.value)
                                }
                                placeholder="EMR / Form Ref"
                                className="w-full h-8 px-2 text-xs font-mono-data border border-slate-200 rounded"
                              />
                            </td>
                            <td className="py-2.5 ps-2">
                              <input
                                type="text"
                                value={entry.comments}
                                onChange={(e) =>
                                  updateDraftField(req.id, 'comments', e.target.value)
                                }
                                placeholder={t.common.comments}
                                className="w-full h-8 px-2 text-xs border border-slate-200 rounded"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => handleSaveAudit(false)}
            className="h-9 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
          >
            {t.common.save}
          </button>
          <button
            type="button"
            onClick={() => handleSaveAudit(true)}
            className="h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
          >
            {t.audit.markVerified}
          </button>
        </div>
      </SectionCard>

      {/* Episode Audit History Log */}
      <SectionCard title={t.audit.auditHistory}>
        {currentEpisode.auditHistory.length === 0 ? (
          <p className="text-xs text-slate-500">{t.audit.noHistory}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-3 text-start">{t.common.date}</th>
                  <th className="py-2 px-2 text-start">{t.audit.requirement}</th>
                  <th className="py-2 px-2 text-start">{t.common.status}</th>
                  <th className="py-2 px-2 text-start">{t.audit.auditorName}</th>
                  <th className="py-2 px-2 text-start">{t.common.evidence}</th>
                  <th className="py-2 ps-2 text-start">{t.common.comments}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentEpisode.auditHistory.map((h) => {
                  const req = state.requirements.find((r) => r.id === h.requirementId);
                  return (
                    <tr key={h.id}>
                      <td className="py-2 pe-3 font-mono-data text-slate-500 whitespace-nowrap">
                        {h.timestamp.replace('T', ' ')}
                      </td>
                      <td className="py-2 px-2 font-medium text-slate-800">
                        {req ? pickLang(lang, req.nameEn, req.nameAr) : h.requirementId}
                      </td>
                      <td className="py-2 px-2">
                        <RequirementStatusText
                          status={h.newStatus}
                          label={t.statuses[h.newStatus]}
                        />
                      </td>
                      <td className="py-2 px-2 text-slate-700">{h.auditorName}</td>
                      <td className="py-2 px-2 font-mono-data text-slate-500">
                        {h.evidenceRef || '—'}
                      </td>
                      <td className="py-2 ps-2 text-slate-600">{h.comments || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
