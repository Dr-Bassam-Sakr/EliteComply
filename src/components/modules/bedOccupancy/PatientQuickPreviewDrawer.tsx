import React, { useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  UserCheck,
  X,
} from 'lucide-react';
import { BedOccupancyRecord, Language, VteStartRule } from '../../../types/models';
import { pickLang } from '../../../i18n/translations';
import {
  BED_FIELD_TABS,
  BedFieldTabId,
  evaluateSingleBedField,
  formatNeverWrittenDateContext,
  isDoneOnlySpecialist,
  resolveResponsibleSpecialist,
  SCORED_DOC_PAPER_IDS,
  SingleFieldEvaluation,
} from '../../../utils/bedFieldReviewEngine';
import { isAdmissionDayRecord } from '../../../utils/bedOccupancyAuditEngine';
import { extractPatientSpecialists } from '../../../utils/clinicalTextParsers';
import {
  compareFieldTextToYesterday,
  ComparisonFieldKind,
  evaluateConditionCompatibility,
} from '../../../utils/dailyComparisonAudit';
import { cleanEntityLabel } from '../../../utils/hospitalImportEngine';

interface PatientQuickPreviewDrawerProps {
  record: BedOccupancyRecord | null;
  reportDate: string;
  focusedFieldId?: BedFieldTabId | null;
  vteStartRule?: VteStartRule;
  yesterdayRecord?: BedOccupancyRecord | null;
  yesterdayDate?: string | null;
  lang: Language;
  onClose: () => void;
}

const PREVIEW_FIELD_ORDER: BedFieldTabId[] = [
  'diagnosis',
  'initial_assessment',
  'vte_data',
  'vte_summary',
  'handover',
  'progress_notes',
  'operations',
  'or_notes',
  'medication_names',
  'nutrition',
];

function getRawFieldTextForComparison(
  rec: BedOccupancyRecord,
  fieldId: BedFieldTabId
): { text: string; kind: ComparisonFieldKind } | null {
  switch (fieldId) {
    case 'handover':
      return { text: rec.documentationFields.handOver || '', kind: 'handover' };
    case 'progress_notes':
      return { text: rec.documentationFields.progressNotes || '', kind: 'progress_notes' };
    case 'vte_data':
      return { text: rec.documentationFields.vteData || '', kind: 'vte_data' };
    case 'vte_summary':
      return { text: rec.documentationFields.vteSummary || '', kind: 'vte_summary' };
    default:
      return null;
  }
}

function StatusPill({
  ev,
  reportDate,
  admissionDate,
  lang,
}: {
  ev: SingleFieldEvaluation;
  reportDate: string;
  admissionDate?: string | null;
  lang: Language;
}) {
  if (ev.status === 'complete') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" />
        {ev.isEpisodeUpgraded
          ? lang === 'ar'
            ? `مكتمل (مرقّى ${ev.resolvedOnDate || ''})`
            : `Complete (Upgraded ${ev.resolvedOnDate || ''})`
          : lang === 'ar'
          ? 'مكتمل'
          : 'Complete'}
      </span>
    );
  }
  if (ev.status === 'not_applicable') {
    const naText =
      ev.notApplicableReason === 'vte_next_day'
        ? lang === 'ar'
          ? 'غير منطبق (يبدأ اليوم التالي)'
          : 'Not Applicable (Starts Next Day)'
        : ev.notApplicableReason === 'admission_day'
        ? lang === 'ar'
          ? 'غير منطبق (يوم الدخول)'
          : 'Not Applicable (Admission Day)'
        : ev.notApplicableReason === 'no_operation'
        ? lang === 'ar'
          ? 'غير منطبق (بدون عملية)'
          : 'Not Applicable (No Operation)'
        : lang === 'ar'
        ? 'غير منطبق'
        : 'Not Applicable';
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
        {naText}
      </span>
    );
  }
  if (ev.dailyFreshness === 'outdated') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap">
        <Clock className="w-3 h-3 text-amber-600" />
        {lang === 'ar'
          ? `قديم (${ev.lastUpdatedDate || 'بلا تاريخ'})`
          : `Outdated (Last: ${ev.lastUpdatedDate || 'No Date'})`}
      </span>
    );
  }
  if (ev.dailyFreshness === 'never_written') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-800 border border-rose-200 whitespace-nowrap font-mono-data">
        <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
        {formatNeverWrittenDateContext(reportDate, admissionDate, lang)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-900 border border-amber-300 whitespace-nowrap">
      <AlertTriangle className="w-3 h-3 text-amber-600" />
      {lang === 'ar' ? 'فارغ / غير موثّق' : 'Blank / Unverified'}
    </span>
  );
}

