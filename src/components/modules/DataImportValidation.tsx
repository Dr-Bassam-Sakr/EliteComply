import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  FileSpreadsheet,
  Info,
  Link2,
  RefreshCw,
  Search,
  Unlink,
  Upload,
} from 'lucide-react';
import { RETENTION_WINDOW_DAYS } from '../../utils/multiDayTrendEngine';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import {
  AdmissionMatchLink,
  BedOccupancyRecord,
  HospitalImportBatch,
  HospitalReportType,
  RecordExclusionCategory,
  UploadCadence,
} from '../../types/models';
import { REFERENCE_TODAY } from '../../utils/analytics';
import { exportRowsToCsv } from '../../utils/excelUtils';
import {
  autoMapHospitalColumns,
  cleanEntityLabel,
  detectSnapshotDateFromTable,
  downloadHospitalReportTemplate,
  extractTableFromMatrix,
  getEffectiveExclusionCategory,
  getFieldSpecsForReport,
  RawWorksheetMatrix,
  readHospitalWorkbook,
  validateAndBuildHospitalRecords,
} from '../../utils/hospitalImportEngine';
import {
  buildDailyBedSnapshots,
  evaluateDocCategoryStatus,
  getCleanedBedRecord,
} from '../../utils/bedOccupancyAuditEngine';
import { BridgeAutoFetchPanel } from './upload/BridgeAutoFetchPanel';
import { DayOverDayPanel } from './bedOccupancy/DayOverDayPanel';
import { ExcludedRecordsPanel } from './bedOccupancy/ExcludedRecordsPanel';
import { SingleFieldReviewPanel } from './bedOccupancy/SingleFieldReviewPanel';
import { DischargeCycleReviewPanel } from './reports/DischargeCycleReviewPanel';
import { MonthlyDrgBenchmarkPanel } from './reports/MonthlyDrgBenchmarkPanel';
import { UnifiedUploadPortal } from './upload/UnifiedUploadPortal';
import { BedWorkspaceTabId } from '../../utils/bedFieldReviewEngine';
import {
  EmptyState,
  KpiCard,
  PageHeader,
  SectionCard,
} from '../ui/CommonUI';

type WorkspaceTab =
  | 'daily_review'
  | 'discharge_review'
  | 'drg_benchmark'
  | 'excluded'
  | 'matching'
  | 'history'
  | 'errors'
  | 'analysis';

type DailyReviewSubView = 'field_tabs' | 'bed_table' | 'day_over_day';

type AnalysisSubTab =
  | 'occupancy'
  | 'admissions'
  | 'los'
  | 'dept_phy'
  | 'drg_fin'
  | 'docs'
  | 'readmissions';

type DocCellStatus = 'complete' | 'blank' | 'not_applicable';

const REPORT_TYPES: HospitalReportType[] = ['bed_occupancy', 'discharge', 'drg'];

