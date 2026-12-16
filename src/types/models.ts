export type Language = 'en' | 'ar';

export type NavSectionId =
  | 'executive_dashboard'
  | 'data_import_validation'
  | 'department_intelligence'
  | 'physician_intelligence'
  | 'patient_tracker'
  | 'clinical_audit'
  | 'benefits_deficiencies'
  | 'corrective_actions'
  | 'performance_tracking'
  | 'reports_review'
  | 'growth_center'
  | 'settings';

export type RequirementCategory =
  | 'admission'
  | 'clinical'
  | 'treatment'
  | 'surgical'
  | 'discharge'
  | 'administrative';

export type ApplicabilityRule =
  | 'all'
  | 'surgical_only'
  | 'discharged_only'
  | 'critical_care_only';

export type RequirementStatus =
  | 'complete'
  | 'missing'
  | 'overdue'
  | 'pending_verification'
  | 'not_applicable';

export type RecordSource = 'verified_audit' | 'imported';

export type EpisodeStatus = 'active' | 'discharged';

export type FindingCategory =
  | 'strength'
  | 'deficiency'
  | 'risk'
  | 'improvement_opportunity'
  | 'improvement_achieved';

export type ImpactCategory =
  | 'patient_safety'
  | 'clinical_quality'
  | 'regulatory_compliance'
  | 'operational_efficiency'
  | 'legal_documentation';

export type FindingFollowUpStatus =
  | 'open'
  | 'monitoring'
  | 'action_assigned'
  | 'resolved';

export type CorrectiveActionStatus =
  | 'open'
  | 'in_progress'
  | 'pending_verification'
  | 'effective_closed'
  | 'ineffective_reopened';

export type ActionPriority = 'critical' | 'high' | 'medium' | 'low';

export type EffectivenessOutcome = 'pending' | 'effective' | 'ineffective';

export type GrowthModulePhase =
  | 'active'
  | 'available'
  | 'in_development'
  | 'future_planned';

export interface HospitalInfo {
  nameEn: string;
  nameAr: string;
  code: string;
  cityEn: string;
  cityAr: string;
  bedCapacity: number;
  accreditationStandardEn: string;
  accreditationStandardAr: string;
  medicalDirectorEn: string;
  medicalDirectorAr: string;
}

export interface Department {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  specialtyEn: string;
  specialtyAr: string;
  isSurgical: boolean;
  isCriticalCare: boolean;
  headNameEn: string;
  headNameAr: string;
  active: boolean;
}

export interface Ward {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  departmentId: string;
  bedCount: number;
  active: boolean;
}

export interface Physician {
  id: string;
  employeeCode: string;
  nameEn: string;
  nameAr: string;
  specialtyEn: string;
  specialtyAr: string;
  departmentId: string;
  titleEn: string;
  titleAr: string;
  active: boolean;
}

export interface AuditRequirement {
  id: string;
  code: string;
  category: RequirementCategory;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  applicability: ApplicabilityRule;
  slaHours: number;
  active: boolean;
}

export interface AuditRequirementEntry {
  status: RequirementStatus;
  auditorName: string;
  auditDate: string;
  comments: string;
  evidenceRef: string;
  source: RecordSource;
}

export interface AuditHistoryEntry {
  id: string;
  timestamp: string;
  requirementId: string;
  previousStatus: RequirementStatus | 'unassigned';
  newStatus: RequirementStatus;
  auditorName: string;
  comments: string;
  evidenceRef: string;
  source: RecordSource;
}

export interface PatientEpisode {
  id: string;
  patientId: string;
  episodeId: string;
  departmentId: string;
  wardId: string;
  physicianId: string;
  admissionDate: string; // YYYY-MM-DD
  dischargeDate: string | null; // YYYY-MM-DD | null
  episodeStatus: EpisodeStatus;
  hasSurgery: boolean;
  recordSource: RecordSource;
  isVerifiedAudit: boolean;
  lastAuditedDate: string | null;
  lastAuditor: string | null;
  period: string; // YYYY-MM
  requirements: Record<string, AuditRequirementEntry>;
  auditHistory: AuditHistoryEntry[];
  importBatchId?: string;
}

export interface Finding {
  id: string;
  code: string;
  category: FindingCategory;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  departmentId: string;
  physicianId: string | null;
  episodeId: string | null;
  evidence: string;
  date: string; // YYYY-MM-DD
  impactCategory: ImpactCategory;
  rootCause: string;
  rootCauseEvidenceSupported: boolean;
  proposedSolution: string;
  responsiblePerson: string;
  followUpStatus: FindingFollowUpStatus;
  linkedActionId: string | null;
  isRepeat: boolean;
}

