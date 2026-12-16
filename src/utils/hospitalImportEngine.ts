import * as XLSX from 'xlsx';
import {
  AdmissionMatchLink,
  BedOccupancyRecord,
  DischargeRecord,
  DrgRecord,
  ExclusionBreakdown,
  HospitalReportType,
  ImportValidationIssue,
  RecordExclusionCategory,
  UploadCadence,
} from '../types/models';

export interface SheetFieldSpec {
  key: string;
  labelEn: string;
  labelAr: string;
  exactHeaders: string[];
  aliases: RegExp[];
  required?: boolean;
  dataType: 'string' | 'date' | 'number';
}

export const BED_OCCUPANCY_FIELDS: SheetFieldSpec[] = [
  { key: 'patientAdmissionGuid', labelEn: 'PatientAdmissionGUID (Optional)', labelAr: 'معرّف التنويم (اختياري)', exactHeaders: ['PatientAdmissionGUID'], aliases: [/patientadmissionguid/i, /admission.?guid/i], dataType: 'string' },
  { key: 'admissionDate', labelEn: 'Date of Admission', labelAr: 'تاريخ الدخول', exactHeaders: ['Admission Date', 'Date of Admission', 'AdmissionDate', 'Admit Date'], aliases: [/^admission\s*date$/i, /date\s*of\s*admission/i, /admission\s*date\s*(?:&|and)?\s*time/i, /admit.?date/i, /adm\.?\s*date/i, /تاريخ التنويم/, /تاريخ الدخول/], required: true, dataType: 'date' },
  { key: 'bedNumber', labelEn: 'Bed#', labelAr: 'رقم السرير', exactHeaders: ['Bed#'], aliases: [/^bed\s*#?$/i, /bed\s*no/i, /السرير/], required: true, dataType: 'string' },
  { key: 'patientName', labelEn: 'Patient Name', labelAr: 'اسم المريض', exactHeaders: ['Patient Name'], aliases: [/patient\s*name/i, /اسم المريض/], required: true, dataType: 'string' },
  { key: 'age', labelEn: 'Age', labelAr: 'العمر', exactHeaders: ['Age'], aliases: [/^age$/i, /العمر/], dataType: 'number' },
  { key: 'visitType', labelEn: 'VisitType', labelAr: 'نوع الزيارة', exactHeaders: ['VisitType', 'Visit Type'], aliases: [/visit\s*type/i, /نوع الزيارة/], dataType: 'string' },
  { key: 'paymentBy', labelEn: 'Payment By', labelAr: 'جهة الدفع', exactHeaders: ['Payment By'], aliases: [/payment\s*by/i, /payer/i], dataType: 'string' },
  { key: 'contractorName', labelEn: 'Contractor Name', labelAr: 'اسم الجهة المتعاقدة', exactHeaders: ['Contractor Name'], aliases: [/contractor/i, /insurance/i], dataType: 'string' },
  { key: 'icd10', labelEn: 'ICD-10', labelAr: 'رمز ICD-10', exactHeaders: ['ICD-10'], aliases: [/icd.?10/i], dataType: 'string' },
  { key: 'drgDiagnosis', labelEn: 'DRG Diagnosis', labelAr: 'تشخيص DRG', exactHeaders: ['DRG Diagnosis'], aliases: [/drg\s*diagnosis/i], dataType: 'string' },
  { key: 'sourceLos', labelEn: 'LOS', labelAr: 'مدة الإقامة (المصدر)', exactHeaders: ['LOS'], aliases: [/^los$/i, /length\s*of\s*stay/i], dataType: 'number' },
  { key: 'drg', labelEn: 'DRG', labelAr: 'رمز DRG', exactHeaders: ['DRG'], aliases: [/^drg$/i, /drg\s*code/i], dataType: 'string' },
  { key: 'eliteAlos', labelEn: 'Elite ALOS', labelAr: 'معيار Elite ALOS', exactHeaders: ['Elite ALOS', 'EliteALOS'], aliases: [/elite\s*alos/i], dataType: 'number' },
  { key: 'eliteWeight', labelEn: 'Elite Weight', labelAr: 'وزن Elite Weight', exactHeaders: ['Elite Weight', 'EliteWeight'], aliases: [/elite\s*weight/i], dataType: 'number' },
  { key: 'treatingPhysicianName', labelEn: 'TreatingPhysicianName', labelAr: 'اسم الطبيب المعالج', exactHeaders: ['TreatingPhysicianName'], aliases: [/treating\s*physician/i, /physician\s*name/i, /الطبيب/], dataType: 'string' },
  { key: 'specialty', labelEn: 'Specialty', labelAr: 'التخصص', exactHeaders: ['Specialty', 'Speciality'], aliases: [/specialit|specialt/i, /التخصص/], dataType: 'string' },
  { key: 'invoiceTotal', labelEn: 'Invoice Total', labelAr: 'إجمالي الفاتورة', exactHeaders: ['Invoice Total'], aliases: [/invoice\s*total/i], dataType: 'number' },
  { key: 'payments', labelEn: 'Payments', labelAr: 'المدفوعات', exactHeaders: ['Payments'], aliases: [/^payments?$/i], dataType: 'number' },
  { key: 'remaining', labelEn: 'Remaining', labelAr: 'المتبقي', exactHeaders: ['Remaining'], aliases: [/remaining/i, /balance/i], dataType: 'number' },
  { key: 'handOver', labelEn: 'HandOver', labelAr: 'التسليم السريري (HandOver)', exactHeaders: ['HandOver', 'Hand Over'], aliases: [/^hand\s*over$/i], dataType: 'string' },
  { key: 'handOverCreationDate', labelEn: 'HandOver Creation Date', labelAr: 'تاريخ إنشاء التسليم السريري', exactHeaders: ['HandOver Creation Date', 'Handover Creation Date'], aliases: [/hand\s*over\s*creation\s*date/i, /hand\s*over\s*date/i], dataType: 'date' },
  { key: 'progressNotes', labelEn: 'PrograssNotes', labelAr: 'ملاحظات التقدم', exactHeaders: ['PrograssNotes', 'ProgressNotes', 'Progress Notes'], aliases: [/progr[ae]ss\s*notes?/i], dataType: 'string' },
  { key: 'operations', labelEn: 'Operations', labelAr: 'العمليات', exactHeaders: ['Operations'], aliases: [/^operations?$/i], dataType: 'string' },
  { key: 'orNotes', labelEn: 'OR Notes', labelAr: 'ملاحظات العمليات', exactHeaders: ['OR Notes'], aliases: [/or\s*notes?/i], dataType: 'string' },
  { key: 'medicationNames', labelEn: 'Medication Names', labelAr: 'أسماء الأدوية', exactHeaders: ['Medication Names'], aliases: [/medication\s*names?/i], dataType: 'string' },
  { key: 'initialAssessment', labelEn: 'Intial Assessment', labelAr: 'التقييم الأولي', exactHeaders: ['Intial Assessment', 'Initial Assessment'], aliases: [/init?ial\s*assessment/i, /intial\s*assessment/i], dataType: 'string' },
  { key: 'vteData', labelEn: 'VTE DATA', labelAr: 'بيانات VTE', exactHeaders: ['VTE DATA'], aliases: [/vte\s*data/i], dataType: 'string' },
  { key: 'vteSummary', labelEn: 'VTE Summary', labelAr: 'ملخص VTE', exactHeaders: ['VTE Summary'], aliases: [/vte\s*summary/i], dataType: 'string' },
  { key: 'nutrition', labelEn: 'Nutration', labelAr: 'التغذية السريرية', exactHeaders: ['Nutration', 'Nutrition'], aliases: [/nutr[ai]tion/i], dataType: 'string' },
  { key: 'diagnosisHistory', labelEn: 'DiagnosisHistory', labelAr: 'تاريخ التشخيص', exactHeaders: ['DiagnosisHistory'], aliases: [/diagnosis\s*history/i], dataType: 'string' },
];

export const DISCHARGE_FIELDS: SheetFieldSpec[] = [
  { key: 'patientAdmissionGuid', labelEn: 'PatientAdmissionGUID', labelAr: 'معرّف التنويم PatientAdmissionGUID', exactHeaders: ['PatientAdmissionGUID'], aliases: [/patientadmissionguid/i, /admission.?guid/i], required: true, dataType: 'string' },
  { key: 'patientName', labelEn: 'Patient Name (Optional)', labelAr: 'اسم المريض (اختياري)', exactHeaders: ['Patient Name', 'PatientName'], aliases: [/patient\s*name/i, /اسم المريض/], dataType: 'string' },
  { key: 'physicianName', labelEn: 'Physician Name / Treating Physician', labelAr: 'اسم الطبيب المعالج', exactHeaders: ['Physician Name', 'Treating Physician', 'TreatingPhysicianName', 'Physician'], aliases: [/treating\s*physician/i, /physician\s*name/i, /^physician$/i, /doctor\s*name/i, /الطبيب/], dataType: 'string' },
  { key: 'specialtyName', labelEn: 'FLSpecialtyName / Specialty', labelAr: 'التخصص (FLSpecialtyName)', exactHeaders: ['FLSpecialtyName', 'Specialty', 'Speciality', 'F Parent Speciality'], aliases: [/fl\s*specialt/i, /parent\s*specialit/i, /specialit|specialt/i, /التخصص/], dataType: 'string' },
  { key: 'admissionDate', labelEn: 'Admission Date (Optional)', labelAr: 'تاريخ التنويم (اختياري)', exactHeaders: ['Admission Date', 'AdmissionDate'], aliases: [/admission\s*date/i], dataType: 'date' },
  { key: 'admissionBed', labelEn: 'Admission Bed', labelAr: 'سرير التنويم', exactHeaders: ['Admission Bed'], aliases: [/admission\s*bed/i, /^bed\s*#?$/i], dataType: 'string' },
  { key: 'dischargedCategory', labelEn: 'DischargedCategory', labelAr: 'فئة الخروج', exactHeaders: ['DischargedCategory'], aliases: [/discharged\s*category/i], dataType: 'string' },
  { key: 'dischargeReasonGuid', labelEn: 'DischargeReasonGUID', labelAr: 'معرّف سبب الخروج', exactHeaders: ['DischargeReasonGUID'], aliases: [/discharge\s*reason\s*guid/i], dataType: 'string' },
  { key: 'dischargeType', labelEn: 'Discharge Type', labelAr: 'نوع الخروج', exactHeaders: ['Discharge Type'], aliases: [/discharge\s*type/i], dataType: 'string' },
  { key: 'nursingDischarge', labelEn: 'Nursing Discharge', labelAr: 'خروج التمريض (Nursing Discharge)', exactHeaders: ['Nursing Discharge'], aliases: [/nursing\s*discharge/i], dataType: 'string' },
  { key: 'age', labelEn: 'Age', labelAr: 'العمر', exactHeaders: ['Age'], aliases: [/^age$/i], dataType: 'number' },
  { key: 'reason', labelEn: 'Reason', labelAr: 'السبب', exactHeaders: ['Reason'], aliases: [/^reason$/i], dataType: 'string' },
  { key: 'operations', labelEn: 'Operations', labelAr: 'العمليات', exactHeaders: ['Operations'], aliases: [/^operations?$/i], dataType: 'string' },
  { key: 'location', labelEn: 'Location', labelAr: 'الموقع / الجناح', exactHeaders: ['Location'], aliases: [/^location$/i, /ward/i], dataType: 'string' },
  { key: 'combinedInfo', labelEn: 'CombinedInfo', labelAr: 'المعلومات المجمّعة', exactHeaders: ['CombinedInfo'], aliases: [/combined\s*info/i], dataType: 'string' },
  { key: 'orCreationDate', labelEn: 'OR Creation Date', labelAr: 'تاريخ إنشاء العملية', exactHeaders: ['OR Creation Date'], aliases: [/or\s*creation\s*date/i], dataType: 'date' },
  { key: 'orNotesCreationDate', labelEn: 'Or Notes Creation Date', labelAr: 'تاريخ إنشاء تقرير العملية', exactHeaders: ['Or Notes Creation Date'], aliases: [/or\s*notes?\s*creation\s*date/i], dataType: 'date' },
  { key: 'operationEndTime', labelEn: 'OperationEndTime', labelAr: 'وقت انتهاء العملية', exactHeaders: ['OperationEndTime'], aliases: [/operation\s*end\s*time/i], dataType: 'date' },
  { key: 'allNotes', labelEn: 'AllNotes', labelAr: 'كافة الملاحظات', exactHeaders: ['AllNotes'], aliases: [/all\s*notes?/i], dataType: 'string' },
  { key: 'visitType', labelEn: 'Visit Type', labelAr: 'نوع الزيارة', exactHeaders: ['Visit Type', 'VisitType'], aliases: [/visit\s*type/i], dataType: 'string' },
  { key: 'hoursSinceLastAdmission', labelEn: 'HoursSinceLastAdmission', labelAr: 'الساعات منذ آخر تنويم', exactHeaders: ['HoursSinceLastAdmission'], aliases: [/hours\s*since\s*last\s*admission/i], dataType: 'number' },
  { key: 'readmission30Days', labelEn: 'Sum of ReAdmission 30 days', labelAr: 'إعادة التنويم خلال 30 يوماً', exactHeaders: ['Sum of ReAdmission 30 days'], aliases: [/re\s*admission\s*30/i, /readmission/i], dataType: 'number' },
];

export const DRG_FIELDS: SheetFieldSpec[] = [
  { key: 'patientAdmissionGuid', labelEn: 'PatientAdmissionGUID (Optional)', labelAr: 'معرّف التنويم (اختياري)', exactHeaders: ['PatientAdmissionGUID'], aliases: [/patientadmissionguid/i, /admission.?guid/i], dataType: 'string' },
  { key: 'physician', labelEn: 'Physician', labelAr: 'الطبيب', exactHeaders: ['Physician'], aliases: [/^physician$/i, /doctor/i], required: true, dataType: 'string' },
  { key: 'parentSpecialty', labelEn: 'F Parent Speciality', labelAr: 'التخصص الرئيسي', exactHeaders: ['F Parent Speciality', 'F Parent Specialty'], aliases: [/parent\s*specialit/i, /specialt/i], dataType: 'string' },
  { key: 'patientName', labelEn: 'Patient Name', labelAr: 'اسم المريض', exactHeaders: ['Patient Name'], aliases: [/patient\s*name/i], required: true, dataType: 'string' },
  { key: 'directCost', labelEn: 'Direct Cost', labelAr: 'التكلفة المباشرة', exactHeaders: ['Direct Cost'], aliases: [/direct\s*cost/i], dataType: 'number' },
  { key: 'costPerWeight', labelEn: 'Cost/W', labelAr: 'التكلفة / الوزن', exactHeaders: ['Cost/W'], aliases: [/^cost\s*\/\s*w$/i], dataType: 'number' },
  { key: 'costPerWeightPerDay', labelEn: 'Cost/W/Day', labelAr: 'التكلفة / الوزن / اليوم', exactHeaders: ['Cost/W/Day'], aliases: [/cost\s*\/\s*w\s*\/\s*day/i], dataType: 'number' },
  { key: 'revenue', labelEn: 'Revenue', labelAr: 'الإيرادات', exactHeaders: ['Revenue'], aliases: [/^revenue$/i], dataType: 'number' },
  { key: 'arthLos', labelEn: 'ARth_LOS', labelAr: 'ARth_LOS (المصدر)', exactHeaders: ['ARth_LOS'], aliases: [/arth.?los/i], dataType: 'number' },
  { key: 'maxStatusGuid', labelEn: 'MaxStatusGUID', labelAr: 'MaxStatusGUID', exactHeaders: ['MaxStatusGUID'], aliases: [/max\s*status\s*guid/i], dataType: 'string' },
  { key: 'arithmeticMeanLos', labelEn: 'ArithmeticMeanLOS', labelAr: 'متوسط مدة الإقامة الحسابي', exactHeaders: ['ArithmeticMeanLOS'], aliases: [/arithmetic\s*mean\s*los/i], dataType: 'number' },
  { key: 'drg', labelEn: 'DRG', labelAr: 'رمز DRG', exactHeaders: ['DRG'], aliases: [/^drg$/i], required: true, dataType: 'string' },
  { key: 'weight', labelEn: 'Weight', labelAr: 'الوزن النسبي (Weight)', exactHeaders: ['Weight'], aliases: [/^weight$/i], dataType: 'number' },
  { key: 'drgName', labelEn: 'DRG Name', labelAr: 'اسم مجموعة DRG', exactHeaders: ['DRG Name'], aliases: [/drg\s*name/i], dataType: 'string' },
  { key: 'geometricMeanLos', labelEn: 'GeometricMeanLOS', labelAr: 'متوسط مدة الإقامة الهندسي', exactHeaders: ['GeometricMeanLOS'], aliases: [/geometric\s*mean\s*los/i], dataType: 'number' },
  { key: 'typeOfDrg', labelEn: 'Type of DRg', labelAr: 'نوع DRG', exactHeaders: ['Type of DRg'], aliases: [/type\s*of\s*drg/i], dataType: 'string' },
  { key: 'labRevenue', labelEn: 'Lab Revenue', labelAr: 'إيرادات المختبر', exactHeaders: ['Lab Revenue'], aliases: [/lab\s*revenue/i], dataType: 'number' },
  { key: 'radRevenue', labelEn: 'Rad Revenue', labelAr: 'إيرادات الأشعة', exactHeaders: ['Rad Revenue'], aliases: [/rad\s*revenue/i], dataType: 'number' },
  { key: 'totalDrgLabAndRad', labelEn: 'total DRG LAB AND RAD', labelAr: 'إجمالي المختبر والأشعة DRG', exactHeaders: ['total DRG LAB AND RAD'], aliases: [/total\s*drg\s*lab\s*and\s*rad/i], dataType: 'number' },
  { key: 'costForConsumables', labelEn: 'Cost for Consumables', labelAr: 'تكلفة المستهلكات', exactHeaders: ['Cost for Consumables'], aliases: [/consumables/i], dataType: 'number' },
  { key: 'costForMedicine', labelEn: 'Cost for Medicine', labelAr: 'تكلفة الأدوية', exactHeaders: ['Cost for Medicine'], aliases: [/cost\s*for\s*medicine/i, /medicine\s*cost/i], dataType: 'number' },
  { key: 'ltcGlos', labelEn: 'LTC GLOS', labelAr: 'LTC GLOS', exactHeaders: ['LTC GLOS'], aliases: [/ltc\s*glos/i], dataType: 'number' },
  { key: 'sso', labelEn: 'SSO', labelAr: 'SSO', exactHeaders: ['SSO'], aliases: [/^sso$/i], dataType: 'string' },
  { key: 'dayNightsAdjusted', labelEn: 'Day Nights Adjusted (Actual LOS)', labelAr: 'Day Nights Adjusted (الإقامة الفعلية)', exactHeaders: ['Day Nights Adjusted'], aliases: [/day\s*nights?\s*adjusted/i], required: true, dataType: 'number' },
  { key: 'patientAgeDbComputed', labelEn: 'PatientAgeDBComputed', labelAr: 'عمر المريض المحسوب', exactHeaders: ['PatientAgeDBComputed'], aliases: [/patient\s*age\s*db/i, /^age$/i], dataType: 'number' },
  { key: 'lastDiagnose', labelEn: 'LastDiagnose', labelAr: 'آخر تشخيص', exactHeaders: ['LastDiagnose'], aliases: [/last\s*diagnos/i], dataType: 'string' },
  { key: 'diagnosisUnifiedGroupName', labelEn: 'Diagnosis Unified Group Name', labelAr: 'المجموعة التشخيصية الموحدة', exactHeaders: ['Diagnosis Unified Group Name'], aliases: [/unified\s*group/i], dataType: 'string' },
  { key: 'visitType', labelEn: 'Visit Type', labelAr: 'نوع الزيارة', exactHeaders: ['Visit Type', 'VisitType'], aliases: [/visit\s*type/i], dataType: 'string' },
  { key: 'eliteAlos', labelEn: 'EliteALOS (Benchmark)', labelAr: 'EliteALOS (المعيار)', exactHeaders: ['EliteALOS', 'Elite ALOS'], aliases: [/elite\s*alos/i], dataType: 'number' },
  { key: 'eliteWeight', labelEn: 'EliteWeight', labelAr: 'EliteWeight', exactHeaders: ['EliteWeight', 'Elite Weight'], aliases: [/elite\s*weight/i], dataType: 'number' },
  { key: 'sumOfLabAndRadCost', labelEn: 'Sum of LabAndRad Cost', labelAr: 'إجمالي تكلفة المختبر والأشعة', exactHeaders: ['Sum of LabAndRad Cost'], aliases: [/sum\s*of\s*lab\s*and\s*rad\s*cost/i, /lab.?and.?rad\s*cost/i], dataType: 'number' },
];

export function getFieldSpecsForReport(type: HospitalReportType): SheetFieldSpec[] {
  if (type === 'bed_occupancy') return BED_OCCUPANCY_FIELDS;
  if (type === 'discharge') return DISCHARGE_FIELDS;
  return DRG_FIELDS;
}

export interface RawWorksheetMatrix {
  fileName: string;
  sheetName: string;
  matrix: string[][]; // 0-indexed rows of cleaned string values
  detectedReportType: HospitalReportType;
  detectedHeaderRow: number; // 1-indexed (prefers Row 3 for Power BI exports)
  detectionConfidence: 'high' | 'medium' | 'low';
  unrecognizedColumns: boolean;
  row3ColumnsFound: string[];
  dimensionRepaired: boolean;
  originalRef: string;
  repairedRef: string;
}

export interface ExtractedSheetTable {
  headerRowNumber: number; // 1-indexed
  ignoredTitleRows: string[][];
  headers: string[];
  rows: Array<{ excelRowNumber: number; values: Record<string, string> }>;
}

const EXCEL_ERROR_OR_NONFINITE_RE =
  /^(?:[+-]?infinity|nan|#div\/0!|#value!|#n\/a|#ref!|#name\?|#num!|#null!)$/i;

export function isExcelErrorOrNonFinite(raw: string): boolean {
  return EXCEL_ERROR_OR_NONFINITE_RE.test(raw.trim());
}

export function cleanHeaderText(raw: string): string {
  return raw.replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Normalize Excel cell value safely, converting Infinity, -Infinity, NaN, and #DIV/0!
 * into an explicit safe marker ("Unverified / N/A") without throwing errors.
 */
function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || Number.isNaN(val)) {
      return 'Unverified / N/A';
    }
    return String(val);
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    const hh = String(val.getHours()).padStart(2, '0');
    const mm = String(val.getMinutes()).padStart(2, '0');
    if (hh === '00' && mm === '00') return `${y}-${m}-${d}`;
    return `${y}-${m}-${d} ${hh}:${mm}`;
  }
  const str = String(val).replace(/\u00A0/g, ' ').trim();
  if (isExcelErrorOrNonFinite(str)) {
    return 'Unverified / N/A';
  }
  return str;
}

/**
 * Power BI Excel Export Fix:
 * Power BI often writes broken `<dimension ref="A1"/>` metadata in `.xlsx` files,
 * causing SheetJS to read only Row 1 / Cell A1.
 * This function inspects every actual cell key in the worksheet and reconstructs the true `!ref`.
 */
function repairPowerBiWorksheetRange(sheet: XLSX.WorkSheet): {
  repaired: boolean;
  originalRef: string;
  repairedRef: string;
} {
  const originalRef = typeof sheet['!ref'] === 'string' ? sheet['!ref'] : '';
  let minR = Number.POSITIVE_INFINITY;
  let minC = Number.POSITIVE_INFINITY;
  let maxR = -1;
  let maxC = -1;

  for (const key of Object.keys(sheet)) {
    if (key.startsWith('!')) continue;
    // Validate A1-style cell address
    if (!/^[A-Z]{1,4}\d+$/i.test(key)) continue;
    const cell = sheet[key] as XLSX.CellObject | undefined;
    if (!cell) continue;
    // Also sanitize Excel error cells (`t === 'e'`) or non-finite numeric cells directly on the sheet
    if (cell.t === 'e') {
      cell.t = 's';
      cell.v = 'Unverified / N/A';
      cell.w = 'Unverified / N/A';
    } else if (cell.t === 'n' && (typeof cell.v !== 'number' || !Number.isFinite(cell.v))) {
      cell.t = 's';
      cell.v = 'Unverified / N/A';
      cell.w = 'Unverified / N/A';
    }
    const addr = XLSX.utils.decode_cell(key);
    if (addr.r < minR) minR = addr.r;
    if (addr.c < minC) minC = addr.c;
    if (addr.r > maxR) maxR = addr.r;
    if (addr.c > maxC) maxC = addr.c;
  }

  if (maxR >= 0 && maxC >= 0) {
    const computedRef = XLSX.utils.encode_range({
      s: { r: Math.min(0, minR), c: Math.min(0, minC) },
      e: { r: maxR, c: maxC },
    });
    const repaired = computedRef !== originalRef;
    sheet['!ref'] = computedRef;
    return { repaired, originalRef, repairedRef: computedRef };
  }

  return { repaired: false, originalRef, repairedRef: originalRef };
}

// High-weight signature columns specified for Power BI report auto-detection
const REPORT_SIGNATURES: Record<HospitalReportType, RegExp[]> = {
  bed_occupancy: [
    /^bed\s*#?$/i,
    /treating\s*physician\s*name/i,
    /int?ial\s*assessment/i,
    /vte\s*data/i,
    /hand\s*over/i,
    /progr[ae]ss\s*notes?/i,
  ],
  discharge: [
    /patient\s*admission\s*guid/i,
    /discharge\s*reason\s*guid/i,
    /nursing\s*discharge/i,
    /discharged\s*category/i,
    /hours\s*since\s*last\s*admission/i,
  ],
  drg: [
    /f\s*parent\s*specialit/i,
    /arithmetic\s*mean\s*los/i,
    /day\s*nights?\s*adjusted/i,
    /geometric\s*mean\s*los/i,
    /type\s*of\s*drg/i,
  ],
};

function scoreHeaderRow(
  cells: string[],
  reportType: HospitalReportType
): { signatureHits: number; totalScore: number } {
  const cleaned = cells.map(cleanHeaderText).filter(Boolean);
  const sigs = REPORT_SIGNATURES[reportType];
  let signatureHits = 0;
  for (const sig of sigs) {
    if (cleaned.some((h) => sig.test(h))) signatureHits++;
  }

  const specs = getFieldSpecsForReport(reportType);
  let specHits = 0;
  for (const spec of specs) {
    const matched = cleaned.some(
      (h) =>
        spec.exactHeaders.some((ex) => ex.toLowerCase() === h.toLowerCase()) ||
        spec.aliases.some((re) => re.test(h))
    );
    if (matched) specHits++;
  }

  return {
    signatureHits,
    totalScore: signatureHits * 4 + specHits,
  };
}

/**
 * Reads an uploaded .xlsx / .xls / .csv file, repairs broken Power BI `<dimension ref="A1"/>`
 * metadata, trims extra spaces from headers, auto-detects Row 3 headers (skipping Row 1
 * filter notes & blank Row 2), and identifies Bed Occupancy / Discharge / DRG.
 */
export async function readHospitalWorkbook(file: File): Promise<RawWorksheetMatrix> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded workbook does not contain any worksheets.');
  }
  const sheet = workbook.Sheets[sheetName];
  const dimFix = repairPowerBiWorksheetRange(sheet);

  const rawArrays = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: true,
  });

  const matrix: string[][] = rawArrays.map((row) =>
    Array.isArray(row) ? row.map(cellToString) : []
  );

  return detectReportTypeAndHeaderRow(
    file.name,
    sheetName,
    matrix,
    dimFix.repaired,
    dimFix.originalRef,
    dimFix.repairedRef
  );
}

