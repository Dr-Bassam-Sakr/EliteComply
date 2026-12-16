import * as XLSX from 'xlsx';
import {
  AuditRequirement,
  Department,
  PatientEpisode,
  Physician,
  RequirementStatus,
  Ward,
} from '../types/models';

export interface ParsedSheetData {
  headers: string[];
  rows: Record<string, string>[];
  fileName: string;
}

export interface ColumnMapping {
  patientId: string;
  episodeId: string;
  department: string;
  ward: string;
  physician: string;
  admissionDate: string;
  dischargeDate: string;
  hasSurgery: string;
  initialAssessmentStatus: string;
  vteInitialStatus: string;
  dischargeSummaryStatus: string;
}

export interface ValidatedImportRow {
  rowNumber: number;
  raw: Record<string, string>;
  episodeDraft: PatientEpisode | null;
  errors: string[];
  isDuplicate: boolean;
  existingEpisode?: PatientEpisode;
  duplicateResolution: 'skip' | 'overwrite';
}

export interface ExcelSheetSpec {
  name: string;
  headers?: string[];
  rows: Record<string, string | number | null | undefined>[];
}

function sanitizeExcelSheetName(raw: string, usedNames: Set<string>): string {
  const base =
    (raw || 'Sheet')
      .replace(/[\\/*?:[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';

  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export function exportWorkbookToExcel(
  sheets: ExcelSheetSpec[],
  fileName: string
): void {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    const safeName = sanitizeExcelSheetName(sheet.name, usedNames);
    const headers =
      sheet.headers && sheet.headers.length > 0
        ? sheet.headers
        : sheet.rows.length > 0
        ? Object.keys(sheet.rows[0])
        : ['Notice'];

    const worksheet =
      sheet.rows.length > 0
        ? XLSX.utils.json_to_sheet(sheet.rows, { header: headers })
        : XLSX.utils.aoa_to_sheet([headers]);

    // Auto-fit column widths (bounded between 12 and 44 chars) for clean Excel readability
    worksheet['!cols'] = headers.map((h) => {
      let maxLen = h.length;
      const sampleCount = Math.min(sheet.rows.length, 200);
      for (let i = 0; i < sampleCount; i++) {
        const v = sheet.rows[i][h];
        if (v !== null && v !== undefined) {
          const strLen = String(v).split('\n')[0].length;
          if (strLen > maxLen) maxLen = strLen;
        }
      }
      return { wch: Math.min(44, Math.max(12, maxLen + 2)) };
    });

    XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
  }

  XLSX.writeFile(workbook, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export function exportRowsToExcel(
  rows: Record<string, string | number | null | undefined>[],
  sheetName: string,
  fileName: string
): void {
  try {
    exportWorkbookToExcel([{ name: sheetName, rows }], fileName);
  } catch {
    // Fallback to CSV if XLSX generation fails
    exportRowsToCsv(rows, fileName.replace(/\.xlsx$/i, '.csv'));
  }
}

export function exportRowsToCsv(
  rows: Record<string, string | number | null | undefined>[],
  fileName: string
): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: string | number | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];
  // Add UTF-8 BOM so Excel opens Arabic characters cleanly
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadImportTemplate(format: 'xlsx' | 'csv' = 'xlsx'): void {
  const sampleRows = [
    {
      Patient_ID: 'MRN-80201',
      Episode_ID: 'EP-2612-101',
      Department: 'General Medicine',
      Ward: 'Medical Ward 3A',
      Physician: 'Dr. Tariq Al-Mansoor',
      Admission_Date: '2026-12-06',
      Discharge_Date: '2026-12-08',
      Surgical_Case: 'No',
      Initial_Assessment: 'Complete',
      Initial_VTE: 'Complete',
      Discharge_Summary: 'Pending Verification',
    },
    {
      Patient_ID: 'MRN-80202',
      Episode_ID: 'EP-2612-102',
      Department: 'Orthopedics',
      Ward: 'Orthopedic Ward 4B',
      Physician: 'Dr. Khalid Al-Harbi',
      Admission_Date: '2026-12-07',
      Discharge_Date: '',
      Surgical_Case: 'Yes',
      Initial_Assessment: 'Complete',
      Initial_VTE: 'Missing',
      Discharge_Summary: 'Not Applicable',
    },
  ];

  if (format === 'csv') {
    exportRowsToCsv(sampleRows, 'ELITEComply_Import_Template.csv');
    return;
  }

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, wsData, 'Episodes_Template');

  const instructions = [
    { Field: 'Patient_ID', Required: 'Yes', Notes: 'Fictional MRN / Patient Identifier (e.g., MRN-80201)' },
    { Field: 'Episode_ID', Required: 'Yes', Notes: 'Unique Episode Identifier (used for duplicate detection)' },
    { Field: 'Department', Required: 'Yes', Notes: 'Department code or English/Arabic name (e.g., General Medicine, ORTH, الباطنة العامة)' },
    { Field: 'Ward', Required: 'Optional', Notes: 'Ward code or name; defaults to department primary ward if blank' },
    { Field: 'Physician', Required: 'Optional', Notes: 'Physician code or English/Arabic name' },
    { Field: 'Admission_Date', Required: 'Yes', Notes: 'YYYY-MM-DD format' },
    { Field: 'Discharge_Date', Required: 'Optional', Notes: 'YYYY-MM-DD format; leave blank for active inpatients' },
    { Field: 'Surgical_Case', Required: 'Optional', Notes: 'Yes / No' },
    { Field: 'Statuses', Required: 'Optional', Notes: 'Complete, Missing, Overdue, Pending Verification, Not Applicable' },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(instructions);
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Instructions');

  XLSX.writeFile(wb, 'ELITEComply_Import_Template.xlsx');
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSheetData> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('Spreadsheet contains no worksheets.');
  }
  const worksheet = workbook.Sheets[firstSheetName];
  const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: false,
  });

  const headersSet = new Set<string>();
  const rows: Record<string, string>[] = rawJson.map((r) => {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) {
      const key = String(k).trim();
      headersSet.add(key);
      clean[key] = v === null || v === undefined ? '' : String(v).trim();
    }
    return clean;
  });

  return {
    headers: Array.from(headersSet),
    rows,
    fileName: file.name,
  };
}

export function createSampleTestBatch(): ParsedSheetData {
  return {
    fileName: 'sample_inpatient_import_batch.xlsx',
    headers: [
      'Patient_ID',
      'Episode_ID',
      'Department',
      'Ward',
      'Physician',
      'Admission_Date',
      'Discharge_Date',
      'Surgical_Case',
      'Initial_Assessment',
      'Initial_VTE',
      'Discharge_Summary',
    ],
    rows: [
      {
        Patient_ID: 'MRN-80301',
        Episode_ID: 'EP-2612-201',
        Department: 'General Medicine',
        Ward: 'Medical Ward 3A',
        Physician: 'Dr. Tariq Al-Mansoor',
        Admission_Date: '2026-12-06',
        Discharge_Date: '2026-12-08',
        Surgical_Case: 'No',
        Initial_Assessment: 'Complete',
        Initial_VTE: 'Complete',
        Discharge_Summary: 'Pending Verification',
      },
      {
        Patient_ID: 'MRN-80302',
        Episode_ID: 'EP-2612-202',
        Department: 'General Surgery',
        Ward: 'Surgical Ward 4A',
        Physician: 'Dr. Nadia Haddad',
        Admission_Date: '2026-12-07',
        Discharge_Date: '',
        Surgical_Case: 'Yes',
        Initial_Assessment: 'Complete',
        Initial_VTE: 'Missing',
        Discharge_Summary: 'Not Applicable',
      },
      // Duplicate of existing VERIFIED episode EP-2612-001
      {
        Patient_ID: 'MRN-80135',
        Episode_ID: 'EP-2612-001',
        Department: 'General Medicine',
        Ward: 'Medical Ward 3A',
        Physician: 'Dr. Tariq Al-Mansoor',
        Admission_Date: '2026-12-01',
        Discharge_Date: '2026-12-05',
        Surgical_Case: 'No',
        Initial_Assessment: 'Pending Verification',
        Initial_VTE: 'Complete',
        Discharge_Summary: 'Complete',
      },
      // Invalid row: missing Episode ID and invalid admission date
      {
        Patient_ID: 'MRN-80304',
        Episode_ID: '',
        Department: 'Unknown Dept',
        Ward: '',
        Physician: '',
        Admission_Date: 'not-a-date',
        Discharge_Date: '',
        Surgical_Case: 'No',
        Initial_Assessment: 'Missing',
        Initial_VTE: 'Missing',
        Discharge_Summary: '',
      },
    ],
  };
}

export function guessColumnMapping(headers: string[]): ColumnMapping {
  const find = (patterns: RegExp[]): string => {
    for (const h of headers) {
      if (patterns.some((p) => p.test(h))) return h;
    }
    return '';
  };

  return {
    patientId: find([/patient/i, /mrn/i, /رقم المريض/]),
    episodeId: find([/episode/i, /visit/i, /رقم التنويم/]),
    department: find([/dept/i, /department/i, /القسم/]),
    ward: find([/ward/i, /unit/i, /الجناح/]),
    physician: find([/physician/i, /doctor/i, /attending/i, /الطبيب/]),
    admissionDate: find([/admission/i, /admit/i, /تاريخ التنويم/]),
    dischargeDate: find([/discharge.?date/i, /تاريخ الخروج/]),
    hasSurgery: find([/surg/i, /operation/i, /جراح/]),
    initialAssessmentStatus: find([/initial.?assess/i, /التقييم الأولي/]),
    vteInitialStatus: find([/vte/i, /الجلطات/]),
    dischargeSummaryStatus: find([/discharge.?sum/i, /ملخص الخروج/]),
  };
}

function normalizeStatus(raw: string, fallback: RequirementStatus): RequirementStatus {
  const v = raw.trim().toLowerCase();
  if (!v) return fallback;
  if (v === 'complete' || v === 'completed' || v === 'مكتمل' || v === 'yes' || v === '1') return 'complete';
  if (v === 'missing' || v === 'ناقص' || v === 'no' || v === '0') return 'missing';
  if (v === 'overdue' || v === 'متأخر') return 'overdue';
  if (v.includes('pending') || v.includes('انتظار')) return 'pending_verification';
  if (v === 'n/a' || v === 'na' || v.includes('not applicable') || v.includes('غير منطبق')) {
    return 'not_applicable';
  }
  return fallback;
}

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val) && !Number.isNaN(Date.parse(val));
}

export function validateMappedRows(
  rows: Record<string, string>[],
  mapping: ColumnMapping,
  existingEpisodes: PatientEpisode[],
  departments: Department[],
  wards: Ward[],
  physicians: Physician[],
  requirements: AuditRequirement[]
): ValidatedImportRow[] {
  const existingMap = new Map(existingEpisodes.map((e) => [e.episodeId.toUpperCase(), e]));
  const seenInFile = new Set<string>();
  const batchId = `BATCH-${new Date().toISOString().slice(0, 10)}-${Math.floor(Math.random() * 900 + 100)}`;

  return rows.map((raw, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    const errors: string[] = [];

    const patientId = mapping.patientId ? (raw[mapping.patientId] || '').trim() : '';
    const episodeId = mapping.episodeId ? (raw[mapping.episodeId] || '').trim() : '';
    const deptRaw = mapping.department ? (raw[mapping.department] || '').trim() : '';
    const wardRaw = mapping.ward ? (raw[mapping.ward] || '').trim() : '';
    const phyRaw = mapping.physician ? (raw[mapping.physician] || '').trim() : '';
    const admissionDate = mapping.admissionDate ? (raw[mapping.admissionDate] || '').trim() : '';
    const dischargeDate = mapping.dischargeDate ? (raw[mapping.dischargeDate] || '').trim() : '';
    const surgeryRaw = mapping.hasSurgery ? (raw[mapping.hasSurgery] || '').trim().toLowerCase() : '';

    if (!patientId) errors.push('Missing Patient ID');
    if (!episodeId) errors.push('Missing Episode ID');
    if (!deptRaw) errors.push('Missing Department');
    if (!admissionDate || !isValidIsoDate(admissionDate)) {
      errors.push('Invalid or missing Admission Date (expected YYYY-MM-DD)');
    }
    if (dischargeDate && !isValidIsoDate(dischargeDate)) {
      errors.push('Invalid Discharge Date (expected YYYY-MM-DD)');
    }

    const matchedDept = departments.find(
      (d) =>
        d.code.toLowerCase() === deptRaw.toLowerCase() ||
        d.nameEn.toLowerCase() === deptRaw.toLowerCase() ||
        d.nameAr === deptRaw
    );
    if (deptRaw && !matchedDept) {
      errors.push(`Unrecognized Department "${deptRaw}"`);
    }

    if (episodeId) {
      const upperEp = episodeId.toUpperCase();
      if (seenInFile.has(upperEp)) {
        errors.push(`Duplicate Episode ID "${episodeId}" within uploaded file`);
      }
      seenInFile.add(upperEp);
    }

    const existingEpisode = episodeId ? existingMap.get(episodeId.toUpperCase()) : undefined;
    const isDuplicate = Boolean(existingEpisode);

    if (errors.length > 0 || !matchedDept) {
      return {
        rowNumber,
        raw,
        episodeDraft: null,
        errors,
        isDuplicate,
        existingEpisode,
        duplicateResolution: 'skip',
      };
    }

    const matchedWard =
      wards.find(
        (w) =>
          w.code.toLowerCase() === wardRaw.toLowerCase() ||
          w.nameEn.toLowerCase() === wardRaw.toLowerCase() ||
          w.nameAr === wardRaw
      ) ||
      wards.find((w) => w.departmentId === matchedDept.id) ||
      wards[0];

    const matchedPhysician =
      physicians.find(
        (p) =>
          p.employeeCode.toLowerCase() === phyRaw.toLowerCase() ||
          p.nameEn.toLowerCase() === phyRaw.toLowerCase() ||
          p.nameAr === phyRaw
      ) ||
      physicians.find((p) => p.departmentId === matchedDept.id) ||
      physicians[0];

    const hasSurgery =
      surgeryRaw === 'yes' || surgeryRaw === 'true' || surgeryRaw === '1' || surgeryRaw === 'نعم'
        ? true
        : surgeryRaw === 'no' || surgeryRaw === 'false' || surgeryRaw === '0' || surgeryRaw === 'لا'
        ? false
        : matchedDept.isSurgical;

    const episodeStatus = dischargeDate ? 'discharged' : 'active';
    const reqEntries: PatientEpisode['requirements'] = {};

    for (const req of requirements) {
      let status: RequirementStatus = 'pending_verification';
      if (req.applicability === 'surgical_only' && !hasSurgery) {
        status = 'not_applicable';
      } else if (req.applicability === 'discharged_only' && episodeStatus === 'active') {
        status = 'not_applicable';
      }

      if (req.id === 'req-init-assess' && mapping.initialAssessmentStatus) {
        status = normalizeStatus(raw[mapping.initialAssessmentStatus] || '', status);
      }
      if (req.id === 'req-vte-init' && mapping.vteInitialStatus) {
        status = normalizeStatus(raw[mapping.vteInitialStatus] || '', status);
      }
      if (req.id === 'req-discharge-sum' && mapping.dischargeSummaryStatus) {
        status = normalizeStatus(raw[mapping.dischargeSummaryStatus] || '', status);
      }

      reqEntries[req.id] = {
        status,
        auditorName: 'Excel Import Queue',
        auditDate: admissionDate,
        comments: 'Imported via spreadsheet; requires auditor verification.',
        evidenceRef: status === 'not_applicable' ? '' : `IMP-${episodeId.slice(-4)}-${req.code}`,
        source: 'imported',
      };
    }

    const episodeDraft: PatientEpisode = {
      id: existingEpisode ? existingEpisode.id : `ep-imp-${Date.now()}-${idx}`,
      patientId,
      episodeId,
      departmentId: matchedDept.id,
      wardId: matchedWard.id,
      physicianId: matchedPhysician.id,
      admissionDate,
      dischargeDate: dischargeDate || null,
      episodeStatus,
      hasSurgery,
      recordSource: 'imported',
      isVerifiedAudit: false,
      lastAuditedDate: null,
      lastAuditor: null,
      period: admissionDate.slice(0, 7),
      requirements: reqEntries,
      auditHistory: existingEpisode ? [...existingEpisode.auditHistory] : [],
      importBatchId: batchId,
    };

    return {
      rowNumber,
      raw,
      episodeDraft,
      errors: [],
      isDuplicate,
      existingEpisode,
      duplicateResolution: 'skip',
    };
  });
}
