import { BedOccupancyRecord, DischargeRecord, VteStartRule } from '../types/models';
import { DailyBedSnapshot, isAdmissionDayRecord } from './bedOccupancyAuditEngine';
import {
  analyzeOrNoteQuality,
  AuthorTimestampInsight,
  extractAllNormalizedDates,
  extractAuthorAndTimestamp,
  extractHandOverDates,
  extractPatientSpecialists,
  extractVteCreatedAtDates,
  extractVteDataDates,
  Icd10Insight,
  MedicationInsight,
  NutritionInsight,
  OrNoteQualityAnalysis,
  parseHandOverSbar,
  parseIcd10Insight,
  parseMedicationsInsight,
  parseNutritionInsight,
  parseVteSummary,
  PatientSpecialistAttribution,
  sanitizeExtractedPersonName,
  SbarInsight,
  VteSummaryInsight,
} from './clinicalTextParsers';
import {
  buildYesterdayRecordIndex,
  compareFieldTextToYesterday,
  ComparisonFieldKind,
  ConditionCompatibilityResult,
  evaluateConditionCompatibility,
  FieldComparisonResult,
  findYesterdayRecordMatch,
} from './dailyComparisonAudit';
import {
  cleanEntityLabel,
  getEffectiveExclusionCategory,
  normalizePatientName,
} from './hospitalImportEngine';

export const UNASSIGNED_SPECIALIST_LABEL = 'Unassigned Specialist (Pending)';

export type BedFieldTabId =
  | 'diagnosis'
  | 'initial_assessment'
  | 'vte_data'
  | 'vte_summary'
  | 'handover'
  | 'progress_notes'
  | 'operations'
  | 'or_notes'
  | 'medication_names'
  | 'nutrition'
  | 'los_billing';

export type BedWorkspaceTabId = 'overview' | BedFieldTabId;

export type TrackingScope = 'daily' | 'cumulative';

export type SingleFieldStatus = 'complete' | 'blank' | 'not_applicable';

/** Classifies admitted patient stay duration: New Patient (<24h) vs Old Patient (>24h) */
export type PatientStayCohort = 'new_patient' | 'old_patient';

export type NotApplicableReason =
  | 'admission_day'
  | 'vte_next_day'
  | 'no_operation'
  | 'no_metrics'
  | null;

export type DailyFreshnessStatus =
  | 'fresh_today'
  | 'never_written'
  | 'outdated'
  | 'not_applicable'
  | 'episode_complete'
  | 'episode_missing';

export type DailyAlertFieldId = 'handover' | 'progress_notes' | 'vte_data' | 'vte_summary';

export const DAILY_ALERT_FIELD_IDS: DailyAlertFieldId[] = [
  'handover',
  'progress_notes',
  'vte_data',
  'vte_summary',
];

export const EPISODE_LEVEL_FIELD_IDS: BedFieldTabId[] = ['initial_assessment', 'or_notes'];

export function isDailyFreshnessField(fieldId: BedFieldTabId): fieldId is DailyAlertFieldId {
  return (DAILY_ALERT_FIELD_IDS as string[]).includes(fieldId);
}

export function isEpisodeLevelField(fieldId: BedFieldTabId): boolean {
  return EPISODE_LEVEL_FIELD_IDS.includes(fieldId);
}

/**
 * Formats a "Never Written" label with the exact Report Date and Admission Date context
 * so clinical auditors immediately see on which report date and since which admission date
 * the required document has remained unwritten.
 */
export function formatNeverWrittenDateContext(
  reportDate?: string | null,
  admissionDate?: string | null,
  lang: 'en' | 'ar' = 'en'
): string {
  const rep = (reportDate || '').trim().slice(0, 10);
  const adm = (admissionDate || '').trim().slice(0, 10);
  if (lang === 'ar') {
    if (rep && adm && adm !== rep) {
      return `لم يُكتب قط (${rep} · منذ دخول ${adm})`;
    }
    if (rep) {
      return `لم يُكتب قط (${rep})`;
    }
    if (adm) {
      return `لم يُكتب قط (منذ دخول ${adm})`;
    }
    return 'لم يُكتب قط';
  }
  if (rep && adm && adm !== rep) {
    return `Never Written (${rep} · Since Adm ${adm})`;
  }
  if (rep) {
    return `Never Written (${rep})`;
  }
  if (adm) {
    return `Never Written (Since Adm ${adm})`;
  }
  return 'Never Written';
}

export interface BedFieldTabMeta {
  id: BedFieldTabId;
  group: 'core_docs' | 'clinical_ops';
  /** True for the 8 scored documentation papers in Bed Occupancy */
  isScoredDocPaper: boolean;
  excelColumn: string;
  labelEn: string;
  labelAr: string;
  shortLabelEn: string;
  shortLabelAr: string;
  frequencyEn: string;
  frequencyAr: string;
  subtitleEn: string;
  subtitleAr: string;
}

export const BED_FIELD_TABS: BedFieldTabMeta[] = [
  {
    id: 'diagnosis',
    group: 'core_docs',
    isScoredDocPaper: false,
    excelColumn: 'ICD-10 / DRG Diagnosis / DRG / DiagnosisHistory / LOS vs Elite ALOS',
    labelEn: 'Diagnosis',
    labelAr: 'التشخيص (Diagnosis)',
    shortLabelEn: 'Diagnosis',
    shortLabelAr: 'التشخيص',
    frequencyEn: 'Per Episode · Coding, History & LOS vs Elite ALOS',
    frequencyAr: 'لكل تنويم · ICD-10 و DRG والتاريخ و LOS مقابل ALOS',
    subtitleEn:
      'Dedicated clinical diagnosis workspace combining ICD-10, DRG Diagnosis, DRG, DiagnosisHistory, LOS vs. Elite ALOS, and Condition Compatibility checks.',
    subtitleAr:
      'تبويب مستقل للتشخيص يجمع ICD-10 وتشخيص DRG ورمز DRG وتاريخ التشخيص ومدة الإقامة مقابل معيار Elite ALOS وفحص توافق الحالة.',
  },
  {
    id: 'initial_assessment',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'Intial Assessment',
    labelEn: 'Intial Assessment',
    labelAr: 'التقييم الأولي (Intial Assessment)',
    shortLabelEn: 'Intial Assess.',
    shortLabelAr: 'التقييم الأولي',
    frequencyEn: 'Once per Episode (Deduplicated in Cumulative)',
    frequencyAr: 'مرة لكل تنويم (بدون تكرار تراكمياً)',
    subtitleEn:
      'Required once per admission episode. If completed on Day 1 or in a subsequent daily upload, marks the unique episode Complete without double-counting across LOS.',
    subtitleAr:
      'مطلوب مرة واحدة لكل تنويم. يُحسب مكتملًا عند إكماله باليوم الأول أو في أي رفع لاحق دون مضاعفة الحساب بأيام الإقامة.',
  },
  {
    id: 'vte_data',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'VTE DATA',
    labelEn: 'VTE DATA',
    labelAr: 'بيانات الجلطات (VTE DATA)',
    shortLabelEn: 'VTE DATA',
    shortLabelAr: 'VTE DATA',
    frequencyEn: 'Daily — Yesterday (Prior Adm) · Today (Recent Adm)',
    frequencyAr: 'يومياً — أمس (دخول سابق) · اليوم (دخول حديث)',
    subtitleEn:
      'Counts Yesterday (or Today) for patients admitted before the upload date, and counts Today for patients admitted on the upload date (recent admission). Toggleable to Strict Today Only.',
    subtitleAr:
      'يُحتسب بتاريخ أمس (أو اليوم) للمرضى غير المدخلين يوم الرفع، وبتاريخ اليوم للمرضى المدخلين اليوم (دخول حديث). قابل للتبديل إلى اليوم فقط.',
  },
  {
    id: 'vte_summary',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'VTE Summary',
    labelEn: 'VTE Summary',
    labelAr: 'ملخص الجلطات (VTE Summary)',
    shortLabelEn: 'VTE Summary',
    shortLabelAr: 'ملخص VTE',
    frequencyEn: 'Daily — Yesterday (Prior Adm) · Today (Recent Adm)',
    frequencyAr: 'يومياً — أمس (دخول سابق) · اليوم (دخول حديث)',
    subtitleEn:
      'Counts Created At from Yesterday (or Today) for prior admissions, and Created At Today for same-day recent admissions. Extracts Responsible Specialist & checks clinical compatibility.',
    subtitleAr:
      'يُحتسب تاريخ الإنشاء من أمس (أو اليوم) للدخول السابق، واليوم للدخول الحديث في نفس يوم الرفع، مع استخراج الأخصائي وفحص التوافق السريري.',
  },
  {
    id: 'handover',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'HandOver',
    labelEn: 'HandOver',
    labelAr: 'التسليم السريري (HandOver)',
    shortLabelEn: 'HandOver',
    shortLabelAr: 'التسليم',
    frequencyEn: 'Daily after Admission Day — Dated Today (LOS ≥ 1)',
    frequencyAr: 'يومياً بعد يوم الدخول — بتاريخ اليوم (LOS ≥ 1)',
    subtitleEn:
      'Marked Not Applicable (Admission Day) on LOS = 0. Starting LOS ≥ 1, requires HandOver text AND HandOver Creation Date matching the sheet’s Report Date.',
    subtitleAr:
      'غير منطبق في يوم الدخول (LOS = 0). بدءاً من LOS ≥ 1 يشترط وجود نص التسليم وتاريخ إنشاء يطابق تاريخ التقرير.',
  },
  {
    id: 'progress_notes',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'PrograssNotes',
    labelEn: 'PrograssNotes',
    labelAr: 'ملاحظات التقدم (PrograssNotes)',
    shortLabelEn: 'PrograssNotes',
    shortLabelAr: 'التقدم اليومي',
    frequencyEn: 'Daily after Admission Day — Dated Today (LOS ≥ 1)',
    frequencyAr: 'يومياً بعد يوم الدخول — بتاريخ اليوم (LOS ≥ 1)',
    subtitleEn:
      'Marked Not Applicable (Admission Day) on LOS = 0. Starting LOS ≥ 1, requires PrograssNotes with a YYYY-MM-DD timestamp matching the Report Date.',
    subtitleAr:
      'غير منطبق في يوم الدخول (LOS = 0). بدءاً من LOS ≥ 1 يشترط وجود ملاحظة تقدم بختم تاريخ يطابق تاريخ التقرير.',
  },
  {
    id: 'operations',
    group: 'core_docs',
    isScoredDocPaper: false,
    excelColumn: 'Operations',
    labelEn: 'Operations',
    labelAr: 'العمليات الجراحية (Operations)',
    shortLabelEn: 'Operations',
    shortLabelAr: 'العمليات',
    frequencyEn: 'Surgical Registry',
    frequencyAr: 'سجل العمليات الجراحية',
    subtitleEn: 'Active surgical procedures documented in Bed Occupancy paired with OR Notes status.',
    subtitleAr: 'العمليات الجراحية المسجلة للمرضى المنوّمين مع حالة تقارير العمليات.',
  },
  {
    id: 'or_notes',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'OR Notes',
    labelEn: 'OR Notes',
    labelAr: 'تقارير العمليات (OR Notes)',
    shortLabelEn: 'OR Notes',
    shortLabelAr: 'تقارير العمليات',
    frequencyEn: 'Once per Operation (Deduplicated in Cumulative)',
    frequencyAr: 'مرة لكل عملية جراحية (بدون تكرار تراكمياً)',
    subtitleEn:
      'Required ONLY when Operations is populated. Upgraded to Completed in Cumulative Analysis (with automatic Improvement Achieved finding) when completed in a subsequent daily upload.',
    subtitleAr:
      'مطلوب فقط عند وجود عملية جراحية. يُرقَّى إلى مكتمل تراكمياً مع توثيق تحسن متحقق تلقائياً عند إكماله في رفع لاحق.',
  },
  {
    id: 'medication_names',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'Medication Names',
    labelEn: 'Medication Names',
    labelAr: 'الأدوية (Medication Names)',
    shortLabelEn: 'Medications',
    shortLabelAr: 'الأدوية',
    frequencyEn: 'Daily (LOS ≥ 0)',
    frequencyAr: 'يومياً (LOS ≥ 0)',
    subtitleEn: 'Required daily for all active core inpatients with active drug count & high-alert class cues.',
    subtitleAr: 'مطلوب يومياً لجميع المنوّمين مع عدد الأدوية وتنبيهات الأدوية عالية الخطورة.',
  },
  {
    id: 'nutrition',
    group: 'core_docs',
    isScoredDocPaper: true,
    excelColumn: 'Nutration',
    labelEn: 'Nutration',
    labelAr: 'التغذية السريرية (Nutration)',
    shortLabelEn: 'Nutration',
    shortLabelAr: 'التغذية',
    frequencyEn: 'Daily / Episode (LOS ≥ 0)',
    frequencyAr: 'يومياً / لكل تنويم',
    subtitleEn: 'Standalone audit of Nutration screening, therapeutic diets, NPO, and enteral/TPN flags.',
    subtitleAr: 'تدقيق مستقل لعمود التغذية السريرية والحميات العلاجية والتغذية الأنبوبية.',
  },
  {
    id: 'los_billing',
    group: 'clinical_ops',
    isScoredDocPaper: false,
    excelColumn: 'LOS / Elite ALOS / Billing',
    labelEn: 'Billing & LOS',
    labelAr: 'الفوترة ومدة الإقامة',
    shortLabelEn: 'Billing & LOS',
    shortLabelAr: 'الفوترة والإقامة',
    frequencyEn: 'Clinical & Financial',
    frequencyAr: 'سريري ومالي',
    subtitleEn: 'Flags LOS > Elite ALOS clinical outliers and Invoice Total > 0 with Remaining balance alerts.',
    subtitleAr: 'يرصد تجاوز مدة الإقامة لمعيار Elite ALOS وتنبيهات الأرصدة المتبقية على الفواتير.',
  },
];

export const SCORED_DOC_PAPER_IDS: BedFieldTabId[] = BED_FIELD_TABS.filter(
  (t) => t.isScoredDocPaper
).map((t) => t.id);

export interface SingleFieldEvaluation {
  status: SingleFieldStatus;
  notApplicableReason: NotApplicableReason;
  /** Distinguishes Fresh Today vs Never Written vs Outdated (Not Updated Today) vs Episode Complete/Missing */
  dailyFreshness: DailyFreshnessStatus;
  /** Most recent recorded date (YYYY-MM-DD) parsed from the cell when present */
  lastUpdatedDate: string | null;
  /** True when an episode-level doc (Intial Assessment / OR Notes) was upgraded by a subsequent daily upload */
  isEpisodeUpgraded?: boolean;
  /** Date on which the episode-level doc was completed across uploaded snapshots */
  resolvedOnDate?: string | null;
  displayValue: string;
  secondaryMeta: string;
  parsedBadge: string;
  extractedSpecialist: string | null;
  extractedTimestamp: string | null;
  orQuality?: OrNoteQualityAnalysis;
  vteSummaryInsight?: VteSummaryInsight;
  sbarInsight?: SbarInsight;
  authorTimestamp?: AuthorTimestampInsight;
  medInsight?: MedicationInsight;
  icdInsight?: Icd10Insight;
  nutritionInsight?: NutritionInsight;
  losOverAlos?: boolean;
  losVarianceDays?: number | null;
  hasRemainingAlert?: boolean;
}

export interface DailyMissingAlertItem {
  fieldId: DailyAlertFieldId;
  shortCode: 'HO' | 'PN' | 'VTE DATA' | 'VTE Summary';
  labelEn: string;
  labelAr: string;
  reason: 'never_written' | 'outdated';
  lastUpdatedDate: string | null;
}

export interface DailyPatientMissingAlert {
  record: BedOccupancyRecord;
  snapshotDate: string;
  bedNumber: string;
  patientName: string;
  specialty: string;
  responsibleSpecialist: string;
  isUnassignedSpecialist: boolean;
  consultantName: string;
  los: number | null;
  patientStayCohort: PatientStayCohort;
  missingItems: DailyMissingAlertItem[];
  hasNeverWritten: boolean;
  hasOutdated: boolean;
}

