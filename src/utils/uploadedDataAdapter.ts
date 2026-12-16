import {
  AppState,
  AuditPeriod,
  AuditRequirement,
  AuditRequirementEntry,
  BedOccupancyRecord,
  Department,
  DischargeRecord,
  DrgRecord,
  PatientEpisode,
  Physician,
  RequirementStatus,
  VteStartRule,
  Ward,
} from '../types/models';
import {
  buildDailyBedSnapshots,
  DailyBedSnapshot,
} from './bedOccupancyAuditEngine';
import {
  buildCanonicalEpisodeKey,
  buildEpisodeResolutionIndex,
  computeOverviewAuditSummary,
  EpisodeResolutionIndex,
  evaluateSingleBedField,
  formatNeverWrittenDateContext,
  OverviewAuditSummary,
  resolveResponsibleSpecialist,
  TrackingScope,
  UNASSIGNED_SPECIALIST_LABEL,
} from './bedFieldReviewEngine';
import { generateAutoBedOccupancyFindings } from './autoFindingsEngine';
import {
  cleanEntityLabel,
  getEffectiveExclusionCategory,
} from './hospitalImportEngine';

export interface UploadedDatasetSummary {
  hasAnyUploadedData: boolean;
  totalBatches: number;
  bedBatchesCount: number;
  dischargeBatchesCount: number;
  drgBatchesCount: number;
  latestSnapshotDate: string | null;
  selectedSnapshotDate: string | null;
  snapshotDates: string[];
  snapshotCount: number;
  activeCoreInpatients: number;
  cumulativeCoreInpatients: number;
  excludedBedRecordsOnLatest: number;
  coreDischargeCount: number;
  coreDrgCount: number;
  totalExcludedAllSheets: number;
  primarySourceKind: 'bed_occupancy' | 'drg' | 'discharge' | 'none';
}

