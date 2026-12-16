import {
  BedOccupancyRecord,
  HospitalImportBatch,
  RecordExclusionCategory,
} from '../types/models';
import {
  cleanEntityLabel,
  getEffectiveExclusionCategory,
  normalizePatientName,
} from './hospitalImportEngine';

export type DocAuditCategoryId =
  | 'initial_assessment'
  | 'vte'
  | 'handover'
  | 'progress_notes'
  | 'operative_notes'
  | 'diagnosis'
  | 'medications'
  | 'nutrition';

export type DocAuditStatus = 'complete' | 'blank' | 'not_applicable';

export interface DocAuditCategoryMeta {
  id: DocAuditCategoryId;
  labelEn: string;
  labelAr: string;
  columnsEn: string;
  columnsAr: string;
  ruleEn: string;
  ruleAr: string;
}

export const DOC_AUDIT_CATEGORIES: DocAuditCategoryMeta[] = [
  {
    id: 'initial_assessment',
    labelEn: 'Initial Assessment',
    labelAr: 'التقييم الأولي',
    columnsEn: 'Intial Assessment',
    columnsAr: 'Intial Assessment',
    ruleEn: 'Required for all core inpatient admissions.',
    ruleAr: 'مطلوب لجميع حالات التنويم الأساسية.',
  },
  {
    id: 'vte',
    labelEn: 'VTE Assessment',
    labelAr: 'تقييم الجلطات (VTE)',
    columnsEn: 'VTE DATA & VTE Summary',
    columnsAr: 'VTE DATA و VTE Summary',
    ruleEn: 'Complete when VTE DATA or VTE Summary is documented.',
    ruleAr: 'مكتمل عند توثيق VTE DATA أو VTE Summary.',
  },
  {
    id: 'handover',
    labelEn: 'Handover',
    labelAr: 'التسليم السريري (Handover)',
    columnsEn: 'HandOver & HandOver Creation Date',
    columnsAr: 'HandOver و HandOver Creation Date',
    ruleEn: 'Complete when HandOver note or HandOver Creation Date is documented.',
    ruleAr: 'مكتمل عند توثيق ملاحظة التسليم أو تاريخ إنشاء التسليم.',
  },
  {
    id: 'progress_notes',
    labelEn: 'Progress Notes',
    labelAr: 'ملاحظات التقدم اليومية',
    columnsEn: 'PrograssNotes',
    columnsAr: 'PrograssNotes',
    ruleEn: 'Required daily inpatient clinical progress documentation.',
    ruleAr: 'مطلوب التوثيق اليومي لتقدم الحالة السريرية للمنومين.',
  },
  {
    id: 'operative_notes',
    labelEn: 'Operative Notes',
    labelAr: 'تقارير العمليات (OR Notes)',
    columnsEn: 'OR Notes (Surgical Cases Only)',
    columnsAr: 'OR Notes (للحالات الجراحية فقط)',
    ruleEn: 'Marked Not Applicable and excluded from denominator whenever Operations is blank.',
    ruleAr: 'يُصنف غير منطبق ويُستبعد من المقام عندما يكون حقل العمليات فارغاً.',
  },
  {
    id: 'diagnosis',
    labelEn: 'Diagnosis',
    labelAr: 'التشخيص (ICD-10 / DRG)',
    columnsEn: 'ICD-10 & DRG Diagnosis',
    columnsAr: 'ICD-10 و DRG Diagnosis',
    ruleEn: 'Complete when ICD-10 or DRG Diagnosis is documented.',
    ruleAr: 'مكتمل عند توثيق رمز ICD-10 أو تشخيص DRG.',
  },
  {
    id: 'medications',
    labelEn: 'Medications',
    labelAr: 'الأدوية (Medications)',
    columnsEn: 'Medication Names',
    columnsAr: 'Medication Names',
    ruleEn: 'Complete when active inpatient Medication Names are documented.',
    ruleAr: 'مكتمل عند توثيق أسماء الأدوية الفعالة للمنوم.',
  },
  {
    id: 'nutrition',
    labelEn: 'Nutrition',
    labelAr: 'التغذية السريرية (Nutrition)',
    columnsEn: 'Nutration',
    columnsAr: 'Nutration',
    ruleEn: 'Complete when nutritional screening/diet order is documented.',
    ruleAr: 'مكتمل عند توثيق التقييم أو النظام الغذائي.',
  },
];

