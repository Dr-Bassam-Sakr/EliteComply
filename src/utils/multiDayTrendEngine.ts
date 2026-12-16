import { BedOccupancyRecord, HospitalImportBatch, VteStartRule } from '../types/models';
import { DailyBedSnapshot } from './bedOccupancyAuditEngine';
import {
  buildCanonicalEpisodeKey,
  classifyPatientStayAge,
  evaluateSingleBedField,
} from './bedFieldReviewEngine';

export const RETENTION_WINDOW_DAYS = 45;

export type DateSelectionPreset = 'latest' | '7d' | '14d' | '30d' | '45d' | 'all' | 'custom';

export interface DailyPaperMetricMap {
  completedDocs: number;
  eligibleDocs: number;
  missingDocs: number;
  compliancePct: number;
  completedDocsExclNew?: number;
  eligibleDocsExclNew?: number;
  compliancePctExclNew?: number | null;
  avgLos: number;
  initialAssessmentComplete: number;
  initialAssessmentEligible: number;
  vteComplete: number;
  vteEligible: number;
  handOverComplete: number;
  handOverEligible: number;
  progressNotesComplete: number;
  progressNotesEligible: number;
}

export interface DailyCloudSnapshotSummary {
  snapshotDate: string; // YYYY-MM-DD
  batchId: string;
  fileName: string;
  uploadedAtIso: string;
  totalRowsParsed: number;
  coreInpatientCount: number;
  excludedCount: number;
  chunkCount: number;
  patientKeys: string[];
  metricsNextDay: DailyPaperMetricMap;
  metricsAdmissionDay: DailyPaperMetricMap;
  source: 'cloud' | 'local';
}

export interface BedMovementMetrics {
  todayCensus: number;
  previousCensus: number;
  newAdmissions: number;
  dischargedCount: number;
  carriedOverCount: number;
  netChange: number;
}

export interface PaperDiffMetric {
  id: 'initial_assessment' | 'vte' | 'handover' | 'progress_notes';
  targetTabId: 'initial_assessment' | 'vte_data' | 'handover' | 'progress_notes';
  labelEn: string;
  labelAr: string;
  todayComplete: number;
  todayEligible: number;
  todayPct: number | null;
  previousComplete: number;
  previousEligible: number;
  previousPct: number | null;
  deltaPct: number | null;
  missingToday: number;
  missingDelta: number;
}

export interface DayToDayDiffReport {
  hasComparison: boolean;
  todayDate: string;
  previousDate: string | null;
  comparisonLabelEn: string;
  comparisonLabelAr: string;
  overallComplianceTodayPct: number | null;
  overallCompliancePrevPct: number | null;
  overallComplianceDeltaPct: number | null;
  completedDocsToday: number;
  eligibleDocsToday: number;
  missingDocsToday: number;
  missingDocsPrev: number;
  missingDocsDelta: number;
  avgLosToday: number | null;
  avgLosPrev: number | null;
  avgLosDelta: number | null;
  bedMovement: BedMovementMetrics;
  keyPapers: PaperDiffMetric[];
}

export interface MultiDayTrendPoint {
  date: string;
  shortLabel: string;
  coreCensus: number;
  newAdmissions: number | null;
  dischargedCount: number | null;
  netBedChange: number | null;
  overallCompliancePct: number;
  completedDocs: number;
  eligibleDocs: number;
  missingDocs: number;
  avgLos: number;
  initialAssessmentPct: number | null;
  vtePct: number | null;
  handOverPct: number | null;
  progressNotesPct: number | null;
  initialAssessmentRatio: string;
  vteRatio: string;
  handOverRatio: string;
  progressNotesRatio: string;
}

/**
 * Safely shifts a YYYY-MM-DD date string by deltaDays using UTC to avoid DST drift.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns the inclusive oldest YYYY-MM-DD allowed under the rolling 45-day policy.
 * Anchor is the newest date between today (UTC) and the latest uploaded snapshot date.
 */
export function computeRetentionCutoffDate(
  latestUploadedDate?: string | null,
  retentionDays: number = RETENTION_WINDOW_DAYS
): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  const anchor =
    latestUploadedDate && /^\d{4}-\d{2}-\d{2}$/.test(latestUploadedDate) && latestUploadedDate > todayIso
      ? latestUploadedDate
      : todayIso;
  // Rolling 45-day window keeps anchor + 44 preceding days (total span = 45 calendar days)
  return shiftIsoDate(anchor, -(Math.max(1, Math.min(45, retentionDays)) - 1));
}