export function detectReportTypeAndHeaderRow(
  fileName: string,
  sheetName: string,
  matrix: string[][],
  dimensionRepaired = false,
  originalRef = '',
  repairedRef = ''
): RawWorksheetMatrix {
  const maxScanRow = Math.min(matrix.length, 8);
  let bestType: HospitalReportType = 'bed_occupancy';
  let bestRowIdx = matrix.length >= 3 ? 2 : 0; // Default to Row 3 for Power BI exports
  let bestScore = -1;
  let bestSigHits = 0;

  const candidates: HospitalReportType[] = ['bed_occupancy', 'discharge', 'drg'];
  for (let rowIdx = 0; rowIdx < maxScanRow; rowIdx++) {
    const row = matrix[rowIdx] || [];
    const nonEmptyCount = row.filter((c) => cleanHeaderText(c) !== '').length;
    if (nonEmptyCount < 2) continue;

    for (const rType of candidates) {
      const { signatureHits, totalScore } = scoreHeaderRow(row, rType);
      // Prefer Row 3 (index 2) on ties, matching Power BI export layout (Row 1 filter note, Row 2 blank, Row 3 headers)
      const row3Bonus = rowIdx === 2 ? 0.75 : 0;
      if (totalScore + row3Bonus > bestScore) {
        bestScore = totalScore + row3Bonus;
        bestSigHits = signatureHits;
        bestType = rType;
        bestRowIdx = rowIdx;
      }
    }
  }

  const row3ColumnsFound = (matrix[2] || [])
    .map(cleanHeaderText)
    .filter(Boolean);

  const unrecognizedColumns = bestSigHits === 0 && bestScore < 4;

  const confidence: 'high' | 'medium' | 'low' =
    bestSigHits >= 2 || bestScore >= 12
      ? 'high'
      : bestSigHits >= 1 || bestScore >= 5
      ? 'medium'
      : 'low';

  return {
    fileName,
    sheetName,
    matrix,
    detectedReportType: bestType,
    detectedHeaderRow: bestRowIdx + 1,
    detectionConfidence: confidence,
    unrecognizedColumns,
    row3ColumnsFound,
    dimensionRepaired,
    originalRef,
    repairedRef,
  };
}

