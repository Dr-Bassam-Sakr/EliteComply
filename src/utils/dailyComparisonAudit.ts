import { BedOccupancyRecord } from '../types/models';
import { DailyBedSnapshot } from './bedOccupancyAuditEngine';
import { parseMedicationsInsight, parseVteSummary } from './clinicalTextParsers';
import { normalizePatientName } from './hospitalImportEngine';

export type DailyChangeTag =
  | 'new_updated'
  | 'copied_from_yesterday'
  | 'blank'
  | 'not_applicable';

export interface FieldComparisonResult {
  tag: DailyChangeTag;
  /** 0-100 similarity against yesterday's clinical content (null if no prior-day text) */
  similarityPct: number | null;
  comparedToDate: string | null;
  yesterdayExcerpt?: string;
}

export type CompatibilityFlagCode =
  | 'vte_risk_underestimated'
  | 'vte_prophylaxis_missing'
  | 'postop_notes_missing'
  | 'handover_diagnosis_mismatch';

export interface CompatibilityFlag {
  code: CompatibilityFlagCode;
  severity: 'high' | 'medium';
  titleEn: string;
  titleAr: string;
  detailEn: string;
  detailAr: string;
  affectedFields: string[];
}

export interface ConditionCompatibilityResult {
  status: 'compatible' | 'warning' | 'mismatch';
  flags: CompatibilityFlag[];
}

export type ComparisonFieldKind =
  | 'handover'
  | 'progress_notes'
  | 'vte_data'
  | 'vte_summary'
  | 'medication_names'
  | 'diagnosis'
  | 'other';

/**
 * Strips standard EMR header metadata (author names, timestamps, Created By/At tags,
 * day-count markers like "Day 2") so copy-pasted clinical text with only a refreshed
 * date or shift timestamp is accurately caught as >85% unchanged from yesterday.
 */
export function normalizeClinicalBodyForComparison(
  rawText: string,
  fieldKind: ComparisonFieldKind
): string {
  let text = (rawText || '').trim();
  if (!text) return '';

  // Remove "Created By: ... | Created At: ..." metadata blocks (VTE Summary)
  text = text.replace(/\|\s*created\s*by\s*:[^|]*/gi, ' ');
  text = text.replace(/\|\s*created\s*at\s*:[^|]*/gi, ' ');
  text = text.replace(/created\s*by\s*:[^|\n]*/gi, ' ');
  text = text.replace(/created\s*at\s*:[^|\n]*/gi, ' ');

  // Remove "Author Name | 2026-12-08 08:20" or "Author Name - 2026-12-08 08:20" prefixes
  if (fieldKind === 'progress_notes' || fieldKind === 'handover' || fieldKind === 'other') {
    text = text.replace(
      /^[^|\-\n]{2,65}\s*(?:\||-)\s*\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[T\s]+\d{1,2}:\d{2}(?::\d{2})?)?\s*/i,
      ''
    );
    text = text.replace(
      /^[^|\-\n]{2,65}\s*(?:\||-)\s*\d{1,2}[-/]\d{1,2}[-/]\d{2,4}(?:[T\s]+\d{1,2}:\d{2}(?::\d{2})?)?\s*/i,
      ''
    );
  }

  // Strip standalone dates and 24h/12h timestamps anywhere inside the note
  text = text.replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ');
  text = text.replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' ');
  text = text.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b/gi, ' ');

  // Normalize lowercase, strip punctuation except alphanumeric & Arabic letters
  text = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

function diceCoefficient(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 1;
  if (a.length === 0 || b.length === 0) return 0;
  const countsA = new Map<string, number>();
  for (const item of a) countsA.set(item, (countsA.get(item) || 0) + 1);

  let intersection = 0;
  for (const item of b) {
    const c = countsA.get(item) || 0;
    if (c > 0) {
      intersection++;
      countsA.set(item, c - 1);
    }
  }
  return (2 * intersection) / (a.length + b.length);
}

function charBigrams(s: string): string[] {
  const clean = s.replace(/\s+/g, ' ').trim();
  if (clean.length < 2) return clean ? [clean] : [];
  const out: string[] = [];
  for (let i = 0; i < clean.length - 1; i++) {
    out.push(clean.slice(i, i + 2));
  }
  return out;
}

