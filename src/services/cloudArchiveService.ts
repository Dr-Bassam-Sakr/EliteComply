import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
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

const CHUNK_SIZE = 30; // Strictly <= 40 rule cap and well under Firestore 1 MiB limit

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
 * Strips undefined values and bounds clinical note lengths so every chunk of <= 30 records
 * stays compact (< 300 KB) and strictly serializable as native Firestore Maps.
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
    admissionDateNormalized: rec.admissionDateNormalized ? clampStr(rec.admissionDateNormalized, 20) : null,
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
    calculatedLos: rec.calculatedLos !== null && Number.isFinite(rec.calculatedLos) ? rec.calculatedLos : null,
    drg: clampStr(rec.drg, 80),
    eliteAlos: rec.eliteAlos !== null && Number.isFinite(rec.eliteAlos) ? rec.eliteAlos : null,
    eliteWeight: rec.eliteWeight !== null && Number.isFinite(rec.eliteWeight) ? rec.eliteWeight : null,
    treatingPhysicianName: clampStr(rec.treatingPhysicianName, 160),
    specialty: clampStr(rec.specialty, 120),
    invoiceTotal: rec.invoiceTotal !== null && Number.isFinite(rec.invoiceTotal) ? rec.invoiceTotal : null,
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
 * Ensures the authenticated user's root workspace document exists before any subcollection writes.
 */