/**
 * Extracts trimmed headers and data rows starting at the chosen 1-indexed headerRowNumber,
 * explicitly ignoring filter/title rows above it and skipping blank or Grand Total footer rows.
 */
export function extractTableFromMatrix(
  matrix: string[][],
  headerRowNumber: number
): ExtractedSheetTable {
  const headerIdx = Math.max(0, Math.min(matrix.length - 1, headerRowNumber - 1));
  const ignoredTitleRows = matrix
    .slice(0, headerIdx)
    .filter((r) => r.some((c) => cleanHeaderText(c) !== ''));
  const rawHeaderRow = matrix[headerIdx] || [];

  const seenHeaders = new Map<string, number>();
  const headers: string[] = rawHeaderRow.map((h, colIdx) => {
    const base = cleanHeaderText(h) || `Column_${colIdx + 1}`;
    const count = seenHeaders.get(base) || 0;
    seenHeaders.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const rows: ExtractedSheetTable['rows'] = [];
  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const rawRow = matrix[i] || [];
    const hasAnyValue = rawRow.some((cell) => cleanHeaderText(cell) !== '');
    if (!hasAnyValue) continue;

    const firstNonEmpty = cleanHeaderText(rawRow.find((c) => cleanHeaderText(c) !== '') || '').toLowerCase();
    if (
      firstNonEmpty === 'grand total' ||
      firstNonEmpty === 'total' ||
      firstNonEmpty === 'applied filters:' ||
      firstNonEmpty === 'الإجمالي'
    ) {
      continue;
    }

    const values: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      values[h] = (rawRow[colIdx] || '').replace(/\u00A0/g, ' ').trim();
    });
    rows.push({
      excelRowNumber: i + 1,
      values,
    });
  }

  return {
    headerRowNumber: headerIdx + 1,
    ignoredTitleRows,
    headers,
    rows,
  };
}

export function autoMapHospitalColumns(
  headers: string[],
  reportType: HospitalReportType
): Record<string, string> {
  const specs = getFieldSpecsForReport(reportType);
  const mapping: Record<string, string> = {};

  for (const spec of specs) {
    const exact = headers.find((h) =>
      spec.exactHeaders.some((ex) => ex.toLowerCase() === cleanHeaderText(h).toLowerCase())
    );
    if (exact) {
      mapping[spec.key] = exact;
      continue;
    }
    const alias = headers.find((h) => spec.aliases.some((re) => re.test(cleanHeaderText(h))));
    mapping[spec.key] = alias || '';
  }

  return mapping;
}

/**
 * Strict date parser: handles ISO, DD/MM/YYYY, MM/DD/YYYY, and Excel serial dates.
 * Safely treats "Unverified / N/A" as blank without crashing.
 */
export function parseStrictDate(raw: string): { normalized: string | null; valid: boolean } {
  const s = raw.trim();
  if (!s || s === 'Unverified / N/A' || isExcelErrorOrNonFinite(s)) {
    return { normalized: null, valid: true };
  }

  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1900 && y <= 2100) {
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      return {
        normalized: isoMatch[4] ? `${dateStr} ${isoMatch[4].padStart(2, '0')}:${isoMatch[5]}` : dateStr,
        valid: true,
      };
    }
    return { normalized: null, valid: false };
  }

  const slashMatch = s.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i
  );
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);
    let day = p1;
    let month = p2;
    if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && y >= 1900 && y <= 2100) {
      const dateStr = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return {
        normalized: slashMatch[4]
          ? `${dateStr} ${slashMatch[4].padStart(2, '0')}:${slashMatch[5]}`
          : dateStr,
        valid: true,
      };
    }
    return { normalized: null, valid: false };
  }

  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 25000 && serial < 70000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      const dt = new Date(epoch.getTime() + Math.round(serial * 86400 * 1000));
      return { normalized: dt.toISOString().slice(0, 10), valid: true };
    }
  }

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return { normalized: new Date(parsed).toISOString().slice(0, 10), valid: true };
  }

  return { normalized: null, valid: false };
}

/**
 * Safe numeric parser: converts Infinity, -Infinity, NaN, #DIV/0!, and "Unverified / N/A"
 * into `{ value: null, valid: true, sanitizedNa: true }` instead of throwing errors.
 */
export function parseStrictNumber(raw: string): {
  value: number | null;
  valid: boolean;
  sanitizedNa: boolean;
} {
  const s = raw.trim();
  if (!s || s === '-' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'null') {
    return { value: null, valid: true, sanitizedNa: false };
  }
  if (s === 'Unverified / N/A' || isExcelErrorOrNonFinite(s)) {
    return { value: null, valid: true, sanitizedNa: true };
  }
  const cleaned = s.replace(/[,$\s]/g, '').replace(/^(SAR|USD|AED|QAR)/i, '');
  const num = Number(cleaned);
  if (Number.isNaN(num) || !Number.isFinite(num)) {
    return { value: null, valid: false, sanitizedNa: false };
  }
  return { value: num, valid: true, sanitizedNa: false };
}

/**
 * Cleans trailing dots and collapses redundant spaces in Specialty (e.g., "ICU." -> "ICU"),
 * Patient Name, and TreatingPhysicianName while preserving valid internal punctuation like "Dr.".
 */
export function cleanEntityLabel(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\u00A0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:\s]+$/, '')
    .trim();
}

/**
 * Classifies every row into Core Inpatient vs Home Care vs Dialysis vs Non-Inpatient
 * (ER, Outpatient, Pharmacy, Cafeteria) vs Test/Dummy patients ("test", "tesst",
 * "bonus patient", "Other Ex. Physician") using word-boundary-safe rules so strings like
 * "General Surgery" or "Internal" are never mistakenly excluded as "ER".
 */
export function classifyRecordExclusion(
  visitType: string,
  bedOrLocation: string,
  specialty: string,
  patientName = '',
  physicianName = ''
): RecordExclusionCategory {
  const combined = `${visitType} ${bedOrLocation} ${specialty}`.toLowerCase();
  const nameLower = cleanEntityLabel(patientName).toLowerCase();
  const phyLower = cleanEntityLabel(physicianName).toLowerCase();

  // 1. Test / Dummy patients & placeholder physicians
  if (
    /\btest\b|\btesst\b|bonus\s*patient|\bdummy\b|test\s*patient/i.test(nameLower) ||
    /other\s*ex\.?\s*physician|other\s*external\s*physician|\btest\s*physician\b/i.test(phyLower) ||
    /\btest\b|\btesst\b|bonus\s*patient/i.test(bedOrLocation.toLowerCase())
  ) {
    return 'test_dummy';
  }

  // 2. Home Care / HomeCare
  if (
    /home\s*care|homecare|home\s*health|رعاية\s*منزلية/i.test(combined) ||
    /^hc[-_\s]?\d*/i.test(bedOrLocation.trim())
  ) {
    return 'home_care';
  }

  // 3. Dialysis beds / units
  if (
    /\bdialysis\b|hemodialysis|haemodialysis|غسيل\s*كل/i.test(combined) ||
    /^(?:dial|hd)[-_\s]?\d*/i.test(bedOrLocation.trim())
  ) {
    return 'dialysis';
  }

  // 4. Cafeteria & Pharmacy
  if (/cafeteria|كافتيريا/i.test(combined)) {
    return 'cafeteria';
  }
  if (/pharmacy|صيدلية/i.test(combined)) {
    return 'pharmacy';
  }

  // 5. Outpatient & ER
  if (
    /\boutpatient\b|\bopd\b|clinic\s*visit|عيادة\s*خارجية/i.test(combined) ||
    /^opd[-_\s]?\d*/i.test(bedOrLocation.trim())
  ) {
    return 'outpatient';
  }
  if (
    /\ber\b|\bemergency\b|\bed\s*visit\b|طوارئ/i.test(combined) ||
    /^er[-_\s]?\d*/i.test(bedOrLocation.trim())
  ) {
    return 'er';
  }

  return 'inpatient';
}