export function PatientQuickPreviewDrawer({
  record,
  reportDate,
  focusedFieldId,
  vteStartRule = 'next_day',
  yesterdayRecord = null,
  yesterdayDate = null,
  lang,
  onClose,
}: PatientQuickPreviewDrawerProps) {
  useEffect(() => {
    if (!record) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  const isAr = lang === 'ar';
  const consultant = cleanEntityLabel(record.treatingPhysicianName) || 'Unspecified Consultant';
  const specialty = cleanEntityLabel(record.specialty) || 'Unspecified';
  const specialists = extractPatientSpecialists(record.documentationFields);
  const hasAnyMissingScoredDoc = SCORED_DOC_PAPER_IDS.some(
    (fId) => evaluateSingleBedField(record, fId, reportDate, vteStartRule).status === 'blank'
  );
  const resolvedPrimarySpecialist = resolveResponsibleSpecialist(record, null, specialists, {
    excludeDoneOnlySpecialists: hasAnyMissingScoredDoc,
  });
  const admissionDay = isAdmissionDayRecord(record, reportDate);
  const compatibility = evaluateConditionCompatibility(record);

  const losOverAlos =
    record.sourceLos !== null &&
    record.eliteAlos !== null &&
    record.sourceLos > record.eliteAlos;

  // Put focused field at top if one is specified
  const orderedFieldIds = focusedFieldId && PREVIEW_FIELD_ORDER.includes(focusedFieldId)
    ? [focusedFieldId, ...PREVIEW_FIELD_ORDER.filter((id) => id !== focusedFieldId)]
    : PREVIEW_FIELD_ORDER;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#0B1F3A]/35 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-Over Panel */}
      <aside
        className={`relative z-10 w-full max-w-2xl bg-white h-full shadow-2xl border-s border-slate-200 flex flex-col overflow-hidden`}
      >
        {/* Drawer Header */}
        <div className="px-6 py-4 bg-[#0B1F3A] text-white flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono-data">
              <span>{isAr ? 'سرير' : 'Bed'} {record.bedNumber || '—'}</span>
              <span aria-hidden="true">·</span>
              <span>{specialty}</span>
              {record.age !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {record.age} {isAr ? 'سنة' : 'yrs'}
                  </span>
                </>
              )}
              {admissionDay && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-teal-300 font-semibold">
                    {isAr ? 'يوم الدخول (LOS = 0)' : 'Admission Day (LOS = 0)'}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-lg font-semibold text-white mt-1 truncate">
              {cleanEntityLabel(record.patientName) || '—'}
            </h2>
            <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-data">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-teal-300" />
                {isAr ? 'تاريخ الدخول:' : 'Adm:'}{' '}
                {record.admissionDateNormalized || record.admissionDateRaw || '—'}
              </span>
              <span>
                LOS:{' '}
                <strong className={losOverAlos ? 'text-amber-300' : 'text-white'}>
                  {record.sourceLos !== null ? `${record.sourceLos.toFixed(1)}d` : '—'}
                </strong>
                {record.eliteAlos !== null ? ` / ALOS ${record.eliteAlos.toFixed(1)}d` : ''}
              </span>
              {record.drg && <span>DRG: {record.drg}</span>}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label={isAr ? 'إغلاق المعاينة' : 'Close preview'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 bg-slate-50/60">
          {/* Clinician Attribution Strip: Responsible Documenting Specialist (Primary) + Consultant (Reference Only) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-white border border-teal-200 rounded-lg p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#0D7377]">
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? 'الأخصائي الموثِّق المسؤول (خاضع للتقييم)'
                    : 'Responsible Documenting Specialist (Scored)'}
                </span>
              </div>
              <div className="text-sm font-semibold text-[#0B1F3A] mt-1">
                {!resolvedPrimarySpecialist.isUnassigned ? (
                  resolvedPrimarySpecialist.name
                ) : (
                  <span className="text-amber-700 font-medium">
                    {isAr
                      ? 'أخصائي غير مسجل (قيد التحديد)'
                      : 'Unassigned Specialist (Pending)'}
                  </span>
                )}
              </div>
              {specialists.allSpecialists.length > 0 && (
                <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
                  {specialists.initialAssessmentSpecialist &&
                    !(
                      isDoneOnlySpecialist(specialists.initialAssessmentSpecialist) &&
                      evaluateSingleBedField(record, 'initial_assessment', reportDate, vteStartRule)
                        .status !== 'complete'
                    ) && (
                      <div>
                        <span className="text-slate-400">Intial:</span>{' '}
                        {specialists.initialAssessmentSpecialist}
                      </div>
                    )}
                  {specialists.progressNoteSpecialist &&
                    !(
                      isDoneOnlySpecialist(specialists.progressNoteSpecialist) &&
                      evaluateSingleBedField(record, 'progress_notes', reportDate, vteStartRule)
                        .status !== 'complete'
                    ) && (
                      <div>
                        <span className="text-slate-400">Progress:</span>{' '}
                        {specialists.progressNoteSpecialist}
                      </div>
                    )}
                  {specialists.vteSummarySpecialist &&
                    !(
                      isDoneOnlySpecialist(specialists.vteSummarySpecialist) &&
                      evaluateSingleBedField(record, 'vte_summary', reportDate, vteStartRule)
                        .status !== 'complete'
                    ) && (
                      <div>
                        <span className="text-slate-400">VTE:</span>{' '}
                        {specialists.vteSummarySpecialist}
                      </div>
                    )}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <Stethoscope className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {isAr
                    ? 'الاستشاري المعالج (مرجع فقط — غير مُقيَّم)'
                    : 'Consultant / Attending (Reference Only)'}
                </span>
              </div>
              <div className="text-sm font-medium text-slate-700 mt-1">{consultant}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{specialty}</div>
            </div>
          </div>

          {/* Financial & Clinical Snapshot Bar (if invoice / diagnosis exists) */}
          {(record.invoiceTotal !== null || record.icd10 || record.drgDiagnosis || record.documentationFields.diagnosisHistory) && (
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-slate-500">{isAr ? 'التشخيص:' : 'Diagnosis:'}</span>{' '}
                  <span className="font-medium text-[#0B1F3A]">
                    {[record.icd10, record.drgDiagnosis].filter(Boolean).join(' — ') || '—'}
                  </span>
                  {record.drg && (
                    <span className="ms-2 font-mono-data text-[11px] text-[#0D7377]">
                      DRG: {record.drg}
                    </span>
                  )}
                </div>
                {record.invoiceTotal !== null && (
                  <div className="font-mono-data text-slate-600 flex items-center gap-3 shrink-0">
                    <span>
                      {isAr ? 'الفاتورة:' : 'Invoice:'}{' '}
                      <strong className="text-[#0B1F3A]">
                        {record.invoiceTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </strong>
                    </span>
                    {record.remaining !== null && record.remaining > 0 && (
                      <span className="text-amber-800 font-semibold">
                        {isAr ? 'المتبقي:' : 'Remaining:'}{' '}
                        {record.remaining.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {record.documentationFields.diagnosisHistory && (
                <div className="text-[11px] text-slate-600 border-t border-slate-100 pt-1.5">
                  <span className="text-slate-400">
                    {isAr ? 'تاريخ التشخيص:' : 'DiagnosisHistory:'}
                  </span>{' '}
                  <span>{record.documentationFields.diagnosisHistory}</span>
                </div>
              )}
            </div>
          )}

          {/* Clinical Condition Compatibility Alert Panel */}
          {compatibility.flags.length > 0 && (
            <div
              className={`rounded-lg border p-4 space-y-2.5 ${
                compatibility.status === 'mismatch'
                  ? 'bg-red-50/70 border-red-200'
                  : 'bg-amber-50/70 border-amber-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A]">
                  <ShieldAlert
                    className={`w-4 h-4 ${
                      compatibility.status === 'mismatch' ? 'text-red-600' : 'text-amber-600'
                    }`}
                  />
                  <span>
                    {isAr
                      ? `تنبيهات توافق الحالة السريرية (${compatibility.flags.length})`
                      : `Clinical Condition Compatibility Alerts (${compatibility.flags.length})`}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                    compatibility.status === 'mismatch'
                      ? 'bg-red-100 text-red-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {compatibility.status === 'mismatch'
                    ? isAr
                      ? 'تعارض سريري'
                      : 'Mismatch'
                    : isAr
                    ? 'تحذير توافق'
                    : 'Review Warning'}
                </span>
              </div>
              <div className="space-y-2">
                {compatibility.flags.map((flag, i) => (
                  <div
                    key={`${flag.code}-${i}`}
                    className="bg-white/90 border border-slate-200/80 rounded-md p-2.5 text-xs space-y-1"
                  >
                    <div className="font-semibold text-[#0B1F3A]">
                      {pickLang(lang, flag.titleEn, flag.titleAr)}
                    </div>
                    <div className="text-slate-600 leading-relaxed">
                      {pickLang(lang, flag.detailEn, flag.detailAr)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Full Uncropped Documentation Notes */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                <ClipboardList className="w-4 h-4 text-[#0D7377]" />
                <span>
                  {isAr
                    ? 'تفاصيل التوثيق السريري الكاملة (نص غير مقصوص)'
                    : 'Full Uncropped Clinical Documentation & Audit Details'}
                </span>
              </h3>
              <span className="text-[11px] text-slate-500 font-mono-data">
                {isAr ? 'تاريخ التقرير:' : 'Report:'} {reportDate}
              </span>
            </div>

            {orderedFieldIds.map((fieldId) => {
              const meta = BED_FIELD_TABS.find((f) => f.id === fieldId);
              if (!meta) return null;
              const ev = evaluateSingleBedField(record, fieldId, reportDate, vteStartRule);
              const isFocused = fieldId === focusedFieldId;

              const rawTodayInfo = getRawFieldTextForComparison(record, fieldId);
              const rawYesterdayInfo = yesterdayRecord
                ? getRawFieldTextForComparison(yesterdayRecord, fieldId)
                : null;
              const dailyCmp =
                rawTodayInfo && ev.status !== 'not_applicable' && rawTodayInfo.text.trim()
                  ? compareFieldTextToYesterday(
                      rawTodayInfo.text,
                      rawYesterdayInfo?.text ?? null,
                      rawTodayInfo.kind,
                      yesterdayDate,
                      false
                    )
                  : null;

              return (
                <div
                  key={fieldId}
                  className={`bg-white rounded-lg border p-4 space-y-2.5 ${
                    isFocused
                      ? 'border-[#0D7377] ring-1 ring-[#0D7377]/20'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#0B1F3A] flex items-center gap-2">
                        <span>{pickLang(lang, meta.labelEn, meta.labelAr)}</span>
                        {isFocused && (
                          <span className="text-[10px] font-medium text-[#0D7377]">
                            · {isAr ? 'التبويب المفتوح' : 'Active Tab'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {pickLang(lang, meta.frequencyEn, meta.frequencyAr)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dailyCmp?.tag === 'copied_from_yesterday' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 whitespace-nowrap">
                          <Copy className="w-3 h-3 text-amber-700" />
                          {isAr
                            ? `منسوخ من الأمس (${dailyCmp.similarityPct ?? 100}%)`
                            : `Copied from Yesterday (${dailyCmp.similarityPct ?? 100}%)`}
                        </span>
                      )}
                      {dailyCmp?.tag === 'new_updated' && dailyCmp.comparedToDate && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                          <Sparkles className="w-3 h-3" />
                          {isAr ? 'معلومات جديدة / محدَّثة' : 'New / Updated Info'}
                        </span>
                      )}
                      <StatusPill
                        ev={ev}
                        reportDate={reportDate}
                        admissionDate={record.admissionDateNormalized || record.admissionDateRaw}
                        lang={lang}
                      />
                    </div>
                  </div>

                  {/* Extracted Author & Timestamp Row */}
                  {((ev.extractedSpecialist &&
                    !(ev.status !== 'complete' && isDoneOnlySpecialist(ev.extractedSpecialist))) ||
                    ev.extractedTimestamp) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 bg-slate-50 rounded px-2.5 py-1.5 border border-slate-100">
                      {ev.extractedSpecialist &&
                        !(ev.status !== 'complete' && isDoneOnlySpecialist(ev.extractedSpecialist)) && (
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3 h-3 text-[#0D7377]" />
                            <span className="text-slate-400">
                              {isAr ? 'الموثِّق:' : 'Documented by:'}
                            </span>{' '}
                            <strong className="text-[#0B1F3A]">{ev.extractedSpecialist}</strong>
                          </span>
                        )}
                      {ev.extractedTimestamp && (
                        <span className="inline-flex items-center gap-1 font-mono-data">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>{ev.extractedTimestamp}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {/* VTE Structured Cue */}
                  {ev.vteSummaryInsight?.hasData &&
                    (ev.vteSummaryInsight.riskLevel || ev.vteSummaryInsight.score !== null) && (
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#0B1F3A] bg-teal-50/60 border border-teal-100 rounded px-2.5 py-1.5">
                        <Activity className="w-3.5 h-3.5 text-[#0D7377]" />
                        {ev.vteSummaryInsight.riskLevel &&
                          ev.vteSummaryInsight.riskLevel !== 'Unspecified' && (
                            <span>
                              {isAr ? 'مستوى الخطورة:' : 'Risk Level:'}{' '}
                              <strong
                                className={
                                  ev.vteSummaryInsight.riskLevel === 'Very High' ||
                                  ev.vteSummaryInsight.riskLevel === 'High'
                                    ? 'text-red-700'
                                    : 'text-[#0B1F3A]'
                                }
                              >
                                {ev.vteSummaryInsight.riskLevel}
                              </strong>
                            </span>
                          )}
                        {ev.vteSummaryInsight.score !== null && (
                          <span className="font-mono-data">
                            {isAr ? 'الدرجة:' : 'Score:'}{' '}
                            <strong>{ev.vteSummaryInsight.score}</strong>
                          </span>
                        )}
                        {ev.vteSummaryInsight.prophylaxisMentioned && (
                          <span className="text-emerald-700 font-medium">
                            {isAr ? 'الوقاية مذكورة' : 'Prophylaxis Mentioned'}
                          </span>
                        )}
                      </div>
                    )}

                  {/* HandOver SBAR Breakdown */}
                  {fieldId === 'handover' && ev.sbarInsight?.hasData && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-data">
                      {(['S', 'B', 'A', 'R'] as const).map((letter) => {
                        const ok =
                          letter === 'S'
                            ? ev.sbarInsight?.hasS
                            : letter === 'B'
                            ? ev.sbarInsight?.hasB
                            : letter === 'A'
                            ? ev.sbarInsight?.hasA
                            : ev.sbarInsight?.hasR;
                        return (
                          <span
                            key={letter}
                            className={`px-2 py-0.5 rounded border ${
                              ok
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold'
                                : 'bg-slate-50 text-slate-400 border-slate-200'
                            }`}
                          >
                            {letter} {ok ? '✓' : '—'}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* OR Notes 5-Element Quality Breakdown */}
                  {fieldId === 'or_notes' && ev.status !== 'not_applicable' && ev.orQuality && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-slate-600">
                        <span className="font-medium text-[#0B1F3A]">
                          {isAr ? 'العملية:' : 'Operation:'}
                        </span>{' '}
                        {record.documentationFields.operations || '—'}
                      </div>
                      {ev.orQuality.hasNote && (
                        <div className="flex flex-wrap gap-1.5">
                          {ev.orQuality.elements
                            .filter((el) => el.applicable)
                            .map((el) => (
                              <span
                                key={el.key}
                                className={`px-2 py-0.5 rounded text-[11px] border ${
                                  el.present
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-red-50 text-red-700 border-red-200'
                                }`}
                              >
                                {el.present ? '✓ ' : '✗ '}
                                {pickLang(lang, el.labelEn, el.labelAr)}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Full Uncropped Cell Text */}
                  {ev.displayValue ? (
                    <div className="text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed bg-slate-50/80 border border-slate-100 rounded-md p-3 max-h-64 overflow-y-auto">
                      {ev.displayValue}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 italic">
                      {ev.status === 'not_applicable'
                        ? ev.secondaryMeta
                        : isAr
                        ? 'الخلية فارغة في ملف إشغال الأسرّة المرفوع.'
                        : 'Cell is blank / unverified in uploaded Bed Occupancy export.'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 shrink-0">
          <span>
            {isAr ? 'صف الإكسل:' : 'Excel Row:'}{' '}
            <strong className="font-mono-data text-[#0B1F3A]">#{record.excelRowNumber}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 text-xs font-medium text-[#0B1F3A] bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </aside>
    </div>
  );
}