export function computeClinicalTextSimilarityPct(
  todayText: string,
  yesterdayText: string,
  fieldKind: ComparisonFieldKind
): number {
  const normA = normalizeClinicalBodyForComparison(todayText, fieldKind);
  const normB = normalizeClinicalBodyForComparison(yesterdayText, fieldKind);
  if (!normA && !normB) return 100;
  if (!normA || !normB) return 0;
  if (normA === normB) return 100;

  const tokensA = normA.split(' ').filter(Boolean);
  const tokensB = normB.split(' ').filter(Boolean);
  const tokenDice = diceCoefficient(tokensA, tokensB);
  const bigramDice = diceCoefficient(charBigrams(normA), charBigrams(normB));

  // Weighted blend captures both exact wording overlap and minor token substitutions
  const blended = 0.55 * tokenDice + 0.45 * bigramDice;
  return Math.min(100, Math.max(0, Math.round(blended * 100)));
}

/**
 * Compares today's cell text against yesterday's matched patient record.
 * - Flags `copied_from_yesterday` when similarity > 85% on daily clinical notes
 *   (HandOver, PrograssNotes, VTE DATA, VTE Summary).
 * - Tags `new_updated` when newly written or meaningfully updated (<= 85% similar).
 */
export function compareFieldTextToYesterday(
  todayText: string,
  yesterdayText: string | null,
  fieldKind: ComparisonFieldKind,
  yesterdayDate: string | null,
  isNotApplicable = false
): FieldComparisonResult {
  if (isNotApplicable) {
    return { tag: 'not_applicable', similarityPct: null, comparedToDate: yesterdayDate };
  }
  const cleanToday = (todayText || '').trim();
  if (!cleanToday) {
    return { tag: 'blank', similarityPct: null, comparedToDate: yesterdayDate };
  }
  const cleanYesterday = (yesterdayText || '').trim();
  if (!yesterdayDate || !cleanYesterday) {
    return {
      tag: 'new_updated',
      similarityPct: null,
      comparedToDate: yesterdayDate,
    };
  }

  const similarityPct = computeClinicalTextSimilarityPct(cleanToday, cleanYesterday, fieldKind);
  // Copy-paste threshold: > 85% unchanged from yesterday on daily notes
  const isCopyPasteCheckedField =
    fieldKind === 'handover' ||
    fieldKind === 'progress_notes' ||
    fieldKind === 'vte_data' ||
    fieldKind === 'vte_summary';

  if (isCopyPasteCheckedField && similarityPct > 85) {
    return {
      tag: 'copied_from_yesterday',
      similarityPct,
      comparedToDate: yesterdayDate,
      yesterdayExcerpt: cleanYesterday.slice(0, 180),
    };
  }

  return {
    tag: 'new_updated',
    similarityPct,
    comparedToDate: yesterdayDate,
    yesterdayExcerpt: cleanYesterday.slice(0, 180),
  };
}

export function buildYesterdayRecordIndex(
  yesterdaySnapshot: DailyBedSnapshot | null
): Map<string, BedOccupancyRecord> {
  const map = new Map<string, BedOccupancyRecord>();
  if (!yesterdaySnapshot) return map;
  for (const r of yesterdaySnapshot.coreInpatients) {
    const normName = normalizePatientName(r.patientName);
    const adm = (r.admissionDateNormalized || r.admissionDateRaw || '').trim();
    const bed = (r.bedNumber || '').trim().toLowerCase();
    if (normName && adm && !map.has(`na:${normName}|${adm}`)) {
      map.set(`na:${normName}|${adm}`, r);
    }
    if (normName && bed && !map.has(`nb:${normName}|${bed}`)) {
      map.set(`nb:${normName}|${bed}`, r);
    }
    if (normName && !map.has(`n:${normName}`)) {
      map.set(`n:${normName}`, r);
    }
  }
  return map;
}

export function findYesterdayRecordMatch(
  record: BedOccupancyRecord,
  yesterdayMap: Map<string, BedOccupancyRecord>
): BedOccupancyRecord | null {
  if (yesterdayMap.size === 0) return null;
  const normName = normalizePatientName(record.patientName);
  const adm = (record.admissionDateNormalized || record.admissionDateRaw || '').trim();
  const bed = (record.bedNumber || '').trim().toLowerCase();
  if (normName && adm) {
    const hit = yesterdayMap.get(`na:${normName}|${adm}`);
    if (hit) return hit;
  }
  if (normName && bed) {
    const hit = yesterdayMap.get(`nb:${normName}|${bed}`);
    if (hit) return hit;
  }
  if (normName) {
    const hit = yesterdayMap.get(`n:${normName}`);
    if (hit) return hit;
  }
  return null;
}

// ============================================================================
// CLINICAL CONDITION COMPATIBILITY CHECK ENGINE
// ============================================================================

interface OrganDomainRule {
  id: string;
  labelEn: string;
  labelAr: string;
  icdPrefixRe: RegExp;
  diagRe: RegExp;
  noteStrongRe: RegExp;
}