/**
 * Determines whether a core inpatient Bed Occupancy row is on its Admission Day:
 * - `LOS = 0` (sourceLos !== null && sourceLos <= 0), OR
 * - `Admission Date` equals the report/snapshot date (`YYYY-MM-DD`).
 * Per clinical governance rules, HandOver and PrograssNotes are daily AFTER admission day (LOS >= 1)
 * and must be marked `Not Applicable (Admission Day)` and excluded from denominators on Day 0.
 */
export function isAdmissionDayRecord(
  r: BedOccupancyRecord,
  reportDate?: string
): boolean {
  if (r.sourceLos !== null && Number.isFinite(r.sourceLos) && r.sourceLos <= 0) {
    return true;
  }
  const admDay = (r.admissionDateNormalized || '').slice(0, 10);
  const refDay = (reportDate || r.censusDate || '').slice(0, 10);
  if (admDay && refDay && admDay.length === 10 && refDay.length === 10 && admDay === refDay) {
    return true;
  }
  return false;
}

export function evaluateDocCategoryStatus(
  r: BedOccupancyRecord,
  categoryId: DocAuditCategoryId,
  reportDate?: string
): DocAuditStatus {
  const f = r.documentationFields;
  switch (categoryId) {
    case 'initial_assessment':
      return f.initialAssessment?.trim() ? 'complete' : 'blank';
    case 'vte':
      return f.vteData?.trim() || f.vteSummary?.trim() ? 'complete' : 'blank';
    case 'handover': {
      if (isAdmissionDayRecord(r, reportDate)) return 'not_applicable';
      return f.handOver?.trim() || f.handOverCreationDate?.trim() ? 'complete' : 'blank';
    }
    case 'progress_notes': {
      if (isAdmissionDayRecord(r, reportDate)) return 'not_applicable';
      return f.progressNotes?.trim() ? 'complete' : 'blank';
    }
    case 'operative_notes': {
      if (!f.operations?.trim()) return 'not_applicable';
      return f.orNotes?.trim() ? 'complete' : 'blank';
    }
    case 'diagnosis':
      return r.icd10?.trim() || r.drgDiagnosis?.trim() ? 'complete' : 'blank';
    case 'medications':
      return f.medicationNames?.trim() ? 'complete' : 'blank';
    case 'nutrition':
      return f.nutrition?.trim() ? 'complete' : 'blank';
  }
}

export function getCleanedBedRecord(r: BedOccupancyRecord): BedOccupancyRecord {
  return {
    ...r,
    bedNumber: cleanEntityLabel(r.bedNumber),
    patientName: cleanEntityLabel(r.patientName),
    specialty: cleanEntityLabel(r.specialty),
    treatingPhysicianName: cleanEntityLabel(r.treatingPhysicianName),
  };
}

export interface DailyBedSnapshot {
  date: string; // YYYY-MM-DD
  batchId: string;
  fileName: string;
  uploadedAt: string;
  coreInpatients: BedOccupancyRecord[];
  excludedRecords: Array<{
    record: BedOccupancyRecord;
    reason: RecordExclusionCategory;
  }>;
}

/**
 * Organizes Bed Occupancy uploads into clean dated daily snapshots (one latest snapshot per date).
 * Strictly separates Core Inpatients from Home Care, Dialysis, ER, Outpatient, Pharmacy,
 * Cafeteria, and Test/Dummy rows.
 */