export interface CorrectiveAction {
  id: string;
  code: string;
  findingId: string | null;
  originalFinding: string;
  problemDescription: string;
  rootCause: string;
  correctiveAction: string;
  preventiveAction: string;
  departmentId: string;
  physicianId: string | null;
  responsiblePerson: string;
  priority: ActionPriority;
  createdDate: string;
  targetDate: string;
  status: CorrectiveActionStatus;
  evidenceOfCompletion: string;
  verifiedBy: string;
  verificationDate: string | null;
  verificationNotes: string;
  effectivenessReviewDate: string | null;
  effectivenessOutcome: EffectivenessOutcome;
  effectivenessNotes: string;
  isRepeatFinding: boolean;
}

export interface AuditPeriod {
  id: string;
  code: string; // YYYY-MM
  labelEn: string;
  labelAr: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
}

export interface CompositeWeights {
  initialAssessment: number;
  vte: number;
  progressNotes: number;
  consultantReview: number;
  operativeNotes: number;
  dischargeSummary: number;
}

export type VteStartRule = 'next_day' | 'admission_day';

export interface PerformanceTargets {
  overallComplianceTarget: number;
  auditCoverageTarget: number;
  initialAssessmentTarget: number;
  vteTarget: number;
  dischargeSummaryTarget: number;
  minimumSampleSizeForComparison: number;
  compositeWeights: CompositeWeights;
  /** Default: 'next_day' (LOS >= 1); toggleable to 'admission_day' (LOS >= 0) */
  vteStartRule?: VteStartRule;
}

export interface GrowthModule {
  id: string;
  nameEn: string;
  nameAr: string;
  summaryEn: string;
  summaryAr: string;
  phase: GrowthModulePhase;
  domainEn: string;
  domainAr: string;
  dependenciesEn: string;
  dependenciesAr: string;
}

export interface ImportLog {
  id: string;
  timestamp: string;
  fileName: string;
  totalRows: number;
  importedRows: number;
  updatedRows: number;
  skippedDuplicates: number;
  invalidRows: number;
}

// ============================================================================
// REAL HOSPITAL EXCEL REPORT IMPORTS (3 REPORT TYPES + ADMISSION MATCHING)
// ============================================================================

export type HospitalReportType = 'bed_occupancy' | 'discharge' | 'drg';

export type UploadCadence = 'daily' | 'weekly' | 'monthly' | 'periodic';

export type RecordExclusionCategory =
  | 'inpatient'
  | 'home_care'
  | 'dialysis'
  | 'er'
  | 'outpatient'
  | 'pharmacy'
  | 'cafeteria'
  | 'test_dummy';

export interface ExclusionBreakdown {
  inpatient: number;
  homeCare: number;
  dialysis: number;
  er: number;
  outpatient: number;
  pharmacy: number;
  cafeteria: number;
  testDummy: number;
}