export interface DailyMissingAlertsSummary {
  reportDate: string;
  totalCoreInpatients: number;
  patientsWithAlertsCount: number;
  newPatientsWithAlertsCount: number;
  oldPatientsWithAlertsCount: number;
  totalMissingItems: number;
  neverWrittenItemsCount: number;
  outdatedItemsCount: number;
  byPaper: Record<
    DailyAlertFieldId,
    { neverWritten: number; outdated: number; total: number }
  >;
  patientAlerts: DailyPatientMissingAlert[];
}

export interface EpisodeUpgradeEvent {
  fieldId: 'initial_assessment' | 'or_notes';
  episodeKey: string;
  patientName: string;
  bedNumber: string;
  specialty: string;
  responsibleSpecialist: string;
  consultantName: string;
  operationText?: string;
  missingOnDate: string;
  completedOnDate: string;
}

export interface EpisodeDocResolution {
  resolved: boolean;
  firstMissingDate: string | null;
  completedDate: string | null;
  upgradedInSubsequentUpload: boolean;
  resolvedRecord: BedOccupancyRecord | null;
  resolvedText: string;
  resolvedSpecialist: string | null;
  resolvedTimestamp: string | null;
}

export interface EpisodeResolutionEntry {
  episodeKey: string;
  latestRecord: BedOccupancyRecord;
  latestDate: string;
  initialAssessment: EpisodeDocResolution;
  orNotes: EpisodeDocResolution & {
    hasOperation: boolean;
    operationText: string;
    firstOpDate: string | null;
  };
}

export interface EpisodeResolutionIndex {
  byEpisodeKey: Map<string, EpisodeResolutionEntry>;
  upgrades: EpisodeUpgradeEvent[];
}

/**
 * Canonical episode key for deduplicating once-per-episode (`Intial Assessment`)
 * and once-per-operation (`OR Notes`) across multi-day Bed Occupancy uploads.
 * Matches on normalized `Patient Name` + `Admission Date` (falling back to `Bed#`
 * if admission date is absent) so bed transfers during the same stay never double-count.
 */
export function buildCanonicalEpisodeKey(r: BedOccupancyRecord): string {
  const normName = normalizePatientName(r.patientName);
  const adm = (r.admissionDateNormalized || r.admissionDateRaw || '').trim();
  const bed = cleanEntityLabel(r.bedNumber).toLowerCase();
  if (normName && adm) return `ep:${normName}|${adm}`;
  if (normName && bed) return `ep:${normName}|${bed}`;
  return `ep:${normName || r.id}`;
}

/**
 * Scans all uploaded daily snapshots chronologically (oldest -> newest) to determine
 * episode-level completion & subsequent-day upgrades for `Intial Assessment` and `OR Notes`.
 */
export function buildEpisodeResolutionIndex(
  allSnapshots: DailyBedSnapshot[]
): EpisodeResolutionIndex {
  const chronological = [...allSnapshots].sort((a, b) => a.date.localeCompare(b.date));
  const byEpisodeKey = new Map<string, EpisodeResolutionEntry>();
  const upgrades: EpisodeUpgradeEvent[] = [];

  for (const snap of chronological) {
    for (const rec of snap.coreInpatients) {
      const epKey = buildCanonicalEpisodeKey(rec);
      let entry = byEpisodeKey.get(epKey);
      if (!entry) {
        entry = {
          episodeKey: epKey,
          latestRecord: rec,
          latestDate: snap.date,
          initialAssessment: {
            resolved: false,
            firstMissingDate: null,
            completedDate: null,
            upgradedInSubsequentUpload: false,
            resolvedRecord: null,
            resolvedText: '',
            resolvedSpecialist: null,
            resolvedTimestamp: null,
          },
          orNotes: {
            hasOperation: false,
            operationText: '',
            firstOpDate: null,
            resolved: false,
            firstMissingDate: null,
            completedDate: null,
            upgradedInSubsequentUpload: false,
            resolvedRecord: null,
            resolvedText: '',
            resolvedSpecialist: null,
            resolvedTimestamp: null,
          },
        };
        byEpisodeKey.set(epKey, entry);
      } else {
        entry.latestRecord = rec;
        entry.latestDate = snap.date;
      }

      const df = rec.documentationFields;
      const patientSpecs = extractPatientSpecialists(df);

      // 1. Intial Assessment (Once per Admission Episode)
      const initVal = (df.initialAssessment || '').trim();
      if (initVal) {
        if (!entry.initialAssessment.resolved) {
          const auth = extractAuthorAndTimestamp(initVal, 'initial_assessment');
          const resolvedSpec = resolveResponsibleSpecialist(rec, auth.author, patientSpecs);
          entry.initialAssessment.resolved = true;
          entry.initialAssessment.completedDate = snap.date;
          entry.initialAssessment.resolvedRecord = rec;
          entry.initialAssessment.resolvedText = initVal;
          entry.initialAssessment.resolvedSpecialist = resolvedSpec.isUnassigned
            ? null
            : resolvedSpec.name;
          entry.initialAssessment.resolvedTimestamp = auth.timestamp;

          if (
            entry.initialAssessment.firstMissingDate &&
            snap.date > entry.initialAssessment.firstMissingDate
          ) {
            entry.initialAssessment.upgradedInSubsequentUpload = true;
            upgrades.push({
              fieldId: 'initial_assessment',
              episodeKey: epKey,
              patientName: cleanEntityLabel(rec.patientName) || '—',
              bedNumber: cleanEntityLabel(rec.bedNumber) || '—',
              specialty: cleanEntityLabel(rec.specialty) || 'Unspecified',
              responsibleSpecialist: resolvedSpec.name,
              consultantName: cleanEntityLabel(rec.treatingPhysicianName) || '—',
              missingOnDate: entry.initialAssessment.firstMissingDate,
              completedOnDate: snap.date,
            });
          }
        }
      } else if (!entry.initialAssessment.resolved && !entry.initialAssessment.firstMissingDate) {
        entry.initialAssessment.firstMissingDate = snap.date;
      }

      // 2. OR Notes (Once per Operation Request — only when Operations is populated)
      const opsVal = (df.operations || '').trim();
      const orVal = (df.orNotes || '').trim();
      if (opsVal) {
        entry.orNotes.hasOperation = true;
        entry.orNotes.operationText = opsVal;
        if (!entry.orNotes.firstOpDate) {
          entry.orNotes.firstOpDate = snap.date;
        }
      }

      if (entry.orNotes.hasOperation) {
        if (orVal) {
          if (!entry.orNotes.resolved) {
            const auth = extractAuthorAndTimestamp(orVal, 'generic');
            const resolvedSpec = resolveResponsibleSpecialist(rec, auth.author, patientSpecs);
            entry.orNotes.resolved = true;
            entry.orNotes.completedDate = snap.date;
            entry.orNotes.resolvedRecord = rec;
            entry.orNotes.resolvedText = orVal;
            entry.orNotes.resolvedSpecialist = resolvedSpec.isUnassigned
              ? null
              : resolvedSpec.name;
            entry.orNotes.resolvedTimestamp = auth.timestamp;

            if (
              entry.orNotes.firstMissingDate &&
              snap.date > entry.orNotes.firstMissingDate
            ) {
              entry.orNotes.upgradedInSubsequentUpload = true;
              upgrades.push({
                fieldId: 'or_notes',
                episodeKey: epKey,
                patientName: cleanEntityLabel(rec.patientName) || '—',
                bedNumber: cleanEntityLabel(rec.bedNumber) || '—',
                specialty: cleanEntityLabel(rec.specialty) || 'Unspecified',
                responsibleSpecialist: resolvedSpec.name,
                consultantName: cleanEntityLabel(rec.treatingPhysicianName) || '—',
                operationText: entry.orNotes.operationText,
                missingOnDate: entry.orNotes.firstMissingDate,
                completedOnDate: snap.date,
              });
            }
          }
        } else if (!entry.orNotes.resolved && !entry.orNotes.firstMissingDate) {
          entry.orNotes.firstMissingDate = snap.date;
        }
      }
    }
  }

  return { byEpisodeKey, upgrades };
}

function normalizeRefYmd(dateStr?: string): string {
  const raw = (dateStr || '').trim();
  const parsed = extractAllNormalizedDates(raw);
  return parsed[0] || raw.slice(0, 10);
}

/**
 * Returns the previous calendar day (YYYY-MM-DD) in UTC without local timezone drift.
 */