export function isDateWithinRetention(
  isoDate: string,
  cutoffDate: string
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return true;
  return isoDate >= cutoffDate;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function safePct(complete: number, eligible: number): number | null {
  if (eligible <= 0) return null;
  return round1((complete / eligible) * 100);
}

/**
 * Computes pre-aggregated daily compliance & key clinical paper metrics for one VTE rule.
 */
export function computeDailyPaperMetricMap(
  coreInpatients: BedOccupancyRecord[],
  snapshotDate: string,
  vteStartRule: VteStartRule
): DailyPaperMetricMap {
  let completedDocs = 0;
  let eligibleDocs = 0;
  let missingDocs = 0;
  let completedDocsExclNew = 0;
  let eligibleDocsExclNew = 0;

  let initialAssessmentComplete = 0;
  let initialAssessmentEligible = 0;
  let vteComplete = 0;
  let vteEligible = 0;
  let handOverComplete = 0;
  let handOverEligible = 0;
  let progressNotesComplete = 0;
  let progressNotesEligible = 0;

  let losSum = 0;
  let losCount = 0;

  const scoredFields = [
    'initial_assessment',
    'vte_data',
    'vte_summary',
    'handover',
    'progress_notes',
    'or_notes',
    'medication_names',
    'nutrition',
  ] as const;

  for (const r of coreInpatients) {
    if (r.sourceLos !== null && Number.isFinite(r.sourceLos) && r.sourceLos >= 0) {
      losSum += r.sourceLos;
      losCount += 1;
    }

    // Track 4 primary papers explicitly for Day-to-Day Diff & Multi-Day Trend
    const iaEv = evaluateSingleBedField(r, 'initial_assessment', snapshotDate, vteStartRule);
    if (iaEv.status !== 'not_applicable') {
      initialAssessmentEligible += 1;
      if (iaEv.status === 'complete') initialAssessmentComplete += 1;
    }

    // Combined VTE status: complete if VTE DATA or VTE Summary is complete; N/A if both N/A
    const vteDataEv = evaluateSingleBedField(r, 'vte_data', snapshotDate, vteStartRule);
    const vteSumEv = evaluateSingleBedField(r, 'vte_summary', snapshotDate, vteStartRule);
    if (vteDataEv.status !== 'not_applicable' || vteSumEv.status !== 'not_applicable') {
      vteEligible += 1;
      if (vteDataEv.status === 'complete' || vteSumEv.status === 'complete') {
        vteComplete += 1;
      }
    }

    const hoEv = evaluateSingleBedField(r, 'handover', snapshotDate, vteStartRule);
    if (hoEv.status !== 'not_applicable') {
      handOverEligible += 1;
      if (hoEv.status === 'complete') handOverComplete += 1;
    }

    const pnEv = evaluateSingleBedField(r, 'progress_notes', snapshotDate, vteStartRule);
    if (pnEv.status !== 'not_applicable') {
      progressNotesEligible += 1;
      if (pnEv.status === 'complete') progressNotesComplete += 1;
    }

    // Overall 8-paper governance denominator & numerator
    const isOldPatient = classifyPatientStayAge(r, snapshotDate) === 'old_patient';
    for (const fId of scoredFields) {
      const ev = evaluateSingleBedField(r, fId, snapshotDate, vteStartRule);
      if (ev.status === 'not_applicable') continue;
      eligibleDocs += 1;
      if (isOldPatient) eligibleDocsExclNew += 1;
      if (ev.status === 'complete') {
        completedDocs += 1;
        if (isOldPatient) completedDocsExclNew += 1;
      } else {
        missingDocs += 1;
      }
    }
  }

  const compliancePct = eligibleDocs > 0 ? round1((completedDocs / eligibleDocs) * 100) : 0;
  const compliancePctExclNew =
    eligibleDocsExclNew > 0 ? round1((completedDocsExclNew / eligibleDocsExclNew) * 100) : null;
  const avgLos = losCount > 0 ? round1(losSum / losCount) : 0;

  return {
    completedDocs,
    eligibleDocs,
    missingDocs,
    compliancePct,
    completedDocsExclNew,
    eligibleDocsExclNew,
    compliancePctExclNew,
    avgLos,
    initialAssessmentComplete,
    initialAssessmentEligible,
    vteComplete,
    vteEligible,
    handOverComplete,
    handOverEligible,
    progressNotesComplete,
    progressNotesEligible,
  };
}

/**
 * Extracts compact unique core-inpatient identity keys (<= 200 chars each, <= 1500 keys)
 * so Admissions vs. Discharges bed movement can be computed instantaneously from headers.
 */
export function extractCompactPatientKeys(coreInpatients: BedOccupancyRecord[]): string[] {
  const unique = new Set<string>();
  for (const r of coreInpatients) {
    const key = buildCanonicalEpisodeKey(r).slice(0, 190);
    if (key) unique.add(key);
    if (unique.size >= 1500) break;
  }
  return Array.from(unique);
}

/**
 * Builds a DailyCloudSnapshotSummary directly from an in-memory DailyBedSnapshot.
 */
export function buildSummaryFromBedSnapshot(
  snapshot: DailyBedSnapshot,
  batch?: HospitalImportBatch | null,
  chunkCount = 1,
  source: 'cloud' | 'local' = 'local'
): DailyCloudSnapshotSummary {
  const safeBatchId = (batch?.id || snapshot.batchId || `batch-${snapshot.date}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  return {
    snapshotDate: snapshot.date,
    batchId: safeBatchId,
    fileName: (batch?.fileName || snapshot.fileName || `BedOccupancy_${snapshot.date}.xlsx`).slice(0, 200),
    uploadedAtIso: (batch?.uploadedAt || snapshot.uploadedAt || new Date().toISOString()).slice(0, 40),
    totalRowsParsed: snapshot.coreInpatients.length + snapshot.excludedRecords.length,
    coreInpatientCount: snapshot.coreInpatients.length,
    excludedCount: snapshot.excludedRecords.length,
    chunkCount,
    patientKeys: extractCompactPatientKeys(snapshot.coreInpatients),
    metricsNextDay: computeDailyPaperMetricMap(snapshot.coreInpatients, snapshot.date, 'next_day'),
    metricsAdmissionDay: computeDailyPaperMetricMap(
      snapshot.coreInpatients,
      snapshot.date,
      'admission_day'
    ),
    source,
  };
}

/**
 * Computes exact core inpatient bed movement between two snapshots using canonical patient keys.
 */
export function computeBedMovementBetweenDays(
  todayKeys: string[],
  previousKeys: string[],
  todayCensusFallback: number,
  prevCensusFallback: number
): BedMovementMetrics {
  const todaySet = new Set(todayKeys);
  const prevSet = new Set(previousKeys);

  let carriedOverCount = 0;
  let newAdmissions = 0;
  for (const k of todaySet) {
    if (prevSet.has(k)) {
      carriedOverCount += 1;
    } else {
      newAdmissions += 1;
    }
  }

  let dischargedCount = 0;
  for (const k of prevSet) {
    if (!todaySet.has(k)) {
      dischargedCount += 1;
    }
  }

  const todayCensus = todaySet.size > 0 ? todaySet.size : todayCensusFallback;
  const previousCensus = prevSet.size > 0 ? prevSet.size : prevCensusFallback;

  return {
    todayCensus,
    previousCensus,
    newAdmissions,
    dischargedCount,
    carriedOverCount,
    netChange: todayCensus - previousCensus,
  };
}

function pickMetricsForRule(
  summary: DailyCloudSnapshotSummary,
  vteStartRule: VteStartRule
): DailyPaperMetricMap {
  return vteStartRule === 'admission_day' ? summary.metricsAdmissionDay : summary.metricsNextDay;
}

/**
 * Computes the Day-to-Day Diff Stat Card report comparing the focal date against a baseline date
 * (either the immediately preceding saved date, or the earliest date in a multi-day range).
 */
export function computeDayToDayDiffReport(
  allSummariesDesc: DailyCloudSnapshotSummary[],
  selectedDatesAsc: string[],
  vteStartRule: VteStartRule,
  compareMode: 'prev_day' | 'range_start' = 'prev_day'
): DayToDayDiffReport | null {
  if (allSummariesDesc.length === 0) return null;

  const byDate = new Map(allSummariesDesc.map((s) => [s.snapshotDate, s]));
  const sortedAvailableDesc = [...allSummariesDesc].sort((a, b) =>
    b.snapshotDate.localeCompare(a.snapshotDate)
  );

  // Focal date is the latest selected date (or newest overall)
  const validSelectedAsc = selectedDatesAsc
    .filter((d) => byDate.has(d))
    .sort((a, b) => a.localeCompare(b));

  const todayDate =
    validSelectedAsc.length > 0
      ? validSelectedAsc[validSelectedAsc.length - 1]
      : sortedAvailableDesc[0].snapshotDate;

  const todaySummary = byDate.get(todayDate);
  if (!todaySummary) return null;

  let prevSummary: DailyCloudSnapshotSummary | null = null;
  if (compareMode === 'range_start' && validSelectedAsc.length >= 2) {
    prevSummary = byDate.get(validSelectedAsc[0]) || null;
  } else {
    // Immediately preceding saved day before todayDate
    prevSummary = sortedAvailableDesc.find((s) => s.snapshotDate < todayDate) || null;
  }

  const tMet = pickMetricsForRule(todaySummary, vteStartRule);
  const pMet = prevSummary ? pickMetricsForRule(prevSummary, vteStartRule) : null;

  const todayPct = safePct(tMet.completedDocs, tMet.eligibleDocs);
  const prevPct = pMet ? safePct(pMet.completedDocs, pMet.eligibleDocs) : null;

  const bedMovement: BedMovementMetrics = prevSummary
    ? computeBedMovementBetweenDays(
        todaySummary.patientKeys,
        prevSummary.patientKeys,
        todaySummary.coreInpatientCount,
        prevSummary.coreInpatientCount
      )
    : {
        todayCensus: todaySummary.coreInpatientCount,
        previousCensus: todaySummary.coreInpatientCount,
        newAdmissions: 0,
        dischargedCount: 0,
        carriedOverCount: todaySummary.coreInpatientCount,
        netChange: 0,
      };

  const makePaperDiff = (
    id: PaperDiffMetric['id'],
    targetTabId: PaperDiffMetric['targetTabId'],
    labelEn: string,
    labelAr: string,
    tComp: number,
    tElig: number,
    pComp: number,
    pElig: number
  ): PaperDiffMetric => {
    const tP = safePct(tComp, tElig);
    const pP = prevSummary ? safePct(pComp, pElig) : null;
    const tMiss = Math.max(0, tElig - tComp);
    const pMiss = prevSummary ? Math.max(0, pElig - pComp) : tMiss;
    return {
      id,
      targetTabId,
      labelEn,
      labelAr,
      todayComplete: tComp,
      todayEligible: tElig,
      todayPct: tP,
      previousComplete: pComp,
      previousEligible: pElig,
      previousPct: pP,
      deltaPct: tP !== null && pP !== null ? round1(tP - pP) : null,
      missingToday: tMiss,
      missingDelta: prevSummary ? tMiss - pMiss : 0,
    };
  };

  const keyPapers: PaperDiffMetric[] = [
    makePaperDiff(
      'initial_assessment',
      'initial_assessment',
      'Initial Assessment',
      'التقييم الأولي',
      tMet.initialAssessmentComplete,
      tMet.initialAssessmentEligible,
      pMet?.initialAssessmentComplete ?? 0,
      pMet?.initialAssessmentEligible ?? 0
    ),
    makePaperDiff(
      'vte',
      'vte_data',
      'VTE Assessment',
      'تقييم الجلطات (VTE)',
      tMet.vteComplete,
      tMet.vteEligible,
      pMet?.vteComplete ?? 0,
      pMet?.vteEligible ?? 0
    ),
    makePaperDiff(
      'handover',
      'handover',
      'HandOver (HO)',
      'التسليم السريري (HO)',
      tMet.handOverComplete,
      tMet.handOverEligible,
      pMet?.handOverComplete ?? 0,
      pMet?.handOverEligible ?? 0
    ),
    makePaperDiff(
      'progress_notes',
      'progress_notes',
      'Progress Notes (PN)',
      'ملاحظات التقدم (PN)',
      tMet.progressNotesComplete,
      tMet.progressNotesEligible,
      pMet?.progressNotesComplete ?? 0,
      pMet?.progressNotesEligible ?? 0
    ),
  ];

  const prevDate = prevSummary?.snapshotDate || null;

  return {
    hasComparison: Boolean(prevSummary),
    todayDate,
    previousDate: prevDate,
    comparisonLabelEn: prevDate ? `${todayDate} vs. ${prevDate}` : `${todayDate} (Single Day)`,
    comparisonLabelAr: prevDate ? `${todayDate} مقابل ${prevDate}` : `${todayDate} (يوم واحد)`,
    overallComplianceTodayPct: todayPct,
    overallCompliancePrevPct: prevPct,
    overallComplianceDeltaPct:
      todayPct !== null && prevPct !== null ? round1(todayPct - prevPct) : null,
    completedDocsToday: tMet.completedDocs,
    eligibleDocsToday: tMet.eligibleDocs,
    missingDocsToday: tMet.missingDocs,
    missingDocsPrev: pMet?.missingDocs ?? tMet.missingDocs,
    missingDocsDelta: pMet ? tMet.missingDocs - pMet.missingDocs : 0,
    avgLosToday: tMet.avgLos,
    avgLosPrev: pMet?.avgLos ?? null,
    avgLosDelta: pMet ? round1(tMet.avgLos - pMet.avgLos) : null,
    bedMovement,
    keyPapers,
  };
}

/**
 * Formats YYYY-MM-DD as compact MM/DD for chart axes.
 */
function shortDateAxisLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[1]}/${parts[2]}`;
}

/**
 * Builds the chronological Multi-Day Trend series across the user's selected dates from the header calendar.
 */
export function computeMultiDayTrendSeries(
  allSummariesDesc: DailyCloudSnapshotSummary[],
  selectedDatesAsc: string[],
  vteStartRule: VteStartRule
): MultiDayTrendPoint[] {
  const allAsc = [...allSummariesDesc].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  const selectedSet = new Set(selectedDatesAsc);
  const filteredAsc =
    selectedSet.size > 0
      ? allAsc.filter((s) => selectedSet.has(s.snapshotDate))
      : allAsc;

  // Map each available date to its immediately preceding saved date for accurate admissions/discharges
  const prevByDate = new Map<string, DailyCloudSnapshotSummary>();
  for (let i = 1; i < allAsc.length; i += 1) {
    prevByDate.set(allAsc[i].snapshotDate, allAsc[i - 1]);
  }

  return filteredAsc.map((snap) => {
    const met = pickMetricsForRule(snap, vteStartRule);
    const prev = prevByDate.get(snap.snapshotDate) || null;
    const movement = prev
      ? computeBedMovementBetweenDays(
          snap.patientKeys,
          prev.patientKeys,
          snap.coreInpatientCount,
          prev.coreInpatientCount
        )
      : null;

    return {
      date: snap.snapshotDate,
      shortLabel: shortDateAxisLabel(snap.snapshotDate),
      coreCensus: snap.coreInpatientCount,
      newAdmissions: movement ? movement.newAdmissions : null,
      dischargedCount: movement ? movement.dischargedCount : null,
      netBedChange: movement ? movement.netChange : null,
      overallCompliancePct: met.compliancePct,
      completedDocs: met.completedDocs,
      eligibleDocs: met.eligibleDocs,
      missingDocs: met.missingDocs,
      avgLos: met.avgLos,
      initialAssessmentPct: safePct(met.initialAssessmentComplete, met.initialAssessmentEligible),
      vtePct: safePct(met.vteComplete, met.vteEligible),
      handOverPct: safePct(met.handOverComplete, met.handOverEligible),
      progressNotesPct: safePct(met.progressNotesComplete, met.progressNotesEligible),
      initialAssessmentRatio: `${met.initialAssessmentComplete}/${met.initialAssessmentEligible}`,
      vteRatio: `${met.vteComplete}/${met.vteEligible}`,
      handOverRatio: `${met.handOverComplete}/${met.handOverEligible}`,
      progressNotesRatio: `${met.progressNotesComplete}/${met.progressNotesEligible}`,
    };
  });
}

/**
 * Resolves quick presets (`latest`, `7d`, `14d`, `30d`, `45d`, `all`) into chronologically sorted selected dates.
 */
export function computeDatePresetSelection(
  availableDatesDesc: string[],
  preset: Exclude<DateSelectionPreset, 'custom'>
): string[] {
  if (availableDatesDesc.length === 0) return [];
  const sortedDesc = [...availableDatesDesc].sort((a, b) => b.localeCompare(a));
  const latest = sortedDesc[0];

  if (preset === 'latest') return [latest];
  if (preset === 'all') return [...sortedDesc].reverse();

  const spanMap: Record<'7d' | '14d' | '30d' | '45d', number> = {
    '7d': 7,
    '14d': 14,
    '30d': 30,
    '45d': 45,
  };
  const cutoff = shiftIsoDate(latest, -(spanMap[preset] - 1));
  const matched = sortedDesc.filter((d) => d >= cutoff).reverse();
  return matched.length > 0 ? matched : [latest];
}