const CLINICAL_DOMAIN_RULES: OrganDomainRule[] = [
  {
    id: 'cardiac',
    labelEn: 'Cardiac / Coronary',
    labelAr: 'قلبي / شرايين تاجية',
    icdPrefixRe: /^I(?:2[0-5]|4[2-9]|50)/i,
    diagRe: /\b(heart failure|chf|myocardial infarction|stemi|nstemi|angina|acs|coronary|atrial fibrillation|arrhythmia|cardiomyopathy)\b/i,
    noteStrongRe: /\b(heart failure|chf|ef\s*\d|stemi|nstemi|angina|coronary|cabg|pci|troponin|cardiac|diuretic|euvolemic|atrial fib)\b/i,
  },
  {
    id: 'respiratory',
    labelEn: 'Respiratory / Pulmonary',
    labelAr: 'تنفسي / رئوي',
    icdPrefixRe: /^J(?:1[2-8]|4[0-7]|8[0-6]|9[0-6])/i,
    diagRe: /\b(pneumonia|respiratory failure|copd|asthma|bronchitis|pleural effusion|ards|pulmonary edema|pneumothorax)\b/i,
    noteStrongRe: /\b(pneumonia|ventilat|intubat|fio2|abg|respiratory|copd|asthma|bronchospasm|oxygen|spo2|weaning|bipap|cpap|pulmonary)\b/i,
  },
  {
    id: 'orthopedic',
    labelEn: 'Orthopedic / Fracture',
    labelAr: 'عظام / كسور',
    icdPrefixRe: /^(?:S[4-9]|M1[5-9]|M8)/i,
    diagRe: /\b(fracture|femoral|femur|tibia|humerus|hip|knee|arthroplasty|hemiarthroplasty|orif|orthopedic|dislocation|spine)\b/i,
    noteStrongRe: /\b(fracture|hip|femur|femoral|tibia|knee|arthroplasty|hemiarthroplasty|orif|ortho|mobiliz|physio|cast|splint|weight.?bearing)\b/i,
  },
  {
    id: 'gi_biliary',
    labelEn: 'GI / Hepatobiliary',
    labelAr: 'جهاز هضمي / مرارة',
    icdPrefixRe: /^K(?:2[5-9]|3[5-8]|5[0-9]|7[0-7]|8[0-7])/i,
    diagRe: /\b(gallbladder|cholecystitis|gallstone|appendicitis|pancreatitis|bowel obstruction|hernia|gi bleed|cirrhosis|hepatitis|cholecystectomy|peptic ulcer)\b/i,
    noteStrongRe: /\b(gallbladder|cholecyst|appendic|pancreat|abdomen|abdominal|bowel|hernia|laparoscop|oral fluids|diet|nausea|melena|hematemesis|liver|bilirubin)\b/i,
  },
  {
    id: 'renal_urology',
    labelEn: 'Renal / Urology',
    labelAr: 'كلى / مسالك بولية',
    icdPrefixRe: /^N(?:0[0-9]|1[0-9]|2[0-3]|3[0-9])/i,
    diagRe: /\b(pyelonephritis|uti|urinary tract|renal failure|aki|ckd|nephrolithiasis|kidney stone|hydronephrosis|urosepsis)\b/i,
    noteStrongRe: /\b(pyelonephritis|uti|urinary|urine|renal|creatinine|kidney|flank pain|foley|hydronephrosis|urolog)\b/i,
  },
  {
    id: 'obstetric',
    labelEn: 'Obstetric / Maternal',
    labelAr: 'ولادة / نساء وتوليد',
    icdPrefixRe: /^O\d/i,
    diagRe: /\b(pregnancy|cesarean|c-section|preeclampsia|eclampsia|labor|delivery|gestation|postpartum|obstetric)\b/i,
    noteStrongRe: /\b(pregnan|cesarean|c-section|fetal|ctg|uterus|fundal|lochia|labor|delivery|postpartum|obstetric|gestation)\b/i,
  },
  {
    id: 'neurology',
    labelEn: 'Neurology / Stroke',
    labelAr: 'أعصاب / جلطة دماغية',
    icdPrefixRe: /^(?:I6[0-9]|G4[0-5])/i,
    diagRe: /\b(stroke|cva|cerebral infarction|intracranial hemorrhage|seizure|epilepsy|meningitis|encephalopathy|tia)\b/i,
    noteStrongRe: /\b(stroke|cva|gcs|neuro|hemiparesis|aphasia|seizure|ct brain|mri brain|pupils|weakness|nihss)\b/i,
  },
];