export function getEffectiveExclusionCategory(record: {
  exclusionCategory?: RecordExclusionCategory;
  isHomeCare?: boolean;
  visitType?: string;
  bedNumber?: string;
  admissionBed?: string;
  location?: string;
  specialty?: string;
  specialtyName?: string;
  parentSpecialty?: string;
  patientName?: string;
  treatingPhysicianName?: string;
  physicianName?: string;
  physician?: string;
}): RecordExclusionCategory {
  const computed = classifyRecordExclusion(
    record.visitType || '',
    record.bedNumber || record.admissionBed || record.location || '',
    record.specialty || record.specialtyName || record.parentSpecialty || '',
    record.patientName || '',
    record.treatingPhysicianName || record.physicianName || record.physician || ''
  );
  if (computed !== 'inpatient') return computed;
  if (record.exclusionCategory && record.exclusionCategory !== 'inpatient') {
    return record.exclusionCategory;
  }
  if (record.isHomeCare) return 'home_care';
  return 'inpatient';
}

/**
 * Auto-detects the daily snapshot date from Row 1 Power BI filter/export notes, filename,
 * or the latest valid Admission Date present in the table.
 */
export function detectSnapshotDateFromTable(
  raw: RawWorksheetMatrix,
  extracted: ExtractedSheetTable,
  mapping: Record<string, string>,
  fallbackDate: string
): string {
  // 1. Look for YYYY-MM-DD or DD/MM/YYYY in Row 1 filter notes or filename
  const metaText = `${raw.fileName} ${(extracted.ignoredTitleRows[0] || []).join(' ')}`;
  const isoInMeta = metaText.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoInMeta) return isoInMeta[1];

  const slashInMeta = metaText.match(/\b(\d{1,2}[/-]\d{1,2}[/-]20\d{2})\b/);
  if (slashInMeta) {
    const parsed = parseStrictDate(slashInMeta[1]);
    if (parsed.normalized) return parsed.normalized.slice(0, 10);
  }

  // 2. Otherwise inspect the latest valid Admission Date in rows
  const admCol = mapping['admissionDate'];
  if (admCol) {
    let latest = '';
    for (const row of extracted.rows) {
      const val = (row.values[admCol] || '').trim();
      if (!val) continue;
      const parsed = parseStrictDate(val);
      if (parsed.normalized) {
        const d10 = parsed.normalized.slice(0, 10);
        if (!latest || d10 > latest) latest = d10;
      }
    }
    if (latest) return latest;
  }

  return fallbackDate;
}

/**
 * Safely extracts a Patient Name from Discharge sheet's CombinedInfo when no dedicated
 * Patient Name column exists (e.g. "Patient: Ahmad Ali | 3A-102" or "Ahmad Ali - 4A-204").
 */
export function extractPatientNameFromCombinedInfo(combinedInfo: string): string {
  const raw = combinedInfo.trim();
  if (!raw) return '';
  const explicitMatch = raw.match(/(?:patient(?:\s*name)?|name)\s*[:=-]\s*([^|;\n-]+)/i);
  if (explicitMatch && explicitMatch[1].trim().length >= 3) {
    return explicitMatch[1].trim();
  }
  const segments = raw.split(/[|;]/).map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    // Skip bed codes, pure numbers, dates, or department names
    if (/^\d/.test(seg)) continue;
    if (/^[A-Z0-9]{1,3}-\d+/i.test(seg)) continue;
    if (/(ward|surgery|medicine|orthopedics|icu|ccu|nicu|discharged|inpatient|home care)/i.test(seg)) {
      continue;
    }
    if (seg.split(/\s+/).length >= 2) {
      return seg;
    }
  }
  return '';
}

export interface ValidatedHospitalBatchPreview {
  reportType: HospitalReportType;
  bedOccupancyRecords: BedOccupancyRecord[];
  dischargeRecords: DischargeRecord[];
  drgRecords: DrgRecord[];
  issues: ImportValidationIssue[];
  totalRows: number;
  validRows: number;
  errorRowCount: number;
  homeCareCount: number;
  inpatientCount: number;
  excludedNonInpatientCount: number;
  exclusionBreakdown: ExclusionBreakdown;
  sanitizedNaCount: number;
  rowSignature: string;
}

