import React, { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  Finding,
  FindingCategory,
  FindingFollowUpStatus,
  ImpactCategory,
} from '../../types/models';
import { REFERENCE_TODAY } from '../../utils/analytics';
import { exportRowsToExcel } from '../../utils/excelUtils';
import {
  EmptyState,
  FindingCategoryText,
  KpiCard,
  PageHeader,
  SectionCard,
} from '../ui/CommonUI';

const FINDING_CATEGORIES: FindingCategory[] = [
  'strength',
  'deficiency',
  'risk',
  'improvement_opportunity',
  'improvement_achieved',
];

const IMPACT_CATEGORIES: ImpactCategory[] = [
  'patient_safety',
  'clinical_quality',
  'regulatory_compliance',
  'operational_efficiency',
  'legal_documentation',
];

const FOLLOWUP_STATUSES: FindingFollowUpStatus[] = [
  'open',
  'monitoring',
  'action_assigned',
  'resolved',
];

export function BenefitsDeficiencies() {
  const {
    state,
    dataSourceMode,
    trackingScope,
    uploadedSummary,
    lang,
    t,
    addFinding,
    updateFinding,
    addCorrectiveAction,
    setActiveNav,
  } = useApp();

  const [catFilter, setCatFilter] = useState<'all' | FindingCategory>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);

  const autoFindingsCount = useMemo(
    () => state.findings.filter((f) => f.id.startsWith('auto-bed-')).length,
    [state.findings]
  );

  // New Finding Form State
  const [category, setCategory] = useState<FindingCategory>('deficiency');
  const [titleEn, setTitleEn] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [departmentId, setDepartmentId] = useState(state.departments[0]?.id || 'dept-gm');
  const [physicianId, setPhysicianId] = useState<string>('');
  const [episodeId, setEpisodeId] = useState<string>('');
  const [evidence, setEvidence] = useState('');
  const [date, setDate] = useState(REFERENCE_TODAY);
  const [impactCategory, setImpactCategory] = useState<ImpactCategory>('clinical_quality');
  const [rootCause, setRootCause] = useState('');
  const [rootCauseEvidenceSupported, setRootCauseEvidenceSupported] = useState(false);
  const [proposedSolution, setProposedSolution] = useState('');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [isRepeat, setIsRepeat] = useState(false);

  const deptMap = useMemo(() => new Map(state.departments.map((d) => [d.id, d])), [state.departments]);
  const phyMap = useMemo(() => new Map(state.physicians.map((p) => [p.id, p])), [state.physicians]);

  const filteredFindings = useMemo(() => {
    return state.findings.filter((f) => {
      if (catFilter !== 'all' && f.category !== catFilter) return false;
      if (deptFilter !== 'all' && f.departmentId !== deptFilter) return false;
      return true;
    });
  }, [state.findings, catFilter, deptFilter]);

  const counts = useMemo(() => {
    const map: Record<FindingCategory, number> = {
      strength: 0,
      deficiency: 0,
      risk: 0,
      improvement_opportunity: 0,
      improvement_achieved: 0,
    };
    for (const f of filteredFindings) {
      map[f.category]++;
    }
    return map;
  }, [filteredFindings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleEn.trim() || !evidence.trim()) return;
    const nextNum = state.findings.length + 1;
    const created: Finding = {
      id: `fnd-${Date.now()}`,
      code: `FND-2026-${String(nextNum).padStart(2, '0')}`,
      category,
      titleEn: titleEn.trim(),
      titleAr: titleAr.trim() || titleEn.trim(),
      descriptionEn: descriptionEn.trim() || titleEn.trim(),
      descriptionAr: descriptionEn.trim() || titleAr.trim() || titleEn.trim(),
      departmentId,
      physicianId: physicianId || null,
      episodeId: episodeId || null,
      evidence: evidence.trim(),
      date,
      impactCategory,
      rootCause: rootCause.trim(),
      rootCauseEvidenceSupported: Boolean(rootCause.trim() && rootCauseEvidenceSupported),
      proposedSolution: proposedSolution.trim(),
      responsiblePerson: responsiblePerson.trim() || 'Department Quality Lead',
      followUpStatus: 'open',
      linkedActionId: null,
      isRepeat,
    };
    addFinding(created);
    setTitleEn('');
    setTitleAr('');
    setDescriptionEn('');
    setEvidence('');
    setRootCause('');
    setRootCauseEvidenceSupported(false);
    setProposedSolution('');
    setResponsiblePerson('');
    setIsRepeat(false);
    setShowForm(false);
  };

  const handleCreateLinkedAction = (finding: Finding) => {
    const nextNum = state.correctiveActions.length + 1;
    const targetDate = '2027-01-15';
    addCorrectiveAction({
      id: `cap-${Date.now()}`,
      code: `CAPA-2026-${String(nextNum).padStart(2, '0')}`,
      findingId: finding.id,
      originalFinding: pickLang(lang, finding.titleEn, finding.titleAr),
      problemDescription: pickLang(lang, finding.descriptionEn, finding.descriptionAr),
      rootCause: finding.rootCauseEvidenceSupported
        ? finding.rootCause
        : 'Pending evidence-based root cause investigation',
      correctiveAction: finding.proposedSolution || 'Define targeted corrective intervention',
      preventiveAction: 'Follow-up clinical documentation spot audit to verify sustainability.',
      departmentId: finding.departmentId,
      physicianId: finding.physicianId,
      responsiblePerson: finding.responsiblePerson,
      priority: finding.category === 'risk' || finding.isRepeat ? 'high' : 'medium',
      createdDate: REFERENCE_TODAY,
      targetDate,
      status: 'open',
      evidenceOfCompletion: '',
      verifiedBy: '',
      verificationDate: null,
      verificationNotes: '',
      effectivenessReviewDate: null,
      effectivenessOutcome: 'pending',
      effectivenessNotes: '',
      isRepeatFinding: finding.isRepeat,
    });
    setActiveNav('corrective_actions');
  };

  const handleExport = () => {
    exportRowsToExcel(
      filteredFindings.map((f) => ({
        Code: f.code,
        Category: t.findingCategories[f.category],
        Title: pickLang(lang, f.titleEn, f.titleAr),
        Department: deptMap.get(f.departmentId)
          ? pickLang(lang, deptMap.get(f.departmentId)!.nameEn, deptMap.get(f.departmentId)!.nameAr)
          : '',
        Physician: f.physicianId && phyMap.get(f.physicianId)
          ? pickLang(lang, phyMap.get(f.physicianId)!.nameEn, phyMap.get(f.physicianId)!.nameAr)
          : '',
        Episode: f.episodeId || '',
        Date: f.date,
        Impact: t.impactCategories[f.impactCategory],
        Evidence: f.evidence,
        Root_Cause: f.rootCause,
        Root_Cause_Verified: f.rootCauseEvidenceSupported ? 'Yes' : 'No',
        Proposed_Solution: f.proposedSolution,
        Responsible: f.responsiblePerson,
        Follow_Up: t.followUpStatuses[f.followUpStatus],
      })),
      'Benefits_Deficiencies',
      'ELITEComply_Benefits_Deficiencies.xlsx'
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.findings.title}
        subtitle={t.findings.subtitle}
        actions={
          <>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportExcel}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowForm((p) => !p)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.findings.newFinding}</span>
            </button>
          </>
        }
      />

      {dataSourceMode === 'uploaded' && autoFindingsCount > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="font-semibold text-[#0B1F3A]">
              {lang === 'ar'
                ? `${autoFindingsCount} ملاحظة من ملف إشغال الأسرّة`
                : `${autoFindingsCount} findings from uploaded bed occupancy sheets`}
            </strong>
            {' · '}
            {trackingScope === 'cumulative'
              ? lang === 'ar'
                ? `${uploadedSummary.snapshotCount} أيام`
                : `${uploadedSummary.snapshotCount} days`
              : uploadedSummary.latestSnapshotDate || '—'}
          </span>
        </div>
      )}

      {/* Summary Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiCard label={t.findingCategories.strength} value={counts.strength} tone="positive" />
        <KpiCard label={t.findingCategories.deficiency} value={counts.deficiency} tone="danger" />
        <KpiCard label={t.findingCategories.risk} value={counts.risk} tone="warning" />
        <KpiCard
          label={t.findingCategories.improvement_opportunity}
          value={counts.improvement_opportunity}
          tone="teal"
        />
        <KpiCard
          label={t.findingCategories.improvement_achieved}
          value={counts.improvement_achieved}
          tone="positive"
        />
      </div>

      {/* Add Finding Form */}
      {showForm && (
        <SectionCard title={t.findings.newFinding}>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.category} *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FindingCategory)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
              >
                {FINDING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t.findingCategories[c]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.impact} *
              </label>
              <select
                value={impactCategory}
                onChange={(e) => setImpactCategory(e.target.value as ImpactCategory)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
              >
                {IMPACT_CATEGORIES.map((ic) => (
                  <option key={ic} value={ic}>
                    {t.impactCategories[ic]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.findingTitle} (EN) *
              </label>
              <input
                type="text"
                required
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.findingTitle} (AR)
              </label>
              <input
                type="text"
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                dir="rtl"
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.description}
              </label>
              <textarea
                rows={2}
                value={descriptionEn}
                onChange={(e) => setDescriptionEn(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.department} *
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {dataSourceMode === 'uploaded'
                    ? lang === 'ar'
                      ? 'الأخصائي الموثِّق المسؤول'
                      : 'Responsible Documenting Specialist'
                    : t.common.physician}
                </label>
                <select
                  value={physicianId}
                  onChange={(e) => setPhysicianId(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-200 rounded-md bg-white"
                >
                  <option value="">—</option>
                  {state.physicians.map((p) => (
                    <option key={p.id} value={p.id}>
                      {pickLang(lang, p.nameEn, p.nameAr)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t.common.episodeId}
                </label>
                <select
                  value={episodeId}
                  onChange={(e) => setEpisodeId(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono-data border border-slate-200 rounded-md bg-white"
                >
                  <option value="">—</option>
                  {state.episodes.map((ep) => (
                    <option key={ep.id} value={ep.episodeId}>
                      {ep.episodeId}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.evidenceRequired} *
              </label>
              <input
                type="text"
                required
                value={evidence}
                onChange={(e) => setEvidence(e.target.value)}
                placeholder="e.g., Audited episodes EP-2612-004, AUD-0004-CLN-02"
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.rootCause}
              </label>
              <input
                type="text"
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md"
              />
              <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={rootCauseEvidenceSupported}
                  onChange={(e) => setRootCauseEvidenceSupported(e.target.checked)}
                />
                <span>{t.findings.rootCauseSupported}</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.findings.proposedSolution}
              </label>
              <input
                type="text"
                value={proposedSolution}
                onChange={(e) => setProposedSolution(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md"
              />
              <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={isRepeat}
                  onChange={(e) => setIsRepeat(e.target.checked)}
                />
                <span>{t.common.repeat}</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.responsible}
              </label>
              <input
                type="text"
                value={responsiblePerson}
                onChange={(e) => setResponsiblePerson(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.common.date}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono-data border border-slate-200 rounded-md"
              />
            </div>

            <div className="md:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="h-9 px-4 text-xs font-medium text-slate-600 border border-slate-200 rounded-md"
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

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-md">
          <button
            type="button"
            onClick={() => setCatFilter('all')}
            className={`px-2.5 py-1 text-xs rounded whitespace-nowrap ${
              catFilter === 'all' ? 'bg-white font-medium text-[#0B1F3A] shadow-xs' : 'text-slate-600'
            }`}
          >
            {t.common.allCategories}
          </button>
          {FINDING_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCatFilter(c)}
              className={`px-2.5 py-1 text-xs rounded whitespace-nowrap ${
                catFilter === c ? 'bg-white font-medium text-[#0B1F3A] shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.findingCategories[c]}
            </button>
          ))}
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="h-8 px-3 text-xs border border-slate-200 rounded-md bg-white text-slate-700 ms-auto"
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
      </div>

      {/* Findings List */}
      <SectionCard title={`${t.findings.title} (${filteredFindings.length})`}>
        {filteredFindings.length === 0 ? (
          <EmptyState message={t.common.noData} />
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredFindings.map((f) => {
              const dept = deptMap.get(f.departmentId);
              const phy = f.physicianId ? phyMap.get(f.physicianId) : null;
              return (
                <div key={f.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-data text-slate-500">{f.code}</span>
                      <span aria-hidden="true">·</span>
                      <FindingCategoryText
                        category={f.category}
                        label={t.findingCategories[f.category]}
                      />
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-600">{t.impactCategories[f.impactCategory]}</span>
                      {f.isRepeat && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-red-700 font-semibold">{t.common.repeat}</span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-mono-data text-slate-400">{f.date}</span>
                      <select
                        value={f.followUpStatus}
                        onChange={(e) =>
                          updateFinding({
                            ...f,
                            followUpStatus: e.target.value as FindingFollowUpStatus,
                          })
                        }
                        className="h-7 px-2 text-xs border border-slate-200 rounded bg-white text-slate-700"
                      >
                        {FOLLOWUP_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {t.followUpStatuses[st]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[#0B1F3A]">
                      {pickLang(lang, f.titleEn, f.titleAr)}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {pickLang(lang, f.descriptionEn, f.descriptionAr)}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-slate-50/70 border border-slate-100 rounded-md p-3">
                    <div>
                      <div className="text-slate-400">{t.common.department} / {t.common.physician}</div>
                      <div className="text-slate-800 font-medium mt-0.5">
                        {dept ? pickLang(lang, dept.nameEn, dept.nameAr) : '—'}
                        {phy ? ` · ${pickLang(lang, phy.nameEn, phy.nameAr)}` : ''}
                      </div>
                      {f.episodeId && (
                        <div className="font-mono-data text-[11px] text-slate-500 mt-0.5">
                          {f.episodeId}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-slate-400">{t.common.evidence}</div>
                      <div className="text-slate-700 mt-0.5">{f.evidence}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">{t.capa.rootCause}</div>
                      <div className="text-slate-700 mt-0.5">
                        {f.rootCause || '—'}
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          f.rootCauseEvidenceSupported ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {f.rootCauseEvidenceSupported
                          ? t.findings.rootCauseSupported
                          : t.findings.rootCausePending}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">{t.findings.proposedSolution}</div>
                      <div className="text-slate-700 mt-0.5">{f.proposedSolution || '—'}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {t.common.responsible}: {f.responsiblePerson}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end">
                    {f.linkedActionId ? (
                      <button
                        type="button"
                        onClick={() => setActiveNav('corrective_actions')}
                        className="text-xs font-medium text-[#0D7377] hover:underline"
                      >
                        {t.findings.linkedAction} →
                      </button>
                    ) : (
                      (f.category === 'deficiency' ||
                        f.category === 'risk' ||
                        f.category === 'improvement_opportunity') && (
                        <button
                          type="button"
                          onClick={() => handleCreateLinkedAction(f)}
                          className="text-xs font-medium text-[#0B1F3A] border border-slate-200 px-3 py-1 rounded hover:bg-slate-50"
                        >
                          {t.findings.createAction}
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