export function buildDailyBedSnapshots(
  bedRecords: BedOccupancyRecord[],
  batches: HospitalImportBatch[]
): DailyBedSnapshot[] {
  // batches are stored newest-first; map batchId -> metadata & recency order
  const batchMap = new Map<string, { batch: HospitalImportBatch; order: number }>();
  batches.forEach((b, idx) => {
    if (b.reportType === 'bed_occupancy') {
      batchMap.set(b.id, { batch: b, order: idx });
    }
  });

  // Group records by censusDate -> batchId
  const byDateBatch = new Map<string, Map<string, BedOccupancyRecord[]>>();
  for (const rawRec of bedRecords) {
    const rec = getCleanedBedRecord(rawRec);
    const dateKey = rec.censusDate || 'Unspecified';
    if (!byDateBatch.has(dateKey)) byDateBatch.set(dateKey, new Map());
    const bMap = byDateBatch.get(dateKey)!;
    if (!bMap.has(rec.batchId)) bMap.set(rec.batchId, []);
    bMap.get(rec.batchId)!.push(rec);
  }

  const snapshots: DailyBedSnapshot[] = [];

  for (const [date, bMap] of byDateBatch.entries()) {
    // Pick the most recently uploaded batch for this date
    let chosenBatchId = '';
    let bestOrder = Number.POSITIVE_INFINITY;
    for (const bId of bMap.keys()) {
      const info = batchMap.get(bId);
      const ord = info ? info.order : Number.MAX_SAFE_INTEGER;
      if (ord < bestOrder || !chosenBatchId) {
        bestOrder = ord;
        chosenBatchId = bId;
      }
    }

    const rows = bMap.get(chosenBatchId) || [];
    const batchMeta = batchMap.get(chosenBatchId)?.batch;
    const coreInpatients: BedOccupancyRecord[] = [];
    const excludedRecords: Array<{
      record: BedOccupancyRecord;
      reason: RecordExclusionCategory;
    }> = [];

    for (const r of rows) {
      const reason = getEffectiveExclusionCategory(r);
      if (reason === 'inpatient') {
        coreInpatients.push(r);
      } else {
        excludedRecords.push({ record: r, reason });
      }
    }

    snapshots.push({
      date,
      batchId: chosenBatchId,
      fileName: batchMeta?.fileName || `Snapshot ${date}`,
      uploadedAt: batchMeta?.uploadedAt || date,
      coreInpatients,
      excludedRecords,
    });
  }

  return snapshots.sort((a, b) => b.date.localeCompare(a.date));
}

export interface CategorySpecialtyBreakdown {
  specialty: string;
  eligibleCount: number;
  completeCount: number;
  blankCount: number;
  compliancePct: number | null;
}

export interface CategoryPhysicianBreakdown {
  physician: string;
  specialty: string;
  eligibleCount: number;
  completeCount: number;
  blankCount: number;
  compliancePct: number | null;
}

export interface CategoryAuditScorecard {
  meta: DocAuditCategoryMeta;
  eligibleCount: number;
  notApplicableCount: number;
  completeCount: number;
  blankCount: number;
  compliancePct: number | null;
  blankPct: number | null;
  bySpecialty: CategorySpecialtyBreakdown[];
  byPhysician: CategoryPhysicianBreakdown[];
  missingRecords: BedOccupancyRecord[];
}

/**
 * Audits each of the 8 documentation categories individually on Core Inpatient records ONLY.
 * Excludes Not Applicable rows (e.g., non-surgical OR Notes) from every denominator.
 */