export function validateAndBuildHospitalRecords(
  reportType: HospitalReportType,
  extracted: ExtractedSheetTable,
  mapping: Record<string, string>,
  batchId: string,
  censusDate: string
): ValidatedHospitalBatchPreview {
  const issues: ImportValidationIssue[] = [];
  const specs = getFieldSpecsForReport(reportType);
  const bedOccupancyRecords: BedOccupancyRecord[] = [];
  const dischargeRecords: DischargeRecord[] = [];
  const drgRecords: DrgRecord[] = [];
  let errorRowCount = 0;
  let sanitizedNaCount = 0;

  const breakdown: ExclusionBreakdown = {
    inpatient: 0,
    homeCare: 0,
    dialysis: 0,
    er: 0,
    outpatient: 0,
    pharmacy: 0,
    cafeteria: 0,
    testDummy: 0,
  };

  const countCategory = (cat: RecordExclusionCategory) => {
    if (cat === 'inpatient') breakdown.inpatient++;
    else if (cat === 'home_care') breakdown.homeCare++;
    else if (cat === 'dialysis') breakdown.dialysis++;
    else if (cat === 'er') breakdown.er++;
    else if (cat === 'outpatient') breakdown.outpatient++;
    else if (cat === 'pharmacy') breakdown.pharmacy++;
    else if (cat === 'cafeteria') breakdown.cafeteria++;
    else if (cat === 'test_dummy') breakdown.testDummy++;
  };

  const getVal = (rowVals: Record<string, string>, fieldKey: string): string => {
    const col = mapping[fieldKey];
    if (!col) return '';
    const v = (rowVals[col] || '').trim();
    if (isExcelErrorOrNonFinite(v)) {
      return 'Unverified / N/A';
    }
    return v;
  };

  const cleanDocVal = (val: string): string => {
    if (!val || val === 'Unverified / N/A' || isExcelErrorOrNonFinite(val)) return '';
    return val;
  };

  for (const row of extracted.rows) {
    let rowHasError = false;

    for (const spec of specs) {
      const val = getVal(row.values, spec.key);
      if (spec.required && (!val || val === 'Unverified / N/A')) {
        rowHasError = true;
        issues.push({
          rowNumber: row.excelRowNumber,
          field: spec.labelEn,
          rawValue: val,
          severity: 'error',
          message: `Required field "${spec.labelEn}" is empty.`,
        });
      }
      if (val && val !== 'Unverified / N/A' && spec.dataType === 'date') {
        const dRes = parseStrictDate(val);
        if (!dRes.valid) {
          rowHasError = true;
          issues.push({
            rowNumber: row.excelRowNumber,
            field: spec.labelEn,
            rawValue: val,
            severity: 'error',
            message: `Invalid date value "${val}" in "${spec.labelEn}".`,
          });
        }
      }
      if (val && spec.dataType === 'number') {
        const nRes = parseStrictNumber(val);
        if (nRes.sanitizedNa) {
          sanitizedNaCount++;
          issues.push({
            rowNumber: row.excelRowNumber,
            field: spec.labelEn,
            rawValue: val,
            severity: 'warning',
            message: `Non-finite or formula value "${val}" in "${spec.labelEn}" safely converted to Unverified / N/A.`,
          });
        } else if (!nRes.valid) {
          rowHasError = true;
          issues.push({
            rowNumber: row.excelRowNumber,
            field: spec.labelEn,
            rawValue: val,
            severity: 'error',
            message: `Invalid numeric value "${val}" in "${spec.labelEn}".`,
          });
        }
      }
    }

    if (rowHasError) errorRowCount++;

    if (reportType === 'bed_occupancy') {
      const admissionDateRaw = getVal(row.values, 'admissionDate');
      const parsedAdm = parseStrictDate(admissionDateRaw);
      const bedNumber = cleanEntityLabel(getVal(row.values, 'bedNumber'));
      const patientName = cleanEntityLabel(getVal(row.values, 'patientName'));
      const visitType = cleanEntityLabel(getVal(row.values, 'visitType'));
      const specialty = cleanEntityLabel(getVal(row.values, 'specialty'));
      const treatingPhysicianName = cleanEntityLabel(getVal(row.values, 'treatingPhysicianName'));
      const exclusionCategory = classifyRecordExclusion(
        visitType,
        bedNumber,
        specialty,
        patientName,
        treatingPhysicianName
      );
      const isHomeCare = exclusionCategory === 'home_care';
      countCategory(exclusionCategory);

      let calculatedLos: number | null = null;
      if (parsedAdm.normalized && censusDate) {
        const admMs = Date.parse(parsedAdm.normalized.slice(0, 10));
        const cenMs = Date.parse(censusDate);
        if (!Number.isNaN(admMs) && !Number.isNaN(cenMs) && cenMs >= admMs) {
          calculatedLos = Math.round((cenMs - admMs) / (1000 * 60 * 60 * 24));
        }
      }

      bedOccupancyRecords.push({
        id: `bed-${batchId}-${row.excelRowNumber}`,
        batchId,
        excelRowNumber: row.excelRowNumber,
        censusDate,
        patientAdmissionGuid: cleanDocVal(getVal(row.values, 'patientAdmissionGuid')) || null,
        admissionDateRaw,
        admissionDateNormalized: parsedAdm.normalized,
        bedNumber,
        patientName,
        age: parseStrictNumber(getVal(row.values, 'age')).value,
        visitType,
        isHomeCare,
        occupancyCategory: isHomeCare ? 'home_care' : 'inpatient',
        exclusionCategory,
        paymentBy: getVal(row.values, 'paymentBy'),
        contractorName: getVal(row.values, 'contractorName'),
        icd10: cleanDocVal(getVal(row.values, 'icd10')),
        drgDiagnosis: cleanDocVal(getVal(row.values, 'drgDiagnosis')),
        sourceLos: parseStrictNumber(getVal(row.values, 'sourceLos')).value,
        calculatedLos,
        drg: cleanDocVal(getVal(row.values, 'drg')),
        eliteAlos: parseStrictNumber(getVal(row.values, 'eliteAlos')).value,
        eliteWeight: parseStrictNumber(getVal(row.values, 'eliteWeight')).value,
        treatingPhysicianName,
        specialty,
        invoiceTotal: parseStrictNumber(getVal(row.values, 'invoiceTotal')).value,
        payments: parseStrictNumber(getVal(row.values, 'payments')).value,
        remaining: parseStrictNumber(getVal(row.values, 'remaining')).value,
        documentationFields: {
          handOver: cleanDocVal(getVal(row.values, 'handOver')),
          handOverCreationDate: cleanDocVal(getVal(row.values, 'handOverCreationDate')),
          progressNotes: cleanDocVal(getVal(row.values, 'progressNotes')),
          operations: cleanDocVal(getVal(row.values, 'operations')),
          orNotes: cleanDocVal(getVal(row.values, 'orNotes')),
          medicationNames: cleanDocVal(getVal(row.values, 'medicationNames')),
          initialAssessment: cleanDocVal(getVal(row.values, 'initialAssessment')),
          vteData: cleanDocVal(getVal(row.values, 'vteData')),
          vteSummary: cleanDocVal(getVal(row.values, 'vteSummary')),
          nutrition: cleanDocVal(getVal(row.values, 'nutrition')),
          diagnosisHistory: cleanDocVal(getVal(row.values, 'diagnosisHistory')),
        },
        hasValidationErrors: rowHasError,
      });
    } else if (reportType === 'discharge') {
      const visitType = cleanEntityLabel(getVal(row.values, 'visitType'));
      const location = cleanEntityLabel(getVal(row.values, 'location'));
      const admissionBed = cleanEntityLabel(getVal(row.values, 'admissionBed'));
      const physicianName = cleanEntityLabel(cleanDocVal(getVal(row.values, 'physicianName')));
      const specialtyName = cleanEntityLabel(cleanDocVal(getVal(row.values, 'specialtyName')));
      const combinedInfo = getVal(row.values, 'combinedInfo');
      const explicitName = cleanEntityLabel(cleanDocVal(getVal(row.values, 'patientName')));
      const patientName =
        explicitName || cleanEntityLabel(extractPatientNameFromCombinedInfo(combinedInfo));
      const exclusionCategory = classifyRecordExclusion(
        visitType,
        `${admissionBed} ${location}`,
        specialtyName,
        patientName,
        physicianName
      );
      const isHomeCare = exclusionCategory === 'home_care';
      countCategory(exclusionCategory);

      const admDateRaw = getVal(row.values, 'admissionDate');
      const orCreationRaw = getVal(row.values, 'orCreationDate');
      const orNotesCreationRaw = getVal(row.values, 'orNotesCreationDate');
      const opEndRaw = getVal(row.values, 'operationEndTime');

      dischargeRecords.push({
        id: `dsc-${batchId}-${row.excelRowNumber}`,
        batchId,
        excelRowNumber: row.excelRowNumber,
        patientAdmissionGuid: getVal(row.values, 'patientAdmissionGuid'),
        patientName,
        physicianName,
        specialtyName,
        admissionDateRaw: admDateRaw,
        admissionDateNormalized: parseStrictDate(admDateRaw).normalized,
        admissionBed,
        dischargedCategory: getVal(row.values, 'dischargedCategory'),
        dischargeReasonGuid: getVal(row.values, 'dischargeReasonGuid'),
        dischargeType: getVal(row.values, 'dischargeType'),
        nursingDischarge: cleanDocVal(getVal(row.values, 'nursingDischarge')),
        age: parseStrictNumber(getVal(row.values, 'age')).value,
        reason: getVal(row.values, 'reason'),
        operations: getVal(row.values, 'operations'),
        location,
        combinedInfo,
        orCreationDateRaw: orCreationRaw,
        orCreationDateNormalized: parseStrictDate(orCreationRaw).normalized,
        orNotesCreationDateRaw: orNotesCreationRaw,
        orNotesCreationDateNormalized: parseStrictDate(orNotesCreationRaw).normalized,
        operationEndTimeRaw: opEndRaw,
        operationEndTimeNormalized: parseStrictDate(opEndRaw).normalized,
        allNotes: getVal(row.values, 'allNotes'),
        visitType,
        isHomeCare,
        exclusionCategory,
        hoursSinceLastAdmission: parseStrictNumber(getVal(row.values, 'hoursSinceLastAdmission')).value,
        readmission30Days: parseStrictNumber(getVal(row.values, 'readmission30Days')).value,
        hasValidationErrors: rowHasError,
      });
    } else {
      const visitType = cleanEntityLabel(getVal(row.values, 'visitType'));
      const parentSpecialty = cleanEntityLabel(getVal(row.values, 'parentSpecialty'));
      const physician = cleanEntityLabel(getVal(row.values, 'physician'));
      const patientName = cleanEntityLabel(getVal(row.values, 'patientName'));
      const exclusionCategory = classifyRecordExclusion(
        visitType,
        '',
        parentSpecialty,
        patientName,
        physician
      );
      const isHomeCare = exclusionCategory === 'home_care';
      countCategory(exclusionCategory);

      drgRecords.push({
        id: `drg-${batchId}-${row.excelRowNumber}`,
        batchId,
        excelRowNumber: row.excelRowNumber,
        patientAdmissionGuid: cleanDocVal(getVal(row.values, 'patientAdmissionGuid')) || null,
        physician,
        parentSpecialty,
        patientName,
        directCost: parseStrictNumber(getVal(row.values, 'directCost')).value,
        costPerWeight: parseStrictNumber(getVal(row.values, 'costPerWeight')).value,
        costPerWeightPerDay: parseStrictNumber(getVal(row.values, 'costPerWeightPerDay')).value,
        revenue: parseStrictNumber(getVal(row.values, 'revenue')).value,
        arthLos: parseStrictNumber(getVal(row.values, 'arthLos')).value,
        maxStatusGuid: getVal(row.values, 'maxStatusGuid'),
        arithmeticMeanLos: parseStrictNumber(getVal(row.values, 'arithmeticMeanLos')).value,
        drg: cleanDocVal(getVal(row.values, 'drg')),
        weight: parseStrictNumber(getVal(row.values, 'weight')).value,
        drgName: getVal(row.values, 'drgName'),
        geometricMeanLos: parseStrictNumber(getVal(row.values, 'geometricMeanLos')).value,
        typeOfDrg: getVal(row.values, 'typeOfDrg'),
        labRevenue: parseStrictNumber(getVal(row.values, 'labRevenue')).value,
        radRevenue: parseStrictNumber(getVal(row.values, 'radRevenue')).value,
        totalDrgLabAndRad: parseStrictNumber(getVal(row.values, 'totalDrgLabAndRad')).value,
        costForConsumables: parseStrictNumber(getVal(row.values, 'costForConsumables')).value,
        costForMedicine: parseStrictNumber(getVal(row.values, 'costForMedicine')).value,
        ltcGlos: parseStrictNumber(getVal(row.values, 'ltcGlos')).value,
        sso: getVal(row.values, 'sso'),
        dayNightsAdjusted: parseStrictNumber(getVal(row.values, 'dayNightsAdjusted')).value,
        patientAgeDbComputed: parseStrictNumber(getVal(row.values, 'patientAgeDbComputed')).value,
        lastDiagnose: getVal(row.values, 'lastDiagnose'),
        diagnosisUnifiedGroupName: getVal(row.values, 'diagnosisUnifiedGroupName'),
        visitType,
        isHomeCare,
        exclusionCategory,
        eliteAlos: parseStrictNumber(getVal(row.values, 'eliteAlos')).value,
        eliteWeight: parseStrictNumber(getVal(row.values, 'eliteWeight')).value,
        sumOfLabAndRadCost: parseStrictNumber(getVal(row.values, 'sumOfLabAndRadCost')).value,
        hasValidationErrors: rowHasError,
      });
    }
  }

  const firstRowSample = extracted.rows[0] ? JSON.stringify(extracted.rows[0].values).slice(0, 120) : '';
  const lastRowSample =
    extracted.rows.length > 1
      ? JSON.stringify(extracted.rows[extracted.rows.length - 1].values).slice(0, 120)
      : '';
  const rowSignature = `${reportType}|${extracted.rows.length}|${firstRowSample}|${lastRowSample}`;

  const excludedNonInpatientCount =
    breakdown.dialysis +
    breakdown.er +
    breakdown.outpatient +
    breakdown.pharmacy +
    breakdown.cafeteria +
    breakdown.testDummy;

  return {
    reportType,
    bedOccupancyRecords,
    dischargeRecords,
    drgRecords,
    issues,
    totalRows: extracted.rows.length,
    validRows: extracted.rows.length - errorRowCount,
    errorRowCount,
    homeCareCount: breakdown.homeCare,
    inpatientCount: breakdown.inpatient,
    excludedNonInpatientCount,
    exclusionBreakdown: breakdown,
    sanitizedNaCount,
    rowSignature,
  };
}

// ============================================================================
// SMART PATIENT MATCHING (NORMALIZED AR/EN NAME + ADMISSION DATE / AGE / DRG)
// ============================================================================

/**
 * Normalizes Arabic and English patient names:
 * - trims spaces & collapses whitespace
 * - removes dots, dashes, commas, quotes
 * - removes Arabic diacritics and normalizes alef/ta-marbuta/ya variants
 * - strips common prefixes (Mr., Mrs., Ms., Dr., Baby of)
 */
export function normalizePatientName(raw: string): string {
  if (!raw) return '';
  let s = raw
    .replace(/\u00A0/g, ' ')
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[.,\-_'"/\\()]/g, ' ')
    .toLowerCase()
    .trim();

  s = s.replace(/^(?:mr|mrs|ms|miss|dr|prof|baby\s+of|b\s*o)\s+/i, '');
  return s.replace(/\s+/g, ' ').trim();
}

function getNameTokens(normalized: string): string[] {
  return normalized
    .split(' ')
    .filter((tok) => tok.length >= 2 && !['al', 'el', 'bin', 'ibn', 'bint', 'ال'].includes(tok));
}

function compareNormalizedNames(
  normA: string,
  normB: string
): 'exact' | 'partial' | 'none' {
  if (!normA || !normB) return 'none';
  if (normA === normB) return 'exact';
  const tokA = getNameTokens(normA);
  const tokB = getNameTokens(normB);
  if (tokA.length < 2 || tokB.length < 2) return 'none';

  const setB = new Set(tokB);
  const shared = tokA.filter((t) => setB.has(t));
  // Partial match if first+last or >=2 significant tokens overlap (or substring containment on >=2 tokens)
  if (
    shared.length >= 2 ||
    (normA.length >= 6 && normB.includes(normA)) ||
    (normB.length >= 6 && normA.includes(normB))
  ) {
    return 'partial';
  }
  return 'none';
}

function agesMatch(a: number | null | undefined, b: number | null | undefined): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  return Math.abs(a - b) <= 1;
}

function normalizeDrgCode(code: string | null | undefined): string {
  return (code || '').trim().toUpperCase();
}