export function getPreviousIsoDate(ymd?: string | null): string | null {
  const clean = (ymd || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns true if the patient was admitted on the exact same calendar day as the uploaded sheet
 * (recent admission). Prioritizes comparing normalized Admission Date against Report Date,
 * falling back to LOS <= 0 only when Admission Date is missing.
 */
export function isSameDayAdmission(
  record: BedOccupancyRecord,
  reportDate?: string
): boolean {
  const admDay = (record.admissionDateNormalized || '').trim().slice(0, 10);
  const refDay = normalizeRefYmd(reportDate || record.censusDate);
  if (admDay.length === 10 && refDay.length === 10) {
    return admDay === refDay;
  }
  return record.sourceLos !== null && Number.isFinite(record.sourceLos) && record.sourceLos <= 0;
}

/**
 * Classifies an admitted inpatient as:
 * - 'new_patient': New Patient (<24h — admitted on the sheet Report Date or LOS < 1 day)
 * - 'old_patient': Old Patient (>24h — admitted before the sheet Report Date with LOS >= 1 day)
 */
export function classifyPatientStayAge(
  record: BedOccupancyRecord,
  reportDate?: string
): PatientStayCohort {
  const admDay = (record.admissionDateNormalized || '').trim().slice(0, 10);
  const refDay = normalizeRefYmd(reportDate || record.censusDate);
  if (admDay.length === 10 && refDay.length === 10) {
    if (admDay === refDay) return 'new_patient';
    if (record.sourceLos !== null && Number.isFinite(record.sourceLos)) {
      return record.sourceLos < 1 ? 'new_patient' : 'old_patient';
    }
    return 'old_patient';
  }
  if (record.sourceLos !== null && Number.isFinite(record.sourceLos)) {
    return record.sourceLos < 1 ? 'new_patient' : 'old_patient';
  }
  return 'old_patient';
}

export function evaluateSingleBedField(
  record: BedOccupancyRecord,
  fieldId: BedFieldTabId,
  reportDate?: string,
  vteStartRule: VteStartRule = 'next_day'
): SingleFieldEvaluation {
  const df = record.documentationFields;
  const refDate = normalizeRefYmd(reportDate || record.censusDate);
  const yesterdayDate = getPreviousIsoDate(refDate);

  switch (fieldId) {
    case 'initial_assessment': {
      const val = (df.initialAssessment || '').trim();
      const authorTimestamp = extractAuthorAndTimestamp(val, 'initial_assessment');
      const dates = extractAllNormalizedDates(val);
      return {
        status: val ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: val ? 'episode_complete' : 'episode_missing',
        lastUpdatedDate: dates[0] || null,
        displayValue: val,
        secondaryMeta: authorTimestamp.summaryTag,
        parsedBadge: authorTimestamp.summaryTag,
        extractedSpecialist: authorTimestamp.author,
        extractedTimestamp: authorTimestamp.timestamp,
        authorTimestamp,
      };
    }
    case 'vte_data': {
      const val = (df.vteData || '').trim();
      const vteSummaryInsight = parseVteSummary(val);
      const authorTs = extractAuthorAndTimestamp(val, 'vte_summary');
      const recentAdm = isSameDayAdmission(record, refDate);

      if (!val) {
        const neverLabel = formatNeverWrittenDateContext(
          refDate,
          record.admissionDateNormalized || record.admissionDateRaw,
          'en'
        );
        return {
          status: 'blank',
          notApplicableReason: null,
          dailyFreshness: 'never_written',
          lastUpdatedDate: null,
          displayValue: '',
          secondaryMeta: neverLabel,
          parsedBadge: neverLabel,
          extractedSpecialist: null,
          extractedTimestamp: null,
          vteSummaryInsight,
        };
      }
      const dates = extractVteDataDates(val, df.vteSummary || '');
      const latestDate = dates[0] || null;
      const hasToday = Boolean(refDate && dates.includes(refDate));
      const hasYesterday = Boolean(yesterdayDate && dates.includes(yesterdayDate));
      // Default rule ('next_day'):
      // - Recent admission (admitted same day as sheet upload): requires VTE dated Today (refDate)
      // - Prior admission (NOT admitted same day as sheet upload): counts Yesterday (yesterdayDate) or Today (refDate)
      // Strict rule ('admission_day'): requires Today (refDate) for all inpatients
      const countedYesterday = vteStartRule === 'next_day' && !recentAdm && !hasToday && hasYesterday;
      const isFresh = hasToday || countedYesterday;
      const validDateUsed = hasToday ? refDate : countedYesterday ? yesterdayDate : null;
      const expectedHint =
        vteStartRule === 'next_day' && !recentAdm && yesterdayDate
          ? `Expected: ${yesterdayDate} or ${refDate}`
          : `Report: ${refDate}`;
      return {
        status: isFresh ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: isFresh ? 'fresh_today' : 'outdated',
        lastUpdatedDate: latestDate,
        displayValue: val,
        secondaryMeta: isFresh
          ? [
              vteSummaryInsight.summaryTag || authorTs.summaryTag,
              countedYesterday
                ? `Counted Yesterday (${validDateUsed})`
                : recentAdm
                ? `Updated Today (${refDate} · Recent Adm)`
                : `Updated ${refDate}`,
            ]
              .filter(Boolean)
              .join(' · ')
          : latestDate
          ? `Outdated — Last updated ${latestDate} (${expectedHint})`
          : `Outdated — Missing VTE Date (${expectedHint})`,
        parsedBadge: isFresh
          ? vteSummaryInsight.summaryTag ||
            (countedYesterday ? `Valid · Yesterday (${validDateUsed})` : `Updated ${refDate}`)
          : latestDate
          ? `Outdated (Last: ${latestDate})`
          : 'Outdated (No Date)',
        extractedSpecialist: authorTs.author,
        extractedTimestamp: authorTs.timestamp || latestDate,
        vteSummaryInsight,
      };
    }
    case 'vte_summary': {
      const val = (df.vteSummary || '').trim();
      const vteSummaryInsight = parseVteSummary(val);
      const authorTs = extractAuthorAndTimestamp(val, 'vte_summary');
      const recentAdm = isSameDayAdmission(record, refDate);

      if (!val) {
        const neverLabel = formatNeverWrittenDateContext(
          refDate,
          record.admissionDateNormalized || record.admissionDateRaw,
          'en'
        );
        return {
          status: 'blank',
          notApplicableReason: null,
          dailyFreshness: 'never_written',
          lastUpdatedDate: null,
          displayValue: '',
          secondaryMeta: neverLabel,
          parsedBadge: neverLabel,
          extractedSpecialist: null,
          extractedTimestamp: null,
          vteSummaryInsight,
          authorTimestamp: authorTs,
        };
      }
      const createdAtDates = extractVteCreatedAtDates(val);
      const latestDate = createdAtDates[0] || null;
      const hasToday = Boolean(refDate && createdAtDates.includes(refDate));
      const hasYesterday = Boolean(yesterdayDate && createdAtDates.includes(yesterdayDate));
      // Default rule ('next_day'):
      // - Recent admission (admitted same day as sheet upload): requires VTE Summary dated Today (refDate)
      // - Prior admission (NOT admitted same day as sheet upload): counts Yesterday (yesterdayDate) or Today (refDate)
      // Strict rule ('admission_day'): requires Today (refDate) for all inpatients
      const countedYesterday = vteStartRule === 'next_day' && !recentAdm && !hasToday && hasYesterday;
      const isFresh = hasToday || countedYesterday;
      const validDateUsed = hasToday ? refDate : countedYesterday ? yesterdayDate : null;
      const expectedHint =
        vteStartRule === 'next_day' && !recentAdm && yesterdayDate
          ? `Expected: ${yesterdayDate} or ${refDate}`
          : `Report: ${refDate}`;
      return {
        status: isFresh ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: isFresh ? 'fresh_today' : 'outdated',
        lastUpdatedDate: latestDate,
        displayValue: val,
        secondaryMeta: isFresh
          ? [
              vteSummaryInsight.summaryTag,
              countedYesterday
                ? `Counted Yesterday (${validDateUsed})`
                : recentAdm
                ? `${authorTs.timestamp || refDate} · Recent Adm`
                : authorTs.timestamp || refDate,
            ]
              .filter(Boolean)
              .join(' · ')
          : latestDate
          ? `Outdated — Created At ${latestDate} (${expectedHint})`
          : `Outdated — Missing Created At date (${expectedHint})`,
        parsedBadge: isFresh
          ? vteSummaryInsight.summaryTag ||
            (countedYesterday ? `Valid · Yesterday (${validDateUsed})` : `Updated ${refDate}`)
          : latestDate
          ? `Outdated (Last: ${latestDate})`
          : 'Outdated (No Created At)',
        extractedSpecialist: authorTs.author,
        extractedTimestamp: authorTs.timestamp || latestDate,
        vteSummaryInsight,
        authorTimestamp: authorTs,
      };
    }
    case 'handover': {
      const val = (df.handOver || '').trim();
      const dt = (df.handOverCreationDate || '').trim();
      const sbarInsight = parseHandOverSbar(val);
      const authorTs = extractAuthorAndTimestamp(val, 'generic');

      if (isAdmissionDayRecord(record, refDate)) {
        return {
          status: 'not_applicable',
          notApplicableReason: 'admission_day',
          dailyFreshness: 'not_applicable',
          lastUpdatedDate: null,
          displayValue: val,
          secondaryMeta: 'Admission Day (LOS = 0) — Required starting Day 1',
          parsedBadge: 'Not Applicable (Admission Day)',
          extractedSpecialist: authorTs.author,
          extractedTimestamp: dt || authorTs.timestamp,
          sbarInsight,
        };
      }

      if (!val) {
        const neverLabel = formatNeverWrittenDateContext(
          refDate,
          record.admissionDateNormalized || record.admissionDateRaw,
          'en'
        );
        return {
          status: 'blank',
          notApplicableReason: null,
          dailyFreshness: 'never_written',
          lastUpdatedDate: null,
          displayValue: '',
          secondaryMeta: neverLabel,
          parsedBadge: neverLabel,
          extractedSpecialist: null,
          extractedTimestamp: dt || null,
          sbarInsight,
        };
      }

      const hoDates = extractHandOverDates(dt, val);
      const latestDate = hoDates[0] || null;
      const isFreshToday = Boolean(refDate && hoDates.includes(refDate));

      const sbarTag =
        sbarInsight.status === 'complete_sbar'
          ? 'SBAR Complete (4/4)'
          : sbarInsight.status === 'partial_sbar'
          ? `Partial SBAR (${sbarInsight.count}/4)`
          : 'Unstructured Handover';

      return {
        status: isFreshToday ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: isFreshToday ? 'fresh_today' : 'outdated',
        lastUpdatedDate: latestDate,
        displayValue: val,
        secondaryMeta: isFreshToday
          ? dt || refDate
          : latestDate
          ? `Outdated — Last updated ${latestDate} (Report: ${refDate})`
          : `Outdated — Missing Creation Date (${refDate})`,
        parsedBadge: isFreshToday
          ? sbarTag
          : latestDate
          ? `Outdated (Last: ${latestDate})`
          : 'Outdated (No Date)',
        extractedSpecialist: authorTs.author,
        extractedTimestamp: dt || authorTs.timestamp || latestDate,
        sbarInsight,
      };
    }
    case 'progress_notes': {
      const val = (df.progressNotes || '').trim();
      const authorTimestamp = extractAuthorAndTimestamp(val, 'progress_notes');

      if (isAdmissionDayRecord(record, refDate)) {
        return {
          status: 'not_applicable',
          notApplicableReason: 'admission_day',
          dailyFreshness: 'not_applicable',
          lastUpdatedDate: null,
          displayValue: val,
          secondaryMeta: 'Admission Day (LOS = 0) — Required starting Day 1',
          parsedBadge: 'Not Applicable (Admission Day)',
          extractedSpecialist: authorTimestamp.author,
          extractedTimestamp: authorTimestamp.timestamp,
          authorTimestamp,
        };
      }

      if (!val) {
        const neverLabel = formatNeverWrittenDateContext(
          refDate,
          record.admissionDateNormalized || record.admissionDateRaw,
          'en'
        );
        return {
          status: 'blank',
          notApplicableReason: null,
          dailyFreshness: 'never_written',
          lastUpdatedDate: null,
          displayValue: '',
          secondaryMeta: neverLabel,
          parsedBadge: neverLabel,
          extractedSpecialist: null,
          extractedTimestamp: null,
          authorTimestamp,
        };
      }

      const pnDates = extractAllNormalizedDates(val);
      const latestDate = pnDates[0] || null;
      const isFreshToday = Boolean(refDate && pnDates.includes(refDate));

      return {
        status: isFreshToday ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: isFreshToday ? 'fresh_today' : 'outdated',
        lastUpdatedDate: latestDate,
        displayValue: val,
        secondaryMeta: isFreshToday
          ? authorTimestamp.summaryTag || `Updated ${refDate}`
          : latestDate
          ? `Outdated — Last entry ${latestDate} (Report: ${refDate})`
          : `Outdated — Missing YYYY-MM-DD date (${refDate})`,
        parsedBadge: isFreshToday
          ? authorTimestamp.summaryTag || `Updated ${refDate}`
          : latestDate
          ? `Outdated (Last: ${latestDate})`
          : 'Outdated (No Date)',
        extractedSpecialist: authorTimestamp.author,
        extractedTimestamp: authorTimestamp.timestamp || latestDate,
        authorTimestamp,
      };
    }
    case 'operations': {
      const val = (df.operations || '').trim();
      const hasOrNote = Boolean((df.orNotes || '').trim());
      return {
        status: val ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: val ? 'episode_complete' : 'episode_missing',
        lastUpdatedDate: null,
        displayValue: val,
        secondaryMeta: val ? (hasOrNote ? 'OR Notes Present' : 'OR Notes Missing') : '',
        parsedBadge: val ? (hasOrNote ? 'OR Note Complete' : 'OR Note Missing') : '',
        extractedSpecialist: null,
        extractedTimestamp: null,
      };
    }
    case 'or_notes': {
      const ops = (df.operations || '').trim();
      if (!ops) {
        return {
          status: 'not_applicable',
          notApplicableReason: 'no_operation',
          dailyFreshness: 'not_applicable',
          lastUpdatedDate: null,
          displayValue: '',
          secondaryMeta: 'Operations blank — Not Applicable (No Operation)',
          parsedBadge: 'Not Applicable (No Operation)',
          extractedSpecialist: null,
          extractedTimestamp: null,
        };
      }
      const notes = (df.orNotes || '').trim();
      const orQuality = analyzeOrNoteQuality(notes, ops);
      const authorTs = extractAuthorAndTimestamp(notes, 'generic');
      const dates = extractAllNormalizedDates(notes);
      return {
        status: notes ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: notes ? 'episode_complete' : 'episode_missing',
        lastUpdatedDate: dates[0] || null,
        displayValue: notes,
        secondaryMeta: ops,
        parsedBadge: notes
          ? `${orQuality.presentCount}/${orQuality.applicableCount} elements`
          : 'Required — Missing OR Note',
        extractedSpecialist: authorTs.author,
        extractedTimestamp: authorTs.timestamp,
        orQuality,
        authorTimestamp: authorTs,
      };
    }
    case 'medication_names': {
      const val = (df.medicationNames || '').trim();
      const medInsight = parseMedicationsInsight(val);
      return {
        status: val ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: val ? 'fresh_today' : 'never_written',
        lastUpdatedDate: null,
        displayValue: val,
        secondaryMeta: medInsight.summaryTag,
        parsedBadge: medInsight.summaryTag,
        extractedSpecialist: null,
        extractedTimestamp: null,
        medInsight,
      };
    }
    case 'nutrition': {
      const val = (df.nutrition || '').trim();
      const nutritionInsight = parseNutritionInsight(val);
      return {
        status: val ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: val ? 'fresh_today' : 'never_written',
        lastUpdatedDate: null,
        displayValue: val,
        secondaryMeta: nutritionInsight.summaryTag,
        parsedBadge: nutritionInsight.summaryTag,
        extractedSpecialist: null,
        extractedTimestamp: null,
        nutritionInsight,
      };
    }
    case 'diagnosis': {
      const code = (record.icd10 || '').trim();
      const diag = (record.drgDiagnosis || '').trim();
      const drg = (record.drg || '').trim();
      const history = (df.diagnosisHistory || '').trim();
      const icdInsight = parseIcd10Insight(code, diag);
      const hasLosPair = record.sourceLos !== null && record.eliteAlos !== null;
      const losVarianceDays = hasLosPair
        ? Number(((record.sourceLos as number) - (record.eliteAlos as number)).toFixed(1))
        : null;
      const losOverAlos = losVarianceDays !== null && losVarianceDays > 0;
      const hasAnyDiag = Boolean(code || diag || drg || history);
      const metaParts = [
        drg ? `DRG: ${drg}` : '',
        hasLosPair
          ? `LOS ${record.sourceLos!.toFixed(1)}d vs Elite ALOS ${record.eliteAlos!.toFixed(1)}d`
          : record.sourceLos !== null
          ? `LOS ${record.sourceLos.toFixed(1)}d`
          : '',
      ].filter(Boolean);

      return {
        status: code || diag ? 'complete' : 'blank',
        notApplicableReason: null,
        dailyFreshness: code || diag ? 'episode_complete' : 'episode_missing',
        lastUpdatedDate: null,
        displayValue:
          [code, diag].filter(Boolean).join(' — ') || (hasAnyDiag ? history || drg : ''),
        secondaryMeta: metaParts.join(' · '),
        parsedBadge:
          [
            icdInsight.summaryTag,
            losOverAlos && losVarianceDays !== null
              ? `LOS +${losVarianceDays.toFixed(1)}d > ALOS`
              : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'No ICD-10 / DRG',
        extractedSpecialist: null,
        extractedTimestamp: null,
        icdInsight,
        losOverAlos,
        losVarianceDays,
      };
    }
    case 'los_billing': {
      const hasLosPair = record.sourceLos !== null && record.eliteAlos !== null;
      const losVarianceDays = hasLosPair
        ? Number(((record.sourceLos as number) - (record.eliteAlos as number)).toFixed(1))
        : null;
      const losOverAlos = losVarianceDays !== null && losVarianceDays > 0;
      const hasRemainingAlert =
        record.invoiceTotal !== null &&
        record.invoiceTotal > 0 &&
        record.remaining !== null &&
        record.remaining > 0;

      const hasAnyMetric = record.sourceLos !== null || record.invoiceTotal !== null;
      if (!hasAnyMetric) {
        return {
          status: 'not_applicable',
          notApplicableReason: 'no_metrics',
          dailyFreshness: 'not_applicable',
          lastUpdatedDate: null,
          displayValue: '',
          secondaryMeta: 'No LOS or Invoice values in source row',
          parsedBadge: '',
          extractedSpecialist: null,
          extractedTimestamp: null,
          losOverAlos: false,
          losVarianceDays: null,
          hasRemainingAlert: false,
        };
      }
      const isFlagged = losOverAlos || hasRemainingAlert;
      const badges: string[] = [];
      if (losOverAlos && losVarianceDays !== null)
        badges.push(`LOS +${losVarianceDays.toFixed(1)}d over ALOS`);
      if (hasRemainingAlert && record.remaining !== null) {
        badges.push(
          `Remaining: ${record.remaining.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
        );
      }
      const summaryParts: string[] = [];
      if (record.sourceLos !== null) {
        summaryParts.push(
          `LOS ${record.sourceLos.toFixed(1)}d vs ALOS ${
            record.eliteAlos !== null ? record.eliteAlos.toFixed(1) + 'd' : 'N/A'
          }`
        );
      }
      if (record.invoiceTotal !== null) {
        summaryParts.push(
          `Invoice ${record.invoiceTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })} · Rem ${
            record.remaining !== null
              ? record.remaining.toLocaleString(undefined, { maximumFractionDigits: 0 })
              : 'N/A'
          }`
        );
      }
      return {
        status: isFlagged ? 'blank' : 'complete',
        notApplicableReason: null,
        dailyFreshness: isFlagged ? 'episode_missing' : 'episode_complete',
        lastUpdatedDate: null,
        displayValue: summaryParts.join(' | '),
        secondaryMeta: record.paymentBy || record.contractorName || '',
        parsedBadge: badges.join(' · ') || 'Within Benchmark & Settled',
        extractedSpecialist: null,
        extractedTimestamp: null,
        losOverAlos,
        losVarianceDays,
        hasRemainingAlert,
      };
    }
  }
}

export interface SingleFieldBreakdownRow {
  name: string;
  secondaryLabel?: string;
  eligibleCount: number;
  completeCount: number;
  blankCount: number;
  notApplicableCount: number;
  compliancePct: number | null;
  avgOrQualityPct?: number | null;
  daysAppeared?: number;
}

export interface SingleFieldPatientRow {
  record: BedOccupancyRecord;
  snapshotDate: string;
  status: SingleFieldStatus;
  notApplicableReason: NotApplicableReason;
  /** Consultant (Attending Physician) — Reference ONLY, never scored/ranked */
  consultantName: string;
  /** Responsible Documenting Specialist — Scored & Ranked */
  documentingSpecialist: string;
  isUnassignedSpecialist: boolean;
  specialistAttribution: PatientSpecialistAttribution;
  isAdmissionDay: boolean;
  patientStayCohort: PatientStayCohort;
  displayValue: string;
  secondaryMeta: string;
  parsedBadge: string;
  evaluation: SingleFieldEvaluation;
  isCarriedOverBlank: boolean;
  wasNewlyCompletedToday: boolean;
  /** Day-over-day text comparison (New / Updated Info vs Copied from Yesterday >85%) */
  dailyComparison: FieldComparisonResult;
  /** Cross-field clinical condition compatibility audit */
  compatibility: ConditionCompatibilityResult;
}

export interface SingleFieldDayOverDay {
  hasPreviousSnapshot: boolean;
  todayDate: string;
  yesterdayDate: string | null;
  todayPct: number | null;
  yesterdayPct: number | null;
  deltaPct: number | null;
  yesterdayCompleteCount: number;
  yesterdayEligibleCount: number;
  newlyCompletedToday: SingleFieldPatientRow[];
  stillBlankTwoPlusDays: SingleFieldPatientRow[];
}

export interface OrNotesDeepSummary {
  totalSurgicalCases: number;
  completeNotesCount: number;
  missingNotesCount: number;
  notApplicableCount: number;
  completionPct: number | null;
  avgQualityPct: number | null;
  elementRates: Array<{
    key: 'anesthesia' | 'procedureSteps' | 'hemostasis' | 'closureDressing' | 'specimenImplants';
    labelEn: string;
    labelAr: string;
    presentCount: number;
    applicableCount: number;
    pct: number | null;
  }>;
  missingNotePatients: SingleFieldPatientRow[];
  /** Responsible Documenting Specialist surgical breakdown */
  specialistSurgicalBreakdown: Array<{
    specialistName: string;
    specialty: string;
    surgicalCases: number;
    completeNotes: number;
    missingNotes: number;
    completionPct: number | null;
    avgQualityPct: number | null;
  }>;
}

export interface DischargeOrTimingRow {
  id: string;
  patientName: string;
  patientAdmissionGuid: string;
  physicianName: string;
  specialtyName: string;
  operations: string;
  orCreationDate: string;
  operationEndTime: string;
  orNotesCreationDate: string;
  hasOrNoteTimestamp: boolean;
  turnaroundHours: number | null;
  isDelayedOver24h: boolean;
}

export interface FieldStructuredInsightsSummary {
  vteVeryHigh: number;
  vteHigh: number;
  vteModerate: number;
  vteLow: number;
  vteUnspecified: number;
  vteWithScoreCount: number;
  vteAvgScore: number | null;
  sbarComplete: number;
  sbarPartial: number;
  sbarUnstructured: number;
  sbarHasS: number;
  sbarHasB: number;
  sbarHasA: number;
  sbarHasR: number;
  withAuthorCount: number;
  withTimestampCount: number;
  withBothAuthorAndTs: number;
  avgMedCount: number | null;
  highAlertMedCases: number;
  anticoagulantCases: number;
  antibioticCases: number;
  validIcd10Count: number;
  unspecifiedIcd10Count: number;
  nutritionSpecialOrRiskCount: number;
  losEvaluatedCount: number;
  losOutlierCount: number;
  avgLosVariance: number | null;
  invoicePositiveCount: number;
  remainingBalanceAlertCount: number;
  totalRemainingAmount: number;
  orNotesDeep?: OrNotesDeepSummary;
}

export interface PerformerHighlight {
  name: string;
  compliancePct: number;
  completeCount: number;
  eligibleCount: number;
}

export interface SingleFieldAuditReport {
  field: BedFieldTabMeta;
  scope: TrackingScope;
  vteStartRule: VteStartRule;
  datesCovered: string[];
  totalCoreInpatients: number;
  eligibleCount: number;
  completeCount: number;
  completePct: number | null;
  /** Completion metrics excluding New Patients (<24h), i.e. Established/Old Patients (>24h) only */
  eligibleExclNewCount: number;
  completeExclNewCount: number;
  completePctExclNew: number | null;
  blankCount: number;
  blankPct: number | null;
  /** Subset of blankCount: cell was completely empty ("Never Written") */
  neverWrittenCount: number;
  /** Subset of blankCount: cell had older text whose date does not match Report Date ("Outdated / Not Updated Today") */
  outdatedCount: number;
  /** Subset of blankCount (all missing/never/outdated) belonging to New Patients (<24h) */
  missingNewPatientCount: number;
  /** Subset of blankCount (all missing/never/outdated) belonging to Old Patients (>24h) */
  missingOldPatientCount: number;
  /** Subset of neverWrittenCount belonging to New Patients (<24h) */
  neverWrittenNewPatientCount: number;
  /** Subset of neverWrittenCount belonging to Old Patients (>24h) */
  neverWrittenOldPatientCount: number;
  /** Number of episode-level items upgraded to Complete from a subsequent daily upload */
  upgradedCount: number;
  /** True for daily-freshness papers (HO, PN, VTE DATA, VTE Summary) */
  isDailyFreshnessTracked: boolean;
  /** True when Cumulative scope deduplicates this paper to unique episodes (Intial Assessment, OR Notes) */
  isEpisodeDeduplicated: boolean;
  notApplicableCount: number;
  admissionDayNaCount: number;
  vteNextDayNaCount: number;
  noOperationNaCount: number;
  /** Count of rows flagged as >85% Copied from Yesterday */
  copiedFromYesterdayCount: number;
  /** Count of populated rows tagged as New / Updated Info */
  newUpdatedCount: number;
  /** Count of rows with at least one clinical condition compatibility warning/mismatch */
  compatibilityFlaggedCount: number;
  dayOverDay: SingleFieldDayOverDay;
  bySpecialty: SingleFieldBreakdownRow[];
  /** Responsible Documenting Specialist breakdown (ONLY scored clinician dimension) */
  bySpecialist: SingleFieldBreakdownRow[];
  topSpecialty: PerformerHighlight | null;
  lowestSpecialty: PerformerHighlight | null;
  topSpecialist: PerformerHighlight | null;
  lowestSpecialist: PerformerHighlight | null;
  patientRows: SingleFieldPatientRow[];
  insights: FieldStructuredInsightsSummary;
}

function buildEpisodeMatchKeys(r: BedOccupancyRecord): string[] {
  const keys: string[] = [];
  const normName = normalizePatientName(r.patientName);
  const adm = (r.admissionDateNormalized || r.admissionDateRaw || '').trim();
  const bed = (r.bedNumber || '').trim().toLowerCase();
  if (normName && adm) keys.push(`na:${normName}|${adm}`);
  if (normName && bed) keys.push(`nb:${normName}|${bed}`);
  if (normName) keys.push(`n:${normName}`);
  return keys;
}

/**
 * Normalizes a clinician name for policy matching (strips Dr./Prof. titles,
 * collapses punctuation & whitespace, lowercases).
 */
function normalizeSpecialistPolicyName(name: string | null | undefined): string {
  return (name || '')
    .toLowerCase()
    .replace(/^(?:(?:dr|prof|mr|mrs|ms)\.?\s+|د\.\s*)+/i, '')
    .replace(/['"`.,\-–—_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Policy rule: Specialists matched here are NEVER mentioned or attributed on
 * missed / blank / outdated / never-written documentation — they are ONLY
 * mentioned and credited on completed ("Done") documentation.
 */
export function isDoneOnlySpecialist(name: string | null | undefined): boolean {
  const norm = normalizeSpecialistPolicyName(name);
  if (!norm) return false;
  if (norm === 'bassam essam abdelmaeboud abdellatief') return true;
  const compact = norm.replace(/\s+/g, '');
  if (
    compact.includes('bassamessam') &&
    (compact.includes('abdelmaeboud') ||
      compact.includes('abdelmaboud') ||
      compact.includes('abdelmabood')) &&
    (compact.includes('abdellatief') ||
      compact.includes('abdellatif') ||
      compact.includes('abdelatief') ||
      compact.includes('abdelatif'))
  ) {
    return true;
  }
  return false;
}

function pickTopAndLowest(
  rows: SingleFieldBreakdownRow[],
  excludeUnassigned = false
): { top: PerformerHighlight | null; lowest: PerformerHighlight | null } {
  const valid = rows.filter(
    (r) =>
      r.eligibleCount > 0 &&
      r.compliancePct !== null &&
      (!excludeUnassigned || r.name !== UNASSIGNED_SPECIALIST_LABEL)
  );
  if (valid.length === 0) return { top: null, lowest: null };

  const sortedBest = [...valid].sort(
    (a, b) =>
      (b.compliancePct ?? 0) - (a.compliancePct ?? 0) || b.eligibleCount - a.eligibleCount
  );
  const worstCandidates = excludeUnassigned
    ? valid.filter((r) => !isDoneOnlySpecialist(r.name))
    : valid;
  const sortedWorst = [...worstCandidates].sort(
    (a, b) =>
      (a.compliancePct ?? 100) - (b.compliancePct ?? 100) || b.blankCount - a.blankCount
  );

  const topRow = sortedBest[0];
  const lowRow = sortedWorst[0] || null;

  return {
    top: {
      name: topRow.name,
      compliancePct: topRow.compliancePct as number,
      completeCount: topRow.completeCount,
      eligibleCount: topRow.eligibleCount,
    },
    lowest: lowRow
      ? {
          name: lowRow.name,
          compliancePct: lowRow.compliancePct as number,
          completeCount: lowRow.completeCount,
          eligibleCount: lowRow.eligibleCount,
        }
      : null,
  };
}

export interface ResolveSpecialistOptions {
  /**
   * When true (missed / blank / outdated / N/A documentation contexts),
   * skips any specialist matched by `isDoneOnlySpecialist` so they are never
   * mentioned or attributed on missed documentation.
   */
  excludeDoneOnlySpecialists?: boolean;
}

/**
 * Resolves the Responsible Documenting Specialist for a specific field on a patient record:
 * 1. Specialist directly extracted from this field's note cell
 * 2. Otherwise, patient's Responsible Documenting Specialist extracted from Intial Assessment / PrograssNotes / VTE Summary
 * 3. Otherwise, `Unassigned Specialist (Pending)` (NEVER falls back to Consultant `TreatingPhysicianName`)
 */
export function resolveResponsibleSpecialist(
  record: BedOccupancyRecord,
  extractedForField: string | null,
  patientSpecs?: PatientSpecialistAttribution,
  options?: ResolveSpecialistOptions
): { name: string; isUnassigned: boolean } {
  const specs = patientSpecs || extractPatientSpecialists(record.documentationFields);
  const patientNorm = normalizePatientName(record.patientName);
  const excludeDoneOnly = Boolean(options?.excludeDoneOnlySpecialists);

  const candidates = [extractedForField, specs.primarySpecialist, ...specs.allSpecialists];
  for (const rawCandidate of candidates) {
    if (!rawCandidate) continue;
    const valid = sanitizeExtractedPersonName(rawCandidate);
    if (!valid) continue;
    const cleaned = cleanEntityLabel(valid);
    if (!cleaned) continue;
    // Never attribute the patient's own name as the Responsible Specialist
    if (patientNorm && normalizePatientName(cleaned) === patientNorm) continue;
    // Never attribute missed documentation to done-only specialists
    if (excludeDoneOnly && isDoneOnlySpecialist(cleaned)) continue;
    return { name: cleaned, isUnassigned: false };
  }
  return { name: UNASSIGNED_SPECIALIST_LABEL, isUnassigned: true };
}

const DAILY_ALERT_META: Record<
  DailyAlertFieldId,
  { shortCode: 'HO' | 'PN' | 'VTE DATA' | 'VTE Summary'; labelEn: string; labelAr: string }
> = {
  handover: { shortCode: 'HO', labelEn: 'HandOver (HO)', labelAr: 'التسليم السريري (HO)' },
  progress_notes: { shortCode: 'PN', labelEn: 'PrograssNotes (PN)', labelAr: 'ملاحظات التقدم (PN)' },
  vte_data: { shortCode: 'VTE DATA', labelEn: 'VTE DATA', labelAr: 'بيانات الجلطات (VTE DATA)' },
  vte_summary: { shortCode: 'VTE Summary', labelEn: 'VTE Summary', labelAr: 'ملخص الجلطات (VTE Summary)' },
};

/**
 * Evaluates all Daily-Required documents (`HandOver`, `PrograssNotes`, `VTE DATA`, `VTE Summary`)
 * on a daily Bed Occupancy snapshot and builds the actionable Daily Missing Documentation Alerts list,
 * explicitly distinguishing "Never Written" from "Outdated / Not Updated Today".
 */
export function computeDailyMissingAlerts(
  todaySnapshot: DailyBedSnapshot,
  vteStartRule: VteStartRule = 'next_day'
): DailyMissingAlertsSummary {
  const byPaper: DailyMissingAlertsSummary['byPaper'] = {
    handover: { neverWritten: 0, outdated: 0, total: 0 },
    progress_notes: { neverWritten: 0, outdated: 0, total: 0 },
    vte_data: { neverWritten: 0, outdated: 0, total: 0 },
    vte_summary: { neverWritten: 0, outdated: 0, total: 0 },
  };

  const patientAlerts: DailyPatientMissingAlert[] = [];
  let neverWrittenItemsCount = 0;
  let outdatedItemsCount = 0;

  for (const rec of todaySnapshot.coreInpatients) {
    const missingItems: DailyMissingAlertItem[] = [];
    const patientSpecs = extractPatientSpecialists(rec.documentationFields);
    const resolvedSpec = resolveResponsibleSpecialist(rec, null, patientSpecs, {
      excludeDoneOnlySpecialists: true,
    });

    for (const fId of DAILY_ALERT_FIELD_IDS) {
      const ev = evaluateSingleBedField(rec, fId, todaySnapshot.date, vteStartRule);
      if (ev.status === 'blank') {
        const reason: 'never_written' | 'outdated' =
          ev.dailyFreshness === 'outdated' ? 'outdated' : 'never_written';
        if (reason === 'never_written') {
          neverWrittenItemsCount++;
          byPaper[fId].neverWritten++;
        } else {
          outdatedItemsCount++;
          byPaper[fId].outdated++;
        }
        byPaper[fId].total++;

        const meta = DAILY_ALERT_META[fId];
        missingItems.push({
          fieldId: fId,
          shortCode: meta.shortCode,
          labelEn: meta.labelEn,
          labelAr: meta.labelAr,
          reason,
          lastUpdatedDate: ev.lastUpdatedDate,
        });
      }
    }

    if (missingItems.length > 0) {
      const patientStayCohort = classifyPatientStayAge(rec, todaySnapshot.date);
      patientAlerts.push({
        record: rec,
        snapshotDate: todaySnapshot.date,
        bedNumber: cleanEntityLabel(rec.bedNumber) || '—',
        patientName: cleanEntityLabel(rec.patientName) || '—',
        specialty: cleanEntityLabel(rec.specialty) || 'Unspecified',
        responsibleSpecialist: resolvedSpec.name,
        isUnassignedSpecialist: resolvedSpec.isUnassigned,
        consultantName: cleanEntityLabel(rec.treatingPhysicianName) || '—',
        los: rec.sourceLos,
        patientStayCohort,
        missingItems,
        hasNeverWritten: missingItems.some((m) => m.reason === 'never_written'),
        hasOutdated: missingItems.some((m) => m.reason === 'outdated'),
      });
    }
  }

  patientAlerts.sort((a, b) => {
    if (b.missingItems.length !== a.missingItems.length) {
      return b.missingItems.length - a.missingItems.length;
    }
    if (a.hasNeverWritten !== b.hasNeverWritten) return a.hasNeverWritten ? -1 : 1;
    return a.bedNumber.localeCompare(b.bedNumber);
  });

  const newPatientsWithAlertsCount = patientAlerts.filter(
    (p) => p.patientStayCohort === 'new_patient'
  ).length;
  const oldPatientsWithAlertsCount = patientAlerts.length - newPatientsWithAlertsCount;

  return {
    reportDate: todaySnapshot.date,
    totalCoreInpatients: todaySnapshot.coreInpatients.length,
    patientsWithAlertsCount: patientAlerts.length,
    newPatientsWithAlertsCount,
    oldPatientsWithAlertsCount,
    totalMissingItems: neverWrittenItemsCount + outdatedItemsCount,
    neverWrittenItemsCount,
    outdatedItemsCount,
    byPaper,
    patientAlerts,
  };
}

/**
 * Evaluates a single field with episode-level cross-day resolution applied for
 * `Intial Assessment` (upgraded across both that day and Cumulative) and
 * `OR Notes` (upgraded in Cumulative Analysis, and honored on same/subsequent day).
 */
function evaluateFieldWithEpisodeResolution(
  rec: BedOccupancyRecord,
  fieldId: BedFieldTabId,
  snapDate: string,
  episodeIndex: EpisodeResolutionIndex,
  isCumulative: boolean,
  vteStartRule: VteStartRule = 'next_day'
): SingleFieldEvaluation {
  const baseEv = evaluateSingleBedField(rec, fieldId, snapDate, vteStartRule);
  const epKey = buildCanonicalEpisodeKey(rec);
  const epRes = episodeIndex.byEpisodeKey.get(epKey);
  if (!epRes) return baseEv;

  if (fieldId === 'initial_assessment') {
    const ia = epRes.initialAssessment;
    if (ia.resolved) {
      const upgradedForThisRow =
        baseEv.status === 'blank' || (isCumulative && ia.upgradedInSubsequentUpload);
      const resolvedText = baseEv.displayValue || ia.resolvedText;
      const auth = extractAuthorAndTimestamp(resolvedText, 'initial_assessment');
      return {
        ...baseEv,
        status: 'complete',
        notApplicableReason: null,
        dailyFreshness: 'episode_complete',
        lastUpdatedDate: baseEv.lastUpdatedDate || ia.completedDate,
        isEpisodeUpgraded: upgradedForThisRow,
        resolvedOnDate: ia.completedDate,
        displayValue: resolvedText,
        secondaryMeta: upgradedForThisRow
          ? `${auth.summaryTag || 'Completed'} · Completed on ${ia.completedDate}`
          : baseEv.secondaryMeta || auth.summaryTag,
        parsedBadge: upgradedForThisRow
          ? `Completed (${ia.completedDate})`
          : baseEv.parsedBadge || auth.summaryTag,
        extractedSpecialist: baseEv.extractedSpecialist || ia.resolvedSpecialist || auth.author,
        extractedTimestamp: baseEv.extractedTimestamp || ia.resolvedTimestamp || auth.timestamp,
        authorTimestamp: baseEv.authorTimestamp?.hasData ? baseEv.authorTimestamp : auth,
      };
    }
    return baseEv;
  }

  if (fieldId === 'or_notes') {
    const orInfo = epRes.orNotes;
    if (isCumulative) {
      if (!orInfo.hasOperation) {
        return {
          ...baseEv,
          status: 'not_applicable',
          notApplicableReason: 'no_operation',
          dailyFreshness: 'not_applicable',
          displayValue: '',
          secondaryMeta: 'Operations blank — Not Applicable (No Operation)',
          parsedBadge: 'Not Applicable (No Operation)',
        };
      }
      if (orInfo.resolved) {
        const resolvedText = orInfo.resolvedText;
        const orQuality = analyzeOrNoteQuality(resolvedText, orInfo.operationText);
        const auth = extractAuthorAndTimestamp(resolvedText, 'generic');
        return {
          ...baseEv,
          status: 'complete',
          notApplicableReason: null,
          dailyFreshness: 'episode_complete',
          lastUpdatedDate: orInfo.completedDate,
          isEpisodeUpgraded: orInfo.upgradedInSubsequentUpload,
          resolvedOnDate: orInfo.completedDate,
          displayValue: resolvedText,
          secondaryMeta: orInfo.upgradedInSubsequentUpload
            ? `${orInfo.operationText} · Upgraded (${orInfo.firstMissingDate} → ${orInfo.completedDate})`
            : orInfo.operationText,
          parsedBadge: orInfo.upgradedInSubsequentUpload
            ? `Upgraded Complete (${orInfo.completedDate}) · ${orQuality.presentCount}/${orQuality.applicableCount} elements`
            : `${orQuality.presentCount}/${orQuality.applicableCount} elements`,
          extractedSpecialist: orInfo.resolvedSpecialist || auth.author,
          extractedTimestamp: orInfo.resolvedTimestamp || auth.timestamp,
          orQuality,
          authorTimestamp: auth,
        };
      }
      // Surgical episode never got OR Notes in any uploaded day
      const orQuality = analyzeOrNoteQuality('', orInfo.operationText);
      return {
        ...baseEv,
        status: 'blank',
        notApplicableReason: null,
        dailyFreshness: 'episode_missing',
        displayValue: '',
        secondaryMeta: orInfo.operationText,
        parsedBadge: 'Required — Missing OR Note',
        orQuality,
      };
    } else {
      // Daily View: if already completed on or before this snapshot date, mark Complete.
      // If missing on surgery day and completed on a LATER date, keep Daily View honest
      // while annotating that Cumulative Analysis upgraded it to Completed.
      if (
        baseEv.status === 'blank' &&
        orInfo.resolved &&
        orInfo.completedDate &&
        orInfo.completedDate <= snapDate
      ) {
        const orQuality = analyzeOrNoteQuality(orInfo.resolvedText, orInfo.operationText);
        const auth = extractAuthorAndTimestamp(orInfo.resolvedText, 'generic');
        return {
          ...baseEv,
          status: 'complete',
          dailyFreshness: 'episode_complete',
          resolvedOnDate: orInfo.completedDate,
          displayValue: orInfo.resolvedText,
          parsedBadge: `${orQuality.presentCount}/${orQuality.applicableCount} elements`,
          extractedSpecialist: orInfo.resolvedSpecialist || auth.author,
          extractedTimestamp: orInfo.resolvedTimestamp || auth.timestamp,
          orQuality,
          authorTimestamp: auth,
        };
      }
      if (
        baseEv.status === 'blank' &&
        orInfo.resolved &&
        orInfo.completedDate &&
        orInfo.completedDate > snapDate
      ) {
        return {
          ...baseEv,
          resolvedOnDate: orInfo.completedDate,
          secondaryMeta: `${baseEv.secondaryMeta} · Completed later on ${orInfo.completedDate}`,
        };
      }
      return baseEv;
    }
  }

  return baseEv;
}

/**
 * Computes a single-field audit across either ONE daily snapshot (`scope: 'daily'`)
 * or ALL uploaded daily snapshots collectively (`scope: 'cumulative'`).
 *
 * Governance rules:
 * - Daily-required items (`HO`, `PN`, `VTE DATA`, `VTE Summary`, etc.) sum every eligible
 *   patient-day separately in Cumulative View and check Report Date freshness.
 * - Episode-level items (`Intial Assessment`, `OR Notes`) are deduplicated to unique
 *   patient episodes in Cumulative View (counted once per stay — never multiplied by LOS)
 *   and support subsequent-day completion upgrades.
 */
function mapFieldToComparisonKind(fieldId: BedFieldTabId): ComparisonFieldKind {
  if (fieldId === 'handover') return 'handover';
  if (fieldId === 'progress_notes') return 'progress_notes';
  if (fieldId === 'vte_data') return 'vte_data';
  if (fieldId === 'vte_summary') return 'vte_summary';
  if (fieldId === 'medication_names') return 'medication_names';
  if (fieldId === 'diagnosis') return 'diagnosis';
  return 'other';
}

function getRawFieldTextForComparison(
  rec: BedOccupancyRecord,
  fieldId: BedFieldTabId
): string {
  const df = rec.documentationFields;
  switch (fieldId) {
    case 'diagnosis':
      return [rec.icd10, rec.drgDiagnosis, rec.drg, df.diagnosisHistory].filter(Boolean).join(' ');
    case 'initial_assessment':
      return df.initialAssessment || '';
    case 'vte_data':
      return df.vteData || '';
    case 'vte_summary':
      return df.vteSummary || '';
    case 'handover':
      return df.handOver || '';
    case 'progress_notes':
      return df.progressNotes || '';
    case 'operations':
      return df.operations || '';
    case 'or_notes':
      return df.orNotes || '';
    case 'medication_names':
      return df.medicationNames || '';
    case 'nutrition':
      return df.nutrition || '';
    case 'los_billing':
      return `${rec.sourceLos ?? ''}|${rec.remaining ?? ''}`;
  }
}

export function computeSingleFieldAudit(
  fieldId: BedFieldTabId,
  todaySnapshot: DailyBedSnapshot,
  yesterdaySnapshot: DailyBedSnapshot | null,
  allSnapshotsForCumulative?: DailyBedSnapshot[],
  episodeIndexArg?: EpisodeResolutionIndex,
  vteStartRule: VteStartRule = 'next_day'
): SingleFieldAuditReport {
  const isCumulative = Boolean(allSnapshotsForCumulative && allSnapshotsForCumulative.length > 0);
  const snapshotsToScan = isCumulative ? allSnapshotsForCumulative! : [todaySnapshot];
  const field = BED_FIELD_TABS.find((f) => f.id === fieldId) || BED_FIELD_TABS[0];

  const episodeIndex =
    episodeIndexArg ||
    buildEpisodeResolutionIndex(
      isCumulative
        ? snapshotsToScan
        : [todaySnapshot, ...(yesterdaySnapshot ? [yesterdaySnapshot] : [])]
    );

  const isDailyFreshnessTracked = isDailyFreshnessField(fieldId);
  const isEpisodeDeduplicated = isCumulative && isEpisodeLevelField(fieldId);

  // Build prior-snapshot map per snapshot date so both Daily and Cumulative compare each day to its immediately preceding uploaded day
  const sortedNewestFirstAll = [...(allSnapshotsForCumulative || [todaySnapshot, ...(yesterdaySnapshot ? [yesterdaySnapshot] : [])])]
    .filter((s, idx, arr) => arr.findIndex((x) => x.date === s.date) === idx)
    .sort((a, b) => b.date.localeCompare(a.date));

  const priorIndexByDate = new Map<
    string,
    { prevDate: string; map: Map<string, BedOccupancyRecord> }
  >();
  for (let i = 0; i < sortedNewestFirstAll.length; i++) {
    const cur = sortedNewestFirstAll[i];
    const prev = sortedNewestFirstAll[i + 1];
    if (prev) {
      priorIndexByDate.set(cur.date, {
        prevDate: prev.date,
        map: buildYesterdayRecordIndex(prev),
      });
    }
  }

  // Yesterday map for DoD tracking on active reporting date
  const yesterdayByKey = buildYesterdayRecordIndex(yesterdaySnapshot);
  let yesterdayCompleteCount = 0;
  let yesterdayEligibleCount = 0;

  if (yesterdaySnapshot) {
    for (const yRec of yesterdaySnapshot.coreInpatients) {
      const yEval = evaluateSingleBedField(yRec, fieldId, yesterdaySnapshot.date, vteStartRule);
      if (yEval.status !== 'not_applicable') {
        yesterdayEligibleCount++;
        if (yEval.status === 'complete') yesterdayCompleteCount++;
      }
    }
  }

  let totalCoreInpatients = 0;
  let eligibleCount = 0;
  let completeCount = 0;
  let eligibleExclNewCount = 0;
  let completeExclNewCount = 0;
  let blankCount = 0;
  let neverWrittenCount = 0;
  let outdatedCount = 0;
  let missingNewPatientCount = 0;
  let missingOldPatientCount = 0;
  let neverWrittenNewPatientCount = 0;
  let neverWrittenOldPatientCount = 0;
  let upgradedCount = 0;
  let notApplicableCount = 0;
  let admissionDayNaCount = 0;
  let vteNextDayNaCount = 0;
  let noOperationNaCount = 0;
  let copiedFromYesterdayCount = 0;
  let newUpdatedCount = 0;
  let compatibilityFlaggedCount = 0;

  // Latest-day counts for accurate DoD delta even when viewing cumulative mode
  let latestDayComplete = 0;
  let latestDayEligible = 0;

  const specMap = new Map<string, SingleFieldBreakdownRow & { daySet: Set<string> }>();
  const specialistMap = new Map<
    string,
    SingleFieldBreakdownRow & { sumOrQual: number; cntOrQual: number; daySet: Set<string> }
  >();

  const patientRows: SingleFieldPatientRow[] = [];
  const newlyCompletedToday: SingleFieldPatientRow[] = [];
  const stillBlankTwoPlusDays: SingleFieldPatientRow[] = [];

  let vteVeryHigh = 0;
  let vteHigh = 0;
  let vteModerate = 0;
  let vteLow = 0;
  let vteUnspecified = 0;
  let vteScoreSum = 0;
  let vteWithScoreCount = 0;

  let sbarComplete = 0;
  let sbarPartial = 0;
  let sbarUnstructured = 0;
  let sbarHasS = 0;
  let sbarHasB = 0;
  let sbarHasA = 0;
  let sbarHasR = 0;

  let withAuthorCount = 0;
  let withTimestampCount = 0;
  let withBothAuthorAndTs = 0;

  let medSum = 0;
  let medCnt = 0;
  let highAlertMedCases = 0;
  let anticoagulantCases = 0;
  let antibioticCases = 0;

  let validIcd10Count = 0;
  let unspecifiedIcd10Count = 0;
  let nutritionSpecialOrRiskCount = 0;

  let losEvaluatedCount = 0;
  let losOutlierCount = 0;
  let losVarSum = 0;
  let invoicePositiveCount = 0;
  let remainingBalanceAlertCount = 0;
  let totalRemainingAmount = 0;

  const orElTotals: Record<
    'anesthesia' | 'procedureSteps' | 'hemostasis' | 'closureDressing' | 'specimenImplants',
    { labelEn: string; labelAr: string; present: number; applicable: number }
  > = {
    anesthesia: { labelEn: 'Anesthesia Type', labelAr: 'نوع التخدير', present: 0, applicable: 0 },
    procedureSteps: {
      labelEn: 'Procedure Steps / Approach',
      labelAr: 'خطوات ومنهج العملية',
      present: 0,
      applicable: 0,
    },
    hemostasis: { labelEn: 'Hemostasis', labelAr: 'الإرقاء والتحكم بالنزيف', present: 0, applicable: 0 },
    closureDressing: { labelEn: 'Closure / Dressing', labelAr: 'الإغلاق والضماد', present: 0, applicable: 0 },
    specimenImplants: {
      labelEn: 'Specimen / Implants',
      labelAr: 'العينات / الغرسات',
      present: 0,
      applicable: 0,
    },
  };
  let orQualitySum = 0;
  let orQualityCnt = 0;
  const missingNotePatients: SingleFieldPatientRow[] = [];

  const ensureSpec = (rawName: string) => {
    const key = cleanEntityLabel(rawName) || 'Unspecified';
    if (!specMap.has(key)) {
      specMap.set(key, {
        name: key,
        eligibleCount: 0,
        completeCount: 0,
        blankCount: 0,
        notApplicableCount: 0,
        compliancePct: null,
        daySet: new Set<string>(),
      });
    }
    return specMap.get(key)!;
  };

  const ensureSpecialist = (name: string, specLabel: string) => {
    if (!specialistMap.has(name)) {
      specialistMap.set(name, {
        name,
        secondaryLabel: cleanEntityLabel(specLabel) || 'Unspecified',
        eligibleCount: 0,
        completeCount: 0,
        blankCount: 0,
        notApplicableCount: 0,
        compliancePct: null,
        avgOrQualityPct: null,
        sumOrQual: 0,
        cntOrQual: 0,
        daySet: new Set<string>(),
      });
    }
    return specialistMap.get(name)!;
  };

  // Build list of (record, snapDate) pairs to evaluate:
  // - For Cumulative + Episode-Level papers (Intial Assessment, OR Notes): deduplicate to 1 row per unique episode!
  // - For Daily View OR Daily-Required papers: scan every patient-day separately.
  const scanItems: Array<{ rec: BedOccupancyRecord; snapDate: string; isLatestSnap: boolean }> = [];

  if (isEpisodeDeduplicated) {
    // snapshotsToScan is typically newest -> oldest; sort newest -> oldest so first hit is latest record
    const newestFirst = [...snapshotsToScan].sort((a, b) => b.date.localeCompare(a.date));
    const seenEpisodes = new Set<string>();
    for (const snap of newestFirst) {
      for (const rec of snap.coreInpatients) {
        const epKey = buildCanonicalEpisodeKey(rec);
        if (seenEpisodes.has(epKey)) continue;
        seenEpisodes.add(epKey);
        scanItems.push({
          rec,
          snapDate: snap.date,
          isLatestSnap: snap.date === todaySnapshot.date,
        });
      }
    }
  } else {
    for (const snap of snapshotsToScan) {
      const isLatestSnap = snap.date === todaySnapshot.date;
      for (const rec of snap.coreInpatients) {
        scanItems.push({ rec, snapDate: snap.date, isLatestSnap });
      }
    }
  }

  // Always compute latest-day DoD numerator/denominator accurately on todaySnapshot
  for (const rec of todaySnapshot.coreInpatients) {
    const todayEv = evaluateFieldWithEpisodeResolution(
      rec,
      fieldId,
      todaySnapshot.date,
      episodeIndex,
      false,
      vteStartRule
    );
    if (todayEv.status !== 'not_applicable') {
      latestDayEligible++;
      if (todayEv.status === 'complete') latestDayComplete++;
    }
  }

  const comparisonKind = mapFieldToComparisonKind(fieldId);

  for (const { rec, snapDate, isLatestSnap } of scanItems) {
    totalCoreInpatients++;
    const ev = evaluateFieldWithEpisodeResolution(
      rec,
      fieldId,
      snapDate,
      episodeIndex,
      isCumulative,
      vteStartRule
    );
    const isAdmDay = isAdmissionDayRecord(rec, snapDate);
    const patientStayCohort = classifyPatientStayAge(rec, snapDate);
    const specialistAttribution = extractPatientSpecialists(rec.documentationFields);
    const resolvedSpec = resolveResponsibleSpecialist(
      rec,
      ev.extractedSpecialist,
      specialistAttribution,
      { excludeDoneOnlySpecialists: ev.status !== 'complete' }
    );
    const consultantName = cleanEntityLabel(rec.treatingPhysicianName) || '—';

    const sp = ensureSpec(rec.specialty);
    const docSp = ensureSpecialist(resolvedSpec.name, rec.specialty);
    sp.daySet.add(snapDate);
    docSp.daySet.add(snapDate);

    if (ev.status === 'not_applicable') {
      notApplicableCount++;
      if (ev.notApplicableReason === 'admission_day') admissionDayNaCount++;
      if (ev.notApplicableReason === 'vte_next_day') vteNextDayNaCount++;
      if (ev.notApplicableReason === 'no_operation') noOperationNaCount++;
      sp.notApplicableCount++;
      docSp.notApplicableCount++;
    } else {
      eligibleCount++;
      sp.eligibleCount++;
      docSp.eligibleCount++;
      if (patientStayCohort === 'old_patient') {
        eligibleExclNewCount++;
      }
      if (ev.status === 'complete') {
        completeCount++;
        sp.completeCount++;
        docSp.completeCount++;
        if (patientStayCohort === 'old_patient') {
          completeExclNewCount++;
        }
        if (ev.isEpisodeUpgraded) upgradedCount++;
      } else {
        blankCount++;
        sp.blankCount++;
        docSp.blankCount++;
        if (patientStayCohort === 'new_patient') {
          missingNewPatientCount++;
        } else {
          missingOldPatientCount++;
        }
        if (ev.dailyFreshness === 'outdated') {
          outdatedCount++;
        } else {
          neverWrittenCount++;
          if (patientStayCohort === 'new_patient') {
            neverWrittenNewPatientCount++;
          } else {
            neverWrittenOldPatientCount++;
          }
        }
      }
    }

    if (ev.vteSummaryInsight?.hasData) {
      const rl = ev.vteSummaryInsight.riskLevel;
      if (rl === 'Very High') vteVeryHigh++;
      else if (rl === 'High') vteHigh++;
      else if (rl === 'Moderate') vteModerate++;
      else if (rl === 'Low') vteLow++;
      else vteUnspecified++;
      if (ev.vteSummaryInsight.score !== null) {
        vteWithScoreCount++;
        vteScoreSum += ev.vteSummaryInsight.score;
      }
    }
    if (ev.sbarInsight?.hasData && ev.status !== 'not_applicable') {
      if (ev.sbarInsight.status === 'complete_sbar') sbarComplete++;
      else if (ev.sbarInsight.status === 'partial_sbar') sbarPartial++;
      else sbarUnstructured++;
      if (ev.sbarInsight.hasS) sbarHasS++;
      if (ev.sbarInsight.hasB) sbarHasB++;
      if (ev.sbarInsight.hasA) sbarHasA++;
      if (ev.sbarInsight.hasR) sbarHasR++;
    }
    if (ev.authorTimestamp?.hasData && ev.status !== 'not_applicable') {
      if (ev.authorTimestamp.author) withAuthorCount++;
      if (ev.authorTimestamp.timestamp) withTimestampCount++;
      if (ev.authorTimestamp.author && ev.authorTimestamp.timestamp) withBothAuthorAndTs++;
    }
    if (ev.medInsight?.hasData) {
      medSum += ev.medInsight.count;
      medCnt++;
      if (ev.medInsight.hasInsulinOrHighAlert) highAlertMedCases++;
      if (ev.medInsight.hasAnticoagulant) anticoagulantCases++;
      if (ev.medInsight.hasAntibiotic) antibioticCases++;
    }
    if (ev.icdInsight?.hasCode) {
      if (ev.icdInsight.isValidFormat) validIcd10Count++;
      if (ev.icdInsight.isUnspecified) unspecifiedIcd10Count++;
    }
    if (ev.nutritionInsight?.isSpecialOrHighRisk) {
      nutritionSpecialOrRiskCount++;
    }
    if (fieldId === 'los_billing' || fieldId === 'diagnosis') {
      if (ev.losVarianceDays !== null && ev.losVarianceDays !== undefined) {
        losEvaluatedCount++;
        losVarSum += ev.losVarianceDays;
        if (ev.losOverAlos) losOutlierCount++;
      }
      if (fieldId === 'los_billing' && rec.invoiceTotal !== null && rec.invoiceTotal > 0) {
        invoicePositiveCount++;
        if (ev.hasRemainingAlert && rec.remaining !== null) {
          remainingBalanceAlertCount++;
          totalRemainingAmount += rec.remaining;
        }
      }
    }
    if (fieldId === 'or_notes' && ev.orQuality?.hasNote) {
      if (ev.orQuality.scorePct !== null) {
        orQualitySum += ev.orQuality.scorePct;
        orQualityCnt++;
        docSp.sumOrQual += ev.orQuality.scorePct;
        docSp.cntOrQual += 1;
      }
      for (const el of ev.orQuality.elements) {
        if (el.applicable) {
          orElTotals[el.key].applicable += 1;
          if (el.present) orElTotals[el.key].present += 1;
        }
      }
    }

    let isCarriedOverBlank = false;
    let wasNewlyCompletedToday = false;
    if (isLatestSnap && yesterdaySnapshot) {
      const yMatch = findYesterdayRecordMatch(rec, yesterdayByKey);
      if (yMatch) {
        const yEv = evaluateSingleBedField(yMatch, fieldId, yesterdaySnapshot.date, vteStartRule);
        if (yEv.status === 'blank' && ev.status === 'blank') {
          isCarriedOverBlank = true;
        } else if (yEv.status === 'blank' && ev.status === 'complete') {
          wasNewlyCompletedToday = true;
        }
      }
    }

    // Day-over-day Copy-Paste vs New/Updated Info comparison against immediately preceding uploaded snapshot
    const priorEntry = priorIndexByDate.get(snapDate);
    const prevRec = priorEntry ? findYesterdayRecordMatch(rec, priorEntry.map) : null;
    const todayRawText = getRawFieldTextForComparison(rec, fieldId);
    const prevRawText = prevRec ? getRawFieldTextForComparison(prevRec, fieldId) : null;
    const dailyComparison = compareFieldTextToYesterday(
      todayRawText,
      prevRawText,
      comparisonKind,
      priorEntry?.prevDate || null,
      ev.status === 'not_applicable'
    );
    if (dailyComparison.tag === 'copied_from_yesterday') copiedFromYesterdayCount++;
    else if (dailyComparison.tag === 'new_updated') newUpdatedCount++;

    // Clinical Condition Compatibility Check
    const compatibility = evaluateConditionCompatibility(rec);
    if (compatibility.status !== 'compatible') compatibilityFlaggedCount++;

    const row: SingleFieldPatientRow = {
      record: rec,
      snapshotDate: snapDate,
      status: ev.status,
      notApplicableReason: ev.notApplicableReason,
      consultantName,
      documentingSpecialist: resolvedSpec.name,
      isUnassignedSpecialist: resolvedSpec.isUnassigned,
      specialistAttribution,
      isAdmissionDay: isAdmDay,
      patientStayCohort,
      displayValue: ev.displayValue,
      secondaryMeta: ev.secondaryMeta,
      parsedBadge: ev.parsedBadge,
      evaluation: ev,
      isCarriedOverBlank,
      wasNewlyCompletedToday,
      dailyComparison,
      compatibility,
    };

    patientRows.push(row);
    if (wasNewlyCompletedToday) newlyCompletedToday.push(row);
    if (isCarriedOverBlank) stillBlankTwoPlusDays.push(row);
    if (fieldId === 'or_notes' && ev.status === 'blank') {
      missingNotePatients.push(row);
    }
  }

  const sortBreakdown = (a: SingleFieldBreakdownRow, b: SingleFieldBreakdownRow) => {
    if (b.blankCount !== a.blankCount) return b.blankCount - a.blankCount;
    if (a.compliancePct !== null && b.compliancePct !== null) {
      return a.compliancePct - b.compliancePct;
    }
    return b.eligibleCount - a.eligibleCount;
  };

  const bySpecialty: SingleFieldBreakdownRow[] = Array.from(specMap.values())
    .map((g) => ({
      name: g.name,
      eligibleCount: g.eligibleCount,
      completeCount: g.completeCount,
      blankCount: g.blankCount,
      notApplicableCount: g.notApplicableCount,
      compliancePct: g.eligibleCount > 0 ? (g.completeCount / g.eligibleCount) * 100 : null,
      daysAppeared: g.daySet.size,
    }))
    .sort(sortBreakdown);

  const bySpecialist: SingleFieldBreakdownRow[] = Array.from(specialistMap.values())
    .map((g) => ({
      name: g.name,
      secondaryLabel: g.secondaryLabel,
      eligibleCount: g.eligibleCount,
      completeCount: g.completeCount,
      blankCount: g.blankCount,
      notApplicableCount: g.notApplicableCount,
      compliancePct: g.eligibleCount > 0 ? (g.completeCount / g.eligibleCount) * 100 : null,
      avgOrQualityPct: g.cntOrQual > 0 ? g.sumOrQual / g.cntOrQual : null,
      daysAppeared: g.daySet.size,
    }))
    .sort(sortBreakdown);

  const specHighlights = pickTopAndLowest(bySpecialty, false);
  const specialistHighlights = pickTopAndLowest(bySpecialist, true);

  const completePct = eligibleCount > 0 ? (completeCount / eligibleCount) * 100 : null;
  const completePctExclNew =
    eligibleExclNewCount > 0 ? (completeExclNewCount / eligibleExclNewCount) * 100 : null;
  const blankPct = eligibleCount > 0 ? (blankCount / eligibleCount) * 100 : null;
  const todayPctForDod =
    latestDayEligible > 0 ? (latestDayComplete / latestDayEligible) * 100 : null;
  const yesterdayPct =
    yesterdayEligibleCount > 0 ? (yesterdayCompleteCount / yesterdayEligibleCount) * 100 : null;
  const deltaPct =
    todayPctForDod !== null && yesterdayPct !== null ? todayPctForDod - yesterdayPct : null;

  const orNotesDeep: OrNotesDeepSummary | undefined =
    fieldId === 'or_notes'
      ? {
          totalSurgicalCases: eligibleCount,
          completeNotesCount: completeCount,
          missingNotesCount: blankCount,
          notApplicableCount,
          completionPct: completePct,
          avgQualityPct: orQualityCnt > 0 ? orQualitySum / orQualityCnt : null,
          elementRates: (Object.keys(orElTotals) as Array<keyof typeof orElTotals>).map((key) => {
            const item = orElTotals[key];
            return {
              key,
              labelEn: item.labelEn,
              labelAr: item.labelAr,
              presentCount: item.present,
              applicableCount: item.applicable,
              pct: item.applicable > 0 ? (item.present / item.applicable) * 100 : null,
            };
          }),
          missingNotePatients,
          specialistSurgicalBreakdown: bySpecialist
            .filter((p) => p.eligibleCount > 0)
            .map((p) => ({
              specialistName: p.name,
              specialty: p.secondaryLabel || 'Unspecified',
              surgicalCases: p.eligibleCount,
              completeNotes: p.completeCount,
              missingNotes: p.blankCount,
              completionPct: p.compliancePct,
              avgQualityPct: p.avgOrQualityPct ?? null,
            })),
        }
      : undefined;

  return {
    field,
    scope: isCumulative ? 'cumulative' : 'daily',
    vteStartRule,
    datesCovered: snapshotsToScan.map((s) => s.date),
    totalCoreInpatients,
    eligibleCount,
    completeCount,
    completePct,
    eligibleExclNewCount,
    completeExclNewCount,
    completePctExclNew,
    blankCount,
    blankPct,
    neverWrittenCount,
    outdatedCount,
    missingNewPatientCount,
    missingOldPatientCount,
    neverWrittenNewPatientCount,
    neverWrittenOldPatientCount,
    upgradedCount,
    isDailyFreshnessTracked,
    isEpisodeDeduplicated,
    notApplicableCount,
    admissionDayNaCount,
    vteNextDayNaCount,
    noOperationNaCount,
    copiedFromYesterdayCount,
    newUpdatedCount,
    compatibilityFlaggedCount,
    dayOverDay: {
      hasPreviousSnapshot: Boolean(yesterdaySnapshot),
      todayDate: todaySnapshot.date,
      yesterdayDate: yesterdaySnapshot?.date || null,
      todayPct: todayPctForDod,
      yesterdayPct,
      deltaPct,
      yesterdayCompleteCount,
      yesterdayEligibleCount,
      newlyCompletedToday,
      stillBlankTwoPlusDays,
    },
    bySpecialty,
    bySpecialist,
    topSpecialty: specHighlights.top,
    lowestSpecialty: specHighlights.lowest,
    topSpecialist: specialistHighlights.top,
    lowestSpecialist: specialistHighlights.lowest,
    patientRows,
    insights: {
      vteVeryHigh,
      vteHigh,
      vteModerate,
      vteLow,
      vteUnspecified,
      vteWithScoreCount,
      vteAvgScore: vteWithScoreCount > 0 ? vteScoreSum / vteWithScoreCount : null,
      sbarComplete,
      sbarPartial,
      sbarUnstructured,
      sbarHasS,
      sbarHasB,
      sbarHasA,
      sbarHasR,
      withAuthorCount,
      withTimestampCount,
      withBothAuthorAndTs,
      avgMedCount: medCnt > 0 ? medSum / medCnt : null,
      highAlertMedCases,
      anticoagulantCases,
      antibioticCases,
      validIcd10Count,
      unspecifiedIcd10Count,
      nutritionSpecialOrRiskCount,
      losEvaluatedCount,
      losOutlierCount,
      avgLosVariance: losEvaluatedCount > 0 ? losVarSum / losEvaluatedCount : null,
      invoicePositiveCount,
      remainingBalanceAlertCount,
      totalRemainingAmount,
      orNotesDeep,
    },
  };
}

// ============================================================================
// OVERVIEW & COLLECTIVE CUMULATIVE AUDIT ENGINE (SPECIALIST-ONLY SCORING)
// ============================================================================

export interface PerDocCountMetric {
  complete: number;
  eligible: number;
  blank: number;
  pct: number | null;
}

export interface SpecialtyDocsGroupedRow {
  specialty: string;
  patientCount: number;
  eligibleDocs: number;
  completeDocs: number;
  overallPct: number;
  eligibleDocsExclNew: number;
  completeDocsExclNew: number;
  overallPctExclNew: number | null;
  initialPct: number | null;
  vtePct: number | null;
  handoverPct: number | null;
  progressPct: number | null;
  medicationPct: number | null;
  orNotesPct: number | null;
  nutritionPct: number | null;
  /** Exact completed/eligible/pct per documentation paper for Department Analysis */
  perDocCounts: Record<BedFieldTabId, PerDocCountMetric>;
  /** Average LOS vs Average Elite ALOS */
  avgLos: number | null;
  avgEliteAlos: number | null;
  losVariance: number | null;
  losOutliersCount: number;
  /** Copy-paste & Clinical Compatibility metrics for this specialty */
  copiedNotesCount: number;
  copyPasteCheckedCount: number;
  copyPasteRatePct: number | null;
  compatibilityFlagsCount: number;
  /** Top & Lowest Responsible Documenting Specialists in this department */
  topSpecialist: { name: string; compliancePct: number; appraisalScore: number; patientCount: number } | null;
  lowestSpecialist: { name: string; compliancePct: number; appraisalScore: number; patientCount: number } | null;
  blankChecks: number;
  daysWithBlanks: number;
}

export type SpecialistAppraisalTier =
  | 'exemplary'
  | 'strong'
  | 'satisfactory'
  | 'needs_improvement'
  | 'critical';

export interface SpecialistPerformanceRow {
  name: string;
  isUnassigned: boolean;
  specialties: string[];
  /** Reference Consultants whose patients this specialist documented */
  consultantNames: string[];
  /** Sample size (unique patient-days in scope) */
  patientCount: number;
  daysActive: number;
  daysWithBlanks: number;
  eligibleDocs: number;
  completeDocs: number;
  blankDocs: number;
  compliancePct: number | null;
  eligibleDocsExclNew: number;
  completeDocsExclNew: number;
  compliancePctExclNew: number | null;
  /** Count & rate of daily notes (>85% unchanged) copied from yesterday */
  copiedNotesCount: number;
  copiedNotesRatePct: number | null;
  /** Count of clinical condition compatibility mismatches/warnings across attributed cases */
  compatibilityFlagsCount: number;
  /** 5-Point Appraisal Score (1.0 to 5.0) combining completion rate & note quality */
  appraisalScore: number;
  appraisalTier: SpecialistAppraisalTier;
  perDoc: Record<BedFieldTabId, PerDocCountMetric>;
  patientRecords: Array<{ record: BedOccupancyRecord; snapshotDate: string }>;
}

export interface DailyTrendPoint {
  date: string;
  coreInpatients: number;
  overallPct: number;
  initial_assessment: number | null;
  vte_data: number | null;
  vte_summary: number | null;
  handover: number | null;
  progress_notes: number | null;
  or_notes: number | null;
  medication_names: number | null;
  nutrition: number | null;
}

export interface OverviewAuditSummary {
  scope: TrackingScope;
  vteStartRule: VteStartRule;
  datesCovered: string[];
  snapshotCount: number;
  todayDate: string;
  yesterdayDate: string | null;
  hasPreviousSnapshot: boolean;
  coreInpatientsCount: number;
  /** Unique patient admission episodes deduplicated across snapshots in scope */
  uniqueEpisodesCount: number;
  excludedCount: number;
  admissionDayCount: number;
  surgicalCasesCount: number;
  targetPct: number;
  overallCompliancePct: number | null;
  overallCompliancePctExclNew: number | null;
  yesterdayOverallPct: number | null;
  overallDeltaPct: number | null;
  totalEligibleChecks: number;
  totalCompletedChecks: number;
  totalEligibleChecksExclNew: number;
  totalCompletedChecksExclNew: number;
  totalBlankChecks: number;
  totalMissingNewPatientChecks: number;
  totalMissingOldPatientChecks: number;
  totalNotApplicableChecks: number;
  totalNewlyResolvedCount: number;
  totalPersistentTwoPlusDaysCount: number;
  /** Day-over-day copy-paste & clinical compatibility rollups */
  totalCopiedNotesCount: number;
  totalNewUpdatedNotesCount: number;
  totalCompatibilityFlaggedPatients: number;
  totalCompatibilityFlagsCount: number;
  /** Live daily freshness alerts for HO, PN, VTE DATA & VTE Summary on the active Report Date */
  dailyAlerts: DailyMissingAlertsSummary;
  /** Episode-level items (Intial Assessment / OR Notes) initially missing then completed in a subsequent daily upload */
  subsequentDayUpgrades: EpisodeUpgradeEvent[];
  docReports: Record<BedFieldTabId, SingleFieldAuditReport>;
  scoredDocSummaries: SingleFieldAuditReport[];
  specialtyMatrix: SpecialtyDocsGroupedRow[];
  /** Exclusively Responsible Documenting Specialists (Consultants are NEVER ranked) */
  specialistPerformance: SpecialistPerformanceRow[];
  /** Chronological trend across all uploaded daily Bed Occupancy snapshots */
  dailyTrendSeries: DailyTrendPoint[];
  topSpecialty: PerformerHighlight | null;
  lowestSpecialty: PerformerHighlight | null;
  topSpecialist: PerformerHighlight | null;
  lowestSpecialist: PerformerHighlight | null;
}

function computeFivePointAppraisalScore(
  compliancePct: number | null,
  copiedNotesRatePct: number | null,
  compatibilityFlagsCount: number
): { score: number; tier: SpecialistAppraisalTier } {
  const basePct = compliancePct ?? 0;
  // Base score maps 0% -> 1.0 and 100% -> 5.0
  let raw = 1.0 + 4.0 * (basePct / 100);
  // Quality penalty for copy-pasting from yesterday (up to -0.8 stars)
  if (copiedNotesRatePct !== null && copiedNotesRatePct > 0) {
    raw -= Math.min(0.8, 0.8 * (copiedNotesRatePct / 100));
  }
  // Quality penalty for clinical condition compatibility alerts (-0.12 per alert, capped at -0.4)
  if (compatibilityFlagsCount > 0) {
    raw -= Math.min(0.4, compatibilityFlagsCount * 0.12);
  }
  const score = Number(Math.min(5.0, Math.max(1.0, raw)).toFixed(1));
  const tier: SpecialistAppraisalTier =
    score >= 4.5
      ? 'exemplary'
      : score >= 3.8
      ? 'strong'
      : score >= 3.0
      ? 'satisfactory'
      : score >= 2.2
      ? 'needs_improvement'
      : 'critical';
  return { score, tier };
}

export function computeOverviewAuditSummary(
  todaySnapshot: DailyBedSnapshot,
  yesterdaySnapshot: DailyBedSnapshot | null,
  targetPct = 90,
  allSnapshots: DailyBedSnapshot[] = [todaySnapshot],
  scope: TrackingScope = 'daily',
  vteStartRule: VteStartRule = 'next_day'
): OverviewAuditSummary {
  const snapshotsInScope =
    scope === 'cumulative' && allSnapshots.length > 0 ? allSnapshots : [todaySnapshot];

  // Build episode-level cross-day resolution index ONCE across ALL uploaded snapshots
  const episodeIndex = buildEpisodeResolutionIndex(
    allSnapshots.length > 0 ? allSnapshots : [todaySnapshot]
  );

  // Build Daily Missing Documentation Alerts on the active Report Date
  const dailyAlerts = computeDailyMissingAlerts(todaySnapshot, vteStartRule);

  const docReports = {} as Record<BedFieldTabId, SingleFieldAuditReport>;
  for (const tab of BED_FIELD_TABS) {
    docReports[tab.id] = computeSingleFieldAudit(
      tab.id,
      todaySnapshot,
      yesterdaySnapshot,
      scope === 'cumulative' ? snapshotsInScope : undefined,
      episodeIndex,
      vteStartRule
    );
  }

  const scoredDocSummaries = SCORED_DOC_PAPER_IDS.map((id) => docReports[id]);

  let totalEligibleChecks = 0;
  let totalCompletedChecks = 0;
  let totalEligibleChecksExclNew = 0;
  let totalCompletedChecksExclNew = 0;
  let totalBlankChecks = 0;
  let totalMissingNewPatientChecks = 0;
  let totalMissingOldPatientChecks = 0;
  let totalNotApplicableChecks = 0;
  let totalYesterdayEligible = 0;
  let totalYesterdayComplete = 0;
  let totalLatestEligible = 0;
  let totalLatestComplete = 0;
  let totalNewlyResolvedCount = 0;
  let totalPersistentTwoPlusDaysCount = 0;

  for (const rep of scoredDocSummaries) {
    totalEligibleChecks += rep.eligibleCount;
    totalCompletedChecks += rep.completeCount;
    totalEligibleChecksExclNew += rep.eligibleExclNewCount;
    totalCompletedChecksExclNew += rep.completeExclNewCount;
    totalBlankChecks += rep.blankCount;
    totalMissingNewPatientChecks += rep.missingNewPatientCount;
    totalMissingOldPatientChecks += rep.missingOldPatientCount;
    totalNotApplicableChecks += rep.notApplicableCount;
    totalYesterdayEligible += rep.dayOverDay.yesterdayEligibleCount;
    totalYesterdayComplete += rep.dayOverDay.yesterdayCompleteCount;
    totalNewlyResolvedCount += rep.dayOverDay.newlyCompletedToday.length;
    totalPersistentTwoPlusDaysCount += rep.dayOverDay.stillBlankTwoPlusDays.length;
  }

  // Copy-paste rollups across the 4 daily-checked papers (HO, PN, VTE DATA, VTE Summary)
  const copyCheckedFieldIds: BedFieldTabId[] = [
    'handover',
    'progress_notes',
    'vte_data',
    'vte_summary',
  ];
  let totalCopiedNotesCount = 0;
  let totalNewUpdatedNotesCount = 0;
  for (const fId of copyCheckedFieldIds) {
    totalCopiedNotesCount += docReports[fId].copiedFromYesterdayCount;
    totalNewUpdatedNotesCount += docReports[fId].newUpdatedCount;
  }

  // Condition compatibility rollup across unique patient-day rows in scope (using diagnosis report rows)
  let totalCompatibilityFlaggedPatients = 0;
  let totalCompatibilityFlagsCount = 0;
  const compatByPatientDayKey = new Map<string, ConditionCompatibilityResult>();
  for (const row of docReports.diagnosis.patientRows) {
    const k = `${row.snapshotDate}::${row.record.id}`;
    compatByPatientDayKey.set(k, row.compatibility);
    if (row.compatibility.status !== 'compatible') {
      totalCompatibilityFlaggedPatients++;
      totalCompatibilityFlagsCount += row.compatibility.flags.length;
    }
  }

  // Latest-day weighted overall for exact DoD delta
  for (const rec of todaySnapshot.coreInpatients) {
    for (const fId of SCORED_DOC_PAPER_IDS) {
      const ev = evaluateFieldWithEpisodeResolution(
        rec,
        fId,
        todaySnapshot.date,
        episodeIndex,
        false,
        vteStartRule
      );
      if (ev.status === 'not_applicable') continue;
      totalLatestEligible++;
      if (ev.status === 'complete') totalLatestComplete++;
    }
  }

  const overallCompliancePct =
    totalEligibleChecks > 0 ? (totalCompletedChecks / totalEligibleChecks) * 100 : null;
  const overallCompliancePctExclNew =
    totalEligibleChecksExclNew > 0
      ? (totalCompletedChecksExclNew / totalEligibleChecksExclNew) * 100
      : null;
  const latestOverallPct =
    totalLatestEligible > 0 ? (totalLatestComplete / totalLatestEligible) * 100 : null;
  const yesterdayOverallPct =
    totalYesterdayEligible > 0 ? (totalYesterdayComplete / totalYesterdayEligible) * 100 : null;
  const overallDeltaPct =
    latestOverallPct !== null && yesterdayOverallPct !== null
      ? latestOverallPct - yesterdayOverallPct
      : null;

  let coreInpatientsCount = 0;
  let excludedCount = 0;
  let admissionDayCount = 0;
  const uniqueEpKeysInScope = new Set<string>();
  for (const snap of snapshotsInScope) {
    coreInpatientsCount += snap.coreInpatients.length;
    excludedCount += snap.excludedRecords.length;
    for (const r of snap.coreInpatients) {
      uniqueEpKeysInScope.add(buildCanonicalEpisodeKey(r));
      if (isAdmissionDayRecord(r, snap.date)) admissionDayCount++;
    }
  }
  const surgicalCasesCount = docReports.or_notes.eligibleCount;

  // Build Responsible Documenting Specialist Performance EXCLUSIVELY FIRST
  // (so Department Analysis can also identify each department's Top & Lowest Responsible Specialists!)
  const makeEmptyPerDoc = () => {
    const obj = {} as Record<BedFieldTabId, PerDocCountMetric>;
    for (const t of BED_FIELD_TABS) {
      obj[t.id] = { eligible: 0, complete: 0, blank: 0, pct: null };
    }
    return obj;
  };

  interface MutableSpecialistAcc {
    name: string;
    isUnassigned: boolean;
    specialties: Set<string>;
    consultants: Set<string>;
    daysActive: Set<string>;
    daysWithBlanks: Set<string>;
    patientRowKeys: Set<string>;
    patientRecords: Array<{ record: BedOccupancyRecord; snapshotDate: string }>;
    eligibleDocs: number;
    completeDocs: number;
    blankDocs: number;
    eligibleDocsExclNew: number;
    completeDocsExclNew: number;
    copiedNotesCount: number;
    copyCheckedNotesCount: number;
    compatibilityFlagsCount: number;
    perDoc: Record<BedFieldTabId, PerDocCountMetric>;
  }

  const specialistAcc = new Map<string, MutableSpecialistAcc>();

  const ensureSpecAcc = (name: string, isUnassigned: boolean) => {
    if (!specialistAcc.has(name)) {
      specialistAcc.set(name, {
        name,
        isUnassigned,
        specialties: new Set(),
        consultants: new Set(),
        daysActive: new Set(),
        daysWithBlanks: new Set(),
        patientRowKeys: new Set(),
        patientRecords: [],
        eligibleDocs: 0,
        completeDocs: 0,
        blankDocs: 0,
        eligibleDocsExclNew: 0,
        completeDocsExclNew: 0,
        copiedNotesCount: 0,
        copyCheckedNotesCount: 0,
        compatibilityFlagsCount: 0,
        perDoc: makeEmptyPerDoc(),
      });
    }
    return specialistAcc.get(name)!;
  };

  const copyCheckedSet = new Set<BedFieldTabId>(copyCheckedFieldIds);

  for (const fId of SCORED_DOC_PAPER_IDS) {
    for (const row of docReports[fId].patientRows) {
      if (row.status === 'not_applicable') continue;
      const specLabel = cleanEntityLabel(row.record.specialty) || 'Unspecified';
      const consultantName =
        row.consultantName && row.consultantName !== '—' ? row.consultantName : '';
      const sAcc = ensureSpecAcc(row.documentingSpecialist, row.isUnassignedSpecialist);
      sAcc.specialties.add(specLabel);
      if (consultantName) sAcc.consultants.add(consultantName);
      sAcc.daysActive.add(row.snapshotDate);

      const rowKey = `${row.snapshotDate}::${row.record.id}`;
      if (!sAcc.patientRowKeys.has(rowKey)) {
        sAcc.patientRowKeys.add(rowKey);
        sAcc.patientRecords.push({ record: row.record, snapshotDate: row.snapshotDate });
        const compat = compatByPatientDayKey.get(rowKey);
        if (compat && compat.flags.length > 0) {
          sAcc.compatibilityFlagsCount += compat.flags.length;
        }
      }

      if (copyCheckedSet.has(fId) && row.status === 'complete') {
        if (row.dailyComparison.comparedToDate) {
          sAcc.copyCheckedNotesCount++;
          if (row.dailyComparison.tag === 'copied_from_yesterday') {
            sAcc.copiedNotesCount++;
          }
        }
      }

      sAcc.eligibleDocs++;
      sAcc.perDoc[fId].eligible++;
      if (row.patientStayCohort === 'old_patient') {
        sAcc.eligibleDocsExclNew++;
      }
      if (row.status === 'complete') {
        sAcc.completeDocs++;
        sAcc.perDoc[fId].complete++;
        if (row.patientStayCohort === 'old_patient') {
          sAcc.completeDocsExclNew++;
        }
      } else {
        sAcc.blankDocs++;
        sAcc.perDoc[fId].blank++;
        sAcc.daysWithBlanks.add(row.snapshotDate);
      }
    }
  }

  // Also populate perDoc.diagnosis counts per specialist without altering the 8-paper compliance denominator
  for (const row of docReports.diagnosis.patientRows) {
    if (row.status === 'not_applicable') continue;
    const sAcc = ensureSpecAcc(row.documentingSpecialist, row.isUnassignedSpecialist);
    sAcc.perDoc.diagnosis.eligible++;
    if (row.status === 'complete') {
      sAcc.perDoc.diagnosis.complete++;
    } else {
      sAcc.perDoc.diagnosis.blank++;
    }
  }

  const specialistPerformance: SpecialistPerformanceRow[] = Array.from(specialistAcc.values())
    .map((acc) => {
      for (const t of BED_FIELD_TABS) {
        const pd = acc.perDoc[t.id];
        pd.pct = pd.eligible > 0 ? (pd.complete / pd.eligible) * 100 : null;
      }
      const compliancePct =
        acc.eligibleDocs > 0 ? (acc.completeDocs / acc.eligibleDocs) * 100 : null;
      const compliancePctExclNew =
        acc.eligibleDocsExclNew > 0
          ? (acc.completeDocsExclNew / acc.eligibleDocsExclNew) * 100
          : null;
      const copiedNotesRatePct =
        acc.copyCheckedNotesCount > 0
          ? (acc.copiedNotesCount / acc.copyCheckedNotesCount) * 100
          : null;
      const appraisal = computeFivePointAppraisalScore(
        compliancePct,
        copiedNotesRatePct,
        acc.compatibilityFlagsCount
      );
      return {
        name: acc.name,
        isUnassigned: acc.isUnassigned,
        specialties: Array.from(acc.specialties),
        consultantNames: Array.from(acc.consultants),
        patientCount: acc.patientRowKeys.size,
        daysActive: acc.daysActive.size,
        daysWithBlanks: acc.daysWithBlanks.size,
        eligibleDocs: acc.eligibleDocs,
        completeDocs: acc.completeDocs,
        blankDocs: acc.blankDocs,
        compliancePct,
        eligibleDocsExclNew: acc.eligibleDocsExclNew,
        completeDocsExclNew: acc.completeDocsExclNew,
        compliancePctExclNew,
        copiedNotesCount: acc.copiedNotesCount,
        copiedNotesRatePct,
        compatibilityFlagsCount: acc.compatibilityFlagsCount,
        appraisalScore: appraisal.score,
        appraisalTier: appraisal.tier,
        perDoc: acc.perDoc,
        patientRecords: acc.patientRecords,
      };
    })
    .sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
      return (
        b.appraisalScore - a.appraisalScore ||
        b.eligibleDocs - a.eligibleDocs ||
        (b.compliancePct ?? -1) - (a.compliancePct ?? -1)
      );
    });

  // Build Specialty Matrix across core documentation papers + LOS vs Elite ALOS + Copy-Paste + Compatibility + Top/Lowest Specialists
  const specBlankDaysMap = new Map<string, Set<string>>();
  for (const fId of SCORED_DOC_PAPER_IDS) {
    for (const row of docReports[fId].patientRows) {
      if (row.status === 'blank') {
        const sName = cleanEntityLabel(row.record.specialty) || 'Unspecified';
        if (!specBlankDaysMap.has(sName)) specBlankDaysMap.set(sName, new Set());
        specBlankDaysMap.get(sName)!.add(row.snapshotDate);
      }
    }
  }

  const specNames = Array.from(
    new Set(
      snapshotsInScope.flatMap((snap) =>
        snap.coreInpatients.map((r) => cleanEntityLabel(r.specialty) || 'Unspecified')
      )
    )
  );

  const specialtyMatrix: SpecialtyDocsGroupedRow[] = specNames
    .map((specName) => {
      const specRecords = snapshotsInScope.flatMap((snap) =>
        snap.coreInpatients
          .filter((r) => (cleanEntityLabel(r.specialty) || 'Unspecified') === specName)
          .map((r) => ({ rec: r, date: snap.date }))
      );
      const patientCount = specRecords.length;

      // LOS vs Elite ALOS
      let losSum = 0;
      let losCnt = 0;
      let alosSum = 0;
      let alosCnt = 0;
      let losOutliersCount = 0;
      let compatibilityFlagsCount = 0;

      for (const { rec, date } of specRecords) {
        if (rec.sourceLos !== null && Number.isFinite(rec.sourceLos)) {
          losSum += rec.sourceLos;
          losCnt++;
        }
        if (rec.eliteAlos !== null && Number.isFinite(rec.eliteAlos)) {
          alosSum += rec.eliteAlos;
          alosCnt++;
        }
        if (
          rec.sourceLos !== null &&
          rec.eliteAlos !== null &&
          rec.sourceLos > rec.eliteAlos
        ) {
          losOutliersCount++;
        }
        const compat = compatByPatientDayKey.get(`${date}::${rec.id}`);
        if (compat && compat.flags.length > 0) {
          compatibilityFlagsCount += compat.flags.length;
        }
      }

      const avgLos = losCnt > 0 ? Number((losSum / losCnt).toFixed(1)) : null;
      const avgEliteAlos = alosCnt > 0 ? Number((alosSum / alosCnt).toFixed(1)) : null;
      const losVariance =
        avgLos !== null && avgEliteAlos !== null
          ? Number((avgLos - avgEliteAlos).toFixed(1))
          : null;

      // Per-doc counts & copy-paste rate for this specialty
      const perDocCounts = makeEmptyPerDoc();
      let specElig = 0;
      let specComp = 0;
      let specEligExclNew = 0;
      let specCompExclNew = 0;
      let copiedNotesCount = 0;
      let copyPasteCheckedCount = 0;

      for (const tab of BED_FIELD_TABS) {
        const hit = docReports[tab.id].bySpecialty.find((s) => s.name === specName);
        if (hit) {
          perDocCounts[tab.id] = {
            complete: hit.completeCount,
            eligible: hit.eligibleCount,
            blank: hit.blankCount,
            pct: hit.compliancePct,
          };
          if (tab.isScoredDocPaper) {
            specElig += hit.eligibleCount;
            specComp += hit.completeCount;
          }
        }
      }

      for (const fId of SCORED_DOC_PAPER_IDS) {
        for (const row of docReports[fId].patientRows) {
          if (row.status === 'not_applicable') continue;
          if (row.patientStayCohort !== 'old_patient') continue;
          if ((cleanEntityLabel(row.record.specialty) || 'Unspecified') !== specName) continue;
          specEligExclNew++;
          if (row.status === 'complete') specCompExclNew++;
        }
      }

      for (const fId of copyCheckedFieldIds) {
        for (const row of docReports[fId].patientRows) {
          if ((cleanEntityLabel(row.record.specialty) || 'Unspecified') !== specName) continue;
          if (row.status === 'complete' && row.dailyComparison.comparedToDate) {
            copyPasteCheckedCount++;
            if (row.dailyComparison.tag === 'copied_from_yesterday') copiedNotesCount++;
          }
        }
      }

      const vteDataHit = perDocCounts.vte_data;
      const vteSumHit = perDocCounts.vte_summary;
      const vteElig = vteDataHit.eligible + vteSumHit.eligible;
      const vteComp = vteDataHit.complete + vteSumHit.complete;

      // Top & lowest Responsible Specialist within this specialty
      const deptSpecs = specialistPerformance.filter(
        (sp) => !sp.isUnassigned && sp.specialties.includes(specName) && sp.compliancePct !== null
      );
      const sortedBest = [...deptSpecs].sort(
        (a, b) =>
          b.appraisalScore - a.appraisalScore ||
          (b.compliancePct ?? 0) - (a.compliancePct ?? 0)
      );
      const deptWorstSpecs = deptSpecs.filter((sp) => !isDoneOnlySpecialist(sp.name));
      const sortedWorst = [...deptWorstSpecs].sort(
        (a, b) =>
          a.appraisalScore - b.appraisalScore ||
          (a.compliancePct ?? 100) - (b.compliancePct ?? 100)
      );

      const topSp = sortedBest[0]
        ? {
            name: sortedBest[0].name,
            compliancePct: sortedBest[0].compliancePct as number,
            appraisalScore: sortedBest[0].appraisalScore,
            patientCount: sortedBest[0].patientCount,
          }
        : null;
      const lowSp = sortedWorst[0]
        ? {
            name: sortedWorst[0].name,
            compliancePct: sortedWorst[0].compliancePct as number,
            appraisalScore: sortedWorst[0].appraisalScore,
            patientCount: sortedWorst[0].patientCount,
          }
        : null;

      return {
        specialty: specName,
        patientCount,
        eligibleDocs: specElig,
        completeDocs: specComp,
        overallPct: specElig > 0 ? (specComp / specElig) * 100 : 0,
        eligibleDocsExclNew: specEligExclNew,
        completeDocsExclNew: specCompExclNew,
        overallPctExclNew:
          specEligExclNew > 0 ? (specCompExclNew / specEligExclNew) * 100 : null,
        initialPct: perDocCounts.initial_assessment.pct,
        vtePct: vteElig > 0 ? (vteComp / vteElig) * 100 : null,
        handoverPct: perDocCounts.handover.pct,
        progressPct: perDocCounts.progress_notes.pct,
        medicationPct: perDocCounts.medication_names.pct,
        orNotesPct: perDocCounts.or_notes.pct,
        nutritionPct: perDocCounts.nutrition.pct,
        perDocCounts,
        avgLos,
        avgEliteAlos,
        losVariance,
        losOutliersCount,
        copiedNotesCount,
        copyPasteCheckedCount,
        copyPasteRatePct:
          copyPasteCheckedCount > 0 ? (copiedNotesCount / copyPasteCheckedCount) * 100 : null,
        compatibilityFlagsCount,
        topSpecialist: topSp,
        lowestSpecialist: lowSp,
        blankChecks: specElig - specComp,
        daysWithBlanks: specBlankDaysMap.get(specName)?.size || 0,
      };
    })
    .sort((a, b) => b.patientCount - a.patientCount || a.overallPct - b.overallPct);

  // Chronological Daily Trend Series across ALL uploaded snapshots (oldest -> newest)
  const chronologicalSnaps = [...allSnapshots].sort((a, b) => a.date.localeCompare(b.date));
  const dailyTrendSeries: DailyTrendPoint[] = chronologicalSnaps.map((snap) => {
    let dayElig = 0;
    let dayComp = 0;
    const perPaper: Record<string, number | null> = {};

    for (const fId of SCORED_DOC_PAPER_IDS) {
      let fElig = 0;
      let fComp = 0;
      for (const rec of snap.coreInpatients) {
        const ev = evaluateFieldWithEpisodeResolution(
          rec,
          fId,
          snap.date,
          episodeIndex,
          false,
          vteStartRule
        );
        if (ev.status === 'not_applicable') continue;
        fElig++;
        dayElig++;
        if (ev.status === 'complete') {
          fComp++;
          dayComp++;
        }
      }
      perPaper[fId] = fElig > 0 ? Number(((fComp / fElig) * 100).toFixed(1)) : null;
    }

    return {
      date: snap.date,
      coreInpatients: snap.coreInpatients.length,
      overallPct: dayElig > 0 ? Number(((dayComp / dayElig) * 100).toFixed(1)) : 0,
      initial_assessment: perPaper.initial_assessment ?? null,
      vte_data: perPaper.vte_data ?? null,
      vte_summary: perPaper.vte_summary ?? null,
      handover: perPaper.handover ?? null,
      progress_notes: perPaper.progress_notes ?? null,
      or_notes: perPaper.or_notes ?? null,
      medication_names: perPaper.medication_names ?? null,
      nutrition: perPaper.nutrition ?? null,
    };
  });

  const specOverallBreakdown: SingleFieldBreakdownRow[] = specialtyMatrix.map((s) => {
    let elig = 0;
    let comp = 0;
    for (const fId of SCORED_DOC_PAPER_IDS) {
      const hit = docReports[fId].bySpecialty.find((x) => x.name === s.specialty);
      if (hit) {
        elig += hit.eligibleCount;
        comp += hit.completeCount;
      }
    }
    return {
      name: s.specialty,
      eligibleCount: elig,
      completeCount: comp,
      blankCount: elig - comp,
      notApplicableCount: 0,
      compliancePct: elig > 0 ? (comp / elig) * 100 : null,
    };
  });

  const specialistBreakdown: SingleFieldBreakdownRow[] = specialistPerformance.map((r) => ({
    name: r.name,
    eligibleCount: r.eligibleDocs,
    completeCount: r.completeDocs,
    blankCount: r.blankDocs,
    notApplicableCount: 0,
    compliancePct: r.compliancePct,
  }));

  const specHL = pickTopAndLowest(specOverallBreakdown, false);
  const docSpHL = pickTopAndLowest(specialistBreakdown, true);

  return {
    scope,
    vteStartRule,
    datesCovered: snapshotsInScope.map((s) => s.date),
    snapshotCount: allSnapshots.length,
    todayDate: todaySnapshot.date,
    yesterdayDate: yesterdaySnapshot?.date || null,
    hasPreviousSnapshot: Boolean(yesterdaySnapshot),
    coreInpatientsCount,
    uniqueEpisodesCount: uniqueEpKeysInScope.size,
    excludedCount,
    admissionDayCount,
    surgicalCasesCount,
    targetPct,
    overallCompliancePct,
    overallCompliancePctExclNew,
    yesterdayOverallPct,
    overallDeltaPct,
    totalEligibleChecks,
    totalCompletedChecks,
    totalEligibleChecksExclNew,
    totalCompletedChecksExclNew,
    totalBlankChecks,
    totalMissingNewPatientChecks,
    totalMissingOldPatientChecks,
    totalNotApplicableChecks,
    totalNewlyResolvedCount,
    totalPersistentTwoPlusDaysCount,
    totalCopiedNotesCount,
    totalNewUpdatedNotesCount,
    totalCompatibilityFlaggedPatients,
    totalCompatibilityFlagsCount,
    dailyAlerts,
    subsequentDayUpgrades: episodeIndex.upgrades,
    docReports,
    scoredDocSummaries,
    specialtyMatrix,
    specialistPerformance,
    dailyTrendSeries,
    topSpecialty: specHL.top,
    lowestSpecialty: specHL.lowest,
    topSpecialist: docSpHL.top,
    lowestSpecialist: docSpHL.lowest,
  };
}

export function computeDischargeOrTimingAudit(
  dischargeRecords: DischargeRecord[]
): DischargeOrTimingRow[] {
  const rows: DischargeOrTimingRow[] = [];

  for (const r of dischargeRecords) {
    if (getEffectiveExclusionCategory(r) !== 'inpatient') continue;
    const ops = (r.operations || '').trim();
    if (!ops) continue;

    const endIso = r.operationEndTimeNormalized || r.orCreationDateNormalized || '';
    const noteIso = r.orNotesCreationDateNormalized || '';
    const hasOrNoteTimestamp = Boolean(r.orNotesCreationDateRaw?.trim());

    let turnaroundHours: number | null = null;
    if (endIso && noteIso) {
      const endMs = Date.parse(endIso.replace(' ', 'T'));
      const noteMs = Date.parse(noteIso.replace(' ', 'T'));
      if (!Number.isNaN(endMs) && !Number.isNaN(noteMs)) {
        turnaroundHours = Number(((noteMs - endMs) / (1000 * 60 * 60)).toFixed(1));
      }
    }

    rows.push({
      id: r.id,
      patientName: cleanEntityLabel(r.patientName || '') || r.patientAdmissionGuid || '—',
      patientAdmissionGuid: r.patientAdmissionGuid || '—',
      physicianName: cleanEntityLabel(r.physicianName || '') || 'Unassigned',
      specialtyName:
        cleanEntityLabel(r.specialtyName || '') ||
        cleanEntityLabel(r.location || '') ||
        'Unspecified',
      operations: ops,
      orCreationDate: r.orCreationDateRaw || '—',
      operationEndTime: r.operationEndTimeRaw || '—',
      orNotesCreationDate: r.orNotesCreationDateRaw || '',
      hasOrNoteTimestamp,
      turnaroundHours,
      isDelayedOver24h: turnaroundHours !== null && turnaroundHours > 24,
    });
  }

  return rows.sort((a, b) => {
    if (a.hasOrNoteTimestamp !== b.hasOrNoteTimestamp) return a.hasOrNoteTimestamp ? 1 : -1;
    if (a.isDelayedOver24h !== b.isDelayedOver24h) return a.isDelayedOver24h ? -1 : 1;
    return (b.turnaroundHours ?? 0) - (a.turnaroundHours ?? 0);
  });
}

export interface ColumnDayOverDaySummaryRow {
  field: BedFieldTabMeta;
  todayComplete: number;
  todayEligible: number;
  todayPct: number | null;
  yesterdayComplete: number;
  yesterdayEligible: number;
  yesterdayPct: number | null;
  deltaPct: number | null;
  newlyCompletedCount: number;
  carryOverBlankCount: number;
}

export function computeAllColumnsDayOverDay(
  todaySnapshot: DailyBedSnapshot,
  yesterdaySnapshot: DailyBedSnapshot | null,
  vteStartRule: VteStartRule = 'next_day'
): ColumnDayOverDaySummaryRow[] {
  return BED_FIELD_TABS.map((tab) => {
    const audit = computeSingleFieldAudit(
      tab.id,
      todaySnapshot,
      yesterdaySnapshot,
      undefined,
      undefined,
      vteStartRule
    );
    return {
      field: tab,
      todayComplete: audit.completeCount,
      todayEligible: audit.eligibleCount,
      todayPct: audit.completePct,
      yesterdayComplete: audit.dayOverDay.yesterdayCompleteCount,
      yesterdayEligible: audit.dayOverDay.yesterdayEligibleCount,
      yesterdayPct: audit.dayOverDay.yesterdayPct,
      deltaPct: audit.dayOverDay.deltaPct,
      newlyCompletedCount: audit.dayOverDay.newlyCompletedToday.length,
      carryOverBlankCount: audit.dayOverDay.stillBlankTwoPlusDays.length,
    };
  });
}