export function computeCategoryAuditScorecards(
  coreInpatients: BedOccupancyRecord[],
  reportDate?: string
): Record<DocAuditCategoryId, CategoryAuditScorecard> {
  const result = {} as Record<DocAuditCategoryId, CategoryAuditScorecard>;

  for (const meta of DOC_AUDIT_CATEGORIES) {
    let eligibleCount = 0;
    let notApplicableCount = 0;
    let completeCount = 0;
    let blankCount = 0;

    const specMap = new Map<
      string,
      { specialty: string; eligibleCount: number; completeCount: number; blankCount: number }
    >();
    const phyMap = new Map<
      string,
      {
        physician: string;
        specialty: string;
        eligibleCount: number;
        completeCount: number;
        blankCount: number;
      }
    >();
    const missingRecords: BedOccupancyRecord[] = [];

    for (const r of coreInpatients) {
      const status = evaluateDocCategoryStatus(r, meta.id, reportDate);
      if (status === 'not_applicable') {
        notApplicableCount++;
        continue;
      }

      eligibleCount++;
      const spec = cleanEntityLabel(r.specialty) || 'Unspecified';
      const phy = cleanEntityLabel(r.treatingPhysicianName) || 'Unspecified';

      if (!specMap.has(spec)) {
        specMap.set(spec, {
          specialty: spec,
          eligibleCount: 0,
          completeCount: 0,
          blankCount: 0,
        });
      }
      const sEntry = specMap.get(spec)!;
      sEntry.eligibleCount++;

      if (!phyMap.has(phy)) {
        phyMap.set(phy, {
          physician: phy,
          specialty: spec,
          eligibleCount: 0,
          completeCount: 0,
          blankCount: 0,
        });
      }
      const pEntry = phyMap.get(phy)!;
      pEntry.eligibleCount++;

      if (status === 'complete') {
        completeCount++;
        sEntry.completeCount++;
        pEntry.completeCount++;
      } else {
        blankCount++;
        sEntry.blankCount++;
        pEntry.blankCount++;
        missingRecords.push(r);
      }
    }

    const bySpecialty: CategorySpecialtyBreakdown[] = Array.from(specMap.values())
      .map((s) => ({
        ...s,
        compliancePct: s.eligibleCount > 0 ? (s.completeCount / s.eligibleCount) * 100 : null,
      }))
      .sort((a, b) => {
        const pa = a.compliancePct ?? 101;
        const pb = b.compliancePct ?? 101;
        return pa - pb || b.blankCount - a.blankCount || a.specialty.localeCompare(b.specialty);
      });

    const byPhysician: CategoryPhysicianBreakdown[] = Array.from(phyMap.values())
      .map((p) => ({
        ...p,
        compliancePct: p.eligibleCount > 0 ? (p.completeCount / p.eligibleCount) * 100 : null,
      }))
      .sort((a, b) => {
        const pa = a.compliancePct ?? 101;
        const pb = b.compliancePct ?? 101;
        return pa - pb || b.blankCount - a.blankCount || a.physician.localeCompare(b.physician);
      });

    missingRecords.sort(
      (a, b) =>
        a.specialty.localeCompare(b.specialty) || a.bedNumber.localeCompare(b.bedNumber)
    );

    result[meta.id] = {
      meta,
      eligibleCount,
      notApplicableCount,
      completeCount,
      blankCount,
      compliancePct: eligibleCount > 0 ? (completeCount / eligibleCount) * 100 : null,
      blankPct: eligibleCount > 0 ? (blankCount / eligibleCount) * 100 : null,
      bySpecialty,
      byPhysician,
      missingRecords,
    };
  }

  return result;
}

// ============================================================================
// DAY-OVER-DAY COMPARISON ENGINE (TODAY VS. DAY BEFORE)
// ============================================================================

export interface CategoryDayOverDayDelta {
  meta: DocAuditCategoryMeta;
  todayEligible: number;
  todayComplete: number;
  todayPct: number | null;
  yesterdayEligible: number;
  yesterdayComplete: number;
  yesterdayPct: number | null;
  deltaPct: number | null;
}

export interface PatientGapTransition {
  bedNumber: string;
  patientName: string;
  specialty: string;
  physician: string;
  admissionDate: string;
  categories: DocAuditCategoryId[];
}

export interface PhysicianDayOverDayRow {
  physician: string;
  specialty: string;
  todayPatients: number;
  todayEligibleDocs: number;
  todayCompleteDocs: number;
  todayPendingDocs: number;
  todayCompletionPct: number | null;
  yesterdayPatients: number;
  yesterdayEligibleDocs: number;
  yesterdayCompleteDocs: number;
  yesterdayPendingDocs: number;
  yesterdayCompletionPct: number | null;
  deltaPct: number | null;
  pendingDelta: number;
}

export interface DayOverDayComparisonResult {
  todayDate: string;
  yesterdayDate: string;
  todayInpatientCount: number;
  yesterdayInpatientCount: number;
  carriedOverPatientCount: number;
  categoryDeltas: CategoryDayOverDayDelta[];
  resolvedGaps: PatientGapTransition[];
  persistentDeficiencies: PatientGapTransition[];
  physicianComparison: PhysicianDayOverDayRow[];
  topDocumenters: PhysicianDayOverDayRow[];
  lowestDocumenters: PhysicianDayOverDayRow[];
}