function normalizeBedCode(bed: string | null | undefined): string {
  return (bed || '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Smart Cross-Sheet Patient Matching:
 * 1. Preserves all manually verified links.
 * 2. Matches by PatientAdmissionGUID when present across sheets.
 * 3. Uses normalized Patient Name (Arabic/English) combined with Admission Date, Age, DRG, or Bed#.
 * 4. Flags partial or ambiguous name matches as `pending_verification` instead of failing or discarding.
 */
export function computeSmartPatientMatches(
  bedRecords: BedOccupancyRecord[],
  dischargeRecords: DischargeRecord[],
  drgRecords: DrgRecord[],
  existingLinks: AdmissionMatchLink[]
): AdmissionMatchLink[] {
  const preservedManual = existingLinks
    .filter((l) => l.matchMethod === 'manual_verified')
    .map((l) => ({
      ...l,
      matchStatus: 'verified' as const,
    }));

  const usedBed = new Set<string>();
  const usedDischarge = new Set<string>();
  const usedDrg = new Set<string>();

  for (const ml of preservedManual) {
    if (ml.bedOccupancyRecordId) usedBed.add(ml.bedOccupancyRecordId);
    if (ml.dischargeRecordId) usedDischarge.add(ml.dischargeRecordId);
    if (ml.drgRecordId) usedDrg.add(ml.drgRecordId);
  }

  const autoLinks: AdmissionMatchLink[] = [];
  const nowIso = new Date().toISOString().slice(0, 19);

  // Step 1: Exact PatientAdmissionGUID matches where available
  const guidBuckets = new Map<
    string,
    { bedId: string | null; dischargeId: string | null; drgId: string | null }
  >();

  const registerGuid = (
    guidRaw: string | null | undefined,
    slot: 'bedId' | 'dischargeId' | 'drgId',
    recordId: string,
    usedSet: Set<string>
  ) => {
    const guid = (guidRaw || '').trim();
    if (!guid || usedSet.has(recordId)) return;
    const key = guid.toUpperCase();
    const bucket = guidBuckets.get(key) || { bedId: null, dischargeId: null, drgId: null };
    if (!bucket[slot]) bucket[slot] = recordId;
    guidBuckets.set(key, bucket);
  };

  for (const b of bedRecords) registerGuid(b.patientAdmissionGuid, 'bedId', b.id, usedBed);
  for (const d of dischargeRecords)
    registerGuid(d.patientAdmissionGuid, 'dischargeId', d.id, usedDischarge);
  for (const g of drgRecords) registerGuid(g.patientAdmissionGuid, 'drgId', g.id, usedDrg);

  for (const [guidUpper, bucket] of guidBuckets.entries()) {
    const count = [bucket.bedId, bucket.dischargeId, bucket.drgId].filter(Boolean).length;
    if (count >= 2) {
      if (bucket.bedId) usedBed.add(bucket.bedId);
      if (bucket.dischargeId) usedDischarge.add(bucket.dischargeId);
      if (bucket.drgId) usedDrg.add(bucket.drgId);
      autoLinks.push({
        id: `auto-guid-${guidUpper}`,
        patientAdmissionGuid: guidUpper,
        bedOccupancyRecordId: bucket.bedId,
        dischargeRecordId: bucket.dischargeId,
        drgRecordId: bucket.drgId,
        matchMethod: 'auto_guid',
        matchStatus: 'verified',
        matchedCriteria: ['PatientAdmissionGUID'],
        matchedAt: nowIso,
        matchedBy: 'Smart Matcher (GUID)',
        notes: 'Verified automatically via shared PatientAdmissionGUID.',
      });
    }
  }

  // Step 2: Anchor on Bed Occupancy records (primary daily operational baseline)
  // Match each unlinked Bed Occupancy record against DRG and Discharge records using
  // normalized Patient Name + corroborating Admission Date, Age, DRG, or Bed#.
  for (const bed of bedRecords) {
    if (usedBed.has(bed.id)) continue;
    const bedNormName = normalizePatientName(bed.patientName);
    const bedDrg = normalizeDrgCode(bed.drg);
    const bedCode = normalizeBedCode(bed.bedNumber);
    const bedAdmDate = bed.admissionDateNormalized?.slice(0, 10) || '';

    // Find DRG candidates
    interface ScoredCandidate<T> {
      record: T;
      nameMatch: 'exact' | 'partial';
      criteria: string[];
      score: number;
    }

    const drgCandidates: ScoredCandidate<DrgRecord>[] = [];
    if (bedNormName) {
      for (const drg of drgRecords) {
        if (usedDrg.has(drg.id)) continue;
        const drgNormName = normalizePatientName(drg.patientName);
        const nameMatch = compareNormalizedNames(bedNormName, drgNormName);
        if (nameMatch === 'none') continue;

        const criteria: string[] = [
          nameMatch === 'exact' ? 'Normalized Name' : 'Partial Name',
        ];
        let score = nameMatch === 'exact' ? 10 : 5;

        if (bedDrg && bedDrg === normalizeDrgCode(drg.drg)) {
          criteria.push(`DRG ${bedDrg}`);
          score += 6;
        }
        if (agesMatch(bed.age, drg.patientAgeDbComputed)) {
          criteria.push(`Age ${bed.age}`);
          score += 4;
        }
        drgCandidates.push({ record: drg, nameMatch, criteria, score });
      }
    }

    // Find Discharge candidates
    const dscCandidates: ScoredCandidate<DischargeRecord>[] = [];
    for (const dsc of dischargeRecords) {
      if (usedDischarge.has(dsc.id)) continue;
      const dscNameRaw =
        dsc.patientName || extractPatientNameFromCombinedInfo(dsc.combinedInfo);
      const dscNormName = normalizePatientName(dscNameRaw);
      const nameMatch =
        bedNormName && dscNormName ? compareNormalizedNames(bedNormName, dscNormName) : 'none';

      const sameBed = Boolean(bedCode && bedCode === normalizeBedCode(dsc.admissionBed));
      const sameAge = agesMatch(bed.age, dsc.age);
      const sameAdmDate = Boolean(
        bedAdmDate &&
          dsc.admissionDateNormalized &&
          bedAdmDate === dsc.admissionDateNormalized.slice(0, 10)
      );

      if (nameMatch !== 'none') {
        const criteria: string[] = [
          nameMatch === 'exact' ? 'Normalized Name' : 'Partial Name',
        ];
        let score = nameMatch === 'exact' ? 10 : 5;
        if (sameAdmDate) {
          criteria.push(`Admission Date ${bedAdmDate}`);
          score += 6;
        }
        if (sameBed) {
          criteria.push(`Bed# ${bed.bedNumber}`);
          score += 5;
        }
        if (sameAge) {
          criteria.push(`Age ${bed.age}`);
          score += 4;
        }
        dscCandidates.push({ record: dsc, nameMatch, criteria, score });
      } else if (sameBed && sameAge && (sameAdmDate || !dscNormName)) {
        // Discharge export has no Patient Name column — flag Bed# + Age match as Pending Verification
        const criteria = [`Bed# ${bed.bedNumber}`, `Age ${bed.age}`];
        if (sameAdmDate) criteria.push(`Admission Date ${bedAdmDate}`);
        dscCandidates.push({
          record: dsc,
          nameMatch: 'partial',
          criteria,
          score: sameAdmDate ? 9 : 6,
        });
      }
    }

    drgCandidates.sort((a, b) => b.score - a.score);
    dscCandidates.sort((a, b) => b.score - a.score);

    const bestDrg = drgCandidates[0] || null;
    const bestDsc = dscCandidates[0] || null;

    if (!bestDrg && !bestDsc) continue;

    const drgAmbiguous =
      drgCandidates.length > 1 && drgCandidates[1].score >= drgCandidates[0].score - 2;
    const dscAmbiguous =
      dscCandidates.length > 1 && dscCandidates[1].score >= dscCandidates[0].score - 2;

    const allCriteria = Array.from(
      new Set([...(bestDrg?.criteria || []), ...(bestDsc?.criteria || [])])
    );

    const drgStrong =
      !bestDrg || (bestDrg.nameMatch === 'exact' && bestDrg.criteria.length >= 2 && !drgAmbiguous);
    const dscStrong =
      !bestDsc || (bestDsc.nameMatch === 'exact' && bestDsc.criteria.length >= 2 && !dscAmbiguous);

    const isVerified = drgStrong && dscStrong;

    usedBed.add(bed.id);
    if (bestDrg) usedDrg.add(bestDrg.record.id);
    if (bestDsc) usedDischarge.add(bestDsc.record.id);

    autoLinks.push({
      id: `auto-smart-${bed.id}-${bestDsc?.record.id || 'nodsc'}-${bestDrg?.record.id || 'nodrg'}`,
      patientAdmissionGuid:
        bestDsc?.record.patientAdmissionGuid ||
        bed.patientAdmissionGuid ||
        bestDrg?.record.patientAdmissionGuid ||
        null,
      bedOccupancyRecordId: bed.id,
      dischargeRecordId: bestDsc?.record.id || null,
      drgRecordId: bestDrg?.record.id || null,
      matchMethod: isVerified ? 'auto_smart' : 'auto_partial_ambiguous',
      matchStatus: isVerified ? 'verified' : 'pending_verification',
      matchedCriteria: allCriteria,
      matchedAt: nowIso,
      matchedBy: 'Smart Patient Matcher',
      notes: isVerified
        ? `Matched automatically on ${allCriteria.join(' + ')}.`
        : `Flagged Pending Verification (${
            drgAmbiguous || dscAmbiguous
              ? 'ambiguous candidate'
              : 'partial or single-field match'
          }: ${allCriteria.join(' + ')}).`,
    });
  }

  // Step 3: Remaining unlinked DRG <-> Discharge smart matches
  for (const drg of drgRecords) {
    if (usedDrg.has(drg.id)) continue;
    const drgNormName = normalizePatientName(drg.patientName);
    if (!drgNormName) continue;

    let bestDsc: { record: DischargeRecord; nameMatch: 'exact' | 'partial'; criteria: string[]; score: number } | null = null;
    for (const dsc of dischargeRecords) {
      if (usedDischarge.has(dsc.id)) continue;
      const dscNameRaw =
        dsc.patientName || extractPatientNameFromCombinedInfo(dsc.combinedInfo);
      const dscNormName = normalizePatientName(dscNameRaw);
      const nameMatch = compareNormalizedNames(drgNormName, dscNormName);
      if (nameMatch === 'none') continue;

      const criteria = [nameMatch === 'exact' ? 'Normalized Name' : 'Partial Name'];
      let score = nameMatch === 'exact' ? 10 : 5;
      if (agesMatch(drg.patientAgeDbComputed, dsc.age)) {
        criteria.push(`Age ${dsc.age}`);
        score += 4;
      }
      if (!bestDsc || score > bestDsc.score) {
        bestDsc = { record: dsc, nameMatch, criteria, score };
      }
    }

    if (bestDsc) {
      usedDrg.add(drg.id);
      usedDischarge.add(bestDsc.record.id);
      const isVerified = bestDsc.nameMatch === 'exact' && bestDsc.criteria.length >= 2;
      autoLinks.push({
        id: `auto-smart-drg-${drg.id}-${bestDsc.record.id}`,
        patientAdmissionGuid: bestDsc.record.patientAdmissionGuid || drg.patientAdmissionGuid || null,
        bedOccupancyRecordId: null,
        dischargeRecordId: bestDsc.record.id,
        drgRecordId: drg.id,
        matchMethod: isVerified ? 'auto_smart' : 'auto_partial_ambiguous',
        matchStatus: isVerified ? 'verified' : 'pending_verification',
        matchedCriteria: bestDsc.criteria,
        matchedAt: nowIso,
        matchedBy: 'Smart Patient Matcher',
        notes: isVerified
          ? `Matched DRG & Discharge on ${bestDsc.criteria.join(' + ')}.`
          : `Flagged Pending Verification (${bestDsc.criteria.join(' + ')}).`,
      });
    }
  }

  return [...preservedManual, ...autoLinks];
}

// Keep backward-compatible alias name
export const computeAutoGuidMatches = computeSmartPatientMatches;

/**
 * Downloadable Power BI-compatible Excel Templates (Row 1 filter note, blank Row 2, Row 3 headers)
 */
export function downloadHospitalReportTemplate(reportType: HospitalReportType): void {
  const wb = XLSX.utils.book_new();

  if (reportType === 'bed_occupancy') {
    const aoa: (string | number)[][] = [
      ['Applied filters: Facility = Inpatient Census (Fictional Template)'],
      [''],
      [
        'Admission Date', 'Bed#', 'Patient Name', 'Age', 'VisitType', 'Payment By', 'Contractor Name',
        'ICD-10', 'DRG Diagnosis', 'LOS', 'DRG', 'Elite ALOS', 'Elite Weight', 'TreatingPhysicianName',
        'Specialty', 'Invoice Total', 'Payments', 'Remaining', 'HandOver', 'PrograssNotes',
        'Operations', 'OR Notes', 'Medication Names', 'Intial Assessment', 'VTE DATA', 'VTE Summary',
        'Nutration', 'DiagnosisHistory',
      ],
      [
        '2026-12-05', '3A-104', 'Demo Inpatient A', 58, 'Inpatient', 'Insurance', 'National Health Co.',
        'J18.9', 'Simple Pneumonia', 3, 'E62B', 4.2, 1.15, 'Dr. Tariq Al-Mansoor',
        'General Medicine', 12450, 10000, 2450, 'Completed', 'Daily note entered',
        '', '', 'Ceftriaxone; Azithromycin', 'Completed', 'Low Risk', 'Prophylaxis ordered',
        'Normal diet', 'Community-acquired pneumonia',
      ],
      [
        '2026-12-06', 'HC-01', 'Demo Home Care Patient', 72, 'Home Care', 'Cash', 'Self-Pay',
        'I10', 'Hypertension Follow-up', 2, '', '', '', 'Dr. Maya Darwish',
        'Home Care', 1800, 1800, 0, '', '',
        '', '', 'Amlodipine', 'Completed', '', '',
        '', 'Home visit wound care',
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Bed_Occupancy');
    XLSX.writeFile(wb, 'ELITEComply_Bed_Occupancy_Template_Row3.xlsx');
    return;
  }

  if (reportType === 'discharge') {
    const aoa: (string | number)[][] = [
      ['Applied filters: Discharge Export Period (Fictional Template)'],
      [''],
      [
        'PatientAdmissionGUID', 'Admission Bed', 'DischargedCategory', 'DischargeReasonGUID',
        'Discharge Type', 'Nursing Discharge', 'Age', 'Reason', 'Operations', 'Location',
        'CombinedInfo', 'OR Creation Date', 'Or Notes Creation Date', 'OperationEndTime',
        'AllNotes', 'Visit Type', 'HoursSinceLastAdmission', 'Sum of ReAdmission 30 days',
      ],
      [
        'ADM-GUID-9001', '4A-202', 'Routine', 'DSC-RSN-01',
        'Home with Follow-up', 'Completed', 46, 'Clinical improvement', 'Laparoscopic Cholecystectomy',
        'Surgical Ward 4A', 'Demo Inpatient A | 4A-202 | General Surgery', '2026-12-05 09:30',
        '2026-12-05 14:10', '2026-12-05 11:15', 'Brief op note and full operative report documented.',
        'Inpatient', 0, 0,
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Discharge_Sheet');
    XLSX.writeFile(wb, 'ELITEComply_Discharge_Sheet_Template.xlsx');
    return;
  }

  const drgAoa: (string | number)[][] = [
    ['Applied filters: DRG Periodic Export (Fictional Template)'],
    [''],
    [
      'Physician', 'F Parent Speciality', 'Patient Name', 'Direct Cost', 'Cost/W', 'Cost/W/Day',
      'Revenue', 'ARth_LOS', 'MaxStatusGUID', 'ArithmeticMeanLOS', 'DRG', 'Weight', 'DRG Name',
      'GeometricMeanLOS', 'Type of DRg', 'Lab Revenue', 'Rad Revenue', 'total DRG LAB AND RAD',
      'Cost for Consumables', 'Cost for Medicine', 'LTC GLOS', 'SSO', 'Day Nights Adjusted',
      'PatientAgeDBComputed', 'LastDiagnose', 'Diagnosis Unified Group Name', 'Visit Type',
      'EliteALOS', 'EliteWeight', 'Sum of LabAndRad Cost',
    ],
    [
      'Dr. Nadia Haddad', 'General Surgery', 'Demo Inpatient A', 14200, 9793.1, 3264.4,
      19800, 3.4, 'STS-FINAL-01', 3.5, 'H08B', 1.45, 'Laparoscopic Cholecystectomy',
      2.9, 'Surgical', 2100, 1650, 3750, 3400, 1250, 2.8, 'No', 3, 46,
      'K80.10 Calculus of gallbladder', 'Hepatobiliary Procedures', 'Inpatient', 2.5, 1.45, 1480,
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(drgAoa);
  XLSX.utils.book_append_sheet(wb, ws, 'DRG_Sheet');
  XLSX.writeFile(wb, 'ELITEComply_DRG_Sheet_Template.xlsx');
}

/**
 * Built-in Fictional Power BI Demo Exports (Row 1 filter note, blank Row 2, Row 3 headers)
 * Demonstrates: Row 3 detection, #DIV/0!/Infinity sanitization, HomeCare & ER/Outpatient
 * exclusions, OR Notes = Not Applicable when Operations is blank, and Smart Patient Matching.
 */
export function buildDemoHospitalMatrix(reportType: HospitalReportType): {
  raw: RawWorksheetMatrix;
  cadence: UploadCadence;
  periodStart: string;
  periodEnd: string;
} {
  if (reportType === 'bed_occupancy') {
    const matrix: string[][] = [
      ['Applied filters: Census Date = 2026-12-08 (FICTIONAL POWER BI DEMO — TODAY SNAPSHOT)'],
      [''],
      [
        'Admission Date', 'Bed#', 'Patient Name', 'Age', 'VisitType', 'Payment By', 'Contractor Name',
        'ICD-10', 'DRG Diagnosis', 'LOS', 'DRG', 'Elite ALOS', 'Elite Weight', 'TreatingPhysicianName',
        'Specialty', 'Invoice Total', 'Payments', 'Remaining', 'HandOver', 'HandOver Creation Date', 'PrograssNotes',
        'Operations', 'OR Notes', 'Medication Names', 'Intial Assessment', 'VTE DATA', 'VTE Summary',
        'Nutration', 'DiagnosisHistory',
      ],
      [
        // Fresh today on ALL daily docs (HO, PN, VTE DATA, VTE Summary dated 2026-12-08)
        '2026-12-04', '3A-102', 'Mr. Ahmad Al-Mansoor.', '64', 'Inpatient', 'Insurance', 'Demo Health Plan',
        'I50.9', 'Heart Failure Unspecified', '4', 'F62B', '4.5', '1.32', 'Dr. Tariq Al-Mansoor.',
        'General Medicine.', '16800', '14000', '2800',
        'S: Stable CHF. B: EF 35%. A: Euvolemic. R: Continue diuretics.', '2026-12-08 07:45',
        'Mahmoud Mohamed Adly - 2026-12-08 08:20 Daily round stable, vitals within range',
        '', '', 'Furosemide; Bisoprolol',
        'Ola Abdelalim Freig | 2026-12-04 10:15 Initial admission assessment completed',
        'Caprini Score 5 - High Risk (2026-12-08)',
        'High Risk Score 5 · Enoxaparin 40mg | Created By: Ola Abdelalim Freig | Created At: 2026-12-08 08:30',
        'Low sodium diet', 'Chronic heart failure',
      ],
      [
        // Copied-from-Yesterday HandOver (>95% unchanged vs 2026-12-07) + Outdated PN (2026-12-07) + Missing VTE & OR Notes
        '2026-12-05', '4B-209', 'Faisal  K.  Al-Otaibi', '51', 'Inpatient', 'Insurance', 'Demo National Ins.',
        'S72.0', 'Femoral Neck Fracture', '3', 'I03B', '5.0', '2.45', 'Dr. Khalid Al-Harbi',
        'Orthopedics', '34500', '25000', '9500',
        'S: Post-op hip. B: Hemiarthroplasty. A: Stable. R: Mobilize.', '2026-12-08 08:05',
        'Karim Hassan Salem - 2026-12-07 09:10 Post-op Day 2 mobilization started',
        'Hip Hemiarthroplasty', '', 'Cefazolin; Paracetamol',
        'Karim Hassan Salem | 2026-12-05 11:00 Orthopedic admission assessment', '', '',
        'Regular diet', 'Traumatic hip fracture',
      ],
      [
        // Upgraded OR Notes! Missing on 2026-12-07 -> Completed on 2026-12-08! Never Written HO, Outdated VTE (2026-12-07)
        '2026-12-06', '4A-204', 'سارة محمد الحربي', '43', 'Inpatient', 'Insurance', 'Demo Care',
        'K80.10', 'Calculus of gallbladder', '2', 'H08B', '2.5', '1.45', 'Dr. Nadia Haddad',
        'General Surgery', '19800', '15000', '4800', '', '',
        'Heba Nabil Mansour - 2026-12-08 09:15 Post-op day 2 afebrile, tolerating oral fluids',
        'Laparoscopic Cholecystectomy',
        'General anesthesia; 4-port laparoscopic approach; cystic duct & artery clipped; hemostasis secured; gallbladder specimen sent to pathology; skin closed with subcuticular Vicryl & sterile dressing.',
        'Ceftriaxone',
        'Heba Nabil Mansour | 2026-12-06 14:20 Surgical admission evaluation',
        'Moderate Risk (Score 3)',
        'Moderate Risk Score 3 · Heparin ordered | Created By: Heba Nabil Mansour | Created At: 2026-12-07 15:00',
        '', 'Symptomatic gallstones',
      ],
      [
        // Upgraded Intial Assessment! Blank on 2026-12-07 -> Completed on 2026-12-08! Fresh HO, PN, VTE today!
        '2026-12-07', 'ICU-03', 'Noura Al-Qahtani', '59', 'Inpatient', 'Insurance', 'Demo Care',
        'J96.0', 'Acute Respiratory Failure', '1', 'E40B', '4.0', '2.10', 'Dr. Rami Khoury',
        'ICU.', '42000', '30000', '12000',
        'S: Ventilated ICU-03. B: Pneumonia. A: FiO2 weaning. R: ABG at 14:00.', '2026-12-08 07:10',
        'Mahmoud Mohamed Adly - 2026-12-08 07:45 Daily ICU progress note, weaning protocol',
        '', '', 'Meropenem; Norepinephrine',
        'Mahmoud Mohamed Adly | 2026-12-08 07:20 ICU admission initial assessment completed',
        'High Risk Score 6 (2026-12-08)',
        'High Risk Score 6 · Enoxaparin prophylaxis | Created By: Mahmoud Mohamed Adly | Created At: 2026-12-08 07:35',
        'Enteral feeding', 'Severe pneumonia',
      ],
      [
        // Outdated HandOver (2026-12-07) + Never Written Progress Notes & Initial Assessment
        '2026-12-07', 'CCU-02', 'Yousef Ibrahim Al-Zahrani', '67', 'Inpatient', 'Insurance', 'Demo Health Plan',
        '', '', '1', 'F66A', '3.5', '1.60', 'Dr. Tariq Al-Mansoor',
        'CCU.', '22100', '18000', '4100',
        'Shift handover logged', '2026-12-07 19:00', '',
        '', '', 'Aspirin; Clopidogrel; Atorvastatin', '',
        'High Risk Score 5 (2026-12-08)',
        'High Risk Score 5 · Heparin infusion | Created By: Ola Abdelalim Freig | Created At: 2026-12-08 08:10',
        'Cardiac diet', 'Unstable angina',
      ],
      [
        // Admission Day (LOS = 0): HO & PN must be Not Applicable (Admission Day)! VTE still required today!
        '2026-12-08', '3B-110', 'Laila Saad Al-Ghamdi', '38', 'Inpatient', 'Insurance', 'Demo Care',
        'N39.0', 'Acute Pyelonephritis', '0', 'L63B', '3.0', '1.05', 'Dr. Tariq Al-Mansoor',
        'General Medicine', '4800', '4800', '0', '', '', '',
        '', '', 'Ceftriaxone; Paracetamol',
        'Ola Abdelalim Freig | 2026-12-08 10:15 Same-day admission assessment',
        'Low Risk Score 1 (2026-12-08)',
        'Low Risk Score 1 · Early ambulation | Created By: Ola Abdelalim Freig | Created At: 2026-12-08 10:25',
        'Regular diet', 'Febrile UTI',
      ],
      [
        '2026-12-06', 'HC-04', 'Demo HomeCare Patient', '78', 'HomeCare', 'Cash', 'Self-Pay',
        'L89.1', 'Pressure Ulcer Wound Care', '2', '', '', '', 'Dr. Maya Darwish',
        'Home Care', '2100', '2100', '0', '', '', '',
        '', '', 'Topical dressing kit', 'Complete', '', '',
        '', 'Scheduled home visit',
      ],
      [
        '2026-12-08', 'DIAL-02', 'Demo Dialysis Session', '61', 'Dialysis', 'Insurance', 'Demo National Ins.',
        'N18.6', 'End Stage Renal Disease', '0', '', '', '', 'Dr. Tariq Al-Mansoor',
        'Dialysis', '1400', '1400', '0', '', '', '',
        '', '', 'Epoetin alfa', '', '', '',
        '', 'Maintenance hemodialysis',
      ],
      [
        '2026-12-08', 'ER-09', 'Demo ER Observation', '33', 'ER', 'Cash', 'Self-Pay',
        'R10.4', 'Abdominal Pain', '0', '', '', '', 'Dr. Omar Al-Sulaiman',
        'ER', '950', '950', '0', '', '', '',
        '', '', 'IV Paracetamol', 'Complete', '', '',
        '', 'ER assessment',
      ],
      [
        '2026-12-08', 'OPD-12', 'Demo Outpatient Visit', '29', 'Outpatient', 'Insurance', 'Demo Health Plan',
        'J06.9', 'Upper Respiratory Infection', '0', '', '', '', 'Dr. Maya Darwish',
        'Outpatient', '450', '450', '0', '', '', '',
        '', '', 'Amoxicillin', 'Complete', '', '',
        '', 'Clinic visit',
      ],
      [
        '2026-12-08', '3A-999', 'Bonus Patient Test', '40', 'Inpatient', 'Cash', 'Internal',
        '', '', '1', '', '', '', 'Other Ex. Physician',
        'General Medicine', '0', '0', '0', '', '', '',
        '', '', '', '', '', '',
        '', 'IT test entry',
      ],
    ];
    return {
      raw: detectReportTypeAndHeaderRow(
        'DEMO_PowerBI_Bed_Occupancy_2026-12-08.xlsx',
        'Export',
        matrix,
        true,
        'A1',
        'A1:AC13'
      ),
      cadence: 'daily',
      periodStart: '2026-12-08',
      periodEnd: '2026-12-08',
    };
  }

  if (reportType === 'discharge') {
    const matrix: string[][] = [
      ['Applied filters: Discharge Sheet Power BI Export (FICTIONAL DEMO)'],
      [''],
      [
        'PatientAdmissionGUID', 'Admission Bed', 'DischargedCategory', 'DischargeReasonGUID',
        'Discharge Type', 'Nursing Discharge', 'Age', 'Reason', 'Operations', 'Location',
        'CombinedInfo', 'OR Creation Date', 'Or Notes Creation Date', 'OperationEndTime',
        'AllNotes', 'Visit Type', 'HoursSinceLastAdmission', 'Sum of ReAdmission 30 days',
      ],
      [
        'ADM-GUID-DEMO-01', '3A-102', 'Routine', 'RSN-IMP-01',
        'Discharged Home', 'Completed', '64', 'Stabilized heart failure', '', 'Medical Ward 3A',
        'Patient: Ahmad Al-Mansoor | 3A-102 | General Medicine', '', '', '',
        'Discharge summary & follow-up card issued.', 'Inpatient', '0', '0',
      ],
      [
        'ADM-GUID-DEMO-02', '4A-204', 'Routine', 'RSN-SURG-02',
        'Discharged Home', 'Completed', '43', 'Post-op laparoscopic cholecystectomy', 'Laparoscopic Cholecystectomy',
        'Surgical Ward 4A', 'Patient: ساره محمد الحربي | 4A-204 | General Surgery', '2026-12-05 08:45',
        '2026-12-05 13:20', '2026-12-05 10:30', 'Operative report finalized within 5 hours.',
        'Inpatient', '410', '1',
      ],
      [
        'ADM-GUID-DEMO-03', 'HC-04', 'Home Care Episode', 'RSN-HC-01',
        'Home Care Completed', 'Completed', '78', 'Wound care cycle completed', '',
        'Home Care Unit', 'Demo HomeCare Patient | HC-04', '', '', '',
        'Home visit notes recorded.', 'Home Care', '0', '0',
      ],
    ];
    return {
      raw: detectReportTypeAndHeaderRow(
        'DEMO_PowerBI_Discharge_2026-12.xlsx',
        'Export',
        matrix,
        true,
        'A1',
        'A1:R6'
      ),
      cadence: 'weekly',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-08',
    };
  }

  const matrix: string[][] = [
    ['Applied filters: DRG Periodic Power BI Export (FICTIONAL DEMO)'],
    [''],
    [
      'Physician', 'F Parent Speciality', 'Patient Name', 'Direct Cost', 'Cost/W', 'Cost/W/Day',
      'Revenue', 'ARth_LOS', 'MaxStatusGUID', 'ArithmeticMeanLOS', 'DRG', 'Weight', 'DRG Name',
      'GeometricMeanLOS', 'Type of DRg', 'Lab Revenue', 'Rad Revenue', 'total DRG LAB AND RAD',
      'Cost for Consumables', 'Cost for Medicine', 'LTC GLOS', 'SSO', 'Day Nights Adjusted',
      'PatientAgeDBComputed', 'LastDiagnose', 'Diagnosis Unified Group Name', 'Visit Type',
      'EliteALOS', 'EliteWeight', 'Sum of LabAndRad Cost',
    ],
    [
      'Dr. Tariq Al-Mansoor', 'General Medicine', 'Ahmad Al-Mansoor', '11200', '8484.8', '2121.2',
      '16800', '4.1', 'STS-CLSD-01', '4.3', 'F62B', '1.32', 'Heart Failure & Shock w/o Catastrophic CC',
      '3.6', 'Medical', '2400', '1900', '4300', '1450', '1850', '3.5', 'No', '4',
      '64', 'I50.9 Heart Failure', 'Cardiovascular Medical', 'Inpatient', '4.5', '1.32', '1620',
    ],
    [
      'Dr. Khalid Al-Harbi', 'Orthopedics', 'Faisal K Al-Otaibi', '27900', '11387.8', 'Unverified / N/A',
      '34500', '5.8', 'STS-CLSD-02', '5.4', 'I03B', '2.45', 'Hip Replacement w/o Catastrophic CC',
      '4.9', 'Surgical', '1800', '3100', '4900', '9800', '2100', '4.8', 'No', '6',
      '51', 'S72.0 Femoral Neck Fracture', 'Orthopedic Joint Surgery', 'Inpatient', '5.0', '2.45', '1950',
    ],
    [
      // Partial name match (missing middle name + different age) -> flagged Pending Verification!
      'Dr. Rami Khoury', 'ICU', 'Noura S. Al-Qahtani', '31000', '14761.9', '3690.5',
      '42000', '4.9', 'STS-CLSD-03', '4.6', 'E40A', '2.10', 'Respiratory Failure',
      '4.1', 'Medical', '4200', '3100', '7300', '6400', '5900', '4.0', 'No', '5',
      '63', 'J96.0 Acute Respiratory Failure', 'Critical Care Respiratory', 'Inpatient', '4.0', '2.10', '2900',
    ],
  ];
  return {
    raw: detectReportTypeAndHeaderRow(
      'DEMO_PowerBI_DRG_2026-12.xlsx',
      'Export',
      matrix,
      true,
      'A1',
      'A1:AD6'
    ),
    cadence: 'monthly',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-08',
  };
}

/**
 * Fictional Yesterday (2026-12-07) Bed Occupancy Power BI Demo Snapshot
 * Designed to pair with Today's (2026-12-08) demo snapshot so managers can immediately
 * inspect Day-over-Day deltas, Resolved Gaps, Persistent 2+ day Deficiencies, and Top/Lowest Documenters.
 */
export function buildYesterdayDemoBedOccupancyMatrix(): {
  raw: RawWorksheetMatrix;
  cadence: UploadCadence;
  periodStart: string;
  periodEnd: string;
} {
  const matrix: string[][] = [
    ['Applied filters: Census Date = 2026-12-07 (FICTIONAL POWER BI DEMO — YESTERDAY SNAPSHOT)'],
    [''],
    [
      'Admission Date', 'Bed#', 'Patient Name', 'Age', 'VisitType', 'Payment By', 'Contractor Name',
      'ICD-10', 'DRG Diagnosis', 'LOS', 'DRG', 'Elite ALOS', 'Elite Weight', 'TreatingPhysicianName',
      'Specialty', 'Invoice Total', 'Payments', 'Remaining', 'HandOver', 'HandOver Creation Date', 'PrograssNotes',
      'Operations', 'OR Notes', 'Medication Names', 'Intial Assessment', 'VTE DATA', 'VTE Summary',
      'Nutration', 'DiagnosisHistory',
    ],
    [
      // Resolved gaps today: HandOver & VTE were blank yesterday -> Fresh Complete today!
      '2026-12-04', '3A-102', 'Mr. Ahmad Al-Mansoor', '64', 'Inpatient', 'Insurance', 'Demo Health Plan',
      'I50.9', 'Heart Failure Unspecified', '3', 'F62B', '4.5', '1.32', 'Dr. Tariq Al-Mansoor',
      'General Medicine.', '13200', '11000', '2200', '', '',
      'Mahmoud Mohamed Adly - 2026-12-07 08:40 Daily round stable',
      '', '', 'Furosemide; Bisoprolol',
      'Ola Abdelalim Freig | 2026-12-04 10:15 Initial admission assessment completed', '', '',
      'Low sodium diet', 'Chronic heart failure',
    ],
    [
      // Persistent deficiencies (carried over 2+ days): OR Notes & VTE blank yesterday AND still blank today!
      '2026-12-05', '4B-209', 'Faisal K. Al-Otaibi', '51', 'Inpatient', 'Insurance', 'Demo National Ins.',
      'S72.0', 'Femoral Neck Fracture', '2', 'I03B', '5.0', '2.45', 'Dr. Khalid Al-Harbi',
      'Orthopedics.', '29400', '22000', '7400',
      'S: Post-op hip. B: Hemiarthroplasty. A: Stable. R: Mobilize.', '2026-12-07 08:10',
      'Karim Hassan Salem - 2026-12-07 09:10 Post-op Day 2 mobilization started',
      'Hip Hemiarthroplasty', '', 'Cefazolin; Paracetamol',
      'Karim Hassan Salem | 2026-12-05 11:00 Orthopedic admission assessment', '', '',
      'Regular diet', 'Traumatic hip fracture',
    ],
    [
      // Surgical episode missing OR Notes on 2026-12-07 -> Upgraded to Completed on 2026-12-08!
      '2026-12-06', '4A-204', 'سارة محمد الحربي', '43', 'Inpatient', 'Insurance', 'Demo Care',
      'K80.10', 'Calculus of gallbladder', '1', 'H08B', '2.5', '1.45', 'Dr. Nadia Haddad',
      'General Surgery', '17500', '14000', '3500', '', '',
      'Heba Nabil Mansour - 2026-12-07 09:30 Post-op Day 1 stable',
      'Laparoscopic Cholecystectomy', '', 'Ceftriaxone',
      'Heba Nabil Mansour | 2026-12-06 14:20 Surgical admission evaluation',
      'Moderate Risk (Score 3)',
      'Moderate Risk Score 3 · Heparin ordered | Created By: Heba Nabil Mansour | Created At: 2026-12-07 15:00',
      '', 'Symptomatic gallstones',
    ],
    [
      // Initial Assessment blank on admission day 2026-12-07 (LOS=0) -> Completed in subsequent upload 2026-12-08!
      '2026-12-07', 'ICU-03', 'Noura Al-Qahtani', '59', 'Inpatient', 'Insurance', 'Demo Care',
      'J96.0', 'Acute Respiratory Failure', '0', 'E40B', '4.0', '2.10', 'Dr. Rami Khoury',
      'ICU.', '21000', '15000', '6000', '', '', '',
      '', '', 'Meropenem; Norepinephrine', '',
      'High Risk Score 6 (2026-12-07)',
      'High Risk Score 6 · Prophylaxis active | Created By: Mahmoud Mohamed Adly | Created At: 2026-12-07 18:30',
      'Enteral feeding', 'Severe pneumonia',
    ],
    [
      // Admission Day 2026-12-07 (LOS=0): Initial Assessment blank both days
      '2026-12-07', 'CCU-02', 'Yousef Ibrahim Al-Zahrani', '67', 'Inpatient', 'Insurance', 'Demo Health Plan',
      '', '', '0', 'F66A', '3.5', '1.60', 'Dr. Tariq Al-Mansoor',
      'CCU', '12800', '10000', '2800',
      'Shift handover logged', '2026-12-07 19:00', '',
      '', '', 'Aspirin; Clopidogrel', '',
      'High Risk Score 5 (2026-12-07)',
      'High Risk Score 5 · Heparin infusion | Created By: Ola Abdelalim Freig | Created At: 2026-12-07 19:15',
      'Cardiac diet', 'Unstable angina',
    ],
    [
      // Excluded rows (must never enter yesterday's core inpatient KPIs)
      '2026-12-06', 'HC-04', 'Demo HomeCare Patient', '78', 'HomeCare', 'Cash', 'Self-Pay',
      'L89.1', 'Pressure Ulcer Wound Care', '1', '', '', '', 'Dr. Maya Darwish',
      'Home Care', '1900', '1900', '0', '', '', '',
      '', '', 'Topical dressing kit', 'Complete', '', '',
      '', 'Scheduled home visit',
    ],
    [
      '2026-12-07', 'DIAL-01', 'Demo Dialysis Bed', '55', 'Dialysis', 'Insurance', 'Demo National Ins.',
      'N18.6', 'ESRD Hemodialysis', '0', '', '', '', 'Dr. Tariq Al-Mansoor',
      'Dialysis', '1400', '1400', '0', '', '', '',
      '', '', 'Epoetin alfa', '', '', '',
      '', 'Dialysis session',
    ],
    [
      '2026-12-07', '3A-998', 'Tesst Dummy Record', '35', 'Inpatient', 'Cash', 'Internal',
      '', '', '1', '', '', '', 'Other Ex. Physician',
      'General Medicine', '0', '0', '0', '', '', '',
      '', '', '', '', '', '',
      '', 'Dummy test row',
    ],
  ];

  return {
    raw: detectReportTypeAndHeaderRow(
      'DEMO_PowerBI_Bed_Occupancy_2026-12-07.xlsx',
      'Export',
      matrix,
      true,
      'A1',
      'A1:AC11'
    ),
    cadence: 'daily',
    periodStart: '2026-12-07',
    periodEnd: '2026-12-07',
  };
}

