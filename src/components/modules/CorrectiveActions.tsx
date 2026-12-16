import React, { useMemo, useState } from 'react';
import { Download, Plus, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  ActionPriority,
  CorrectiveAction,
  CorrectiveActionStatus,
  EffectivenessOutcome,
} from '../../types/models';
import { isActionOverdue, REFERENCE_TODAY } from '../../utils/analytics';
import { exportRowsToExcel } from '../../utils/excelUtils';
import {
  ActionStatusText,
  EmptyState,
  KpiCard,
  PageHeader,
  PriorityText,
  SectionCard,
} from '../ui/CommonUI';

const ALL_ACTION_STATUSES: CorrectiveActionStatus[] = [
  'open',
  'in_progress',
  'pending_verification',
  'effective_closed',
  'ineffective_reopened',
];

const PRIORITIES: ActionPriority[] = ['critical', 'high', 'medium', 'low'];

export function CorrectiveActions() {
  const {
    state,
    dataSourceMode,
    trackingScope,
    uploadedSummary,
    lang,
    t,
    addCorrectiveAction,
    updateCorrectiveAction,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'all' | CorrectiveActionStatus | 'overdue'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingAction, setEditingAction] = useState<CorrectiveAction | null>(null);

  // Add Action State
  const [originalFinding, setOriginalFinding] = useState('');
  const [problemDescription, setProblemDescription] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [preventiveAction, setPreventiveAction] = useState('');
  const [departmentId, setDepartmentId] = useState(state.departments[0]?.id || 'dept-gm');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [priority, setPriority] = useState<ActionPriority>('high');
  const [targetDate, setTargetDate] = useState('2027-01-20');
  const [isRepeatFinding, setIsRepeatFinding] = useState(false);

  const deptMap = useMemo(() => new Map(state.departments.map((d) => [d.id, d])), [state.departments]);

  const filteredActions = useMemo(() => {
    return state.correctiveActions.filter((a) => {
      if (deptFilter !== 'all' && a.departmentId !== deptFilter) return false;
      if (statusFilter === 'overdue') return isActionOverdue(a);
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      return true;
    });
  }, [state.correctiveActions, deptFilter, statusFilter]);

  const overdueCount = useMemo(
    () => state.correctiveActions.filter((a) => isActionOverdue(a)).length,
    [state.correctiveActions]
  );
  const repeatCount = useMemo(
    () => state.correctiveActions.filter((a) => a.isRepeatFinding).length,
    [state.correctiveActions]
  );
  const effectiveClosedCount = useMemo(
    () =>
      state.correctiveActions.filter(
        (a) => a.status === 'effective_closed' && a.effectivenessOutcome === 'effective'
      ).length,
    [state.correctiveActions]
  );
  const pendingVerCount = useMemo(
    () => state.correctiveActions.filter((a) => a.status === 'pending_verification').length,
    [state.correctiveActions]
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!originalFinding.trim() || !correctiveAction.trim()) return;
    const nextNum = state.correctiveActions.length + 1;
    addCorrectiveAction({
      id: `cap-${Date.now()}`,
      code: `CAPA-2026-${String(nextNum).padStart(2, '0')}`,
      findingId: null,
      originalFinding: originalFinding.trim(),
      problemDescription: problemDescription.trim() || originalFinding.trim(),
      rootCause: rootCause.trim(),
      correctiveAction: correctiveAction.trim(),
      preventiveAction: preventiveAction.trim(),
      departmentId,
      physicianId: null,
      responsiblePerson: responsiblePerson.trim() || 'Department Quality Lead',
      priority,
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
      isRepeatFinding,
    });
    setOriginalFinding('');
    setProblemDescription('');
    setRootCause('');
    setCorrectiveAction('');
    setPreventiveAction('');
    setResponsiblePerson('');
    setIsRepeatFinding(false);
    setShowAddForm(false);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAction) return;
    // Governance safeguard: never allow effective_closed without effectivenessOutcome === 'effective'
    const sanitized: CorrectiveAction = { ...editingAction };
    if (sanitized.status === 'effective_closed' && sanitized.effectivenessOutcome !== 'effective') {
      sanitized.effectivenessOutcome = 'effective';
      if (!sanitized.effectivenessReviewDate) {
        sanitized.effectivenessReviewDate = REFERENCE_TODAY;
      }
    }
    if (sanitized.status === 'ineffective_reopened') {
      sanitized.effectivenessOutcome = 'ineffective';
    }
    updateCorrectiveAction(sanitized);
    setEditingAction(null);
  };

  const handleExport = () => {
    exportRowsToExcel(
      filteredActions.map((a) => ({
        Code: a.code,
        Department: deptMap.get(a.departmentId)
          ? pickLang(lang, deptMap.get(a.departmentId)!.nameEn, deptMap.get(a.departmentId)!.nameAr)
          : '',
        Original_Finding: a.originalFinding,
        Root_Cause: a.rootCause,
        Corrective_Action: a.correctiveAction,
        Preventive_Action: a.preventiveAction,
        Responsible: a.responsiblePerson,
        Priority: t.priorities[a.priority],
        Target_Date: a.targetDate,
        Overdue: isActionOverdue(a) ? 'Yes' : 'No',
        Repeat_Finding: a.isRepeatFinding ? 'Yes' : 'No',
        Status: t.actionStatuses[a.status],
        Effectiveness: t.effectivenessOutcomes[a.effectivenessOutcome],
        Evidence_Of_Completion: a.evidenceOfCompletion,
      })),
      'Corrective_Actions',
      'ELITEComply_Corrective_Actions.xlsx'
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.capa.title}
        subtitle={
          uploadedSummary.snapshotCount > 0
            ? lang === 'ar'
              ? `متابعة الإجراءات التصحيحية عبر ${uploadedSummary.snapshotCount} يوم مرفوع.`
              : `Track corrective actions across ${uploadedSummary.snapshotCount} uploaded day(s).`
            : t.capa.subtitle
        }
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
              onClick={() => setShowAddForm((p) => !p)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.capa.newAction}</span>
            </button>
          </>
        }
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={t.capa.overdueBanner}
          value={overdueCount}
          tone={overdueCount > 0 ? 'danger' : 'positive'}
        />
        <KpiCard
          label={t.capa.repeatBanner}
          value={repeatCount}
          tone={repeatCount > 0 ? 'warning' : 'neutral'}
        />
        <KpiCard
          label={t.actionStatuses.pending_verification}
          value={pendingVerCount}
          tone="warning"
        />
        <KpiCard
          label={t.actionStatuses.effective_closed}
          value={`${effectiveClosedCount} / ${state.correctiveActions.length}`}
          tone="positive"
        />
      </div>

      {/* Add Action Form */}
      {showAddForm && (
        <SectionCard title={t.capa.newAction}>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.capa.originalFinding} *
              </label>
              <input
                type="text"
                required
                value={originalFinding}
                onChange={(e) => setOriginalFinding(e.target.value)}
                className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md"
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
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.capa.problemDescription}
              </label>
              <textarea
                rows={2}
                value={problemDescription}
                onChange={(e) => setProblemDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.capa.rootCause}
              </label>
              <textarea
                rows={2}
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.capa.correctiveAction} *
              </label>
              <textarea
                rows={2}
                required
                value={correctiveAction}
                onChange={(e) => setCorrectiveAction(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.capa.preventiveAction}
              </label>
              <textarea
                rows={2}
                value={preventiveAction}
                onChange={(e) => setPreventiveAction(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-md"
              />
            </div>
            <div className="grid grid-cols-3 gap-3 md:col-span-2">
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
                  {t.common.priority}
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ActionPriority)}
                  className="w-full h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {t.priorities[p]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t.common.targetDate}
                </label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono-data border border-slate-200 rounded-md"
                />
              </div>
            </div>
            <div className="md:col-span-2 flex items-center justify-between pt-3 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={isRepeatFinding}
                  onChange={(e) => setIsRepeatFinding(e.target.checked)}
                />
                <span>{t.common.repeat}</span>
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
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
            </div>
          </form>
        </SectionCard>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-md">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-2.5 py-1 text-xs rounded whitespace-nowrap ${
              statusFilter === 'all' ? 'bg-white font-medium text-[#0B1F3A] shadow-xs' : 'text-slate-600'
            }`}
          >
            {t.common.allStatuses}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('overdue')}
            className={`px-2.5 py-1 text-xs rounded whitespace-nowrap ${
              statusFilter === 'overdue' ? 'bg-white font-medium text-red-700 shadow-xs' : 'text-red-700'
            }`}
          >
            {t.capa.overdueBanner} ({overdueCount})
          </button>
          {ALL_ACTION_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-xs rounded whitespace-nowrap ${
                statusFilter === st ? 'bg-white font-medium text-[#0B1F3A] shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.actionStatuses[st]}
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

      {/* CAPA Table */}
      <SectionCard title={`${t.capa.title} (${filteredActions.length})`}>
        {filteredActions.length === 0 ? (
          <EmptyState message={t.common.noData} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 pe-3 text-start">ID</th>
                  <th className="py-2.5 px-2 text-start">{t.capa.originalFinding} &amp; {t.capa.correctiveAction}</th>
                  <th className="py-2.5 px-2 text-start">{t.common.department}</th>
                  <th className="py-2.5 px-2 text-start">{t.common.responsible}</th>
                  <th className="py-2.5 px-2 text-start">{t.common.priority}</th>
                  <th className="py-2.5 px-2 text-start">{t.common.targetDate}</th>
                  <th className="py-2.5 px-2 text-start">{t.common.status}</th>
                  <th className="py-2.5 px-2 text-start">{t.capa.effectivenessOutcome}</th>
                  <th className="py-2.5 ps-2 text-end">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredActions.map((a) => {
                  const dept = deptMap.get(a.departmentId);
                  const overdue = isActionOverdue(a);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 pe-3 font-mono-data text-slate-600 whitespace-nowrap">
                        <div>{a.code}</div>
                        {a.isRepeatFinding && (
                          <div className="text-[11px] text-red-700 font-semibold mt-0.5">
                            {t.common.repeat}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 max-w-[320px]">
                        <div className="font-medium text-[#0B1F3A]">{a.originalFinding}</div>
                        <div className="text-slate-600 mt-1">{a.correctiveAction}</div>
                        {a.rootCause && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {t.capa.rootCause}: {a.rootCause}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2 text-slate-700 whitespace-nowrap">
                        {dept ? pickLang(lang, dept.nameEn, dept.nameAr) : '—'}
                      </td>
                      <td className="py-3 px-2 text-slate-700 whitespace-nowrap">
                        {a.responsiblePerson}
                      </td>
                      <td className="py-3 px-2">
                        <PriorityText priority={a.priority} label={t.priorities[a.priority]} />
                      </td>
                      <td className="py-3 px-2 font-mono-data whitespace-nowrap">
                        <span className={overdue ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                          {a.targetDate}
                          {overdue && <div className="text-[11px]">{t.common.overdue}</div>}
                        </span>
                      </td>
                      <td className="py-3 px-2">
                        <ActionStatusText status={a.status} label={t.actionStatuses[a.status]} />
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap">
                        <span
                          className={
                            a.effectivenessOutcome === 'effective'
                              ? 'text-emerald-700 font-medium'
                              : a.effectivenessOutcome === 'ineffective'
                              ? 'text-red-700 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {t.effectivenessOutcomes[a.effectivenessOutcome]}
                        </span>
                      </td>
                      <td className="py-3 ps-2 text-end whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingAction({ ...a })}
                          className="text-[#0D7377] font-medium hover:underline"
                        >
                          {t.common.edit}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Edit / Verify / Effectiveness Review Modal */}
      {editingAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/50">
          <div className="bg-white rounded-lg border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#0B1F3A]">
                  {t.capa.updateAction} · {editingAction.code}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{editingAction.originalFinding}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAction(null)}
                className="p-1.5 text-slate-500 hover:text-[#0B1F3A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">{t.common.status}</label>
                  <select
                    value={editingAction.status}
                    onChange={(e) =>
                      setEditingAction({
                        ...editingAction,
                        status: e.target.value as CorrectiveActionStatus,
                      })
                    }
                    className="w-full h-9 px-3 border border-slate-200 rounded-md bg-white"
                  >
                    {ALL_ACTION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {t.actionStatuses[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.common.targetDate}
                  </label>
                  <input
                    type="date"
                    value={editingAction.targetDate}
                    onChange={(e) =>
                      setEditingAction({ ...editingAction, targetDate: e.target.value })
                    }
                    className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  {t.capa.correctiveAction}
                </label>
                <textarea
                  rows={2}
                  value={editingAction.correctiveAction}
                  onChange={(e) =>
                    setEditingAction({ ...editingAction, correctiveAction: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  {t.capa.preventiveAction}
                </label>
                <textarea
                  rows={2}
                  value={editingAction.preventiveAction}
                  onChange={(e) =>
                    setEditingAction({ ...editingAction, preventiveAction: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-600 mb-1">
                  {t.capa.evidenceOfCompletion}
                </label>
                <textarea
                  rows={2}
                  value={editingAction.evidenceOfCompletion}
                  onChange={(e) =>
                    setEditingAction({ ...editingAction, evidenceOfCompletion: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-md"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.capa.verifiedBy}
                  </label>
                  <input
                    type="text"
                    value={editingAction.verifiedBy}
                    onChange={(e) =>
                      setEditingAction({ ...editingAction, verifiedBy: e.target.value })
                    }
                    className="w-full h-9 px-3 border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.capa.verificationDate}
                  </label>
                  <input
                    type="date"
                    value={editingAction.verificationDate || ''}
                    onChange={(e) =>
                      setEditingAction({
                        ...editingAction,
                        verificationDate: e.target.value || null,
                      })
                    }
                    className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.capa.verificationNotes}
                  </label>
                  <input
                    type="text"
                    value={editingAction.verificationNotes}
                    onChange={(e) =>
                      setEditingAction({ ...editingAction, verificationNotes: e.target.value })
                    }
                    className="w-full h-9 px-3 border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.capa.effectivenessOutcome}
                  </label>
                  <select
                    value={editingAction.effectivenessOutcome}
                    onChange={(e) =>
                      setEditingAction({
                        ...editingAction,
                        effectivenessOutcome: e.target.value as EffectivenessOutcome,
                      })
                    }
                    className="w-full h-9 px-3 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="pending">{t.effectivenessOutcomes.pending}</option>
                    <option value="effective">{t.effectivenessOutcomes.effective}</option>
                    <option value="ineffective">{t.effectivenessOutcomes.ineffective}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.capa.effectivenessDate}
                  </label>
                  <input
                    type="date"
                    value={editingAction.effectivenessReviewDate || ''}
                    onChange={(e) =>
                      setEditingAction({
                        ...editingAction,
                        effectivenessReviewDate: e.target.value || null,
                      })
                    }
                    className="w-full h-9 px-3 font-mono-data border border-slate-200 rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.capa.effectivenessNotes}
                  </label>
                  <textarea
                    rows={2}
                    value={editingAction.effectivenessNotes}
                    onChange={(e) =>
                      setEditingAction({ ...editingAction, effectivenessNotes: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAction(null)}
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
          </div>
        </div>
      )}
    </div>
  );
}