export async function ensureUserWorkspace(
  uid: string,
  defaults: CloudWorkspaceSettings
): Promise<CloudWorkspaceSettings> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        displayName: String(data.displayName || defaults.displayName),
        hospitalNameEn: String(data.hospitalNameEn || defaults.hospitalNameEn),
        hospitalNameAr: String(data.hospitalNameAr || defaults.hospitalNameAr),
        vteStartRule: data.vteStartRule === 'admission_day' ? 'admission_day' : 'next_day',
        retentionDays: clampNum(Number(data.retentionDays), 1, RETENTION_WINDOW_DAYS),
        overallComplianceTarget: clampNum(Number(data.overallComplianceTarget), 0, 100),
      };
    }

    const payload = {
      ownerId: uid,
      displayName: clampStr(defaults.displayName || 'Hospital Auditor', 120),
      hospitalNameEn: clampStr(defaults.hospitalNameEn || 'ELITEComply Medical Center', 160),
      hospitalNameAr: clampStr(defaults.hospitalNameAr || 'مركز ELITEComply الطبي', 160),
      vteStartRule: defaults.vteStartRule === 'admission_day' ? 'admission_day' : 'next_day',
      retentionDays: RETENTION_WINDOW_DAYS,
      overallComplianceTarget: clampNum(defaults.overallComplianceTarget, 0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, payload);
    return {
      ...defaults,
      retentionDays: RETENTION_WINDOW_DAYS,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserWorkspaceSettings(
  uid: string,
  settings: CloudWorkspaceSettings
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await ensureUserWorkspace(uid, settings);
      return;
    }
    await updateDoc(userRef, {
      displayName: clampStr(settings.displayName || 'Hospital Auditor', 120),
      hospitalNameEn: clampStr(settings.hospitalNameEn || 'ELITEComply Medical Center', 160),
      hospitalNameAr: clampStr(settings.hospitalNameAr || 'مركز ELITEComply الطبي', 160),
      vteStartRule: settings.vteStartRule === 'admission_day' ? 'admission_day' : 'next_day',
      retentionDays: RETENTION_WINDOW_DAYS,
      overallComplianceTarget: clampNum(settings.overallComplianceTarget, 0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fetches lightweight daily snapshot headers (capped at 60 to catch & prune anything > 45 days).
 */
export async function fetchCloudSnapshotSummaries(
  uid: string
): Promise<DailyCloudSnapshotSummary[]> {
  const path = `users/${uid}/dailySnapshots`;
  try {
    const q = query(
      collection(db, 'users', uid, 'dailySnapshots'),
      where('ownerId', '==', uid),
      orderBy('snapshotDate', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        snapshotDate: String(data.snapshotDate || d.id),
        batchId: String(data.batchId || ''),
        fileName: String(data.fileName || ''),
        uploadedAtIso: String(data.uploadedAtIso || ''),
        totalRowsParsed: Number(data.totalRowsParsed || 0),
        coreInpatientCount: Number(data.coreInpatientCount || 0),
        excludedCount: Number(data.excludedCount || 0),
        chunkCount: Number(data.chunkCount || 0),
        patientKeys: Array.isArray(data.patientKeys) ? data.patientKeys.map(String) : [],
        metricsNextDay: data.metricsNextDay as DailyPaperMetricMap,
        metricsAdmissionDay: data.metricsAdmissionDay as DailyPaperMetricMap,
        source: 'cloud',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Loads the chunked BedOccupancyRecord rows for one specific YYYY-MM-DD snapshot date on demand.
 */
export async function fetchCloudSnapshotRecords(
  uid: string,
  snapshotDate: string
): Promise<BedOccupancyRecord[]> {
  const path = `users/${uid}/dailySnapshots/${snapshotDate}/chunks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'dailySnapshots', snapshotDate, 'chunks'),
      where('ownerId', '==', uid),
      orderBy('chunkIndex', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    const records: BedOccupancyRecord[] = [];
    for (const chunkDoc of snap.docs) {
      const data = chunkDoc.data();
      if (Array.isArray(data.records)) {
        for (const item of data.records) {
          records.push(item as BedOccupancyRecord);
        }
      }
    }
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetches saved upload batch metadata (last 60 entries).
 */
export async function fetchCloudImportBatches(uid: string): Promise<HospitalImportBatch[]> {
  const path = `users/${uid}/importBatches`;
  try {
    const q = query(
      collection(db, 'users', uid, 'importBatches'),
      where('ownerId', '==', uid),
      orderBy('uploadedAtIso', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const totalRows = Number(data.totalRowsParsed || 0);
      const inpatientCount = Number(data.inpatientCoreRows || 0);
      const excludedRows = Number(data.excludedRows || 0);
      return {
        id: String(data.batchId || d.id),
        fileName: String(data.fileName || ''),
        sheetName: 'Cloud Archive',
        reportType: (data.reportType || 'bed_occupancy') as HospitalImportBatch['reportType'],
        uploadCadence: (data.cadence || 'daily') as HospitalImportBatch['uploadCadence'],
        uploadedAt: String(data.uploadedAtIso || ''),
        reportingPeriodStart: String(data.reportingPeriodStart || ''),
        reportingPeriodEnd: String(data.reportingPeriodEnd || ''),
        headerRowNumber: Number(data.headerRowNumber || 3),
        ignoredTitleRowCount: Math.max(0, Number(data.headerRowNumber || 3) - 1),
        totalRows,
        validRows: totalRows,
        errorRowCount: 0,
        inpatientCount,
        homeCareCount: 0,
        excludedNonInpatientCount: excludedRows,
        rowSignature: String(data.batchId || d.id),
        isDuplicateWarning: false,
        overlapsBatchIds: [],
        isDemoData: false,
        issues: [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Automatically deletes any dailySnapshots (and their chunk subcollections) and importBatches
 * strictly older than the 45-day rolling retention cutoff.
 */
export async function pruneExpiredCloudData(
  uid: string,
  latestDateAnchor?: string | null
): Promise<{ prunedDates: string[]; cutoffDate: string }> {
  const cutoffDate = computeRetentionCutoffDate(latestDateAnchor, RETENTION_WINDOW_DAYS);
  const prunedDates: string[] = [];

  const snapshotsPath = `users/${uid}/dailySnapshots`;
  try {
    const summaries = await fetchCloudSnapshotSummaries(uid);
    const expiredSummaries = summaries.filter(
      (s) => !isDateWithinRetention(s.snapshotDate, cutoffDate)
    );

    for (const exp of expiredSummaries) {
      // Delete chunk subcollection first
      const chunksPath = `users/${uid}/dailySnapshots/${exp.snapshotDate}/chunks`;
      const chunksSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'dailySnapshots', exp.snapshotDate, 'chunks'),
          where('ownerId', '==', uid),
          limit(100)
        )
      );
      if (!chunksSnap.empty) {
        const chunkBatch = writeBatch(db);
        chunksSnap.docs.forEach((cd) => chunkBatch.delete(cd.ref));
        try {
          await chunkBatch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, chunksPath);
        }
      }

      // Delete parent daily snapshot doc
      try {
        await deleteDoc(doc(db, 'users', uid, 'dailySnapshots', exp.snapshotDate));
        prunedDates.push(exp.snapshotDate);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${snapshotsPath}/${exp.snapshotDate}`);
      }
    }

    // Also prune expired importBatches older than cutoffDate
    const batchesPath = `users/${uid}/importBatches`;
    const batchesSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'importBatches'),
        where('ownerId', '==', uid),
        limit(100)
      )
    );
    const expiredBatchRefs = batchesSnap.docs.filter((d) => {
      const start = String(d.data().reportingPeriodStart || '');
      return start.length === 10 && !isDateWithinRetention(start, cutoffDate);
    });
    if (expiredBatchRefs.length > 0) {
      const delBatch = writeBatch(db);
      expiredBatchRefs.forEach((d) => delBatch.delete(d.ref));
      try {
        await delBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, batchesPath);
      }
    }

    return { prunedDates, cutoffDate };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{"error":')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, snapshotsPath);
  }
}

/**
 * Persists uploaded Bed Occupancy snapshots to Firestore (summary + <=30-row chunks + batch log)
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
    ];
    const chunks: Record<string, unknown>[][] = [];
    for (let i = 0; i < allRows.length; i += CHUNK_SIZE) {
      chunks.push(allRows.slice(i, i + CHUNK_SIZE).map(sanitizeBedRecordForCloud));
    }
    if (chunks.length === 0) chunks.push([]);

    const summary = buildSummaryFromBedSnapshot(snap, batchMeta, chunks.length, 'cloud');
    const summaryPath = `users/${uid}/dailySnapshots/${snapshotDate}`;
    const summaryRef = doc(db, 'users', uid, 'dailySnapshots', snapshotDate);

    try {
      const existingSummarySnap = await getDoc(summaryRef);
      const wb = writeBatch(db);

      const commonFields = {
        batchId: sanitizeId(summary.batchId, `batch_${snapshotDate}`),
        fileName: clampStr(summary.fileName, 200),
        uploadedAtIso: clampStr(summary.uploadedAtIso, 40),
        totalRowsParsed: clampNum(summary.totalRowsParsed, 0, 20000),
        coreInpatientCount: clampNum(summary.coreInpatientCount, 0, 5000),
        excludedCount: clampNum(summary.excludedCount, 0, 5000),
        chunkCount: clampNum(chunks.length, 0, 100),
        patientKeys: summary.patientKeys.slice(0, 1500).map((k) => clampStr(k, 200)),
        metricsNextDay: sanitizePaperMetrics(summary.metricsNextDay),
        metricsAdmissionDay: sanitizePaperMetrics(summary.metricsAdmissionDay),
        updatedAt: serverTimestamp(),
      };

      if (existingSummarySnap.exists()) {
        wb.update(summaryRef, commonFields);
      } else {
        wb.set(summaryRef, {
          ownerId: uid,
          snapshotDate,
          ...commonFields,
          createdAt: serverTimestamp(),
        });
      }

      // Inspect existing chunks so we update existing chunk IDs, create new ones, and delete excess
      const existingChunksSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'dailySnapshots', snapshotDate, 'chunks'),
          where('ownerId', '==', uid),
          limit(100)
        )
      );
      const existingChunkIds = new Set(existingChunksSnap.docs.map((d) => d.id));
      const nextChunkIds = new Set(chunks.map((_, idx) => `chunk_${idx}`));

      existingChunksSnap.docs.forEach((cd) => {
        if (!nextChunkIds.has(cd.id)) {
          wb.delete(cd.ref);
        }
      });

      // Write fresh <=30-record chunks atomically with the parent snapshot
      chunks.forEach((chunkRecords, idx) => {
        const chunkId = `chunk_${idx}`;
        const chunkRef = doc(
          db,
          'users',
          uid,
          'dailySnapshots',
          snapshotDate,
          'chunks',
          chunkId
        );
        if (existingChunkIds.has(chunkId)) {
          wb.update(chunkRef, {
            records: chunkRecords,
            updatedAt: serverTimestamp(),
          });
        } else {
          wb.set(chunkRef, {
            ownerId: uid,
            snapshotDate,
            chunkIndex: idx,
            records: chunkRecords,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      await wb.commit();
      savedSummaries.push(summary);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, summaryPath);
    }
  }

  // Record upload batch metadata
  const safeBatchId = sanitizeId(batchMeta.id, `batch_${Date.now()}`);
  const batchPath = `users/${uid}/importBatches/${safeBatchId}`;
  const normalizedCadence =
    batchMeta.uploadCadence === 'weekly' || batchMeta.uploadCadence === 'monthly'
      ? batchMeta.uploadCadence
      : 'daily';
  try {
    await setDoc(doc(db, 'users', uid, 'importBatches', safeBatchId), {
      ownerId: uid,
      batchId: safeBatchId,
      reportType: batchMeta.reportType,
      cadence: normalizedCadence,
      fileName: clampStr(batchMeta.fileName, 200),
      reportingPeriodStart: clampStr(batchMeta.reportingPeriodStart, 20),
      reportingPeriodEnd: clampStr(batchMeta.reportingPeriodEnd, 20),
      uploadedAtIso: clampStr(batchMeta.uploadedAt || new Date().toISOString(), 40),
      totalRowsParsed: clampNum(batchMeta.totalRows, 0, 20000),
      inpatientCoreRows: clampNum(batchMeta.inpatientCount, 0, 20000),
      excludedRows: clampNum(
        (batchMeta.homeCareCount || 0) + (batchMeta.excludedNonInpatientCount || 0),
        0,
        20000
      ),
      headerRowNumber: clampNum(batchMeta.headerRowNumber || 3, 1, 20),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, batchPath);
  }

  // Enforce automatic 45-day rolling retention immediately after upload
  const { prunedDates, cutoffDate } = await pruneExpiredCloudData(uid, newestDate);
  return { savedSummaries, prunedDates, cutoffDate };
}