function findMatchingYesterdayPatient(
  todayRec: BedOccupancyRecord,
  yesterdayRecords: BedOccupancyRecord[],
  usedYesterdayIds: Set<string>
): BedOccupancyRecord | null {
  const todayNormName = normalizePatientName(todayRec.patientName);
  const todayBed = todayRec.bedNumber.replace(/\s+/g, '').toUpperCase();
  const todayAdm = todayRec.admissionDateNormalized?.slice(0, 10) || '';

  // 1. Exact normalized patient name match
  if (todayNormName) {
    const byName = yesterdayRecords.find(
      (y) =>
        !usedYesterdayIds.has(y.id) &&
        normalizePatientName(y.patientName) === todayNormName
    );
    if (byName) return byName;
  }

  // 2. Fallback: Same Bed# + same Admission Date
  if (todayBed && todayAdm) {
    const byBedAdm = yesterdayRecords.find(
      (y) =>
        !usedYesterdayIds.has(y.id) &&
        y.bedNumber.replace(/\s+/g, '').toUpperCase() === todayBed &&
        (y.admissionDateNormalized?.slice(0, 10) || '') === todayAdm
    );
    if (byBedAdm) return byBedAdm;
  }

  return null;
}

export function computeDayOverDayComparison(
  todaySnapshot: DailyBedSnapshot,
  yesterdaySnapshot: DailyBedSnapshot
): DayOverDayComparisonResult {
  const todayCards = computeCategoryAuditScorecards(
    todaySnapshot.coreInpatients,
    todaySnapshot.date
  );
  const yesterdayCards = computeCategoryAuditScorecards(
    yesterdaySnapshot.coreInpatients,
    yesterdaySnapshot.date
  );

  const categoryDeltas: CategoryDayOverDayDelta[] = DOC_AUDIT_CATEGORIES.map((meta) => {
    const tCard = todayCards[meta.id];
    const yCard = yesterdayCards[meta.id];
    const deltaPct =
      tCard.compliancePct !== null && yCard.compliancePct !== null
        ? tCard.compliancePct - yCard.compliancePct
        : null;
    return {
      meta,
      todayEligible: tCard.eligibleCount,
      todayComplete: tCard.completeCount,
      todayPct: tCard.compliancePct,
      yesterdayEligible: yCard.eligibleCount,
      yesterdayComplete: yCard.completeCount,
      yesterdayPct: yCard.compliancePct,
      deltaPct,
    };
  });

  // Track carried-over patients for Resolved Gaps vs Persistent Deficiencies (2+ consecutive days)
  const usedYesterday = new Set<string>();
  const resolvedGaps: PatientGapTransition[] = [];
  const persistentDeficiencies: PatientGapTransition[] = [];
  let carriedOverPatientCount = 0;

  for (const tRec of todaySnapshot.coreInpatients) {
    const yRec = findMatchingYesterdayPatient(
      tRec,
      yesterdaySnapshot.coreInpatients,
      usedYesterday
    );
    if (!yRec) continue;
    usedYesterday.add(yRec.id);
    carriedOverPatientCount++;

    const resolvedCats: DocAuditCategoryId[] = [];
    const persistentCats: DocAuditCategoryId[] = [];

    for (const meta of DOC_AUDIT_CATEGORIES) {
      const yStatus = evaluateDocCategoryStatus(yRec, meta.id, yesterdaySnapshot.date);
      const tStatus = evaluateDocCategoryStatus(tRec, meta.id, todaySnapshot.date);
      if (yStatus === 'blank' && tStatus === 'complete') {
        resolvedCats.push(meta.id);
      } else if (yStatus === 'blank' && tStatus === 'blank') {
        persistentCats.push(meta.id);
      }
    }

    if (resolvedCats.length > 0) {
      resolvedGaps.push({
        bedNumber: tRec.bedNumber,
        patientName: tRec.patientName,
        specialty: tRec.specialty,
        physician: tRec.treatingPhysicianName,
        admissionDate: tRec.admissionDateNormalized || tRec.admissionDateRaw,
        categories: resolvedCats,
      });
    }

    if (persistentCats.length > 0) {
      persistentDeficiencies.push({
        bedNumber: tRec.bedNumber,
        patientName: tRec.patientName,
        specialty: tRec.specialty,
        physician: tRec.treatingPhysicianName,
        admissionDate: tRec.admissionDateNormalized || tRec.admissionDateRaw,
        categories: persistentCats,
      });
    }
  }

  // Physician Day-over-Day totals across all 8 applicable categories (excluding Not Applicable)
  const phyMap = new Map<
    string,
    {
      physician: string;
      specialty: string;
      todayPatients: number;
      todayEligibleDocs: number;
      todayCompleteDocs: number;
      todayPendingDocs: number;
      yesterdayPatients: number;
      yesterdayEligibleDocs: number;
      yesterdayCompleteDocs: number;
      yesterdayPendingDocs: number;
    }
  >();

  const ensurePhy = (rawPhy: string, rawSpec: string) => {
    const phy = cleanEntityLabel(rawPhy) || 'Unspecified';
    const spec = cleanEntityLabel(rawSpec) || 'Unspecified';
    if (!phyMap.has(phy)) {
      phyMap.set(phy, {
        physician: phy,
        specialty: spec,
        todayPatients: 0,
        todayEligibleDocs: 0,
        todayCompleteDocs: 0,
        todayPendingDocs: 0,
        yesterdayPatients: 0,
        yesterdayEligibleDocs: 0,
        yesterdayCompleteDocs: 0,
        yesterdayPendingDocs: 0,
      });
    }
    return phyMap.get(phy)!;
  };

  for (const r of todaySnapshot.coreInpatients) {
    const p = ensurePhy(r.treatingPhysicianName, r.specialty);
    p.todayPatients++;
    for (const meta of DOC_AUDIT_CATEGORIES) {
      const st = evaluateDocCategoryStatus(r, meta.id, todaySnapshot.date);
      if (st === 'not_applicable') continue;
      p.todayEligibleDocs++;
      if (st === 'complete') p.todayCompleteDocs++;
      else p.todayPendingDocs++;
    }
  }

  for (const r of yesterdaySnapshot.coreInpatients) {
    const p = ensurePhy(r.treatingPhysicianName, r.specialty);
    p.yesterdayPatients++;
    for (const meta of DOC_AUDIT_CATEGORIES) {
      const st = evaluateDocCategoryStatus(r, meta.id, yesterdaySnapshot.date);
      if (st === 'not_applicable') continue;
      p.yesterdayEligibleDocs++;
      if (st === 'complete') p.yesterdayCompleteDocs++;
      else p.yesterdayPendingDocs++;
    }
  }

  const physicianComparison: PhysicianDayOverDayRow[] = Array.from(phyMap.values())
    .map((p) => {
      const todayCompletionPct =
        p.todayEligibleDocs > 0 ? (p.todayCompleteDocs / p.todayEligibleDocs) * 100 : null;
      const yesterdayCompletionPct =
        p.yesterdayEligibleDocs > 0
          ? (p.yesterdayCompleteDocs / p.yesterdayEligibleDocs) * 100
          : null;
      return {
        ...p,
        todayCompletionPct,
        yesterdayCompletionPct,
        deltaPct:
          todayCompletionPct !== null && yesterdayCompletionPct !== null
            ? todayCompletionPct - yesterdayCompletionPct
            : null,
        pendingDelta: p.todayPendingDocs - p.yesterdayPendingDocs,
      };
    })
    .sort((a, b) => (b.todayCompletionPct ?? -1) - (a.todayCompletionPct ?? -1));

  const activeTodayPhys = physicianComparison.filter((p) => p.todayPatients > 0);

  const topDocumenters = [...activeTodayPhys]
    .sort(
      (a, b) =>
        (b.todayCompletionPct ?? -1) - (a.todayCompletionPct ?? -1) ||
        b.todayEligibleDocs - a.todayEligibleDocs
    )
    .slice(0, 5);

  const lowestDocumenters = [...activeTodayPhys]
    .sort(
      (a, b) =>
        b.todayPendingDocs - a.todayPendingDocs ||
        (a.todayCompletionPct ?? 101) - (b.todayCompletionPct ?? 101)
    )
    .slice(0, 5);

  return {
    todayDate: todaySnapshot.date,
    yesterdayDate: yesterdaySnapshot.date,
    todayInpatientCount: todaySnapshot.coreInpatients.length,
    yesterdayInpatientCount: yesterdaySnapshot.coreInpatients.length,
    carriedOverPatientCount,
    categoryDeltas,
    resolvedGaps,
    persistentDeficiencies,
    physicianComparison,
    topDocumenters,
    lowestDocumenters,
  };
}