function slugId(prefix: string, raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}-${clean || 'unspecified'}`;
}

function makeEntry(
  status: RequirementStatus,
  auditDate: string,
  evidenceRef: string,
  comments: string
): AuditRequirementEntry {
  return {
    status,
    auditorName: 'EMR Daily Bed Occupancy Import',
    auditDate,
    evidenceRef,
    comments,
    source: 'verified_audit',
  };
}

function isSurgicalSpecialtyName(name: string): boolean {
  return /(surg|ortho|neuro\s*surg|uro|ent|ophthalm|ob|gyn|cardiac\s*surg|vascular|plastic)/i.test(
    name
  );
}

function isCriticalCareSpecialtyName(name: string): boolean {
  return /\b(icu|ccu|picu|nicu|sicu|micu|critical|intensive)\b/i.test(name);
}

function deriveWardNameFromBed(bedNumber: string, specialty: string): string {
  const clean = cleanEntityLabel(bedNumber);
  if (!clean) return specialty || 'Inpatient Ward';
  const match = clean.match(/^([A-Za-z0-9\u0600-\u06FF]+(?:-[A-Za-z0-9]+)?)/);
  if (match && match[1]) {
    const token = match[1].replace(/-\d+$/, '');
    if (token.length >= 2) return `${token} Unit`;
  }
  return specialty || 'Inpatient Ward';
}

/**
 * Maps a single Core Inpatient BedOccupancyRecord directly into a live, scored PatientEpisode
 * synchronized with Daily Freshness rules (HO, PN, VTE DATA, VTE Summary) and
 * Episode-Level Deduplication & Subsequent-Day Upgrades (Intial Assessment, OR Notes).
 */
function bedRecordToEpisode(
  rec: BedOccupancyRecord,
  deptId: string,
  wardId: string,
  phyId: string,
  requirements: AuditRequirement[],
  snapshotDate: string,
  episodeIndex?: EpisodeResolutionIndex,
  isCumulativeSecondaryDay = false,
  isCumulativeScope = false,
  vteStartRule: VteStartRule = 'next_day'
): PatientEpisode {
  const df = rec.documentationFields;
  const epKey = buildCanonicalEpisodeKey(rec);
  const epRes = episodeIndex?.byEpisodeKey.get(epKey);
  const hasOps = isCumulativeScope
    ? Boolean(epRes?.orNotes.hasOperation || df.operations?.trim())
    : Boolean(df.operations?.trim());
  const auditDate = snapshotDate || rec.censusDate || rec.admissionDateNormalized || '2026-12-08';

  const reqMap: Record<string, AuditRequirementEntry> = {};

  for (const req of requirements) {
    let entry: AuditRequirementEntry;
    switch (req.id) {
      case 'req-init-assess': {
        if (isCumulativeSecondaryDay) {
          entry = makeEntry(
            'not_applicable',
            auditDate,
            '',
            'Once per Episode — deduplicated across multi-day stay (counted once on latest day)'
          );
        } else {
          const ev = evaluateSingleBedField(rec, 'initial_assessment', auditDate);
          const resolvedAcrossDays = Boolean(epRes?.initialAssessment.resolved);
          const isComplete = ev.status === 'complete' || resolvedAcrossDays;
          const noteText = ev.displayValue || epRes?.initialAssessment.resolvedText || '';
          entry = makeEntry(
            isComplete ? 'complete' : 'pending_verification',
            auditDate,
            isComplete ? 'Bed Occupancy: Intial Assessment' : '',
            isComplete
              ? noteText || `Completed on ${epRes?.initialAssessment.completedDate}`
              : 'Blank / Unverified in uploaded Bed Occupancy export'
          );
        }
        break;
      }
      case 'req-diagnosis': {
        const val = [rec.icd10?.trim(), rec.drgDiagnosis?.trim()].filter(Boolean).join(' · ');
        entry = makeEntry(
          val ? 'complete' : 'pending_verification',
          auditDate,
          rec.icd10?.trim() ? `ICD-10: ${rec.icd10.trim()}` : '',
          val || 'Blank / Unverified in uploaded Bed Occupancy export'
        );
        break;
      }
      case 'req-vte-init': {
        const ev = evaluateSingleBedField(rec, 'vte_data', auditDate, vteStartRule);
        if (ev.status === 'not_applicable') {
          entry = makeEntry(
            'not_applicable',
            auditDate,
            '',
            'Admission Day (LOS = 0) — VTE counted starting Next Day (LOS ≥ 1)'
          );
        } else {
          entry = makeEntry(
            ev.status === 'complete' ? 'complete' : 'pending_verification',
            auditDate,
            ev.status === 'complete' ? `VTE DATA (${auditDate})` : '',
            ev.status === 'complete'
              ? ev.displayValue
              : ev.dailyFreshness === 'outdated'
              ? ev.secondaryMeta
              : `${formatNeverWrittenDateContext(
                  auditDate,
                  rec.admissionDateNormalized || rec.admissionDateRaw,
                  'en'
                )} in uploaded Bed Occupancy export`
          );
        }
        break;
      }
      case 'req-vte-reassess': {
        const ev = evaluateSingleBedField(rec, 'vte_summary', auditDate, vteStartRule);
        if (ev.status === 'not_applicable') {
          entry = makeEntry(
            'not_applicable',
            auditDate,
            '',
            'Admission Day (LOS = 0) — VTE Summary counted starting Next Day (LOS ≥ 1)'
          );
        } else {
          entry = makeEntry(
            ev.status === 'complete' ? 'complete' : 'pending_verification',
            auditDate,
            ev.status === 'complete' ? `VTE Summary (${auditDate})` : '',
            ev.status === 'complete'
              ? ev.displayValue
              : ev.dailyFreshness === 'outdated'
              ? ev.secondaryMeta
              : `${formatNeverWrittenDateContext(
                  auditDate,
                  rec.admissionDateNormalized || rec.admissionDateRaw,
                  'en'
                )} in uploaded Bed Occupancy export`
          );
        }
        break;
      }
      case 'req-sbar': {
        const ev = evaluateSingleBedField(rec, 'handover', auditDate);
        if (ev.status === 'not_applicable') {
          entry = makeEntry(
            'not_applicable',
            auditDate,
            '',
            'Admission Day (LOS = 0) — HandOver required daily starting day after admission'
          );
        } else {
          entry = makeEntry(
            ev.status === 'complete' ? 'complete' : 'pending_verification',
            auditDate,
            ev.status === 'complete' ? ev.extractedTimestamp || `HandOver (${auditDate})` : '',
            ev.status === 'complete'
              ? ev.displayValue
              : ev.dailyFreshness === 'outdated'
              ? ev.secondaryMeta
              : `${formatNeverWrittenDateContext(
                  auditDate,
                  rec.admissionDateNormalized || rec.admissionDateRaw,
                  'en'
                )} in uploaded Bed Occupancy export`
          );
        }
        break;
      }
      case 'req-progress': {
        const ev = evaluateSingleBedField(rec, 'progress_notes', auditDate);
        if (ev.status === 'not_applicable') {
          entry = makeEntry(
            'not_applicable',
            auditDate,
            '',
            'Admission Day (LOS = 0) — PrograssNotes required daily starting day after admission'
          );
        } else {
          entry = makeEntry(
            ev.status === 'complete' ? 'complete' : 'pending_verification',
            auditDate,
            ev.status === 'complete' ? `PrograssNotes (${auditDate})` : '',
            ev.status === 'complete'
              ? ev.displayValue
              : ev.dailyFreshness === 'outdated'
              ? ev.secondaryMeta
              : `${formatNeverWrittenDateContext(
                  auditDate,
                  rec.admissionDateNormalized || rec.admissionDateRaw,
                  'en'
                )} in uploaded Bed Occupancy export`
          );
        }
        break;
      }
      case 'req-medication': {
        const val = df.medicationNames?.trim() || '';
        entry = makeEntry(
          val ? 'complete' : 'pending_verification',
          auditDate,
          val ? 'Bed Occupancy: Medication Names' : '',
          val || 'Blank / Unverified in uploaded Bed Occupancy export'
        );
        break;
      }
      case 'req-preop': {
        entry = hasOps
          ? makeEntry(
              'complete',
              auditDate,
              'Bed Occupancy: Operations',
              df.operations?.trim() || epRes?.orNotes.operationText || ''
            )
          : makeEntry(
              'not_applicable',
              auditDate,
              '',
              'Operations field is blank — Not Applicable'
            );
        break;
      }
      case 'req-opnote': {
        if (isCumulativeSecondaryDay || !hasOps) {
          entry = makeEntry(
            'not_applicable',
            auditDate,
            '',
            isCumulativeSecondaryDay
              ? 'Once per Operation — deduplicated across multi-day stay'
              : 'Operations field is blank — OR Notes Not Applicable'
          );
        } else {
          const val = df.orNotes?.trim() || '';
          const upgradedComplete =
            isCumulativeScope && Boolean(epRes?.orNotes.resolved);
          const isComplete = Boolean(val) || upgradedComplete;
          entry = makeEntry(
            isComplete ? 'complete' : 'pending_verification',
            auditDate,
            isComplete ? 'Bed Occupancy: OR Notes' : '',
            val ||
              (upgradedComplete
                ? `Completed in subsequent upload (${epRes?.orNotes.completedDate}): ${epRes?.orNotes.resolvedText}`
                : `Operation recorded (${df.operations.trim()}), OR Notes Blank / Unverified`)
          );
        }
        break;
      }
      case 'req-forms': {
        const val = df.nutrition?.trim() || '';
        entry = makeEntry(
          val ? 'complete' : 'pending_verification',
          auditDate,
          val ? 'Bed Occupancy: Nutration' : '',
          val || 'Blank / Unverified in uploaded Bed Occupancy export'
        );
        break;
      }
      default: {
        // Not part of daily Bed Occupancy export — exclude from denominator
        entry = makeEntry(
          'not_applicable',
          auditDate,
          '',
          'Not captured in Bed Occupancy export'
        );
        break;
      }
    }
    reqMap[req.id] = entry;
  }

  return {
    id: `up-bed-${rec.id}`,
    patientId: rec.patientName || `Row-${rec.excelRowNumber}`,
    episodeId: rec.bedNumber ? `BED-${rec.bedNumber}` : `ROW-${rec.excelRowNumber}`,
    departmentId: deptId,
    wardId,
    physicianId: phyId,
    admissionDate: rec.admissionDateNormalized || auditDate,
    dischargeDate: null,
    episodeStatus: 'active',
    hasSurgery: hasOps,
    recordSource: 'verified_audit',
    isVerifiedAudit: true,
    lastAuditedDate: auditDate,
    lastAuditor: 'Uploaded Bed Occupancy Snapshot',
    period: auditDate,
    requirements: reqMap,
    auditHistory: [],
  };
}

function drgRecordToEpisode(
  rec: DrgRecord,
  deptId: string,
  wardId: string,
  phyId: string,
  requirements: AuditRequirement[],
  periodCode: string
): PatientEpisode {
  const reqMap: Record<string, AuditRequirementEntry> = {};
  const hasDiag = Boolean(rec.lastDiagnose?.trim() || rec.drg?.trim() || rec.drgName?.trim());

  for (const req of requirements) {
    if (req.id === 'req-diagnosis') {
      reqMap[req.id] = makeEntry(
        hasDiag ? 'complete' : 'pending_verification',
        periodCode,
        rec.drg || '',
        [rec.drg, rec.drgName, rec.lastDiagnose].filter(Boolean).join(' · ')
      );
    } else {
      reqMap[req.id] = makeEntry(
        'not_applicable',
        periodCode,
        '',
        'Monthly DRG sheet — clinical charting fields tracked in Bed Occupancy sheet'
      );
    }
  }

  return {
    id: `up-drg-${rec.id}`,
    patientId: cleanEntityLabel(rec.patientName) || `DRG-${rec.excelRowNumber}`,
    episodeId: rec.drg ? `DRG-${rec.drg}-${rec.excelRowNumber}` : `DRG-ROW-${rec.excelRowNumber}`,
    departmentId: deptId,
    wardId,
    physicianId: phyId,
    admissionDate: periodCode,
    dischargeDate: periodCode,
    episodeStatus: 'discharged',
    hasSurgery: /surg|operat|proc/i.test(rec.typeOfDrg || rec.drgName || ''),
    recordSource: 'verified_audit',
    isVerifiedAudit: true,
    lastAuditedDate: periodCode,
    lastAuditor: 'Uploaded DRG Report',
    period: periodCode,
    requirements: reqMap,
    auditHistory: [],
  };
}

function dischargeRecordToEpisode(
  rec: DischargeRecord,
  deptId: string,
  wardId: string,
  phyId: string,
  requirements: AuditRequirement[],
  periodCode: string
): PatientEpisode {
  const hasOps = Boolean(rec.operations?.trim());
  const hasOrNotesDate = Boolean(rec.orNotesCreationDateRaw?.trim());
  const hasNursingDischarge = Boolean(rec.nursingDischarge?.trim() || rec.dischargedCategory?.trim());
  const reqMap: Record<string, AuditRequirementEntry> = {};

  for (const req of requirements) {
    if (req.id === 'req-discharge-sum') {
      reqMap[req.id] = makeEntry(
        hasNursingDischarge ? 'complete' : 'pending_verification',
        periodCode,
        rec.patientAdmissionGuid || '',
        [rec.dischargedCategory, rec.dischargeType, rec.nursingDischarge]
          .filter(Boolean)
          .join(' · ')
      );
    } else if (req.id === 'req-opnote') {
      reqMap[req.id] = !hasOps
        ? makeEntry('not_applicable', periodCode, '', 'No operations documented')
        : makeEntry(
            hasOrNotesDate ? 'complete' : 'pending_verification',
            periodCode,
            rec.orNotesCreationDateRaw || '',
            hasOrNotesDate
              ? `OR Notes created: ${rec.orNotesCreationDateRaw}`
              : `Operation (${rec.operations}) without OR Notes creation timestamp`
          );
    } else {
      reqMap[req.id] = makeEntry(
        'not_applicable',
        periodCode,
        '',
        'Discharge sheet — daily inpatient notes tracked in Bed Occupancy sheet'
      );
    }
  }

  return {
    id: `up-disch-${rec.id}`,
    patientId: cleanEntityLabel(rec.patientName || '') || rec.patientAdmissionGuid || `DISCH-${rec.excelRowNumber}`,
    episodeId: rec.patientAdmissionGuid || `BED-${rec.admissionBed || rec.excelRowNumber}`,
    departmentId: deptId,
    wardId,
    physicianId: phyId,
    admissionDate: periodCode,
    dischargeDate: periodCode,
    episodeStatus: 'discharged',
    hasSurgery: hasOps,
    recordSource: 'verified_audit',
    isVerifiedAudit: true,
    lastAuditedDate: periodCode,
    lastAuditor: 'Uploaded Discharge Report',
    period: periodCode,
    requirements: reqMap,
    auditHistory: [],
  };
}

/**
 * Computes summary metadata + builds a clean AppState strictly derived from uploaded hospital files,
 * completely isolated from the 9 fictional sample episodes.
 */
export function buildUploadedActiveDataset(
  rawState: AppState,
  trackingScope: TrackingScope = 'daily',
  selectedReportingDate: string | null = null,
  vteStartRuleArg?: VteStartRule,
  selectedDatesArg?: string[]
): {
  summary: UploadedDatasetSummary;
  projectedState: AppState;
  snapshots: DailyBedSnapshot[];
  bedOverview: OverviewAuditSummary | null;
} {
  const hi = rawState.hospitalImports;
  const vteStartRule: VteStartRule =
    vteStartRuleArg || rawState.targets.vteStartRule || 'next_day';
  const snapshots = buildDailyBedSnapshots(hi.bedOccupancyRecords, hi.batches);

  const selectedDateSet =
    selectedDatesArg && selectedDatesArg.length > 0 ? new Set(selectedDatesArg) : null;
  const multiSelectedSnapshots = selectedDateSet
    ? snapshots.filter((s) => selectedDateSet.has(s.date))
    : [];
  const effectiveFocalDate =
    multiSelectedSnapshots.length > 0
      ? multiSelectedSnapshots[0].date
      : selectedReportingDate;

  const selectedIndex =
    effectiveFocalDate && snapshots.some((s) => s.date === effectiveFocalDate)
      ? snapshots.findIndex((s) => s.date === effectiveFocalDate)
      : 0;
  const activeSnapshot = snapshots[selectedIndex] || null;
  const previousSnapshot =
    selectedIndex >= 0 && selectedIndex + 1 < snapshots.length
      ? snapshots[selectedIndex + 1]
      : null;

  const coreDischarges = hi.dischargeRecords.filter(
    (r) => getEffectiveExclusionCategory(r) === 'inpatient'
  );
  const coreDrgs = hi.drgRecords.filter(
    (r) => getEffectiveExclusionCategory(r) === 'inpatient'
  );

  const excludedBedTotal = hi.bedOccupancyRecords.filter(
    (r) => getEffectiveExclusionCategory(r) !== 'inpatient'
  ).length;
  const excludedDischTotal = hi.dischargeRecords.length - coreDischarges.length;
  const excludedDrgTotal = hi.drgRecords.length - coreDrgs.length;
  const cumulativeCoreInpatients = snapshots.reduce((sum, s) => sum + s.coreInpatients.length, 0);

  const primarySourceKind: UploadedDatasetSummary['primarySourceKind'] =
    activeSnapshot && activeSnapshot.coreInpatients.length > 0
      ? 'bed_occupancy'
      : coreDrgs.length > 0
      ? 'drg'
      : coreDischarges.length > 0
      ? 'discharge'
      : 'none';

  const summary: UploadedDatasetSummary = {
    hasAnyUploadedData: hi.batches.length > 0,
    totalBatches: hi.batches.length,
    bedBatchesCount: hi.batches.filter((b) => b.reportType === 'bed_occupancy').length,
    dischargeBatchesCount: hi.batches.filter((b) => b.reportType === 'discharge').length,
    drgBatchesCount: hi.batches.filter((b) => b.reportType === 'drg').length,
    latestSnapshotDate: snapshots[0]?.date || null,
    selectedSnapshotDate: activeSnapshot?.date || null,
    snapshotDates: snapshots.map((s) => s.date),
    snapshotCount: snapshots.length,
    activeCoreInpatients: activeSnapshot?.coreInpatients.length || 0,
    cumulativeCoreInpatients,
    excludedBedRecordsOnLatest: activeSnapshot?.excludedRecords.length || 0,
    coreDischargeCount: coreDischarges.length,
    coreDrgCount: coreDrgs.length,
    totalExcludedAllSheets: excludedBedTotal + excludedDischTotal + excludedDrgTotal,
    primarySourceKind,
  };

  // Dynamic registries derived ONLY from uploaded hospital records (no demo records mixed in)
  const deptMap = new Map<string, Department>();
  const wardMap = new Map<string, Ward>();
  const phyMap = new Map<string, Physician>();

  const ensureDepartment = (rawName: string): string => {
    const cleanName = cleanEntityLabel(rawName) || 'General Inpatient';
    const id = slugId('up-dept', cleanName);
    if (!deptMap.has(id)) {
      deptMap.set(id, {
        id,
        code: cleanName.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'DEPT',
        nameEn: cleanName,
        nameAr: cleanName,
        specialtyEn: cleanName,
        specialtyAr: cleanName,
        isSurgical: isSurgicalSpecialtyName(cleanName),
        isCriticalCare: isCriticalCareSpecialtyName(cleanName),
        headNameEn: 'Specialty Lead',
        headNameAr: 'رئيس التخصص',
        active: true,
      });
    }
    return id;
  };

  const ensureWard = (rawWard: string, deptId: string): string => {
    const cleanWard = cleanEntityLabel(rawWard) || 'Inpatient Ward';
    const id = slugId('up-ward', `${deptId}-${cleanWard}`);
    if (!wardMap.has(id)) {
      wardMap.set(id, {
        id,
        code: cleanWard.slice(0, 8).toUpperCase(),
        nameEn: cleanWard,
        nameAr: cleanWard,
        departmentId: deptId,
        bedCount: 20,
        active: true,
      });
    }
    return id;
  };

  /**
   * Registers a Responsible Documenting Specialist (NEVER the Consultant / TreatingPhysicianName).
   */
  const ensureSpecialist = (rawName: string, deptId: string, specialtyName: string): string => {
    const cleanName = cleanEntityLabel(rawName) || UNASSIGNED_SPECIALIST_LABEL;
    const id = slugId('up-spec', cleanName);
    if (!phyMap.has(id)) {
      phyMap.set(id, {
        id,
        employeeCode:
          cleanName === UNASSIGNED_SPECIALIST_LABEL
            ? 'PENDING'
            : `SPEC-${String(phyMap.size + 1).padStart(3, '0')}`,
        nameEn: cleanName,
        nameAr: cleanName,
        specialtyEn: cleanEntityLabel(specialtyName) || 'Inpatient Medicine',
        specialtyAr: cleanEntityLabel(specialtyName) || 'الطب السريري',
        departmentId: deptId,
        titleEn:
          cleanName === UNASSIGNED_SPECIALIST_LABEL
            ? 'Unassigned Specialist (Pending)'
            : 'Responsible Documenting Specialist',
        titleAr:
          cleanName === UNASSIGNED_SPECIALIST_LABEL
            ? 'أخصائي غير مسجل (قيد التحديد)'
            : 'الأخصائي الموثِّق المسؤول',
        active: true,
      });
    }
    return id;
  };

  const overrides = rawState.uploadedAuditOverrides || {};
  const episodes: PatientEpisode[] = [];
  const auditPeriods: AuditPeriod[] = [];
  let bedOverview: OverviewAuditSummary | null = null;

  if (primarySourceKind === 'bed_occupancy' && activeSnapshot) {
    const effectiveScopeSnapshots =
      multiSelectedSnapshots.length >= 2 ? multiSelectedSnapshots : snapshots;
    const isCumulativeScope =
      trackingScope === 'cumulative' || multiSelectedSnapshots.length >= 2;
    const effectiveTrackingScope: TrackingScope = isCumulativeScope ? 'cumulative' : 'daily';

    // Build overview summary across either selected reporting day or selected multi-day window
    bedOverview = computeOverviewAuditSummary(
      activeSnapshot,
      previousSnapshot,
      rawState.targets.overallComplianceTarget,
      effectiveScopeSnapshots,
      effectiveTrackingScope,
      vteStartRule
    );

    const episodeIndex = buildEpisodeResolutionIndex(effectiveScopeSnapshots);
    const activeSnapshots = isCumulativeScope ? effectiveScopeSnapshots : [activeSnapshot];
    const seenEpisodeKeys = new Set<string>();

    for (const snap of activeSnapshots) {
      for (const rec of snap.coreInpatients) {
        const epKey = buildCanonicalEpisodeKey(rec);
        const isCumulativeSecondaryDay = isCumulativeScope && seenEpisodeKeys.has(epKey);
        seenEpisodeKeys.add(epKey);

        const deptId = ensureDepartment(rec.specialty);
        const wardId = ensureWard(deriveWardNameFromBed(rec.bedNumber, rec.specialty), deptId);
        // STRICT GOVERNANCE RULE: Score Responsible Documenting Specialist ONLY (NOT Consultant)
        const baseEp = bedRecordToEpisode(
          rec,
          deptId,
          wardId,
          '',
          rawState.requirements,
          snap.date,
          episodeIndex,
          isCumulativeSecondaryDay,
          isCumulativeScope,
          vteStartRule
        );
        const hasMissingDocs = Object.values(baseEp.requirements).some(
          (entry) => entry.status !== 'complete' && entry.status !== 'not_applicable'
        );
        const resolvedSpec = resolveResponsibleSpecialist(rec, null, undefined, {
          excludeDoneOnlySpecialists: hasMissingDocs,
        });
        const phyId = ensureSpecialist(resolvedSpec.name, deptId, rec.specialty);
        baseEp.physicianId = phyId;
        // Keep unique ID per snapshot date in cumulative mode
        const scopedEp: PatientEpisode = isCumulativeScope
          ? { ...baseEp, id: `up-bed-${snap.date}-${rec.id}` }
          : baseEp;
        episodes.push(overrides[scopedEp.id] || overrides[baseEp.id] || scopedEp);
      }
    }

    // Also register any specialists extracted from field-level documentation cells
    for (const sp of bedOverview.specialistPerformance) {
      const deptId = ensureDepartment(sp.specialties[0] || 'General Inpatient');
      ensureSpecialist(sp.name, deptId, sp.specialties[0] || 'General Inpatient');
    }

    // Build audit periods from uploaded dated snapshots (chronological oldest -> newest for charts)
    const orderedSnapshots = [...snapshots].reverse();
    for (const snap of orderedSnapshots) {
      auditPeriods.push({
        id: `up-period-${snap.date}`,
        code: snap.date,
        labelEn: snap.date,
        labelAr: snap.date,
        startDate: snap.date,
        endDate: snap.date,
        status: snap.date === activeSnapshot.date ? 'open' : 'closed',
      });
    }
  } else if (primarySourceKind === 'drg') {
    const latestDrgBatch = hi.batches.find((b) => b.reportType === 'drg');
    const pCode = latestDrgBatch?.reportingPeriodStart || '2026-12-08';
    for (const rec of coreDrgs) {
      const deptId = ensureDepartment(rec.parentSpecialty);
      const wardId = ensureWard(rec.parentSpecialty || 'Inpatient', deptId);
      const phyId = ensureSpecialist(UNASSIGNED_SPECIALIST_LABEL, deptId, rec.parentSpecialty);
      const baseEp = drgRecordToEpisode(
        rec,
        deptId,
        wardId,
        phyId,
        rawState.requirements,
        pCode
      );
      episodes.push(overrides[baseEp.id] || baseEp);
    }
    auditPeriods.push({
      id: `up-period-${pCode}`,
      code: pCode,
      labelEn: `DRG (${pCode})`,
      labelAr: `DRG (${pCode})`,
      startDate: pCode,
      endDate: latestDrgBatch?.reportingPeriodEnd || pCode,
      status: 'open',
    });
  } else if (primarySourceKind === 'discharge') {
    const latestDischBatch = hi.batches.find((b) => b.reportType === 'discharge');
    const pCode = latestDischBatch?.reportingPeriodStart || '2026-12-08';
    for (const rec of coreDischarges) {
      const specLabel =
        cleanEntityLabel(rec.specialtyName || '') ||
        cleanEntityLabel(rec.location || '') ||
        'Discharged Inpatient';
      const deptId = ensureDepartment(specLabel);
      const wardId = ensureWard(rec.location || rec.admissionBed || specLabel, deptId);
      const phyId = ensureSpecialist(UNASSIGNED_SPECIALIST_LABEL, deptId, specLabel);
      const baseEp = dischargeRecordToEpisode(
        rec,
        deptId,
        wardId,
        phyId,
        rawState.requirements,
        pCode
      );
      episodes.push(overrides[baseEp.id] || baseEp);
    }
    auditPeriods.push({
      id: `up-period-${pCode}`,
      code: pCode,
      labelEn: `Discharge (${pCode})`,
      labelAr: `الخروج (${pCode})`,
      startDate: pCode,
      endDate: latestDischBatch?.reportingPeriodEnd || pCode,
      status: 'open',
    });
  }

  const departments = Array.from(deptMap.values()).sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  const specialists = Array.from(phyMap.values()).sort((a, b) => {
    if (a.nameEn === UNASSIGNED_SPECIALIST_LABEL) return 1;
    if (b.nameEn === UNASSIGNED_SPECIALIST_LABEL) return -1;
    return a.nameEn.localeCompare(b.nameEn);
  });

  // Filter out seeded demo findings & actions (seeded IDs are short like 'fnd-1' / 'act-1')
  // Keep user-created findings (`Date.now()`) AND auto-generated Bed Occupancy findings (preserving any saved status overrides)
  const isUserAddedId = (id: string) => /\d{10,}/.test(id);
  const userCreatedFindings = rawState.findings.filter((f) => isUserAddedId(f.id));
  const autoBedFindings = bedOverview
    ? generateAutoBedOccupancyFindings(bedOverview, departments, specialists, rawState.findings)
    : [];
  const uploadedFindings = [...userCreatedFindings, ...autoBedFindings];
  const uploadedActions = rawState.correctiveActions.filter((a) => isUserAddedId(a.id));

  const projectedState: AppState = {
    ...rawState,
    departments,
    wards: Array.from(wardMap.values()),
    physicians: specialists,
    episodes,
    findings: uploadedFindings,
    correctiveActions: uploadedActions,
    auditPeriods,
  };

  return { summary, projectedState, snapshots, bedOverview };
}
