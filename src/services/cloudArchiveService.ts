import { requireSupabase } from '../lib/supabase';
import {
  BedOccupancyRecord,
  HospitalImportBatch,
  VteStartRule,
} from '../types/models';
import { buildDailyBedSnapshots } from '../utils/bedOccupancyAuditEngine';
import {
  buildSummaryFromBedSnapshot,
  computeRetentionCutoffDate,
  DailyCloudSnapshotSummary,
  DailyPaperMetricMap,
  isDateWithinRetention,
  RETENTION_WINDOW_DAYS,
} from '../utils/multiDayTrendEngine';

function sanitizeId(raw: string, fallback = 'id'): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

function clampStr(val: string | null | undefined, maxLen: number): string {
  if (!val) return '';
  return String(val).slice(0, maxLen);
}

function clampNum(val: number | null | undefined, min: number, max: number): number {
  if (val === null || val === undefined || !Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function sanitizeIsoDate(val: string | null | undefined): string | null {
  const trimmed = (val || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function sanitizePaperMetrics(m: DailyPaperMetricMap): DailyPaperMetricMap {
  return {
    completedDocs: clampNum(m.completedDocs, 0, 100000),
    eligibleDocs: clampNum(m.eligibleDocs, 0, 100000),
    missingDocs: clampNum(m.missingDocs, 0, 100000),
    compliancePct: clampNum(m.compliancePct, 0, 100),
    avgLos: clampNum(m.avgLos, 0, 1000),
    initialAssessmentComplete: clampNum(m.initialAssessmentComplete, 0, 10000),
    initialAssessmentEligible: clampNum(m.initialAssessmentEligible, 0, 10000),
    vteComplete: clampNum(m.vteComplete, 0, 10000),
    vteEligible: clampNum(m.vteEligible, 0, 10000),
    handOverComplete: clampNum(m.handOverComplete, 0, 10000),
    handOverEligible: clampNum(m.handOverEligible, 0, 10000),
    progressNotesComplete: clampNum(m.progressNotesComplete, 0, 10000),
    progressNotesEligible: clampNum(m.progressNotesEligible, 0, 10000),
  };
}

/**
 * Normalizes and bounds clinical note lengths before saving JSONB payloads to Supabase.
 */
function sanitizeBedRecordForCloud(rec: BedOccupancyRecord): Record<string, unknown> {
  const df = rec.documentationFields;
  return {
    id: clampStr(rec.id, 120),
    batchId: sanitizeId(rec.batchId, 'batch'),
    excelRowNumber: clampNum(rec.excelRowNumber, 0, 50000),
    censusDate: clampStr(rec.censusDate, 20),
    patientAdmissionGuid: rec.patientAdmissionGuid ? clampStr(rec.patientAdmissionGuid, 120) : null,
    admissionDateRaw: clampStr(rec.admissionDateRaw, 40),
    admissionDateNormalized: rec.admissionDateNormalized
      ? clampStr(rec.admissionDateNormalized, 20)
      : null,
    bedNumber: clampStr(rec.bedNumber, 60),
    patientName: clampStr(rec.patientName, 160),
    age: rec.age !== null && Number.isFinite(rec.age) ? rec.age : null,
    visitType: clampStr(rec.visitType, 60),
    isHomeCare: Boolean(rec.isHomeCare),
    occupancyCategory: rec.occupancyCategory === 'home_care' ? 'home_care' : 'inpatient',
    exclusionCategory: clampStr(rec.exclusionCategory || 'inpatient', 30),
    paymentBy: clampStr(rec.paymentBy, 80),
    contractorName: clampStr(rec.contractorName, 120),
    icd10: clampStr(rec.icd10, 60),
    drgDiagnosis: clampStr(rec.drgDiagnosis, 240),
    sourceLos: rec.sourceLos !== null && Number.isFinite(rec.sourceLos) ? rec.sourceLos : null,
    calculatedLos:
      rec.calculatedLos !== null && Number.isFinite(rec.calculatedLos) ? rec.calculatedLos : null,
    drg: clampStr(rec.drg, 80),
    eliteAlos: rec.eliteAlos !== null && Number.isFinite(rec.eliteAlos) ? rec.eliteAlos : null,
    eliteWeight:
      rec.eliteWeight !== null && Number.isFinite(rec.eliteWeight) ? rec.eliteWeight : null,
    treatingPhysicianName: clampStr(rec.treatingPhysicianName, 160),
    specialty: clampStr(rec.specialty, 120),
    invoiceTotal:
      rec.invoiceTotal !== null && Number.isFinite(rec.invoiceTotal) ? rec.invoiceTotal : null,
    payments: rec.payments !== null && Number.isFinite(rec.payments) ? rec.payments : null,
    remaining: rec.remaining !== null && Number.isFinite(rec.remaining) ? rec.remaining : null,
    documentationFields: {
      handOver: clampStr(df?.handOver, 2400),
      handOverCreationDate: clampStr(df?.handOverCreationDate, 40),
      progressNotes: clampStr(df?.progressNotes, 2400),
      operations: clampStr(df?.operations, 600),
      orNotes: clampStr(df?.orNotes, 1800),
      medicationNames: clampStr(df?.medicationNames, 1200),
      initialAssessment: clampStr(df?.initialAssessment, 1800),
      vteData: clampStr(df?.vteData, 1000),
      vteSummary: clampStr(df?.vteSummary, 1400),
      nutrition: clampStr(df?.nutrition, 600),
      diagnosisHistory: clampStr(df?.diagnosisHistory, 1200),
    },
    hasValidationErrors: Boolean(rec.hasValidationErrors),
  };
}

export interface CloudWorkspaceSettings {
  displayName: string;
  hospitalNameEn: string;
  hospitalNameAr: string;
  vteStartRule: VteStartRule;
  retentionDays: number;
  overallComplianceTarget: number;
}

/**
 * Ensures the authenticated user's workspace row exists in Supabase Postgres.
 */
export async function ensureUserWorkspace(
  uid: string,
  defaults: CloudWorkspaceSettings
): Promise<CloudWorkspaceSettings> {
  const supabase = requireSupabase();
  const { data: existing, error: fetchError } = await supabase
    .from('user_workspaces')
    .select(
      'display_name, hospital_name_en, hospital_name_ar, vte_start_rule, retention_days, overall_compliance_target'
    )
    .eq('user_id', uid)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Unable to load workspace settings: ${fetchError.message}`);
  }

  if (existing) {
    return {
      displayName: String(existing.display_name || defaults.displayName),
      hospitalNameEn: String(existing.hospital_name_en || defaults.hospitalNameEn),
      hospitalNameAr: String(existing.hospital_name_ar || defaults.hospitalNameAr),
      vteStartRule: existing.vte_start_rule === 'admission_day' ? 'admission_day' : 'next_day',
      retentionDays: clampNum(Number(existing.retention_days), 1, RETENTION_WINDOW_DAYS),
      overallComplianceTarget: clampNum(Number(existing.overall_compliance_target), 0, 100),
    };
  }

  const payload = {
    user_id: uid,
    display_name: clampStr(defaults.displayName || 'Hospital Auditor', 120),
    hospital_name_en: clampStr(defaults.hospitalNameEn || 'Elite Hospital', 160),
    hospital_name_ar: clampStr(defaults.hospitalNameAr || 'مستشفى إيليت', 160),
    vte_start_rule: defaults.vteStartRule === 'admission_day' ? 'admission_day' : 'next_day',
    retention_days: RETENTION_WINDOW_DAYS,
    overall_compliance_target: clampNum(defaults.overallComplianceTarget, 0, 100),
  };

  const { error: insertError } = await supabase.from('user_workspaces').insert(payload);
  if (insertError) {
    throw new Error(`Unable to create workspace settings: ${insertError.message}`);
  }

  return {
    ...defaults,
    retentionDays: RETENTION_WINDOW_DAYS,
  };
}

export async function updateUserWorkspaceSettings(
  uid: string,
  settings: CloudWorkspaceSettings
): Promise<void> {
  const supabase = requireSupabase();
  const payload = {
    user_id: uid,
    display_name: clampStr(settings.displayName || 'Hospital Auditor', 120),
    hospital_name_en: clampStr(settings.hospitalNameEn || 'Elite Hospital', 160),
    hospital_name_ar: clampStr(settings.hospitalNameAr || 'مستشفى إيليت', 160),
    vte_start_rule: settings.vteStartRule === 'admission_day' ? 'admission_day' : 'next_day',
    retention_days: RETENTION_WINDOW_DAYS,
    overall_compliance_target: clampNum(settings.overallComplianceTarget, 0, 100),
  };

  const { error } = await supabase
    .from('user_workspaces')
    .upsert(payload, { onConflict: 'user_id' });

  if (error) {
    throw new Error(`Unable to update workspace settings: ${error.message}`);
  }
}

/**
 * Fetches lightweight daily snapshot headers (capped at 60 to catch & prune anything > 45 days).
 */
export async function fetchCloudSnapshotSummaries(
  uid: string
): Promise<DailyCloudSnapshotSummary[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('daily_snapshots')
    .select(
      'snapshot_date, batch_id, file_name, uploaded_at, total_rows_parsed, core_inpatient_count, excluded_count, patient_keys, metrics_next_day, metrics_admission_day'
    )
    .eq('user_id', uid)
    .order('snapshot_date', { ascending: false })
    .limit(60);

  if (error) {
    throw new Error(`Unable to load saved daily snapshots: ${error.message}`);
  }

  return (data || []).map((row) => ({
    snapshotDate: String(row.snapshot_date),
    batchId: String(row.batch_id || ''),
    fileName: String(row.file_name || ''),
    uploadedAtIso: String(row.uploaded_at || ''),
    totalRowsParsed: Number(row.total_rows_parsed || 0),
    coreInpatientCount: Number(row.core_inpatient_count || 0),
    excludedCount: Number(row.excluded_count || 0),
    chunkCount: 1,
    patientKeys: Array.isArray(row.patient_keys) ? row.patient_keys.map(String) : [],
    metricsNextDay: row.metrics_next_day as DailyPaperMetricMap,
    metricsAdmissionDay: row.metrics_admission_day as DailyPaperMetricMap,
    source: 'cloud',
  }));
}

/**
 * Loads the full normalized BedOccupancyRecord[] payload for one YYYY-MM-DD snapshot date on demand.
 */
export async function fetchCloudSnapshotRecords(
  uid: string,
  snapshotDate: string
): Promise<BedOccupancyRecord[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('daily_snapshot_payloads')
    .select('records')
    .eq('user_id', uid)
    .eq('snapshot_date', snapshotDate)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to load patient records for ${snapshotDate}: ${error.message}`);
  }

  if (!data || !Array.isArray(data.records)) {
    return [];
  }

  return data.records as BedOccupancyRecord[];
}

/**
 * Fetches saved upload batch metadata (last 60 entries).
 */
export async function fetchCloudImportBatches(uid: string): Promise<HospitalImportBatch[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('import_batches')
    .select(
      'batch_id, report_type, cadence, file_name, reporting_period_start, reporting_period_end, uploaded_at, total_rows_parsed, inpatient_core_rows, excluded_rows, header_row_number'
    )
    .eq('user_id', uid)
    .order('uploaded_at', { ascending: false })
    .limit(60);

  if (error) {
    throw new Error(`Unable to load upload history: ${error.message}`);
  }

  return (data || []).map((row) => {
    const totalRows = Number(row.total_rows_parsed || 0);
    const inpatientCount = Number(row.inpatient_core_rows || 0);
    const excludedRows = Number(row.excluded_rows || 0);
    const headerRowNumber = Number(row.header_row_number || 3);

    return {
      id: String(row.batch_id),
      fileName: String(row.file_name || ''),
      sheetName: 'Saved History',
      reportType: (row.report_type || 'bed_occupancy') as HospitalImportBatch['reportType'],
      uploadCadence: (row.cadence || 'daily') as HospitalImportBatch['uploadCadence'],
      uploadedAt: String(row.uploaded_at || ''),
      reportingPeriodStart: String(row.reporting_period_start || ''),
      reportingPeriodEnd: String(row.reporting_period_end || ''),
      headerRowNumber,
      ignoredTitleRowCount: Math.max(0, headerRowNumber - 1),
      totalRows,
      validRows: totalRows,
      errorRowCount: 0,
      inpatientCount,
      homeCareCount: 0,
      excludedNonInpatientCount: excludedRows,
      rowSignature: String(row.batch_id),
      isDuplicateWarning: false,
      overlapsBatchIds: [],
      isDemoData: false,
      issues: [],
    };
  });
}

/**
 * Automatically deletes any daily_snapshots (cascading to payloads) and import_batches
 * older than the 45-day rolling retention cutoff.
 */
export async function pruneExpiredCloudData(
  uid: string,
  latestDateAnchor?: string | null
): Promise<{ prunedDates: string[]; cutoffDate: string }> {
  const supabase = requireSupabase();
  const cutoffDate = computeRetentionCutoffDate(latestDateAnchor, RETENTION_WINDOW_DAYS);

  const summaries = await fetchCloudSnapshotSummaries(uid);
  const expiredDates = summaries
    .filter((s) => !isDateWithinRetention(s.snapshotDate, cutoffDate))
    .map((s) => s.snapshotDate);

  if (expiredDates.length > 0) {
    const { error: deleteSnapError } = await supabase
      .from('daily_snapshots')
      .delete()
      .eq('user_id', uid)
      .in('snapshot_date', expiredDates);

    if (deleteSnapError) {
      throw new Error(`Unable to prune expired snapshots: ${deleteSnapError.message}`);
    }
  }

  // Prune expired import_batches older than cutoffDate
  const { error: deleteBatchError } = await supabase
    .from('import_batches')
    .delete()
    .eq('user_id', uid)
    .lt('reporting_period_start', cutoffDate);

  if (deleteBatchError) {
    throw new Error(`Unable to prune expired upload batches: ${deleteBatchError.message}`);
  }

  return { prunedDates: expiredDates, cutoffDate };
}

/**
 * Persists uploaded Bed Occupancy snapshots to Supabase Postgres (summary + payload + batch log)
 * and immediately enforces the 45-day rolling retention auto-prune policy.
 */
export async function saveBedUploadToCloudAndPrune(
  uid: string,
  batchMeta: HospitalImportBatch,
  bedRecords: BedOccupancyRecord[],
  workspaceDefaults: CloudWorkspaceSettings
): Promise<{
  savedSummaries: DailyCloudSnapshotSummary[];
  prunedDates: string[];
  cutoffDate: string;
}> {
  const supabase = requireSupabase();
  await ensureUserWorkspace(uid, workspaceDefaults);

  const dailySnapshots = buildDailyBedSnapshots(bedRecords, [batchMeta]);
  const savedSummaries: DailyCloudSnapshotSummary[] = [];
  let newestDate = batchMeta.reportingPeriodStart || null;

  for (const snap of dailySnapshots) {
    const snapshotDate = snap.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) continue;
    if (!newestDate || snapshotDate > newestDate) newestDate = snapshotDate;

    const allRows = [
      ...snap.coreInpatients,
      ...snap.excludedRecords.map((e) => e.record),
    ].map(sanitizeBedRecordForCloud);

    const summary = buildSummaryFromBedSnapshot(snap, batchMeta, 1, 'cloud');

    const { data: upsertedSnap, error: snapError } = await supabase
      .from('daily_snapshots')
      .upsert(
        {
          user_id: uid,
          snapshot_date: snapshotDate,
          batch_id: sanitizeId(summary.batchId, `batch_${snapshotDate}`),
          file_name: clampStr(summary.fileName, 200),
          uploaded_at: summary.uploadedAtIso || new Date().toISOString(),
          total_rows_parsed: clampNum(summary.totalRowsParsed, 0, 20000),
          core_inpatient_count: clampNum(summary.coreInpatientCount, 0, 5000),
          excluded_count: clampNum(summary.excludedCount, 0, 5000),
          patient_keys: summary.patientKeys.slice(0, 1500).map((k) => clampStr(k, 200)),
          metrics_next_day: sanitizePaperMetrics(summary.metricsNextDay),
          metrics_admission_day: sanitizePaperMetrics(summary.metricsAdmissionDay),
        },
        { onConflict: 'user_id,snapshot_date' }
      )
      .select('id')
      .single();

    if (snapError || !upsertedSnap) {
      throw new Error(
        `Unable to save snapshot summary for ${snapshotDate}: ${snapError?.message || 'Unknown error'}`
      );
    }

    const { error: payloadError } = await supabase
      .from('daily_snapshot_payloads')
      .upsert(
        {
          snapshot_id: upsertedSnap.id,
          user_id: uid,
          snapshot_date: snapshotDate,
          records: allRows,
        },
        { onConflict: 'snapshot_id' }
      );

    if (payloadError) {
      throw new Error(
        `Unable to save patient rows for ${snapshotDate}: ${payloadError.message}`
      );
    }

    savedSummaries.push(summary);
  }

  // Record upload batch metadata
  const safeBatchId = sanitizeId(batchMeta.id, `batch_${Date.now()}`);
  const normalizedCadence =
    batchMeta.uploadCadence === 'weekly' || batchMeta.uploadCadence === 'monthly'
      ? batchMeta.uploadCadence
      : 'daily';

  const { error: batchError } = await supabase.from('import_batches').upsert(
    {
      user_id: uid,
      batch_id: safeBatchId,
      report_type: batchMeta.reportType,
      cadence: normalizedCadence,
      file_name: clampStr(batchMeta.fileName, 200),
      reporting_period_start: sanitizeIsoDate(batchMeta.reportingPeriodStart),
      reporting_period_end: sanitizeIsoDate(batchMeta.reportingPeriodEnd),
      uploaded_at: batchMeta.uploadedAt || new Date().toISOString(),
      total_rows_parsed: clampNum(batchMeta.totalRows, 0, 20000),
      inpatient_core_rows: clampNum(batchMeta.inpatientCount, 0, 20000),
      excluded_rows: clampNum(
        (batchMeta.homeCareCount || 0) + (batchMeta.excludedNonInpatientCount || 0),
        0,
        20000
      ),
      header_row_number: clampNum(batchMeta.headerRowNumber || 3, 1, 20),
    },
    { onConflict: 'user_id,batch_id', ignoreDuplicates: true }
  );

  if (batchError) {
    throw new Error(`Unable to record upload batch: ${batchError.message}`);
  }

  // Enforce automatic 45-day rolling retention immediately after upload
  const { prunedDates, cutoffDate } = await pruneExpiredCloudData(uid, newestDate);
  return { savedSummaries, prunedDates, cutoffDate };
}