export interface ImportValidationIssue {
  rowNumber: number;
  field: string;
  rawValue: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface BedOccupancyRecord {
  id: string;
  batchId: string;
  excelRowNumber: number;
  censusDate: string; // Reporting census date selected at upload
  patientAdmissionGuid: string | null; // Optional if present in export; never invented
  admissionDateRaw: string;
  admissionDateNormalized: string | null;
  bedNumber: string;
  patientName: string;
  age: number | null;
  visitType: string;
  isHomeCare: boolean;
  occupancyCategory: 'inpatient' | 'home_care';
  exclusionCategory?: RecordExclusionCategory;
  paymentBy: string;
  contractorName: string;
  icd10: string;
  drgDiagnosis: string;
  sourceLos: number | null; // Original LOS column from Bed Occupancy sheet
  calculatedLos: number | null; // Separate calculated LOS from censusDate - admissionDate (never overwrites sourceLos)
  drg: string;
  eliteAlos: number | null; // Hospital LOS benchmark
  eliteWeight: number | null;
  treatingPhysicianName: string;
  specialty: string;
  invoiceTotal: number | null;
  payments: number | null;
  remaining: number | null;
  documentationFields: {
    handOver: string;
    handOverCreationDate?: string; // HandOver Creation Date
    progressNotes: string; // PrograssNotes
    operations: string;
    orNotes: string;
    medicationNames: string;
    initialAssessment: string; // Intial Assessment
    vteData: string;
    vteSummary: string;
    nutrition: string; // Nutration
    diagnosisHistory: string;
  };
  hasValidationErrors: boolean;
}

export interface DischargeRecord {
  id: string;
  batchId: string;
  excelRowNumber: number;
  patientAdmissionGuid: string; // Preferred admission-level identifier
  patientName?: string; // Optional if exported or extracted from CombinedInfo
  physicianName?: string; // Physician Name / Treating Physician
  specialtyName?: string; // FLSpecialtyName / Specialty
  admissionDateRaw?: string;
  admissionDateNormalized?: string | null;
  admissionBed: string;
  dischargedCategory: string;
  dischargeReasonGuid: string;
  dischargeType: string;
  nursingDischarge?: string;
  age: number | null;
  reason: string;
  operations: string;
  location: string;
  combinedInfo: string;
  orCreationDateRaw: string;
  orCreationDateNormalized: string | null;
  orNotesCreationDateRaw: string;
  orNotesCreationDateNormalized: string | null;
  operationEndTimeRaw: string;
  operationEndTimeNormalized: string | null;
  allNotes: string;
  visitType: string;
  isHomeCare: boolean;
  exclusionCategory?: RecordExclusionCategory;
  hoursSinceLastAdmission: number | null;
  readmission30Days: number | null; // Sum of ReAdmission 30 days
  hasValidationErrors: boolean;
}

export interface DrgRecord {
  id: string;
  batchId: string;
  excelRowNumber: number;
  patientAdmissionGuid: string | null; // Optional if present; never invented
  physician: string;
  parentSpecialty: string; // F Parent Speciality
  patientName: string;
  directCost: number | null;
  costPerWeight: number | null; // Cost/W
  costPerWeightPerDay: number | null; // Cost/W/Day
  revenue: number | null;
  arthLos: number | null; // ARth_LOS (kept separate from Day Nights Adjusted)
  maxStatusGuid: string;
  arithmeticMeanLos: number | null;
  drg: string;
  weight: number | null;
  drgName: string;
  geometricMeanLos: number | null;
  typeOfDrg: string; // Type of DRg
  labRevenue: number | null;
  radRevenue: number | null;
  totalDrgLabAndRad: number | null;
  costForConsumables: number | null;
  costForMedicine: number | null;
  ltcGlos: number | null;
  sso: string;
  dayNightsAdjusted: number | null; // Actual LOS in days from DRG sheet
  patientAgeDbComputed: number | null;
  lastDiagnose: string;
  diagnosisUnifiedGroupName: string;
  visitType: string;
  isHomeCare: boolean;
  exclusionCategory?: RecordExclusionCategory;
  eliteAlos: number | null; // Hospital LOS benchmark
  eliteWeight: number | null;
  sumOfLabAndRadCost: number | null;
  hasValidationErrors: boolean;
}

export interface HospitalImportBatch {
  id: string;
  fileName: string;
  sheetName: string;
  reportType: HospitalReportType;
  uploadCadence: UploadCadence;
  uploadedAt: string;
  reportingPeriodStart: string;
  reportingPeriodEnd: string;
  headerRowNumber: number;
  ignoredTitleRowCount: number;
  totalRows: number;
  validRows: number;
  errorRowCount: number;
  inpatientCount: number;
  homeCareCount: number;
  excludedNonInpatientCount?: number;
  exclusionBreakdown?: ExclusionBreakdown;
  sanitizedNaCount?: number;
  rowSignature: string;
  isDuplicateWarning: boolean;
  overlapsBatchIds: string[];
  isDemoData: boolean;
  issues: ImportValidationIssue[];
}

export interface AdmissionMatchLink {
  id: string;
  patientAdmissionGuid: string | null;
  bedOccupancyRecordId: string | null;
  dischargeRecordId: string | null;
  drgRecordId: string | null;
  matchMethod: 'auto_guid' | 'auto_smart' | 'auto_partial_ambiguous' | 'manual_verified';
  matchStatus?: 'verified' | 'pending_verification';
  matchedCriteria?: string[];
  matchedAt: string;
  matchedBy: string;
  notes: string;
}

export interface HospitalImportsState {
  batches: HospitalImportBatch[];
  bedOccupancyRecords: BedOccupancyRecord[];
  dischargeRecords: DischargeRecord[];
  drgRecords: DrgRecord[];
  matchLinks: AdmissionMatchLink[];
}

export type DataSourceMode = 'uploaded' | 'demo';

export interface AppState {
  version: string;
  hospital: HospitalInfo;
  departments: Department[];
  wards: Ward[];
  physicians: Physician[];
  requirements: AuditRequirement[];
  episodes: PatientEpisode[];
  findings: Finding[];
  correctiveActions: CorrectiveAction[];
  auditPeriods: AuditPeriod[];
  targets: PerformanceTargets;
  growthModules: GrowthModule[];
  importLogs: ImportLog[];
  hospitalImports: HospitalImportsState;
  uploadedAuditOverrides?: Record<string, PatientEpisode>;
}