const HIGH_RISK_VTE_DIAGNOSIS_RE =
  /\b(fracture|femoral|hip|arthroplasty|hemiarthroplasty|sepsis|septic|stroke|cva|cancer|carcinoma|malignan|tumor|heart failure|chf|respiratory failure|ards|pneumonia|trauma|embolism|dvt|thrombosis|laparotom|major surgery|cabg)\b/i;

const CRITICAL_CARE_UNIT_RE = /\b(icu|ccu|sicu|micu|picu|critical care|intensive care)\b/i;

const POSTOP_NOTE_CUE_RE =
  /\b(post[\s-]?op|pod\s*\d|surgery|surgical|operat|procedure|wound|incision|dressing|drain|laparoscop|arthroplasty|cholecystectomy|appendectomy|cesarean|hemostasis|mobiliz|physio|stump|sutur|staple|جراح|عملية|جرح)\b/i;

const VTE_BLEED_OR_MECH_CUE_RE =
  /\b(bleed|hemorrhage|haemorrhage|thrombocytopen|contraindicat|held|hold anticoag|mechanical|ipc|scd|stocking|compression|early ambulation|ambulat|نزيف|ميكانيك)\b/i;

export function evaluateConditionCompatibility(
  record: BedOccupancyRecord
): ConditionCompatibilityResult {
  const flags: CompatibilityFlag[] = [];
  const df = record.documentationFields;

  const icdCode = (record.icd10 || '').trim();
  const drgDiag = (record.drgDiagnosis || '').trim();
  const diagHistory = (df.diagnosisHistory || '').trim();
  const diagCombined = [icdCode, drgDiag, diagHistory].filter(Boolean).join(' ');
  const ops = (df.operations || '').trim();
  const orNotes = (df.orNotes || '').trim();
  const handover = (df.handOver || '').trim();
  const progressNotes = (df.progressNotes || '').trim();
  const meds = (df.medicationNames || '').trim();
  const vteSummary = (df.vteSummary || '').trim();
  const vteData = (df.vteData || '').trim();
  const unitText = `${record.specialty || ''} ${record.bedNumber || ''}`;

  const isCriticalCare = CRITICAL_CARE_UNIT_RE.test(unitText);
  const hasOperation = Boolean(ops);
  const isHighRiskDiagnosis = HIGH_RISK_VTE_DIAGNOSIS_RE.test(diagCombined);

  const vteInsight = parseVteSummary(vteSummary || vteData);
  const medsInsight = parseMedicationsInsight(meds);

  // 1. High-risk clinical condition / ICU / Surgery paired with Low or Very Low VTE Score
  const isVeryLowOrLowVte =
    vteInsight.hasData &&
    (vteInsight.riskLevel === 'Low' ||
      /very\s*low/i.test(`${vteSummary} ${vteData}`) ||
      (vteInsight.score !== null && vteInsight.score <= 1));

  if (isVeryLowOrLowVte && (isCriticalCare || hasOperation || isHighRiskDiagnosis)) {
    const driver = isCriticalCare
      ? `Critical Care (${record.specialty || record.bedNumber})`
      : hasOperation
      ? `Surgery (${ops.slice(0, 48)})`
      : `High-risk diagnosis (${drgDiag || icdCode})`;
    flags.push({
      code: 'vte_risk_underestimated',
      severity: 'high',
      titleEn: 'VTE Risk Underestimated vs. Clinical Condition',
      titleAr: 'تقدير خطورة VTE منخفض ولا يتوافق مع الحالة السريرية',
      detailEn: `Patient has ${driver}, but VTE assessment is marked "${vteInsight.riskLevel || 'Low'}"${
        vteInsight.score !== null ? ` (Score ${vteInsight.score})` : ''
      }. Re-verify Caprini/Padua scoring.`,
      detailAr: `الحالة تشير إلى (${driver}) بينما تقييم VTE مسجل كخطورة منخفضة${
        vteInsight.score !== null ? ` (الدرجة ${vteInsight.score})` : ''
      }. يرجى مراجعة التقييم.`,
      affectedFields: ['diagnosis', 'vte_summary', 'vte_data', 'operations'],
    });
  }

  // 2. High / Very High VTE Risk without documented anticoagulant in Medication Names
  const isHighOrVeryHighVte =
    vteInsight.hasData &&
    (vteInsight.riskLevel === 'High' || vteInsight.riskLevel === 'Very High');

  const notesAll = `${handover} ${progressNotes} ${vteSummary} ${vteData}`;
  if (
    isHighOrVeryHighVte &&
    meds &&
    !medsInsight.hasAnticoagulant &&
    !VTE_BLEED_OR_MECH_CUE_RE.test(notesAll)
  ) {
    flags.push({
      code: 'vte_prophylaxis_missing',
      severity: 'medium',
      titleEn: 'High VTE Risk Without Anticoagulant in Medications',
      titleAr: 'خطورة VTE عالية دون مضاد تخثر في قائمة الأدوية',
      detailEn: `VTE is classified "${vteInsight.riskLevel}"${
        vteInsight.score !== null ? ` (Score ${vteInsight.score})` : ''
      }, but Medication Names (${meds.slice(0, 70)}) shows no anticoagulant and no documented bleeding contraindication.`,
      detailAr: `تصنيف VTE هو (${vteInsight.riskLevel}) بينما قائمة الأدوية لا تتضمن مضاد تخثر ولا يوجد مانع طبي موثّق في الملاحظات.`,
      affectedFields: ['vte_summary', 'medication_names', 'handover'],
    });
  }

  // 3. Surgical Procedure Missing Post-Op Documentation / Mention
  if (hasOperation) {
    if (!orNotes) {
      flags.push({
        code: 'postop_notes_missing',
        severity: 'high',
        titleEn: 'Operation Logged Without OR Notes',
        titleAr: 'عملية جراحية مسجلة بدون تقرير عملية (OR Notes)',
        detailEn: `Operations lists "${ops.slice(0, 70)}", but OR Notes is blank.`,
        detailAr: `تم تسجيل العملية (${ops.slice(0, 70)}) بينما عمود OR Notes فارغ.`,
        affectedFields: ['operations', 'or_notes', 'diagnosis'],
      });
    } else if (
      (record.sourceLos === null || record.sourceLos >= 1) &&
      (handover || progressNotes) &&
      !POSTOP_NOTE_CUE_RE.test(`${handover} ${progressNotes}`)
    ) {
      flags.push({
        code: 'postop_notes_missing',
        severity: 'medium',
        titleEn: 'Daily Notes Lack Post-Op Follow-Up Reference',
        titleAr: 'الملاحظات اليومية لا تتضمن متابعة ما بعد العملية',
        detailEn: `Patient underwent "${ops.slice(0, 60)}", yet HandOver and PrograssNotes contain no post-operative status, wound, or procedure mention.`,
        detailAr: `خضع المريض لعملية (${ops.slice(0, 60)})، لكن التسليم وملاحظات التقدم لا تذكر حالة ما بعد العملية أو الجرح.`,
        affectedFields: ['operations', 'handover', 'progress_notes'],
      });
    }
  }

  // 4. HandOver / Diagnosis Organ-System Contradiction
  if ((icdCode || drgDiag) && (handover || progressNotes)) {
    const diagDomains = CLINICAL_DOMAIN_RULES.filter(
      (rule) =>
        (icdCode && rule.icdPrefixRe.test(icdCode)) ||
        (diagCombined && rule.diagRe.test(diagCombined))
    );
    const noteText = `${handover} ${progressNotes}`;
    const noteDomains = CLINICAL_DOMAIN_RULES.filter((rule) => rule.noteStrongRe.test(noteText));

    if (diagDomains.length > 0 && noteDomains.length > 0) {
      const diagIds = new Set(diagDomains.map((d) => d.id));
      const hasAnyOverlap = noteDomains.some((nd) => diagIds.has(nd.id));
      if (!hasAnyOverlap) {
        const expectedLabel = diagDomains.map((d) => d.labelEn).join(' / ');
        const foundLabel = noteDomains.map((d) => d.labelEn).join(' / ');
        flags.push({
          code: 'handover_diagnosis_mismatch',
          severity: 'high',
          titleEn: 'HandOver / Notes Diverge from Coded Diagnosis',
          titleAr: 'تعارض بين التشخيص المرمّز ومحتوى التسليم السريري',
          detailEn: `Coded diagnosis (${[icdCode, drgDiag].filter(Boolean).join(' — ')}) maps to ${expectedLabel}, while daily notes reference ${foundLabel} with no mention of the primary diagnosis.`,
          detailAr: `التشخيص المرمّز يشير إلى (${diagDomains.map((d) => d.labelAr).join(' / ')}) بينما الملاحظات اليومية تصف (${noteDomains.map((d) => d.labelAr).join(' / ')}) دون ذكر التشخيص الرئيسي.`,
          affectedFields: ['diagnosis', 'handover', 'progress_notes'],
        });
      }
    }
  }

  const hasHigh = flags.some((f) => f.severity === 'high');
  const status: ConditionCompatibilityResult['status'] =
    flags.length === 0 ? 'compatible' : hasHigh ? 'mismatch' : 'warning';

  return { status, flags };
}