function formatMoney(v: number | null, naLabel = 'Not recorded'): string {
  if (v === null || !Number.isFinite(v)) return naLabel;
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatNum(v: number | null, dec = 1, naLabel = 'Not recorded'): string {
  if (v === null || !Number.isFinite(v)) return naLabel;
  return v.toFixed(dec);
}

function getExclusionLabel(cat: RecordExclusionCategory): string {
  switch (cat) {
    case 'inpatient':
      return 'Core Inpatient';
    case 'home_care':
      return 'Excluded: Home Care';
    case 'dialysis':
      return 'Excluded: Dialysis';
    case 'er':
      return 'Excluded: ER';
    case 'outpatient':
      return 'Excluded: Outpatient';
    case 'pharmacy':
      return 'Excluded: Pharmacy';
    case 'cafeteria':
      return 'Excluded: Cafeteria';
    case 'test_dummy':
      return 'Excluded: Test / Dummy';
  }
}

function getExclusionTone(cat: RecordExclusionCategory): string {
  if (cat === 'inpatient') return 'text-[#0D7377] font-medium';
  if (cat === 'test_dummy') return 'text-red-700 font-medium';
  if (cat === 'home_care' || cat === 'dialysis') return 'text-amber-700 font-medium';
  return 'text-slate-500 font-medium';
}

function isLinkPending(link: AdmissionMatchLink): boolean {
  return (
    link.matchStatus === 'pending_verification' ||
    link.matchMethod === 'auto_partial_ambiguous'
  );
}

function DocStatusTag({
  status,
  labels,
  tooltip,
}: {
  status: DocCellStatus;
  labels: { complete: string; blank: string; na: string };
  tooltip?: string;
}) {
  if (status === 'complete') {
    return (
      <span
        title={tooltip || labels.complete}
        className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border border-emerald-200 bg-emerald-50 text-emerald-800 whitespace-nowrap"
      >
        {labels.complete}
      </span>
    );
  }
  if (status === 'not_applicable') {
    return (
      <span
        title={tooltip || labels.na}
        className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border border-slate-200 bg-slate-50 text-slate-500 whitespace-nowrap"
      >
        {labels.na}
      </span>
    );
  }
  return (
    <span
      title={tooltip || labels.blank}
      className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border border-amber-200 bg-amber-50 text-amber-800 whitespace-nowrap"
    >
      {labels.blank}
    </span>
  );
}

export function DataImportValidation() {
  const {
    state,
    trackingScope,
    setTrackingScope,
    selectedReportingDate,
    setSelectedReportingDate,
    allDailySummaries,
    retentionCutoffDate,
    cloudUser,
    cloudSyncStatus,
    cloudSavedCount,
    signInWithGoogle,
    syncLocalUploadsToCloud,
    vteStartRule,
    setVteStartRule,
    lang,
    t,
    saveHospitalImportBatch,
    createManualAdmissionMatch,
    verifyPendingMatch,
    removeAdmissionMatch,
  } = useApp();

  const di = t.dataImport;
  const hi = state.hospitalImports;

  const uploadPortalRef = useRef<HTMLDivElement | null>(null);
  const focusUploadPortal = () => {
    uploadPortalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('daily_review');
  const [dailySubView, setDailySubView] = useState<DailyReviewSubView>('field_tabs');
  const [activeBedField, setActiveBedField] = useState<BedWorkspaceTabId>('overview');
  const [analysisSubTab, setAnalysisSubTab] = useState<AnalysisSubTab>('occupancy');

  // Daily Bed Occupancy Review filters
  const [dailySearch, setDailySearch] = useState<string>('');
  const [dailySpecialtyFilter, setDailySpecialtyFilter] = useState<string>('all');
  const [dailyPhysicianFilter, setDailyPhysicianFilter] = useState<string>('all');
  const [dailyStatusFilter, setDailyStatusFilter] = useState<
    'all' | 'with_blanks' | 'pending_match' | 'los_above_alos'
  >('all');
  const [comparisonDimension, setComparisonDimension] = useState<'specialty' | 'physician'>(
    'specialty'
  );

  // Upload & Staging State
  const [selectedReportType, setSelectedReportType] =
    useState<HospitalReportType>('bed_occupancy');
  const [rawWorkbook, setRawWorkbook] = useState<RawWorksheetMatrix | null>(null);
  const [headerRowNumber, setHeaderRowNumber] = useState<number>(3);
  const [uploadCadence, setUploadCadence] = useState<UploadCadence>('daily');
  const [periodStart, setPeriodStart] = useState<string>(REFERENCE_TODAY);
  const [periodEnd, setPeriodEnd] = useState<string>(REFERENCE_TODAY);
  const [isDemoUpload, setIsDemoUpload] = useState<boolean>(false);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [showMappingEditor, setShowMappingEditor] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [errorRow3Columns, setErrorRow3Columns] = useState<string[]>([]);

  // Batch detail inspector in History tab
  const [inspectedBatchId, setInspectedBatchId] = useState<string | null>(null);

  // Manual matching form state
  const [matchBedId, setMatchBedId] = useState<string>('');
  const [matchDischargeId, setMatchDischargeId] = useState<string>('');
  const [matchDrgId, setMatchDrgId] = useState<string>('');
  const [matchNotes, setMatchNotes] = useState<string>('');
  const [matchUser, setMatchUser] = useState<string>('Clinical Governance Manager');

  const draftBatchId = useMemo(
    () => `batch-preview-${selectedReportType}`,
    [selectedReportType]
  );

  // Extract table dynamically whenever rawWorkbook or headerRowNumber changes
  const extracted = useMemo(() => {
    if (!rawWorkbook) return null;
    return extractTableFromMatrix(rawWorkbook.matrix, headerRowNumber);
  }, [rawWorkbook, headerRowNumber]);

  const previewValidation = useMemo(() => {
    if (!extracted) return null;
    return validateAndBuildHospitalRecords(
      selectedReportType,
      extracted,
      mapping,
      draftBatchId,
      periodStart
    );
  }, [extracted, selectedReportType, mapping, draftBatchId, periodStart]);

  // Duplicate & overlapping period detection against historical batches
  const duplicateAndOverlap = useMemo(() => {
    if (!previewValidation) {
      return {
        duplicateBatches: [] as HospitalImportBatch[],
        overlapBatches: [] as HospitalImportBatch[],
      };
    }
    const sameTypeBatches = hi.batches.filter((b) => b.reportType === selectedReportType);
    const duplicateBatches = sameTypeBatches.filter(
      (b) =>
        b.rowSignature === previewValidation.rowSignature ||
        (rawWorkbook &&
          b.fileName.toLowerCase() === rawWorkbook.fileName.toLowerCase() &&
          b.reportingPeriodStart === periodStart &&
          b.reportingPeriodEnd === periodEnd)
    );
    const overlapBatches = sameTypeBatches.filter(
      (b) => b.reportingPeriodStart <= periodEnd && b.reportingPeriodEnd >= periodStart
    );
    return { duplicateBatches, overlapBatches };
  }, [previewValidation, hi.batches, selectedReportType, rawWorkbook, periodStart, periodEnd]);

  // Dated daily Bed Occupancy snapshots (deduplicated per date, strictly separating Core Inpatient from Excluded rows)
  const dailySnapshots = useMemo(
    () => buildDailyBedSnapshots(hi.bedOccupancyRecords, hi.batches),
    [hi.bedOccupancyRecords, hi.batches]
  );

  const activeSnapshotDate = useMemo(() => {
    if (selectedReportingDate && dailySnapshots.some((s) => s.date === selectedReportingDate)) {
      return selectedReportingDate;
    }
    return dailySnapshots[0]?.date || '';
  }, [selectedReportingDate, dailySnapshots]);

  const activeDailySnapshot = useMemo(
    () => dailySnapshots.find((s) => s.date === activeSnapshotDate) || dailySnapshots[0] || null,
    [dailySnapshots, activeSnapshotDate]
  );

  // Exclusion classification across ALL stored records (core inpatient KPIs exclude Home Care, Dialysis, ER, Outpatient, Pharmacy, Cafeteria, Test/Dummy)
  const exclusionSummary = useMemo(() => {
    const totals = {
      inpatientBed: 0,
      inpatientDischarge: 0,
      inpatientDrg: 0,
      homeCare: 0,
      dialysis: 0,
      er: 0,
      outpatient: 0,
      pharmacy: 0,
      cafeteria: 0,
      testDummy: 0,
    };

    const tallyExcluded = (cat: RecordExclusionCategory) => {
      if (cat === 'home_care') totals.homeCare++;
      else if (cat === 'dialysis') totals.dialysis++;
      else if (cat === 'er') totals.er++;
      else if (cat === 'outpatient') totals.outpatient++;
      else if (cat === 'pharmacy') totals.pharmacy++;
      else if (cat === 'cafeteria') totals.cafeteria++;
      else if (cat === 'test_dummy') totals.testDummy++;
    };

    for (const r of hi.bedOccupancyRecords) {
      const cat = getEffectiveExclusionCategory(r);
      if (cat === 'inpatient') totals.inpatientBed++;
      else tallyExcluded(cat);
    }
    for (const r of hi.dischargeRecords) {
      const cat = getEffectiveExclusionCategory(r);
      if (cat === 'inpatient') totals.inpatientDischarge++;
      else tallyExcluded(cat);
    }
    for (const r of hi.drgRecords) {
      const cat = getEffectiveExclusionCategory(r);
      if (cat === 'inpatient') totals.inpatientDrg++;
      else tallyExcluded(cat);
    }

    const excludedNonInpatient =
      totals.dialysis +
      totals.er +
      totals.outpatient +
      totals.pharmacy +
      totals.cafeteria +
      totals.testDummy;
    const totalExcludedAll = totals.homeCare + excludedNonInpatient;
    return { ...totals, excludedNonInpatient, totalExcludedAll };
  }, [hi.bedOccupancyRecords, hi.dischargeRecords, hi.drgRecords]);

  // Active inpatient slices (strictly filtered & cleaned of trailing dots / extra spaces)
  const inpatientBedRecords = useMemo(
    () =>
      hi.bedOccupancyRecords
        .filter((r) => getEffectiveExclusionCategory(r) === 'inpatient')
        .map(getCleanedBedRecord),
    [hi.bedOccupancyRecords]
  );
  // Active daily snapshot Core Inpatient records (used for Daily Review & Specialty/Physician comparisons so multiple dates never double-count)
  const activeDayCoreInpatients = useMemo(
    () => (activeDailySnapshot ? activeDailySnapshot.coreInpatients : []),
    [activeDailySnapshot]
  );
  const inpatientDischargeRecords = useMemo(
    () => hi.dischargeRecords.filter((r) => getEffectiveExclusionCategory(r) === 'inpatient'),
    [hi.dischargeRecords]
  );
  const inpatientDrgRecords = useMemo(
    () => hi.drgRecords.filter((r) => getEffectiveExclusionCategory(r) === 'inpatient'),
    [hi.drgRecords]
  );

  // Fast record lookups
  const dischargeById = useMemo(
    () => new Map(hi.dischargeRecords.map((r) => [r.id, r])),
    [hi.dischargeRecords]
  );
  const drgById = useMemo(
    () => new Map(hi.drgRecords.map((r) => [r.id, r])),
    [hi.drgRecords]
  );
  const bedById = useMemo(
    () => new Map(hi.bedOccupancyRecords.map((r) => [r.id, r])),
    [hi.bedOccupancyRecords]
  );

  // Smart Matching partitions (Verified vs Pending Verification)
  const verifiedLinks = useMemo(
    () => hi.matchLinks.filter((l) => !isLinkPending(l)),
    [hi.matchLinks]
  );
  const pendingLinks = useMemo(
    () => hi.matchLinks.filter((l) => isLinkPending(l)),
    [hi.matchLinks]
  );

  // Map BedOccupancyRecordId -> AdmissionMatchLink
  const linkByBedId = useMemo(() => {
    const map = new Map<string, AdmissionMatchLink>();
    for (const l of hi.matchLinks) {
      if (l.bedOccupancyRecordId) {
        map.set(l.bedOccupancyRecordId, l);
      }
    }
    return map;
  }, [hi.matchLinks]);

  const linkedRecordIds = useMemo(() => {
    const bed = new Set<string>();
    const discharge = new Set<string>();
    const drg = new Set<string>();
    for (const l of hi.matchLinks) {
      if (l.bedOccupancyRecordId) bed.add(l.bedOccupancyRecordId);
      if (l.dischargeRecordId) discharge.add(l.dischargeRecordId);
      if (l.drgRecordId) drg.add(l.drgRecordId);
    }
    return { bed, discharge, drg };
  }, [hi.matchLinks]);

  const unmatchedBed = useMemo(
    () => inpatientBedRecords.filter((r) => !linkedRecordIds.bed.has(r.id)),
    [inpatientBedRecords, linkedRecordIds.bed]
  );
  const unmatchedDischarge = useMemo(
    () => inpatientDischargeRecords.filter((r) => !linkedRecordIds.discharge.has(r.id)),
    [inpatientDischargeRecords, linkedRecordIds.discharge]
  );
  const unmatchedDrg = useMemo(
    () => inpatientDrgRecords.filter((r) => !linkedRecordIds.drg.has(r.id)),
    [inpatientDrgRecords, linkedRecordIds.drg]
  );

  const totalUnmatched =
    unmatchedBed.length + unmatchedDischarge.length + unmatchedDrg.length;

  const allValidationIssues = useMemo(
    () =>
      hi.batches.flatMap((b) =>
        b.issues.map((issue) => ({
          batchId: b.id,
          fileName: b.fileName,
          reportType: b.reportType,
          uploadedAt: b.uploadedAt,
          ...issue,
        }))
      ),
    [hi.batches]
  );

  const hardErrorCount = useMemo(
    () => allValidationIssues.filter((i) => i.severity === 'error').length,
    [allValidationIssues]
  );
  const warningCount = useMemo(
    () => allValidationIssues.filter((i) => i.severity === 'warning').length,
    [allValidationIssues]
  );

  // Daily Review filter options (scoped to active daily snapshot's cleaned Core Inpatients)
  const dailyFilterOptions = useMemo(() => {
    const specialties = new Set<string>();
    const physicians = new Set<string>();
    for (const r of activeDayCoreInpatients) {
      if (r.specialty) specialties.add(r.specialty);
      if (r.treatingPhysicianName) physicians.add(r.treatingPhysicianName);
    }
    return {
      specialties: Array.from(specialties).sort(),
      physicians: Array.from(physicians).sort(),
    };
  }, [activeDayCoreInpatients]);

  // Compute documentation statuses for each active Bed Occupancy row using the 8-category audit rules
  const getBedRowStatuses = (r: BedOccupancyRecord) => {
    const hasOps = Boolean(r.documentationFields.operations?.trim());
    const initialAssessment: DocCellStatus = evaluateDocCategoryStatus(r, 'initial_assessment');
    const icd10: DocCellStatus = evaluateDocCategoryStatus(r, 'diagnosis');
    const vte: DocCellStatus = evaluateDocCategoryStatus(r, 'vte');
    const handOver: DocCellStatus = evaluateDocCategoryStatus(r, 'handover');
    const progressNotes: DocCellStatus = evaluateDocCategoryStatus(r, 'progress_notes');
    const orNotes: DocCellStatus = evaluateDocCategoryStatus(r, 'operative_notes');
    const medications: DocCellStatus = evaluateDocCategoryStatus(r, 'medications');
    const nutrition: DocCellStatus = evaluateDocCategoryStatus(r, 'nutrition');

    const statuses = [
      initialAssessment,
      icd10,
      vte,
      handOver,
      progressNotes,
      orNotes,
      medications,
      nutrition,
    ];
    const hasBlank = statuses.includes('blank');
    return {
      initialAssessment,
      icd10,
      vte,
      handOver,
      progressNotes,
      orNotes,
      medications,
      nutrition,
      hasBlank,
      hasOps,
    };
  };

  const filteredDailyBedRecords = useMemo(() => {
    const q = dailySearch.trim().toLowerCase();
    return activeDayCoreInpatients.filter((r) => {
      if (dailySpecialtyFilter !== 'all' && r.specialty !== dailySpecialtyFilter) {
        return false;
      }
      if (dailyPhysicianFilter !== 'all' && r.treatingPhysicianName !== dailyPhysicianFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.bedNumber} ${r.patientName} ${r.treatingPhysicianName} ${r.specialty} ${r.icd10} ${r.drgDiagnosis} ${r.drg} ${r.visitType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (dailyStatusFilter === 'with_blanks') {
        if (!getBedRowStatuses(r).hasBlank) return false;
      } else if (dailyStatusFilter === 'pending_match') {
        const link = linkByBedId.get(r.id);
        if (!link || !isLinkPending(link)) return false;
      } else if (dailyStatusFilter === 'los_above_alos') {
        if (r.sourceLos === null || r.eliteAlos === null || r.sourceLos <= r.eliteAlos) {
          return false;
        }
      }
      return true;
    });
  }, [
    activeDayCoreInpatients,
    dailySearch,
    dailySpecialtyFilter,
    dailyPhysicianFilter,
    dailyStatusFilter,
    linkByBedId,
  ]);

  // Comparison Panel: Active Daily Snapshot Core Inpatients vs Matched Discharge & DRG records
  const comparisonSummary = useMemo(() => {
    let sumBedLos = 0;
    let cntBedLos = 0;
    let sumBedAlos = 0;
    let cntBedAlos = 0;
    let matchedToDischarge = 0;
    let matchedToDrg = 0;
    let pendingCount = 0;
    let sumMatchedDrgLos = 0;
    let cntMatchedDrgLos = 0;
    let sumMatchedDrgAlos = 0;
    let cntMatchedDrgAlos = 0;

    type GroupRow = {
      name: string;
      activeBedCount: number;
      sumBedLos: number;
      cntBedLos: number;
      sumBedAlos: number;
      cntBedAlos: number;
      matchedDischargeCount: number;
      matchedDrgCount: number;
      pendingVerificationCount: number;
      totalDrgInpatientCount: number;
      sumDrgActualLos: number;
      cntDrgActualLos: number;
      sumDrgEliteAlos: number;
      cntDrgEliteAlos: number;
    };

    const groups = new Map<string, GroupRow>();
    const ensureGroup = (rawName: string): GroupRow => {
      const name = cleanEntityLabel(rawName) || 'Unspecified';
      if (!groups.has(name)) {
        groups.set(name, {
          name,
          activeBedCount: 0,
          sumBedLos: 0,
          cntBedLos: 0,
          sumBedAlos: 0,
          cntBedAlos: 0,
          matchedDischargeCount: 0,
          matchedDrgCount: 0,
          pendingVerificationCount: 0,
          totalDrgInpatientCount: 0,
          sumDrgActualLos: 0,
          cntDrgActualLos: 0,
          sumDrgEliteAlos: 0,
          cntDrgEliteAlos: 0,
        });
      }
      return groups.get(name)!;
    };

    for (const b of activeDayCoreInpatients) {
      const grpKey =
        comparisonDimension === 'specialty' ? b.specialty : b.treatingPhysicianName;
      const g = ensureGroup(grpKey);
      g.activeBedCount++;

      if (b.sourceLos !== null) {
        sumBedLos += b.sourceLos;
        cntBedLos++;
        g.sumBedLos += b.sourceLos;
        g.cntBedLos++;
      }
      if (b.eliteAlos !== null) {
        sumBedAlos += b.eliteAlos;
        cntBedAlos++;
        g.sumBedAlos += b.eliteAlos;
        g.cntBedAlos++;
      }

      const link = linkByBedId.get(b.id);
      if (link) {
        if (isLinkPending(link)) {
          pendingCount++;
          g.pendingVerificationCount++;
        }
        if (link.dischargeRecordId && dischargeById.has(link.dischargeRecordId)) {
          matchedToDischarge++;
          g.matchedDischargeCount++;
        }
        if (link.drgRecordId) {
          const drgRec = drgById.get(link.drgRecordId);
          if (drgRec) {
            matchedToDrg++;
            g.matchedDrgCount++;
            if (drgRec.dayNightsAdjusted !== null) {
              sumMatchedDrgLos += drgRec.dayNightsAdjusted;
              cntMatchedDrgLos++;
            }
            if (drgRec.eliteAlos !== null) {
              sumMatchedDrgAlos += drgRec.eliteAlos;
              cntMatchedDrgAlos++;
            }
          }
        }
      }
    }

    for (const d of inpatientDrgRecords) {
      const grpKey = comparisonDimension === 'specialty' ? d.parentSpecialty : d.physician;
      const g = ensureGroup(grpKey);
      g.totalDrgInpatientCount++;
      if (d.dayNightsAdjusted !== null) {
        g.sumDrgActualLos += d.dayNightsAdjusted;
        g.cntDrgActualLos++;
      }
      if (d.eliteAlos !== null) {
        g.sumDrgEliteAlos += d.eliteAlos;
        g.cntDrgEliteAlos++;
      }
    }

    return {
      activeCount: activeDayCoreInpatients.length,
      avgBedLos: cntBedLos > 0 ? sumBedLos / cntBedLos : null,
      avgBedAlos: cntBedAlos > 0 ? sumBedAlos / cntBedAlos : null,
      matchedToDischarge,
      matchedToDrg,
      pendingCount,
      avgMatchedDrgLos: cntMatchedDrgLos > 0 ? sumMatchedDrgLos / cntMatchedDrgLos : null,
      avgMatchedDrgAlos: cntMatchedDrgAlos > 0 ? sumMatchedDrgAlos / cntMatchedDrgAlos : null,
      rows: Array.from(groups.values()).sort(
        (a, b) => b.activeBedCount - a.activeBedCount || a.name.localeCompare(b.name)
      ),
    };
  }, [
    activeDayCoreInpatients,
    inpatientDrgRecords,
    comparisonDimension,
    linkByBedId,
    dischargeById,
    drgById,
  ]);

  // Handlers
  const applyLoadedMatrix = (
    raw: RawWorksheetMatrix,
    forcedType?: HospitalReportType,
    demo = false,
    cadenceOverride?: UploadCadence,
    pStart?: string,
    pEnd?: string
  ) => {
    const rType = forcedType || raw.detectedReportType;
    const defaultHeader = raw.detectedHeaderRow;
    const ext = extractTableFromMatrix(raw.matrix, defaultHeader);
    const autoMapped = autoMapHospitalColumns(ext.headers, rType);

    setRawWorkbook(raw);
    setSelectedReportType(rType);
    setHeaderRowNumber(defaultHeader);
    setIsDemoUpload(demo);
    setUploadCadence(
      cadenceOverride ||
        (rType === 'bed_occupancy' ? 'daily' : rType === 'discharge' ? 'weekly' : 'periodic')
    );

    if (pStart) {
      setPeriodStart(pStart);
      setPeriodEnd(pEnd || pStart);
    } else {
      const detectedDate = detectSnapshotDateFromTable(raw, ext, autoMapped, REFERENCE_TODAY);
      setPeriodStart(detectedDate);
      setPeriodEnd(detectedDate);
    }

    setMapping(autoMapped);

    if (raw.unrecognizedColumns) {
      setUploadError(di.unrecognizedErrorBody);
      setErrorRow3Columns(raw.row3ColumnsFound);
    } else {
      setUploadError(null);
      setErrorRow3Columns([]);
    }
  };

  void applyLoadedMatrix;
  void showMappingEditor;
  void setShowMappingEditor;
  void uploadError;
  void errorRow3Columns;
  void duplicateAndOverlap;
  void previewValidation;
  void extracted;
  void REPORT_TYPES;
  void readHospitalWorkbook;
  void detectSnapshotDateFromTable;
  void downloadHospitalReportTemplate;
  void getFieldSpecsForReport;
  void isDemoUpload;
  void uploadCadence;
  void periodEnd;

  const handleChangeReportType = (nextType: HospitalReportType) => {
    setSelectedReportType(nextType);
    const nextHeader = rawWorkbook?.detectedHeaderRow || 3;
    setHeaderRowNumber(nextHeader);
    setUploadCadence(
      nextType === 'bed_occupancy' ? 'daily' : nextType === 'discharge' ? 'weekly' : 'periodic'
    );
    if (rawWorkbook) {
      const ext = extractTableFromMatrix(rawWorkbook.matrix, nextHeader);
      setMapping(autoMapHospitalColumns(ext.headers, nextType));
    }
  };

  const handleChangeHeaderRow = (nextRow: number) => {
    const safeRow = Math.max(1, Math.min(20, nextRow));
    setHeaderRowNumber(safeRow);
    if (rawWorkbook) {
      const ext = extractTableFromMatrix(rawWorkbook.matrix, safeRow);
      setMapping(autoMapHospitalColumns(ext.headers, selectedReportType));
    }
  };

  const handleCommitBatch = () => {
    if (!rawWorkbook || !extracted || !previewValidation) return;
    const realBatchId = `batch-${Date.now()}`;
    const finalized = validateAndBuildHospitalRecords(
      selectedReportType,
      extracted,
      mapping,
      realBatchId,
      periodStart
    );

    const batch: HospitalImportBatch = {
      id: realBatchId,
      fileName: rawWorkbook.fileName,
      sheetName: rawWorkbook.sheetName,
      reportType: selectedReportType,
      uploadCadence,
      uploadedAt: new Date().toISOString().slice(0, 19),
      reportingPeriodStart: periodStart,
      reportingPeriodEnd: periodEnd,
      headerRowNumber,
      ignoredTitleRowCount: extracted.ignoredTitleRows.length,
      totalRows: finalized.totalRows,
      validRows: finalized.validRows,
      errorRowCount: finalized.errorRowCount,
      inpatientCount: finalized.inpatientCount,
      homeCareCount: finalized.homeCareCount,
      excludedNonInpatientCount: finalized.excludedNonInpatientCount,
      exclusionBreakdown: finalized.exclusionBreakdown,
      sanitizedNaCount: finalized.sanitizedNaCount,
      rowSignature: finalized.rowSignature,
      isDuplicateWarning: duplicateAndOverlap.duplicateBatches.length > 0,
      overlapsBatchIds: duplicateAndOverlap.overlapBatches.map((b) => b.id),
      isDemoData: isDemoUpload,
      issues: finalized.issues,
    };

    saveHospitalImportBatch({
      batch,
      bedOccupancyRecords: finalized.bedOccupancyRecords,
      dischargeRecords: finalized.dischargeRecords,
      drgRecords: finalized.drgRecords,
    });

    const savedType = selectedReportType;
    const savedDate = periodStart;
    setRawWorkbook(null);
    setMapping({});
    setShowMappingEditor(false);
    setUploadError(null);
    setErrorRow3Columns([]);

    if (savedType === 'bed_occupancy') {
      setSelectedReportingDate(savedDate);
      setActiveTab('daily_review');
      setDailySubView('field_tabs');
    } else if (savedType === 'discharge') {
      setActiveTab('discharge_review');
    } else if (savedType === 'drg') {
      setActiveTab('drg_benchmark');
    } else {
      setActiveTab('history');
    }
  };
  void handleChangeReportType;
  void handleChangeHeaderRow;
  void handleCommitBatch;

  const handleManualMatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenCount = [matchBedId, matchDischargeId, matchDrgId].filter(Boolean).length;
    if (chosenCount < 2 || !matchNotes.trim()) return;

    const dRec = hi.dischargeRecords.find((r) => r.id === matchDischargeId);
    const bRec = hi.bedOccupancyRecords.find((r) => r.id === matchBedId);
    const gRec = hi.drgRecords.find((r) => r.id === matchDrgId);

    const guid =
      dRec?.patientAdmissionGuid ||
      bRec?.patientAdmissionGuid ||
      gRec?.patientAdmissionGuid ||
      null;

    createManualAdmissionMatch({
      patientAdmissionGuid: guid,
      bedOccupancyRecordId: matchBedId || null,
      dischargeRecordId: matchDischargeId || null,
      drgRecordId: matchDrgId || null,
      matchStatus: 'verified',
      matchedCriteria: ['Manual Verification'],
      matchedBy: matchUser.trim() || 'Clinical Governance Manager',
      notes: matchNotes.trim(),
    });
    setMatchBedId('');
    setMatchDischargeId('');
    setMatchDrgId('');
    setMatchNotes('');
  };

  const fieldSpecs = getFieldSpecsForReport(selectedReportType);
  const mappedFieldsCount = fieldSpecs.filter((s) => Boolean(mapping[s.key])).length;

  // Analysis staging aggregations (strictly active inpatient rows — excludes Home Care, ER, OPD, Pharmacy, Cafeteria)
  const occupancyByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        censusDate: string;
        inpatient: number;
        homeCare: number;
        excludedNonInpatient: number;
        total: number;
      }
    >();
    for (const r of hi.bedOccupancyRecords) {
      const cur = map.get(r.censusDate) || {
        censusDate: r.censusDate,
        inpatient: 0,
        homeCare: 0,
        excludedNonInpatient: 0,
        total: 0,
      };
      const cat = getEffectiveExclusionCategory(r);
      if (cat === 'inpatient') cur.inpatient++;
      else if (cat === 'home_care') cur.homeCare++;
      else cur.excludedNonInpatient++;
      cur.total++;
      map.set(r.censusDate, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.censusDate.localeCompare(a.censusDate));
  }, [hi.bedOccupancyRecords]);

  const specialtyStaging = useMemo(() => {
    const map = new Map<
      string,
      {
        specialty: string;
        bedInpatient: number;
        drgCount: number;
        sumActualDrgLos: number;
        countActualDrgLos: number;
        sumEliteAlos: number;
        countEliteAlos: number;
        sumRevenue: number;
        sumDirectCost: number;
      }
    >();
    const ensure = (name: string) => {
      const key = name.trim() || 'Unspecified';
      if (!map.has(key)) {
        map.set(key, {
          specialty: key,
          bedInpatient: 0,
          drgCount: 0,
          sumActualDrgLos: 0,
          countActualDrgLos: 0,
          sumEliteAlos: 0,
          countEliteAlos: 0,
          sumRevenue: 0,
          sumDirectCost: 0,
        });
      }
      return map.get(key)!;
    };

    for (const b of inpatientBedRecords) {
      ensure(b.specialty).bedInpatient++;
    }
    for (const g of inpatientDrgRecords) {
      const entry = ensure(g.parentSpecialty);
      entry.drgCount++;
      if (g.dayNightsAdjusted !== null) {
        entry.sumActualDrgLos += g.dayNightsAdjusted;
        entry.countActualDrgLos++;
      }
      if (g.eliteAlos !== null) {
        entry.sumEliteAlos += g.eliteAlos;
        entry.countEliteAlos++;
      }
      if (g.revenue !== null) entry.sumRevenue += g.revenue;
      if (g.directCost !== null) entry.sumDirectCost += g.directCost;
    }
    return Array.from(map.values());
  }, [inpatientBedRecords, inpatientDrgRecords]);

  const docIndicatorSummary = useMemo(() => {
    const keys: Array<{
      key: keyof BedOccupancyRecord['documentationFields'];
      label: string;
    }> = [
      { key: 'initialAssessment', label: 'Intial Assessment' },
      { key: 'vteData', label: 'VTE DATA' },
      { key: 'vteSummary', label: 'VTE Summary' },
      { key: 'handOver', label: 'HandOver' },
      { key: 'progressNotes', label: 'PrograssNotes' },
      { key: 'orNotes', label: 'OR Notes (Surgical Only)' },
      { key: 'medicationNames', label: 'Medication Names' },
      { key: 'nutrition', label: 'Nutration' },
      { key: 'diagnosisHistory', label: 'DiagnosisHistory' },
    ];
    return keys.map((k) => {
      let populated = 0;
      let blank = 0;
      let notApplicable = 0;
      for (const r of inpatientBedRecords) {
        if (k.key === 'orNotes' && !r.documentationFields.operations?.trim()) {
          notApplicable++;
          continue;
        }
        if (r.documentationFields[k.key]?.trim()) populated++;
        else blank++;
      }
      return {
        ...k,
        populated,
        blank,
        notApplicable,
        applicableTotal: inpatientBedRecords.length - notApplicable,
      };
    });
  }, [inpatientBedRecords]);

  const statusLabels = {
    complete: di.statusComplete,
    blank: di.statusBlankUnverified,
    na: di.statusNotApplicable,
  };

  return (
    <div className="space-y-6">
      <PageHeader title={di.title} subtitle={di.subtitle} />

      {/* Drag-and-Drop Daily Bed Occupancy Upload Portal */}
      <UnifiedUploadPortal
        portalRef={uploadPortalRef}
        onFilesImported={({ latestBedDate }) => {
          if (latestBedDate) setSelectedReportingDate(latestBedDate);
          setActiveTab('daily_review');
          setDailySubView('field_tabs');
        }}
      />

      {/* 45-Day Cloud History Status Bar */}
      <div className="surface-card rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {cloudUser ? (
            <Cloud className="w-4 h-4 text-[#0D7377] shrink-0 mt-0.5 sm:mt-0" />
          ) : (
            <CloudOff className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
          )}
          <div className="min-w-0">
            <div className="font-semibold text-slate-900">
              {cloudUser
                ? lang === 'ar'
                  ? `متصل بـ Supabase (${cloudSavedCount} / ${RETENTION_WINDOW_DAYS} يوم)`
                  : `Synced with Supabase (${cloudSavedCount} / ${RETENTION_WINDOW_DAYS} days saved)`
                : lang === 'ar'
                ? 'سجّل الدخول بحساب Google لحفظ ومقارنة الأيام حتى 45 يوماً'
                : 'Sign in with Google to save and compare up to 45 days'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {lang === 'ar'
                ? `يُحفظ حتى آخر ${RETENTION_WINDOW_DAYS} يوماً تلقائياً (منذ ${retentionCutoffDate}).`
                : `Keeps up to the last ${RETENTION_WINDOW_DAYS} days automatically (since ${retentionCutoffDate}).`}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {cloudUser ? (
            allDailySummaries.some((s) => s.source === 'local') ? (
              <button
                type="button"
                onClick={() => void syncLocalUploadsToCloud()}
                disabled={cloudSyncStatus === 'syncing'}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] active:scale-[0.98] rounded-lg whitespace-nowrap disabled:opacity-60 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ar' ? 'مزامنة الملفات المحلية' : 'Sync local uploads'}
                </span>
              </button>
            ) : (
              <span className="text-[11px] font-mono-data text-[#0D7377] font-medium">
                {cloudSyncStatus === 'syncing'
                  ? lang === 'ar'
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : lang === 'ar'
                  ? 'متزامن'
                  : 'Synced'}
              </span>
            )
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded-md whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5 text-teal-300" />
              <span>{lang === 'ar' ? 'دخول Google' : 'Sign In with Google'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Android Auto-Fetch Occupancy Bridge Status & Control */}
      <BridgeAutoFetchPanel />

      {/* Top Validation, Multi-Day & Exclusion Separation KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiCard
          label={lang === 'ar' ? 'أيام إشغال الأسرّة المرفوعة' : 'Uploaded Daily Snapshots'}
          value={`${dailySnapshots.length}d`}
          subtext={
            dailySnapshots.length > 1
              ? `${dailySnapshots[dailySnapshots.length - 1].date} → ${dailySnapshots[0].date}`
              : activeDailySnapshot
              ? activeDailySnapshot.date
              : 'No file yet'
          }
          tone="teal"
        />
        <KpiCard
          label={lang === 'ar' ? 'المنوّمون الفعليون (الأحدث)' : 'Active Core Inpatients'}
          value={activeDayCoreInpatients.length}
          subtext={
            dailySnapshots.length > 1
              ? `${dailySnapshots.reduce((s, d) => s + d.coreInpatients.length, 0)} ${
                  lang === 'ar' ? 'سجل تراكمي' : 'cumulative rows'
                }`
              : activeDailySnapshot
              ? activeDailySnapshot.date
              : '—'
          }
        />
        <KpiCard
          label={di.homeCareSeparated}
          value={exclusionSummary.homeCare}
          subtext={lang === 'ar' ? 'معزول عن التنويم الفعلي' : 'Isolated from Core Inpatients'}
          tone={exclusionSummary.homeCare > 0 ? 'warning' : 'neutral'}
        />
        <KpiCard
          label={di.excludedNonInpatient}
          value={exclusionSummary.excludedNonInpatient}
          subtext={`Dial ${exclusionSummary.dialysis} · ER ${exclusionSummary.er} · OPD ${exclusionSummary.outpatient} · Test ${exclusionSummary.testDummy}`}
          tone={exclusionSummary.excludedNonInpatient > 0 ? 'warning' : 'neutral'}
        />
        <KpiCard
          label={di.validationErrorsCount}
          value={hardErrorCount}
          subtext={`${warningCount} N/A sanitized`}
          tone={hardErrorCount > 0 ? 'danger' : 'positive'}
        />
      </div>

      {/* Streamlined Daily Bed Occupancy Module Tab Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(
          [
            [
              'daily_review',
              lang === 'ar'
                ? `تدقيق إشغال الأسرّة (9 أوراق + رسوم) (${activeDayCoreInpatients.length})`
                : `Daily Bed Occupancy Audit (9 Papers & Graphs) (${activeDayCoreInpatients.length})`,
            ],
            ['excluded', `${di.tabExcludedRows} (${exclusionSummary.totalExcludedAll})`],
            ['history', `${di.tabHistory} (${dailySnapshots.length}d · ${hi.batches.length})`],
            ['errors', `${di.tabErrors} (${allValidationIssues.length})`],
          ] as Array<[WorkspaceTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3.5 py-2 text-xs rounded-md transition-colors whitespace-nowrap ${
              activeTab === id
                ? 'bg-[#0B1F3A] text-white font-semibold'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* PRIMARY TAB: DAILY BED OCCUPANCY REVIEW + STANDALONE PAPER TABS     */}
      {/* =================================================================== */}
      {activeTab === 'daily_review' && (
        <div className="space-y-5">
          {activeDayCoreInpatients.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    [
                      'field_tabs',
                      lang === 'ar'
                        ? 'التدقيق المستقل لكل ورقة (9 أوراق + رسوم بيانية)'
                        : 'Standalone Paper Audit & Graphs (9 Papers)',
                    ],
                    [
                      'day_over_day',
                      lang === 'ar'
                        ? `مقارنة اليوم بالأمس عموداً بعمود (${dailySnapshots.length} يوم)`
                        : `Day-over-Day Comparison (${dailySnapshots.length}d)`,
                    ],
                    [
                      'bed_table',
                      lang === 'ar'
                        ? `جدول إشغال الأسرّة الكامل (${activeDayCoreInpatients.length})`
                        : `Full Bed Census Matrix (${activeDayCoreInpatients.length})`,
                    ],
                  ] as Array<[DailyReviewSubView, string]>
                ).map(([subId, subLabel]) => (
                  <button
                    key={subId}
                    type="button"
                    onClick={() => setDailySubView(subId)}
                    className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
                      dailySubView === subId
                        ? 'bg-[#0B1F3A] text-white font-medium'
                        : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {subLabel}
                  </button>
                ))}
              </div>
              {dailySnapshots.length > 1 && (
                <select
                  value={activeSnapshotDate}
                  onChange={(e) => setSelectedReportingDate(e.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-mono-data text-[#0B1F3A]"
                  aria-label="Select Bed Occupancy date"
                >
                  {dailySnapshots.map((snap) => (
                    <option key={snap.date} value={snap.date}>
                      {snap.date} ({snap.coreInpatients.length} beds)
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {activeDayCoreInpatients.length > 0 && dailySubView === 'field_tabs' && (() => {
            const snapIdx = dailySnapshots.findIndex((s) => s.date === activeSnapshotDate);
            const todaySnap = snapIdx >= 0 ? dailySnapshots[snapIdx] : dailySnapshots[0] || null;
            const prevSnap =
              snapIdx >= 0 && snapIdx + 1 < dailySnapshots.length
                ? dailySnapshots[snapIdx + 1]
                : null;
            return (
              <SingleFieldReviewPanel
                todaySnapshot={todaySnap}
                yesterdaySnapshot={prevSnap}
                allSnapshots={dailySnapshots}
                trackingScope={trackingScope}
                onChangeTrackingScope={setTrackingScope}
                vteStartRule={vteStartRule}
                onChangeVteStartRule={setVteStartRule}
                activeTab={activeBedField}
                onSelectTab={setActiveBedField}
                targetPct={state.targets.overallComplianceTarget}
                lang={lang}
                onFocusUploadPortal={focusUploadPortal}
              />
            );
          })()}

          {activeDayCoreInpatients.length > 0 && dailySubView === 'day_over_day' && (
            <DayOverDayPanel
              snapshots={dailySnapshots}
              onUploadAnotherDay={focusUploadPortal}
            />
          )}

          {(activeDayCoreInpatients.length === 0 || dailySubView === 'bed_table') && (
            <>
          <SectionCard
            title={di.dailyReviewTitle}
            subtitle={di.dailyReviewSubtitle}
            rightSlot={
              activeDayCoreInpatients.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    exportRowsToCsv(
                      filteredDailyBedRecords.map((r) => {
                        const st = getBedRowStatuses(r);
                        const link = linkByBedId.get(r.id);
                        return {
                          Census_Date: r.censusDate,
                          Bed: r.bedNumber,
                          Patient_Name: r.patientName,
                          Age: r.age ?? di.unverifiedNa,
                          Treating_Physician: r.treatingPhysicianName,
                          Specialty: r.specialty,
                          Visit_Type: r.visitType,
                          LOS: r.sourceLos ?? di.unverifiedNa,
                          Elite_ALOS: r.eliteAlos ?? di.unverifiedNa,
                          Initial_Assessment: st.initialAssessment,
                          ICD10: st.icd10,
                          VTE: st.vte,
                          HandOver: st.handOver,
                          PrograssNotes: st.progressNotes,
                          OR_Notes: st.orNotes,
                          Medications: st.medications,
                          Nutrition: st.nutrition,
                          Match_Status: link
                            ? isLinkPending(link)
                              ? 'Pending Verification'
                              : 'Matched'
                            : 'Unmatched',
                        };
                      }),
                      'ELITEComply_Daily_Bed_Occupancy_Review.xlsx'
                    )
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t.common.exportCsv}</span>
                </button>
              ) : undefined
            }
          >
            {activeDayCoreInpatients.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-slate-600 max-w-md mx-auto">{di.dailyReviewEmpty}</p>
                <button
                  type="button"
                  onClick={focusUploadPortal}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar' ? 'رفع ملف إشغال الأسرّة' : 'Upload Bed Occupancy Sheet'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Filter Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={dailySearch}
                      onChange={(e) => setDailySearch(e.target.value)}
                      placeholder="Bed#, Patient, Physician, ICD-10..."
                      className="w-full h-8 ps-8 pe-2.5 border border-slate-200 rounded bg-white"
                    />
                  </div>

                  <select
                    value={dailySpecialtyFilter}
                    onChange={(e) => setDailySpecialtyFilter(e.target.value)}
                    className="h-8 px-2 border border-slate-200 rounded bg-white"
                  >
                    <option value="all">{t.common.allDepartments}</option>
                    {dailyFilterOptions.specialties.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}
                      </option>
                    ))}
                  </select>

                  <select
                    value={dailyPhysicianFilter}
                    onChange={(e) => setDailyPhysicianFilter(e.target.value)}
                    className="h-8 px-2 border border-slate-200 rounded bg-white"
                  >
                    <option value="all">{t.common.allPhysicians}</option>
                    {dailyFilterOptions.physicians.map((ph) => (
                      <option key={ph} value={ph}>
                        {ph}
                      </option>
                    ))}
                  </select>

                  <select
                    value={activeSnapshotDate}
                    onChange={(e) => setSelectedReportingDate(e.target.value)}
                    className="h-8 px-2 font-mono-data border border-slate-200 rounded bg-white"
                  >
                    {dailySnapshots.map((snap) => (
                      <option key={snap.date} value={snap.date}>
                        {di.snapshotDateLabel}: {snap.date} ({snap.coreInpatients.length})
                      </option>
                    ))}
                  </select>

                  <select
                    value={dailyStatusFilter}
                    onChange={(e) =>
                      setDailyStatusFilter(
                        e.target.value as
                          | 'all'
                          | 'with_blanks'
                          | 'pending_match'
                          | 'los_above_alos'
                      )
                    }
                    className="h-8 px-2 border border-slate-200 rounded bg-white"
                  >
                    <option value="all">
                      Core Inpatients ({activeDayCoreInpatients.length})
                    </option>
                    <option value="with_blanks">With Blank / Unverified Docs</option>
                    <option value="pending_match">Pending Verification Matches</option>
                    <option value="los_above_alos">LOS &gt; Elite ALOS</option>
                  </select>
                </div>

                {/* Primary Daily Bed Occupancy Operational Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                        <th className="py-2.5 px-2.5 text-start whitespace-nowrap">Bed#</th>
                        <th className="py-2.5 px-2.5 text-start whitespace-nowrap">Patient Name</th>
                        <th className="py-2.5 px-2 text-end whitespace-nowrap">Age</th>
                        <th className="py-2.5 px-2.5 text-start whitespace-nowrap">
                          TreatingPhysicianName / Specialty
                        </th>
                        <th className="py-2.5 px-2 text-start whitespace-nowrap">VisitType</th>
                        <th className="py-2.5 px-2 text-end whitespace-nowrap">
                          LOS vs Elite ALOS
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">
                          Intial Assessment
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">
                          ICD-10 / DRG Diag
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">
                          VTE DATA / Summary
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">
                          HandOver / Date
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">PrograssNotes</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">
                          Operations / OR Notes
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">
                          Medication Names
                        </th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">Nutration</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredDailyBedRecords.length === 0 ? (
                        <tr>
                          <td colSpan={14} className="py-8 text-center text-slate-500">
                            {t.common.noData}
                          </td>
                        </tr>
                      ) : (
                        filteredDailyBedRecords.map((r) => {
                          const st = getBedRowStatuses(r);
                          const link = linkByBedId.get(r.id);
                          const linkPending = link ? isLinkPending(link) : false;
                          const losOverAlos =
                            r.sourceLos !== null &&
                            r.eliteAlos !== null &&
                            r.sourceLos > r.eliteAlos;

                          return (
                            <tr key={r.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-2.5 font-mono-data font-semibold text-[#0B1F3A] whitespace-nowrap">
                                {r.bedNumber || '—'}
                              </td>
                              <td className="py-2.5 px-2.5 min-w-[160px]">
                                <div className="font-medium text-[#0B1F3A]">
                                  {r.patientName || '—'}
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono-data flex items-center gap-1.5 mt-0.5">
                                  <span>{r.admissionDateNormalized || r.admissionDateRaw || '—'}</span>
                                  {link ? (
                                    linkPending ? (
                                      <button
                                        type="button"
                                        onClick={() => setActiveTab('matching')}
                                        className="text-amber-700 font-sans font-medium hover:underline"
                                      >
                                        · Pending Verification
                                      </button>
                                    ) : (
                                      <span className="text-[#0D7377] font-sans font-medium">
                                        · Linked
                                        {link.dischargeRecordId ? ' Disch' : ''}
                                        {link.drgRecordId ? '/DRG' : ''}
                                      </span>
                                    )
                                  ) : (
                                    <span className="text-slate-400 font-sans">· Unmatched</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-end font-mono-data text-slate-700 whitespace-nowrap">
                                {r.age !== null ? r.age : di.unverifiedNa}
                              </td>
                              <td className="py-2.5 px-2.5 min-w-[155px]">
                                <div className="text-slate-800 font-medium">
                                  {r.treatingPhysicianName || '—'}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {r.specialty || '—'}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-slate-700 whitespace-nowrap">
                                {r.visitType || 'Inpatient'}
                              </td>
                              <td className="py-2.5 px-2 text-end font-mono-data whitespace-nowrap">
                                <span
                                  className={
                                    losOverAlos
                                      ? 'font-semibold text-red-700'
                                      : 'font-semibold text-[#0B1F3A]'
                                  }
                                >
                                  {formatNum(r.sourceLos, 1, di.unverifiedNa)}
                                </span>
                                <span className="text-slate-400 mx-1">/</span>
                                <span className="text-[#0D7377]">
                                  {formatNum(r.eliteAlos, 1, di.unverifiedNa)}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.initialAssessment}
                                  labels={statusLabels}
                                  tooltip={r.documentationFields.initialAssessment}
                                />
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.icd10}
                                  labels={statusLabels}
                                  tooltip={
                                    [
                                      r.icd10 ? `ICD-10: ${r.icd10}` : '',
                                      r.drgDiagnosis ? `DRG Diag: ${r.drgDiagnosis}` : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' | ') || undefined
                                  }
                                />
                                {r.icd10 && (
                                  <div className="text-[10px] font-mono-data text-slate-500 mt-0.5">
                                    {r.icd10}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.vte}
                                  labels={statusLabels}
                                  tooltip={
                                    [
                                      r.documentationFields.vteData,
                                      r.documentationFields.vteSummary,
                                    ]
                                      .filter(Boolean)
                                      .join(' | ') || undefined
                                  }
                                />
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.handOver}
                                  labels={statusLabels}
                                  tooltip={
                                    [
                                      r.documentationFields.handOver,
                                      r.documentationFields.handOverCreationDate
                                        ? `Date: ${r.documentationFields.handOverCreationDate}`
                                        : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' | ') || undefined
                                  }
                                />
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.progressNotes}
                                  labels={statusLabels}
                                  tooltip={r.documentationFields.progressNotes}
                                />
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.orNotes}
                                  labels={statusLabels}
                                  tooltip={
                                    st.hasOps
                                      ? `Op: ${r.documentationFields.operations} | OR Notes: ${r.documentationFields.orNotes || di.statusBlankUnverified}`
                                      : 'Operations field is blank — OR Notes Not Applicable'
                                  }
                                />
                                {st.hasOps && (
                                  <div
                                    className="text-[10px] text-slate-500 truncate max-w-[110px] mx-auto mt-0.5"
                                    title={r.documentationFields.operations}
                                  >
                                    {r.documentationFields.operations}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.medications}
                                  labels={statusLabels}
                                  tooltip={r.documentationFields.medicationNames}
                                />
                              </td>
                              <td className="py-2.5 px-2 text-center">
                                <DocStatusTag
                                  status={st.nutrition}
                                  labels={statusLabels}
                                  tooltip={r.documentationFields.nutrition}
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {t.common.showing} {filteredDailyBedRecords.length} {t.common.of}{' '}
                    {activeDayCoreInpatients.length} {di.inpatientRecords}
                    {activeDailySnapshot ? ` (${activeDailySnapshot.date})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('excluded')}
                    className="text-[#0D7377] hover:underline font-medium"
                  >
                    Strictly isolated outside Core Inpatients:{' '}
                    {activeDailySnapshot?.excludedRecords.length ?? 0} excluded rows on this
                    snapshot ({exclusionSummary.totalExcludedAll} total across all files) →
                  </button>
                </div>
              </div>
            )}
          </SectionCard>

          {/* Bed Occupancy vs. Matched Discharge & DRG Comparison Panel */}
          {activeDayCoreInpatients.length > 0 && (
            <SectionCard
              title={di.comparisonPanelTitle}
              subtitle={di.comparisonPanelSubtitle}
              rightSlot={
                <div className="inline-flex border border-slate-200 rounded-md overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => setComparisonDimension('specialty')}
                    className={`px-3 py-1.5 transition-colors ${
                      comparisonDimension === 'specialty'
                        ? 'bg-[#0B1F3A] text-white font-medium'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {t.common.department} / Specialty
                  </button>
                  <button
                    type="button"
                    onClick={() => setComparisonDimension('physician')}
                    className={`px-3 py-1.5 transition-colors ${
                      comparisonDimension === 'physician'
                        ? 'bg-[#0B1F3A] text-white font-medium'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {t.common.physician}
                  </button>
                </div>
              }
            >
              <div className="space-y-4">
                {/* Summary Strip comparing Bed Occupancy vs Matched Discharge & DRG */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
                  <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60">
                    <div className="text-slate-500">Active Bed Inpatients</div>
                    <div className="text-lg font-semibold font-mono-data text-[#0B1F3A] mt-0.5">
                      {comparisonSummary.activeCount}
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60">
                    <div className="text-slate-500">Avg Bed LOS vs Elite ALOS</div>
                    <div className="text-lg font-semibold font-mono-data text-[#0B1F3A] mt-0.5">
                      {formatNum(comparisonSummary.avgBedLos, 1, 'N/A')}{' '}
                      <span className="text-slate-400 text-xs">/</span>{' '}
                      <span className="text-[#0D7377]">
                        {formatNum(comparisonSummary.avgBedAlos, 1, 'N/A')}
                      </span>
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60">
                    <div className="text-slate-500">Matched to Discharge</div>
                    <div className="text-lg font-semibold font-mono-data text-[#0D7377] mt-0.5">
                      {comparisonSummary.matchedToDischarge}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {inpatientDischargeRecords.length} Disch
                      </span>
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60">
                    <div className="text-slate-500">Matched to DRG</div>
                    <div className="text-lg font-semibold font-mono-data text-[#0D7377] mt-0.5">
                      {comparisonSummary.matchedToDrg}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {inpatientDrgRecords.length} DRG
                      </span>
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60">
                    <div className="text-slate-500">Matched DRG Actual vs EliteALOS</div>
                    <div className="text-lg font-semibold font-mono-data text-[#0B1F3A] mt-0.5">
                      {formatNum(comparisonSummary.avgMatchedDrgLos, 1, 'N/A')}{' '}
                      <span className="text-slate-400 text-xs">/</span>{' '}
                      <span className="text-[#0D7377]">
                        {formatNum(comparisonSummary.avgMatchedDrgAlos, 1, 'N/A')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Comparison Matrix by Specialty or Physician */}
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                        <th className="py-2.5 px-3 text-start">
                          {comparisonDimension === 'specialty'
                            ? 'Specialty / Department'
                            : 'Treating Physician'}
                        </th>
                        <th className="py-2.5 px-2.5 text-end">Active Bed Inpatients</th>
                        <th className="py-2.5 px-2.5 text-end">Avg Bed LOS</th>
                        <th className="py-2.5 px-2.5 text-end">Avg Bed Elite ALOS</th>
                        <th className="py-2.5 px-2.5 text-end">Matched Discharges</th>
                        <th className="py-2.5 px-2.5 text-end">Matched DRG / Total DRG</th>
                        <th className="py-2.5 px-2.5 text-end">DRG Actual LOS</th>
                        <th className="py-2.5 px-2.5 text-end">DRG EliteALOS</th>
                        <th className="py-2.5 px-3 text-end">Pending Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {comparisonSummary.rows.map((row) => (
                        <tr key={row.name} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-medium text-[#0B1F3A]">{row.name}</td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data font-semibold text-[#0B1F3A]">
                            {row.activeBedCount}
                          </td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-700">
                            {row.cntBedLos > 0
                              ? (row.sumBedLos / row.cntBedLos).toFixed(1)
                              : di.unverifiedNa}
                          </td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data text-[#0D7377]">
                            {row.cntBedAlos > 0
                              ? (row.sumBedAlos / row.cntBedAlos).toFixed(1)
                              : di.unverifiedNa}
                          </td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-700">
                            {row.matchedDischargeCount}
                          </td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data text-[#0D7377]">
                            {row.matchedDrgCount} / {row.totalDrgInpatientCount}
                          </td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-700">
                            {row.cntDrgActualLos > 0
                              ? (row.sumDrgActualLos / row.cntDrgActualLos).toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-end font-mono-data text-[#0D7377]">
                            {row.cntDrgEliteAlos > 0
                              ? (row.sumDrgEliteAlos / row.cntDrgEliteAlos).toFixed(1)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono-data">
                            {row.pendingVerificationCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => setActiveTab('matching')}
                                className="text-amber-700 font-semibold hover:underline"
                              >
                                {row.pendingVerificationCount} Pending
                              </button>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>
          )}
            </>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: DISCHARGE CYCLE & DAMA REVIEW (STANDALONE REPORT)            */}
      {/* =================================================================== */}
      {activeTab === 'discharge_review' && (
        <DischargeCycleReviewPanel
          records={hi.dischargeRecords}
          onFocusUploadPortal={focusUploadPortal}
          onJumpToExcluded={() => setActiveTab('excluded')}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 3: MONTHLY DRG & SPECIALTY BENCHMARK (STANDALONE REPORT)        */}
      {/* =================================================================== */}
      {activeTab === 'drg_benchmark' && (
        <MonthlyDrgBenchmarkPanel
          records={hi.drgRecords}
          onFocusUploadPortal={focusUploadPortal}
          onJumpToExcluded={() => setActiveTab('excluded')}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 4: EXCLUDED RECORDS ISOLATION (HOME CARE & NON-INPATIENT)       */}
      {/* =================================================================== */}
      {activeTab === 'excluded' && (
        <ExcludedRecordsPanel
          bedRecords={hi.bedOccupancyRecords}
          dischargeRecords={hi.dischargeRecords}
          drgRecords={hi.drgRecords}
        />
      )}

      {/* =================================================================== */}
      {/* TAB 3: SMART PATIENT MATCHING, PENDING VERIFICATION & MANUAL MATCH  */}
      {/* =================================================================== */}
      {activeTab === 'matching' && (
        <div className="space-y-6">

          {/* Pending Verification Matches (Partial / Ambiguous Name Matches) */}
          {pendingLinks.length > 0 && (
            <SectionCard
              title={`${di.pendingVerificationMatches} (${pendingLinks.length})`}
              subtitle="Partial or ambiguous patient name matches flagged for human verification instead of silently linked or discarded."
            >
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-amber-200 bg-amber-50/60 text-amber-950 font-medium">
                      <th className="py-2 px-2.5 text-start">Status / Criteria</th>
                      <th className="py-2 px-2 text-start">Bed Occupancy</th>
                      <th className="py-2 px-2 text-start">Discharge</th>
                      <th className="py-2 px-2 text-start">DRG</th>
                      <th className="py-2 px-2 text-start">Match Notes</th>
                      <th className="py-2 px-2.5 text-end">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {pendingLinks.map((link) => {
                      const bRec = link.bedOccupancyRecordId
                        ? bedById.get(link.bedOccupancyRecordId)
                        : undefined;
                      const dRec = link.dischargeRecordId
                        ? dischargeById.get(link.dischargeRecordId)
                        : undefined;
                      const gRec = link.drgRecordId ? drgById.get(link.drgRecordId) : undefined;

                      return (
                        <tr key={link.id} className="bg-amber-50/20">
                          <td className="py-2.5 px-2.5">
                            <div className="text-amber-800 font-semibold">
                              {di.pendingMatchLabel}
                            </div>
                            {link.matchedCriteria && link.matchedCriteria.length > 0 && (
                              <div className="text-[10px] font-mono-data text-slate-600 mt-0.5">
                                {link.matchedCriteria.join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-slate-800">
                            {bRec
                              ? `${bRec.bedNumber} · ${bRec.patientName} (Age ${bRec.age ?? 'N/A'})`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-slate-700">
                            {dRec
                              ? `${dRec.patientName || dRec.admissionBed} · ${dRec.dischargeType}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-slate-700">
                            {gRec
                              ? `${gRec.patientName} · DRG ${gRec.drg} · ${formatNum(gRec.dayNightsAdjusted, 1, 'N/A')}d`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-slate-600 max-w-[260px]">
                            {link.notes}
                          </td>
                          <td className="py-2.5 px-2.5 text-end whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => verifyPendingMatch(link.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{di.verifyMatchBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => removeAdmissionMatch(link.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded"
                            >
                              <Unlink className="w-3 h-3" />
                              <span>{di.unlinkMatch}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}

          {/* Confirmed / Verified Cross-Sheet Matches */}
          <SectionCard title={`${di.matchedAdmissions} (${verifiedLinks.length})`}>
            {verifiedLinks.length === 0 ? (
              <p className="text-xs text-slate-500">
                No linked admissions yet. Upload Bed Occupancy, Discharge, and DRG sheets to match patients automatically or link them below.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pe-3 text-start">Method &amp; Criteria</th>
                      <th className="py-2 px-2 text-start">Bed Occupancy</th>
                      <th className="py-2 px-2 text-start">Discharge</th>
                      <th className="py-2 px-2 text-start">DRG</th>
                      <th className="py-2 px-2 text-start">Notes</th>
                      <th className="py-2 ps-2 text-end">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {verifiedLinks.map((link) => {
                      const bRec = link.bedOccupancyRecordId
                        ? bedById.get(link.bedOccupancyRecordId)
                        : undefined;
                      const dRec = link.dischargeRecordId
                        ? dischargeById.get(link.dischargeRecordId)
                        : undefined;
                      const gRec = link.drgRecordId ? drgById.get(link.drgRecordId) : undefined;
                      const methodLabel =
                        link.matchMethod === 'auto_guid'
                          ? di.autoMatchedLabel
                          : link.matchMethod === 'auto_smart'
                          ? di.smartMatchedLabel
                          : di.manualMatchedLabel;
                      return (
                        <tr key={link.id}>
                          <td className="py-2.5 pe-3">
                            <div
                              className={
                                link.matchMethod === 'manual_verified'
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-[#0D7377] font-medium'
                              }
                            >
                              {methodLabel}
                            </div>
                            {link.matchedCriteria && link.matchedCriteria.length > 0 && (
                              <div className="text-[10px] font-mono-data text-slate-500 mt-0.5">
                                {link.matchedCriteria.join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-slate-700">
                            {bRec ? `${bRec.bedNumber} · ${bRec.patientName}` : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-slate-700">
                            {dRec
                              ? `${dRec.patientAdmissionGuid} · ${dRec.admissionBed} · ${dRec.dischargeType}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-slate-700">
                            {gRec
                              ? `${gRec.drg} · LOS ${formatNum(gRec.dayNightsAdjusted, 1, 'N/A')}d`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-slate-500 max-w-[240px]">
                            {link.notes}
                          </td>
                          <td className="py-2.5 ps-2 text-end">
                            <button
                              type="button"
                              onClick={() => removeAdmissionMatch(link.id)}
                              className="inline-flex items-center gap-1 text-red-700 hover:underline"
                            >
                              <Unlink className="w-3 h-3" />
                              <span>{di.unlinkMatch}</span>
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

          {/* Manual Admission Matching Workbench */}
          <SectionCard title={di.manualMatchBuilder}>
            <form onSubmit={handleManualMatchSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {di.selectBedRecord} ({unmatchedBed.length})
                  </label>
                  <select
                    value={matchBedId}
                    onChange={(e) => setMatchBedId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="">—</option>
                    {unmatchedBed.map((r) => (
                      <option key={r.id} value={r.id}>
                        Row #{r.excelRowNumber} · {r.bedNumber} · {r.patientName} ·{' '}
                        {r.admissionDateNormalized || r.admissionDateRaw}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {di.selectDischargeRecord} ({unmatchedDischarge.length})
                  </label>
                  <select
                    value={matchDischargeId}
                    onChange={(e) => setMatchDischargeId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="">—</option>
                    {unmatchedDischarge.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.patientName ? `${r.patientName} · ` : ''}
                        {r.patientAdmissionGuid} · {r.admissionBed} · Age {r.age ?? 'N/A'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {di.selectDrgRecord} ({unmatchedDrg.length})
                  </label>
                  <select
                    value={matchDrgId}
                    onChange={(e) => setMatchDrgId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-slate-200 rounded-md bg-white"
                  >
                    <option value="">—</option>
                    {unmatchedDrg.map((r) => (
                      <option key={r.id} value={r.id}>
                        Row #{r.excelRowNumber} · {r.patientName} · {r.drg} · {r.physician}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">
                    {di.matchJustification} *
                  </label>
                  <input
                    type="text"
                    required
                    value={matchNotes}
                    onChange={(e) => setMatchNotes(e.target.value)}
                    placeholder="Verified admission date, bed number, age, and treating physician in EMR"
                    className="w-full h-9 px-3 border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    {t.audit.auditorName}
                  </label>
                  <input
                    type="text"
                    value={matchUser}
                    onChange={(e) => setMatchUser(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-200 rounded-md"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={[matchBedId, matchDischargeId, matchDrgId].filter(Boolean).length < 2}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] disabled:opacity-40 rounded-md"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{di.confirmManualMatch}</span>
                </button>
              </div>
            </form>
          </SectionCard>

          {/* Unmatched Records Queue */}
          <SectionCard title={`${di.unmatchedQueue} (${totalUnmatched})`}>
            {totalUnmatched === 0 ? (
              <EmptyState message={di.noUnmatched} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-medium">
                      <th className="py-2 pe-3 text-start">Source Report</th>
                      <th className="py-2 px-2 text-start">Row</th>
                      <th className="py-2 px-2 text-start">Patient / Identifier</th>
                      <th className="py-2 px-2 text-start">Clinical Context</th>
                      <th className="py-2 ps-2 text-start">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {unmatchedBed.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pe-3 font-medium text-[#0B1F3A]">
                          {di.reportTypes.bed_occupancy}
                        </td>
                        <td className="py-2 px-2 font-mono-data">#{r.excelRowNumber}</td>
                        <td className="py-2 px-2 font-medium text-[#0B1F3A]">
                          {r.patientName || '—'}
                        </td>
                        <td className="py-2 px-2 text-slate-700">
                          Bed {r.bedNumber} · Age {r.age ?? 'N/A'} · DRG {r.drg || '—'} ·{' '}
                          {r.specialty}
                        </td>
                        <td className="py-2 ps-2 text-slate-500">
                          Active inpatient census — no Discharge or DRG counterpart uploaded yet
                        </td>
                      </tr>
                    ))}
                    {unmatchedDischarge.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pe-3 font-medium text-[#0B1F3A]">
                          {di.reportTypes.discharge}
                        </td>
                        <td className="py-2 px-2 font-mono-data">#{r.excelRowNumber}</td>
                        <td className="py-2 px-2 font-mono-data text-[#0D7377]">
                          {r.patientName || r.patientAdmissionGuid || '—'}
                        </td>
                        <td className="py-2 px-2 text-slate-700">
                          {r.admissionBed} · {r.location} · Age {r.age ?? 'N/A'} · {r.dischargeType}
                        </td>
                        <td className="py-2 ps-2 text-amber-700">
                          No matching normalized Patient Name + Date/Age/Bed in uploaded sheets
                        </td>
                      </tr>
                    ))}
                    {unmatchedDrg.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pe-3 font-medium text-[#0B1F3A]">
                          {di.reportTypes.drg}
                        </td>
                        <td className="py-2 px-2 font-mono-data">#{r.excelRowNumber}</td>
                        <td className="py-2 px-2 font-medium text-[#0B1F3A]">
                          {r.patientName || '—'}
                        </td>
                        <td className="py-2 px-2 text-slate-700">
                          DRG {r.drg} · Age {r.patientAgeDbComputed ?? 'N/A'} · {r.physician}
                        </td>
                        <td className="py-2 ps-2 text-amber-700">
                          No matching Bed Occupancy or Discharge record found via Smart Matching
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: IMPORTED FILES HISTORY (NON-DESTRUCTIVE)                     */}
      {/* =================================================================== */}
      {activeTab === 'history' && (
        <SectionCard title={di.tabHistory}>
          {hi.batches.length === 0 ? (
            <EmptyState message={di.noBatches} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 pe-3 text-start">File Name</th>
                    <th className="py-2.5 px-2 text-start">{di.selectReportType}</th>
                    <th className="py-2.5 px-2 text-start">{t.common.period}</th>
                    <th className="py-2.5 px-2 text-start">Uploaded</th>
                    <th className="py-2.5 px-2 text-end">Inpatient</th>
                    <th className="py-2.5 px-2 text-end">Home Care</th>
                    <th className="py-2.5 px-2 text-end">Excluded</th>
                    <th className="py-2.5 px-2 text-end">Errors / N/A</th>
                    <th className="py-2.5 ps-2 text-start">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {hi.batches.map((b) => {
                    const errCnt = b.issues.filter((i) => i.severity === 'error').length;
                    const naCnt =
                      b.sanitizedNaCount ??
                      b.issues.filter((i) => i.severity === 'warning').length;
                    return (
                      <tr
                        key={b.id}
                        onClick={() =>
                          setInspectedBatchId((cur) => (cur === b.id ? null : b.id))
                        }
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">
                          <div>{b.fileName}</div>
                          <div className="text-[11px] text-slate-400 font-mono-data">
                            Row {b.headerRowNumber} headers · {b.totalRows} rows
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-slate-700">
                          {di.reportTypes[b.reportType]}
                        </td>
                        <td className="py-2.5 px-2 font-mono-data text-slate-600 whitespace-nowrap">
                          {b.reportingPeriodStart} → {b.reportingPeriodEnd}
                        </td>
                        <td className="py-2.5 px-2 font-mono-data text-slate-500 whitespace-nowrap">
                          {b.uploadedAt.replace('T', ' ')}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data text-[#0D7377] font-medium">
                          {b.inpatientCount}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data text-amber-700">
                          {b.homeCareCount}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                          {b.excludedNonInpatientCount ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-end font-mono-data">
                          <span className={errCnt > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700'}>
                            {errCnt}
                          </span>
                          <span className="text-slate-400"> / </span>
                          <span className={naCnt > 0 ? 'text-amber-700' : 'text-slate-400'}>
                            {naCnt}
                          </span>
                        </td>
                        <td className="py-2.5 ps-2 text-[11px] space-x-2">
                          {b.isDuplicateWarning && (
                            <span className="text-red-700 font-medium">Duplicate</span>
                          )}
                          {b.overlapsBatchIds.length > 0 && (
                            <span className="text-amber-700">Overlap</span>
                          )}
                          {!b.isDuplicateWarning &&
                            b.overlapsBatchIds.length === 0 && (
                              <span className="text-emerald-700">Clean</span>
                            )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {inspectedBatchId && (
                <div className="mt-4 pt-4 border-t border-slate-200 text-xs">
                  {(() => {
                    const b = hi.batches.find((x) => x.id === inspectedBatchId);
                    if (!b) return null;
                    return (
                      <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-1.5">
                        <div className="font-semibold text-[#0B1F3A]">
                          Batch Details: {b.fileName} ({b.sheetName})
                        </div>
                        <div className="text-slate-600 font-mono-data">
                          Ignored rows above Row {b.headerRowNumber}: {b.ignoredTitleRowCount} ·
                          Valid rows: {b.validRows}/{b.totalRows} · Sanitized N/A cells:{' '}
                          {b.sanitizedNaCount ?? 0}
                          {b.exclusionBreakdown &&
                            ` · Exclusions: Dial ${b.exclusionBreakdown.dialysis ?? 0}, ER ${b.exclusionBreakdown.er}, OPD ${b.exclusionBreakdown.outpatient}, Pharm ${b.exclusionBreakdown.pharmacy}, Cafe ${b.exclusionBreakdown.cafeteria}, Test ${b.exclusionBreakdown.testDummy ?? 0}`}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </SectionCard>
      )}

      {/* =================================================================== */}
      {/* TAB 5: VALIDATION ERRORS & WARNINGS                                 */}
      {/* =================================================================== */}
      {activeTab === 'errors' && (
        <SectionCard
          title={`${di.tabErrors} (${allValidationIssues.length})`}
          rightSlot={
            allValidationIssues.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    allValidationIssues.map((i) => ({
                      Severity: i.severity,
                      File_Name: i.fileName,
                      Report_Type: i.reportType,
                      Excel_Row: i.rowNumber,
                      Field: i.field,
                      Raw_Value: i.rawValue,
                      Message: i.message,
                    })),
                    'ELITEComply_Hospital_Validation_Issues.xlsx'
                  )
                }
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{di.exportErrorsCsv}</span>
              </button>
            )
          }
        >
          {allValidationIssues.length === 0 ? (
            <EmptyState message={di.noErrors} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pe-2 text-start">Severity</th>
                    <th className="py-2 px-2 text-start">File</th>
                    <th className="py-2 px-2 text-start">Report Type</th>
                    <th className="py-2 px-2 text-start">Excel Row</th>
                    <th className="py-2 px-2 text-start">Field</th>
                    <th className="py-2 px-2 text-start">Raw Value</th>
                    <th className="py-2 ps-2 text-start">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allValidationIssues.map((iss, idx) => (
                    <tr key={`${iss.batchId}-${idx}`}>
                      <td className="py-2 pe-2 font-mono-data uppercase text-[10px]">
                        <span
                          className={
                            iss.severity === 'error'
                              ? 'text-red-700 font-semibold'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {iss.severity}
                        </span>
                      </td>
                      <td className="py-2 px-2 font-medium text-[#0B1F3A]">{iss.fileName}</td>
                      <td className="py-2 px-2 text-slate-600">
                        {di.reportTypes[iss.reportType]}
                      </td>
                      <td className="py-2 px-2 font-mono-data text-slate-700">#{iss.rowNumber}</td>
                      <td className="py-2 px-2 text-slate-700">{iss.field}</td>
                      <td className="py-2 px-2 font-mono-data text-slate-500">
                        {iss.rawValue || '(empty)'}
                      </td>
                      <td
                        className={`py-2 ps-2 ${
                          iss.severity === 'error' ? 'text-red-700' : 'text-amber-800'
                        }`}
                      >
                        {iss.message}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {/* =================================================================== */}
      {/* TAB 6: ANALYSIS-READY STAGING STRUCTURE (INPATIENT ONLY KPIS)       */}
      {/* =================================================================== */}
      {activeTab === 'analysis' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['occupancy', di.subOccupancy],
                ['admissions', di.subAdmissionsDischarges],
                ['los', di.subLosComparison],
                ['dept_phy', di.subDeptPhysician],
                ['drg_fin', di.subDrgFinancial],
                ['docs', di.subDocIndicators],
                ['readmissions', di.subReadmissions],
              ] as Array<[AnalysisSubTab, string]>
            ).map(([sub, label]) => (
              <button
                key={sub}
                type="button"
                onClick={() => setAnalysisSubTab(sub)}
                className={`px-3 py-1.5 text-xs rounded border whitespace-nowrap ${
                  analysisSubTab === sub
                    ? 'bg-[#0D7377] text-white border-[#0D7377] font-medium'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {analysisSubTab === 'occupancy' && (
            <SectionCard title={di.subOccupancy} subtitle={di.occupancyRule}>
              {occupancyByDate.length === 0 ? (
                <EmptyState message={di.noBatches} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">{di.censusDate}</th>
                        <th className="py-2 px-2 text-end">Inpatient Occupied Beds</th>
                        <th className="py-2 px-2 text-end">Home Care (Separated)</th>
                        <th className="py-2 px-2 text-end">Excluded (ER/OPD/Pharm/Cafe)</th>
                        <th className="py-2 ps-2 text-start">Occupancy % Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {occupancyByDate.map((d) => (
                        <tr key={d.censusDate}>
                          <td className="py-2.5 pe-3 font-mono-data font-medium text-[#0B1F3A]">
                            {d.censusDate}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-[#0D7377] font-semibold">
                            {d.inpatient}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-amber-700">
                            {d.homeCare}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                            {d.excludedNonInpatient}
                          </td>
                          <td className="py-2.5 ps-2 text-slate-500">
                            Pending verified daily bed capacity &amp; census confirmation
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {analysisSubTab === 'admissions' && (
            <SectionCard title={di.subAdmissionsDischarges}>
              {inpatientDischargeRecords.length === 0 ? (
                <EmptyState message={di.noBatches} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">PatientAdmissionGUID</th>
                        <th className="py-2 px-2 text-start">Patient / Bed</th>
                        <th className="py-2 px-2 text-start">Nursing Discharge</th>
                        <th className="py-2 px-2 text-start">Discharge Category / Type</th>
                        <th className="py-2 ps-2 text-start">OR Dates (Preserved Raw)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inpatientDischargeRecords.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 pe-3 font-mono-data text-[#0B1F3A]">
                            {r.patientAdmissionGuid || '—'}
                          </td>
                          <td className="py-2 px-2">
                            {r.patientName ? `${r.patientName} · ` : ''}
                            {r.admissionBed || '—'} ({r.location || '—'})
                          </td>
                          <td className="py-2 px-2 text-slate-600">
                            {r.nursingDischarge || '—'}
                          </td>
                          <td className="py-2 px-2">
                            {r.dischargedCategory || '—'} / {r.dischargeType || '—'}
                          </td>
                          <td className="py-2 ps-2 font-mono-data text-slate-500">
                            {r.orCreationDateRaw || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {analysisSubTab === 'los' && (
            <SectionCard title={di.subLosComparison} subtitle={di.losRule}>
              {inpatientDrgRecords.length === 0 && inpatientBedRecords.length === 0 ? (
                <EmptyState message={di.noBatches} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">Source</th>
                        <th className="py-2 px-2 text-start">Patient / DRG</th>
                        <th className="py-2 px-2 text-end">{di.actualDrgLosCol}</th>
                        <th className="py-2 px-2 text-end">{di.sourceLosCol}</th>
                        <th className="py-2 px-2 text-end">{di.calcLosCol}</th>
                        <th className="py-2 px-2 text-end">{di.eliteAlosCol}</th>
                        <th className="py-2 ps-2 text-end">Variance vs. EliteALOS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inpatientDrgRecords.map((g) => {
                        const variance =
                          g.dayNightsAdjusted !== null && g.eliteAlos !== null
                            ? g.dayNightsAdjusted - g.eliteAlos
                            : null;
                        return (
                          <tr key={g.id}>
                            <td className="py-2 pe-3 text-[#0D7377] font-medium">DRG Sheet</td>
                            <td className="py-2 px-2">
                              {g.patientName} · <span className="font-mono-data">{g.drg}</span>
                            </td>
                            <td className="py-2 px-2 text-end font-mono-data font-semibold text-[#0B1F3A]">
                              {formatNum(g.dayNightsAdjusted, 1, di.unverifiedNa)}
                            </td>
                            <td className="py-2 px-2 text-end font-mono-data text-slate-400">—</td>
                            <td className="py-2 px-2 text-end font-mono-data text-slate-400">—</td>
                            <td className="py-2 px-2 text-end font-mono-data text-[#0D7377]">
                              {formatNum(g.eliteAlos, 1, di.unverifiedNa)}
                            </td>
                            <td className="py-2 ps-2 text-end font-mono-data">
                              {variance !== null ? (
                                <span
                                  className={
                                    variance > 0 ? 'text-red-700 font-medium' : 'text-emerald-700'
                                  }
                                >
                                  {variance > 0 ? '+' : ''}
                                  {variance.toFixed(1)}d
                                </span>
                              ) : (
                                di.unverifiedNa
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {inpatientBedRecords.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 pe-3 text-slate-600">Bed Occupancy</td>
                          <td className="py-2 px-2">
                            {b.patientName} · <span className="font-mono-data">{b.drg || '—'}</span>
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data text-slate-400">—</td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatNum(b.sourceLos, 1, di.unverifiedNa)}
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data text-slate-500">
                            {formatNum(b.calculatedLos, 0, di.unverifiedNa)}
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data text-[#0D7377]">
                            {formatNum(b.eliteAlos, 1, di.unverifiedNa)}
                          </td>
                          <td className="py-2 ps-2 text-end text-slate-400">Active census</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {analysisSubTab === 'dept_phy' && (
            <SectionCard title={di.subDeptPhysician}>
              {specialtyStaging.length === 0 ? (
                <EmptyState message={di.noBatches} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">Specialty / Department</th>
                        <th className="py-2 px-2 text-end">Inpatient Bed Records</th>
                        <th className="py-2 px-2 text-end">DRG Records</th>
                        <th className="py-2 px-2 text-end">Avg Day Nights Adjusted</th>
                        <th className="py-2 px-2 text-end">Avg EliteALOS</th>
                        <th className="py-2 px-2 text-end">DRG Revenue</th>
                        <th className="py-2 ps-2 text-end">DRG Direct Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {specialtyStaging.map((s) => (
                        <tr key={s.specialty}>
                          <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">{s.specialty}</td>
                          <td className="py-2.5 px-2 text-end font-mono-data">{s.bedInpatient}</td>
                          <td className="py-2.5 px-2 text-end font-mono-data">{s.drgCount}</td>
                          <td className="py-2.5 px-2 text-end font-mono-data">
                            {s.countActualDrgLos > 0
                              ? (s.sumActualDrgLos / s.countActualDrgLos).toFixed(2)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-[#0D7377]">
                            {s.countEliteAlos > 0
                              ? (s.sumEliteAlos / s.countEliteAlos).toFixed(2)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data">
                            {formatMoney(s.drgCount > 0 ? s.sumRevenue : null, '—')}
                          </td>
                          <td className="py-2.5 ps-2 text-end font-mono-data">
                            {formatMoney(s.drgCount > 0 ? s.sumDirectCost : null, '—')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {analysisSubTab === 'drg_fin' && (
            <SectionCard title={di.subDrgFinancial}>
              {inpatientDrgRecords.length === 0 ? (
                <EmptyState message={di.noBatches} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">DRG / Name</th>
                        <th className="py-2 px-2 text-end">Weight</th>
                        <th className="py-2 px-2 text-end">Direct Cost</th>
                        <th className="py-2 px-2 text-end">Revenue</th>
                        <th className="py-2 px-2 text-end">Consumables</th>
                        <th className="py-2 px-2 text-end">Medicine</th>
                        <th className="py-2 px-2 text-end">Lab+Rad Cost</th>
                        <th className="py-2 ps-2 text-end">Cost/W/Day</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inpatientDrgRecords.map((g) => (
                        <tr key={g.id}>
                          <td className="py-2 pe-3">
                            <span className="font-mono-data font-medium text-[#0B1F3A]">
                              {g.drg}
                            </span>
                            <span className="text-slate-500 ms-1.5">{g.drgName}</span>
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatNum(g.weight, 2, di.unverifiedNa)}
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatMoney(g.directCost, di.unverifiedNa)}
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatMoney(g.revenue, di.unverifiedNa)}
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatMoney(g.costForConsumables, di.unverifiedNa)}
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatMoney(g.costForMedicine, di.unverifiedNa)}
                          </td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatMoney(g.sumOfLabAndRadCost, di.unverifiedNa)}
                          </td>
                          <td className="py-2 ps-2 text-end font-mono-data">
                            {formatMoney(g.costPerWeightPerDay, di.unverifiedNa)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {analysisSubTab === 'docs' && (
            <SectionCard title={di.subDocIndicators} subtitle={di.blankDocRule}>
              {inpatientBedRecords.length === 0 ? (
                <EmptyState message={di.noBatches} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">Bed Occupancy Field</th>
                        <th className="py-2 px-2 text-end">{di.statusComplete}</th>
                        <th className="py-2 px-2 text-end">{di.statusBlankUnverified}</th>
                        <th className="py-2 px-2 text-end">{di.statusNotApplicable}</th>
                        <th className="py-2 ps-2 text-start">Audit Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {docIndicatorSummary.map((row) => (
                        <tr key={row.key}>
                          <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">{row.label}</td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-[#0D7377]">
                            {row.populated} / {row.applicableTotal}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-amber-700">
                            {row.blank}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-slate-500">
                            {row.notApplicable}
                          </td>
                          <td className="py-2.5 ps-2 text-slate-500">
                            Requires auditor verification before compliance scoring
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {analysisSubTab === 'readmissions' && (
            <SectionCard title={di.subReadmissions}>
              {inpatientDischargeRecords.length === 0 ? (
                <EmptyState message={di.noBatches} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 font-medium">
                        <th className="py-2 pe-3 text-start">PatientAdmissionGUID</th>
                        <th className="py-2 px-2 text-start">Location</th>
                        <th className="py-2 px-2 text-end">HoursSinceLastAdmission</th>
                        <th className="py-2 ps-2 text-end">Sum of ReAdmission 30 days</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inpatientDischargeRecords.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 pe-3 font-mono-data text-[#0B1F3A]">
                            {r.patientAdmissionGuid || '—'}
                          </td>
                          <td className="py-2 px-2 text-slate-600">{r.location || '—'}</td>
                          <td className="py-2 px-2 text-end font-mono-data">
                            {formatNum(r.hoursSinceLastAdmission, 0, di.unverifiedNa)}
                          </td>
                          <td
                            className={`py-2 ps-2 text-end font-mono-data font-medium ${
                              (r.readmission30Days ?? 0) > 0 ? 'text-red-700' : 'text-slate-600'
                            }`}
                          >
                            {formatNum(r.readmission30Days, 0, di.unverifiedNa)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}
        </div>
      )}
    </div>
  );
}
