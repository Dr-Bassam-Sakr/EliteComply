import { Language, VteStartRule } from '../types/models';
import { DailyBedSnapshot } from './bedOccupancyAuditEngine';
import {
  BedFieldTabId,
  BED_FIELD_TABS,
  classifyPatientStayAge,
  evaluateSingleBedField,
  OverviewAuditSummary,
  resolveResponsibleSpecialist,
  SCORED_DOC_PAPER_IDS,
  SingleFieldAuditReport,
} from './bedFieldReviewEngine';
import { extractPatientSpecialists } from './clinicalTextParsers';
import { cleanEntityLabel } from './hospitalImportEngine';
import { DailyCloudSnapshotSummary } from './multiDayTrendEngine';
import { ExcelSheetSpec, exportWorkbookToExcel } from './excelUtils';

const ALL_DOC_PAPER_IDS: BedFieldTabId[] = [...SCORED_DOC_PAPER_IDS, 'diagnosis'];

function formatAdmissionDateDisplay(
  normalized: string | null | undefined,
  raw: string | null | undefined
): string {
  if (normalized && /^\d{4}-\d{2}-\d{2}/.test(normalized)) {
    return normalized.slice(0, 10);
  }
  const trimmed = (raw || '').trim();
  return trimmed ? trimmed.slice(0, 16) : '—';
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(1)}%`;
}

function fmtStatusLabel(status: 'complete' | 'blank' | 'not_applicable', dailyFreshness?: string): string {
  if (status === 'complete') return 'Complete';
  if (status === 'not_applicable') return 'N/A';
  if (dailyFreshness === 'outdated') return 'Outdated';
  return 'Never Written';
}

function fmtCohortLabel(cohort: 'new_patient' | 'old_patient'): string {
  return cohort === 'new_patient' ? 'New (<24h)' : 'Old (>24h)';
}

function buildCollectiveSummarySheet(overview: OverviewAuditSummary): ExcelSheetSpec {
  const headers = [
    'Documentation Sheet',
    'Rule',
    'Done / Eligible',
    'Compliance %',
    'Done / Elig (Excl. New <24h)',
    'Excl. New (<24h) %',
    'Missing Total',
    'Missing New (<24h)',
    'Missing Old (>24h)',
    'Never Written',
    'Outdated',
    'N/A',
  ];

  const rows: Record<string, string | number>[] = [
    {
      'Documentation Sheet': 'Collective (All 8 Scored Papers)',
      Rule: 'Combined across all 8 scored sheets',
      'Done / Eligible': `${overview.totalCompletedChecks}/${overview.totalEligibleChecks}`,
      'Compliance %': fmtPct(overview.overallCompliancePct),
      'Done / Elig (Excl. New <24h)': `${overview.totalCompletedChecksExclNew}/${overview.totalEligibleChecksExclNew}`,
      'Excl. New (<24h) %': fmtPct(overview.overallCompliancePctExclNew),
      'Missing Total': overview.totalBlankChecks,
      'Missing New (<24h)': overview.totalMissingNewPatientChecks,
      'Missing Old (>24h)': overview.totalMissingOldPatientChecks,
      'Never Written': overview.scoredDocSummaries.reduce((acc, r) => acc + r.neverWrittenCount, 0),
      Outdated: overview.scoredDocSummaries.reduce((acc, r) => acc + r.outdatedCount, 0),
      'N/A': overview.totalNotApplicableChecks,
    },
  ];

  for (const fieldId of ALL_DOC_PAPER_IDS) {
    const rep: SingleFieldAuditReport = overview.docReports[fieldId];
    rows.push({
      'Documentation Sheet': rep.field.labelEn,
      Rule: rep.field.isScoredDocPaper
        ? rep.isDailyFreshnessTracked
          ? 'Daily Freshness Required'
          : 'Daily Sheet Column'
        : 'Coding Reference Sheet (Unscored)',
      'Done / Eligible': `${rep.completeCount}/${rep.eligibleCount}`,
      'Compliance %': fmtPct(rep.completePct),
      'Done / Elig (Excl. New <24h)': `${rep.completeExclNewCount}/${rep.eligibleExclNewCount}`,
      'Excl. New (<24h) %': fmtPct(rep.completePctExclNew),
      'Missing Total': rep.blankCount,
      'Missing New (<24h)': rep.missingNewPatientCount,
      'Missing Old (>24h)': rep.missingOldPatientCount,
      'Never Written': rep.neverWrittenCount,
      Outdated: rep.outdatedCount,
      'N/A': rep.notApplicableCount,
    });
  }

  return { name: 'Collective Summary', headers, rows };
}

function buildDailySheetsSummarySheet(
  allDailySummaries: DailyCloudSnapshotSummary[],
  selectedDates: string[],
  vteStartRule: VteStartRule
): ExcelSheetSpec {
  const headers = [
    'Uploaded Sheet / Date',
    'Selected',
    'File Name',
    'Inpatients',
    'Done / Eligible',
    'Sheet % Alone',
    'Done / Elig (Excl. New <24h)',
    'Excl. New (<24h) %',
    'Intial Assess.',
    'VTE',
    'HandOver',
    'PrograssNotes',
  ];

  const selectedSet = new Set(selectedDates);
  const ratioPct = (c: number, e: number) =>
    e > 0 ? `${((c / e) * 100).toFixed(1)}% (${c}/${e})` : 'N/A';

  const rows = allDailySummaries.map((s) => {
    const m = vteStartRule === 'admission_day' ? s.metricsAdmissionDay : s.metricsNextDay;
    return {
      'Uploaded Sheet / Date': s.snapshotDate,
      Selected: selectedSet.has(s.snapshotDate) ? 'Yes' : 'No',
      'File Name': s.fileName,
      Inpatients: s.coreInpatientCount,
      'Done / Eligible': `${m.completedDocs}/${m.eligibleDocs}`,
      'Sheet % Alone': `${m.compliancePct.toFixed(1)}%`,
      'Done / Elig (Excl. New <24h)':
        m.eligibleDocsExclNew !== undefined && m.completedDocsExclNew !== undefined
          ? `${m.completedDocsExclNew}/${m.eligibleDocsExclNew}`
          : '—',
      'Excl. New (<24h) %':
        m.compliancePctExclNew !== undefined && m.compliancePctExclNew !== null
          ? `${m.compliancePctExclNew.toFixed(1)}%`
          : '—',
      'Intial Assess.': ratioPct(m.initialAssessmentComplete, m.initialAssessmentEligible),
      VTE: ratioPct(m.vteComplete, m.vteEligible),
      HandOver: ratioPct(m.handOverComplete, m.handOverEligible),
      PrograssNotes: ratioPct(m.progressNotesComplete, m.progressNotesEligible),
    };
  });

  return { name: 'Daily Sheets', headers, rows };
}

function buildAdmittedPatientsSheet(
  snapshots: DailyBedSnapshot[],
  vteStartRule: VteStartRule,
  sheetName = 'All Admitted Patients'
): ExcelSheetSpec {
  const headers = [
    'Report Date',
    'Bed / Room',
    'Patient Name',
    'Patient Cohort',
    'Admission Date',
    'LOS',
    'Specialty',
    'Responsible Specialist',
    'Consultant (Ref.)',
    'Intial Assessment',
    'VTE DATA',
    'VTE Summary',
    'HandOver',
    'PrograssNotes',
    'OR Notes',
    'Medication Names',
    'Nutration',
    'Diagnosis',
    'Completed Papers',
    'Eligible Papers',
    'Compliance %',
    'Missing Docs',
  ];

  const rows: Record<string, string | number>[] = [];

  for (const snap of snapshots) {
    for (const rec of snap.coreInpatients) {
      const cohort = classifyPatientStayAge(rec, snap.date);
      const specAttr = extractPatientSpecialists(rec.documentationFields);
      const consultant = cleanEntityLabel(rec.treatingPhysicianName) || '—';
      const admDate = formatAdmissionDateDisplay(rec.admissionDateNormalized, rec.admissionDateRaw);

      let completed = 0;
      let eligible = 0;
      const missingList: string[] = [];
      const docStatuses: Record<string, string> = {};

      for (const fId of ALL_DOC_PAPER_IDS) {
        const ev = evaluateSingleBedField(rec, fId, snap.date, vteStartRule);
        const tabMeta = BED_FIELD_TABS.find((t) => t.id === fId);
        const label = fmtStatusLabel(ev.status, ev.dailyFreshness);
        docStatuses[fId] = label;

        if (SCORED_DOC_PAPER_IDS.includes(fId)) {
          if (ev.status !== 'not_applicable') {
            eligible++;
            if (ev.status === 'complete') {
              completed++;
            } else {
              missingList.push(`${tabMeta?.labelEn || fId} (${label})`);
            }
          }
        }
      }

      const resolvedSpec = resolveResponsibleSpecialist(rec, null, specAttr, {
        excludeDoneOnlySpecialists: missingList.length > 0,
      });

      rows.push({
        'Report Date': snap.date,
        'Bed / Room': rec.bedNumber || '—',
        'Patient Name': rec.patientName || '—',
        'Patient Cohort': fmtCohortLabel(cohort),
        'Admission Date': admDate,
        LOS: rec.sourceLos ?? '—',
        Specialty: cleanEntityLabel(rec.specialty) || 'Unspecified',
        'Responsible Specialist': resolvedSpec.name,
        'Consultant (Ref.)': consultant,
        'Intial Assessment': docStatuses.initial_assessment,
        'VTE DATA': docStatuses.vte_data,
        'VTE Summary': docStatuses.vte_summary,
        HandOver: docStatuses.handover,
        PrograssNotes: docStatuses.progress_notes,
        'OR Notes': docStatuses.or_notes,
        'Medication Names': docStatuses.medication_names,
        Nutration: docStatuses.nutrition,
        Diagnosis: docStatuses.diagnosis,
        'Completed Papers': completed,
        'Eligible Papers': eligible,
        'Compliance %': eligible > 0 ? `${((completed / eligible) * 100).toFixed(1)}%` : 'N/A',
        'Missing Docs': missingList.length > 0 ? missingList.join('; ') : 'All Complete',
      });
    }
  }

  return { name: sheetName, headers, rows };
}

function buildDailyMissingAlertsSheet(overview: OverviewAuditSummary): ExcelSheetSpec {
  const headers = [
    'Report Date',
    'Bed / Room',
    'Patient',
    'Patient Cohort',
    'Admission Date',
    'LOS',
    'Specialty',
    'Responsible Specialist',
    'Consultant (Ref.)',
    'Missing Count',
    'Status / Missing Daily Docs',
  ];

  const rows = overview.dailyAlerts.patientAlerts.map((p) => {
    const admDisplay = formatAdmissionDateDisplay(
      p.record.admissionDateNormalized,
      p.record.admissionDateRaw
    );
    return {
      'Report Date': overview.dailyAlerts.reportDate,
      'Bed / Room': p.bedNumber || '—',
      Patient: p.patientName || '—',
      'Patient Cohort': fmtCohortLabel(p.patientStayCohort),
      'Admission Date': admDisplay,
      LOS: p.los ?? '—',
      Specialty: p.specialty || 'Unspecified',
      'Responsible Specialist': p.responsibleSpecialist,
      'Consultant (Ref.)': p.consultantName || '—',
      'Missing Count': p.missingItems.length,
      'Status / Missing Daily Docs': p.missingItems
        .map((item) => {
          if (item.reason === 'outdated') {
            return `${item.labelEn}: Outdated (Last: ${item.lastUpdatedDate || 'N/A'})`;
          }
          return `${item.labelEn}: Never Written (Admitted: ${admDisplay} | Report: ${overview.dailyAlerts.reportDate})`;
        })
        .join(' | '),
    };
  });

  return { name: 'Daily Missing Alerts', headers, rows };
}

function buildSingleDocPaperSheet(rep: SingleFieldAuditReport): ExcelSheetSpec {
  const headers = [
    'Report Date',
    'Bed / Room',
    'Patient Name',
    'Patient Cohort',
    'Admission Date',
    'LOS',
    'Specialty',
    'Responsible Specialist',
    'Consultant (Ref.)',
    'Status',
    'Documentation Value',
    'Last Updated Date',
  ];

  const rows = rep.patientRows.map((row) => ({
    'Report Date': row.snapshotDate,
    'Bed / Room': row.record.bedNumber || '—',
    'Patient Name': row.record.patientName || '—',
    'Patient Cohort': fmtCohortLabel(row.patientStayCohort),
    'Admission Date': formatAdmissionDateDisplay(
      row.record.admissionDateNormalized,
      row.record.admissionDateRaw
    ),
    LOS: row.record.sourceLos ?? '—',
    Specialty: cleanEntityLabel(row.record.specialty) || 'Unspecified',
    'Responsible Specialist': row.documentingSpecialist,
    'Consultant (Ref.)': row.consultantName || '—',
    Status: fmtStatusLabel(row.status, row.evaluation.dailyFreshness),
    'Documentation Value':
      (row.displayValue || '').replace(/\s+/g, ' ').trim().slice(0, 500) || '—',
    'Last Updated Date':
      row.evaluation.lastUpdatedDate ||
      row.evaluation.extractedTimestamp ||
      (row.status === 'blank' ? 'Never Written' : '—'),
  }));

  return { name: rep.field.labelEn, headers, rows };
}

function buildDepartmentAnalysisSheet(
  overview: OverviewAuditSummary,
  periodLabel: string
): ExcelSheetSpec {
  const headers = [
    'Specialty / Department',
    'Period / Date',
    'Patients (n)',
    'Total Papers (Done / Eligible)',
    'Completed Papers',
    'Eligible Papers',
    'Missing Papers',
    'Overall %',
    'Excl. New (<24h) %',
    'Intial Assessment (Done/Elig)',
    'VTE DATA (Done/Elig)',
    'VTE Summary (Done/Elig)',
    'HandOver (Done/Elig)',
    'PrograssNotes (Done/Elig)',
    'OR Notes (Done/Elig)',
    'Medication Names (Done/Elig)',
    'Nutration (Done/Elig)',
    'Diagnosis (Done/Elig)',
    'Avg LOS',
    'Elite ALOS',
    'LOS Variance',
    'LOS Outliers',
    'Copy-Paste Rate %',
    'Compatibility Alerts',
    'Top Specialist',
    'Lowest Specialist',
  ];

  const ratio = (c: number, e: number) => (e > 0 ? `${c}/${e}` : 'N/A');

  const rows = overview.specialtyMatrix.map((row) => ({
    'Specialty / Department': row.specialty,
    'Period / Date': periodLabel,
    'Patients (n)': row.patientCount,
    'Total Papers (Done / Eligible)': `${row.completeDocs}/${row.eligibleDocs}`,
    'Completed Papers': row.completeDocs,
    'Eligible Papers': row.eligibleDocs,
    'Missing Papers': row.blankChecks,
    'Overall %': `${row.overallPct.toFixed(1)}%`,
    'Excl. New (<24h) %': fmtPct(row.overallPctExclNew),
    'Intial Assessment (Done/Elig)': ratio(
      row.perDocCounts.initial_assessment.complete,
      row.perDocCounts.initial_assessment.eligible
    ),
    'VTE DATA (Done/Elig)': ratio(
      row.perDocCounts.vte_data.complete,
      row.perDocCounts.vte_data.eligible
    ),
    'VTE Summary (Done/Elig)': ratio(
      row.perDocCounts.vte_summary.complete,
      row.perDocCounts.vte_summary.eligible
    ),
    'HandOver (Done/Elig)': ratio(
      row.perDocCounts.handover.complete,
      row.perDocCounts.handover.eligible
    ),
    'PrograssNotes (Done/Elig)': ratio(
      row.perDocCounts.progress_notes.complete,
      row.perDocCounts.progress_notes.eligible
    ),
    'OR Notes (Done/Elig)': ratio(
      row.perDocCounts.or_notes.complete,
      row.perDocCounts.or_notes.eligible
    ),
    'Medication Names (Done/Elig)': ratio(
      row.perDocCounts.medication_names.complete,
      row.perDocCounts.medication_names.eligible
    ),
    'Nutration (Done/Elig)': ratio(
      row.perDocCounts.nutrition.complete,
      row.perDocCounts.nutrition.eligible
    ),
    'Diagnosis (Done/Elig)': ratio(
      row.perDocCounts.diagnosis.complete,
      row.perDocCounts.diagnosis.eligible
    ),
    'Avg LOS': row.avgLos !== null ? row.avgLos : '—',
    'Elite ALOS': row.avgEliteAlos !== null ? row.avgEliteAlos : '—',
    'LOS Variance': row.losVariance !== null ? row.losVariance : '—',
    'LOS Outliers': row.losOutliersCount,
    'Copy-Paste Rate %': fmtPct(row.copyPasteRatePct),
    'Compatibility Alerts': row.compatibilityFlagsCount,
    'Top Specialist': row.topSpecialist
      ? `${row.topSpecialist.name} (${row.topSpecialist.compliancePct.toFixed(1)}%)`
      : '—',
    'Lowest Specialist': row.lowestSpecialist
      ? `${row.lowestSpecialist.name} (${row.lowestSpecialist.compliancePct.toFixed(1)}%)`
      : '—',
  }));

  return { name: 'Department Analysis', headers, rows };
}

function buildDoctorAppraisalSheet(
  overview: OverviewAuditSummary,
  periodLabel: string,
  sheetName = 'Doctor Appraisal'
): ExcelSheetSpec {
  const headers = [
    'Responsible Specialist',
    'Specialties',
    'Period / Date',
    'Days Active',
    'Patients (n)',
    'Total Papers (Eligible)',
    'Completed Papers',
    'Missing Papers',
    'Compliance %',
    'Excl. New (<24h) %',
    'Intial Assessment (Done/Elig)',
    'VTE DATA (Done/Elig)',
    'VTE Summary (Done/Elig)',
    'HandOver (Done/Elig)',
    'PrograssNotes (Done/Elig)',
    'OR Notes (Done/Elig)',
    'Medication Names (Done/Elig)',
    'Nutration (Done/Elig)',
    'Diagnosis (Done/Elig)',
    'Intial Assessment Done',
    'VTE DATA Done',
    'VTE Summary Done',
    'HandOver Done',
    'PrograssNotes Done',
    'OR Notes Done',
    'Medication Names Done',
    'Nutration Done',
    'Diagnosis Done',
    'Copied Notes',
    'Compatibility Alerts',
    'Appraisal (5★)',
  ];

  const ratio = (c: number, e: number) => (e > 0 ? `${c}/${e}` : '0/0');

  const rows = overview.specialistPerformance.map((sp) => ({
    'Responsible Specialist': sp.name,
    Specialties: sp.specialties.join(' / '),
    'Period / Date': periodLabel,
    'Days Active': sp.daysActive,
    'Patients (n)': sp.patientCount,
    'Total Papers (Eligible)': sp.eligibleDocs,
    'Completed Papers': sp.completeDocs,
    'Missing Papers': sp.blankDocs,
    'Compliance %': fmtPct(sp.compliancePct),
    'Excl. New (<24h) %': fmtPct(sp.compliancePctExclNew),
    'Intial Assessment (Done/Elig)': ratio(
      sp.perDoc.initial_assessment.complete,
      sp.perDoc.initial_assessment.eligible
    ),
    'VTE DATA (Done/Elig)': ratio(sp.perDoc.vte_data.complete, sp.perDoc.vte_data.eligible),
    'VTE Summary (Done/Elig)': ratio(
      sp.perDoc.vte_summary.complete,
      sp.perDoc.vte_summary.eligible
    ),
    'HandOver (Done/Elig)': ratio(sp.perDoc.handover.complete, sp.perDoc.handover.eligible),
    'PrograssNotes (Done/Elig)': ratio(
      sp.perDoc.progress_notes.complete,
      sp.perDoc.progress_notes.eligible
    ),
    'OR Notes (Done/Elig)': ratio(sp.perDoc.or_notes.complete, sp.perDoc.or_notes.eligible),
    'Medication Names (Done/Elig)': ratio(
      sp.perDoc.medication_names.complete,
      sp.perDoc.medication_names.eligible
    ),
    'Nutration (Done/Elig)': ratio(sp.perDoc.nutrition.complete, sp.perDoc.nutrition.eligible),
    'Diagnosis (Done/Elig)': ratio(sp.perDoc.diagnosis.complete, sp.perDoc.diagnosis.eligible),
    'Intial Assessment Done': sp.perDoc.initial_assessment.complete,
    'VTE DATA Done': sp.perDoc.vte_data.complete,
    'VTE Summary Done': sp.perDoc.vte_summary.complete,
    'HandOver Done': sp.perDoc.handover.complete,
    'PrograssNotes Done': sp.perDoc.progress_notes.complete,
    'OR Notes Done': sp.perDoc.or_notes.complete,
    'Medication Names Done': sp.perDoc.medication_names.complete,
    'Nutration Done': sp.perDoc.nutrition.complete,
    'Diagnosis Done': sp.perDoc.diagnosis.complete,
    'Copied Notes': sp.copiedNotesCount,
    'Compatibility Alerts': sp.compatibilityFlagsCount,
    'Appraisal (5★)': sp.appraisalScore.toFixed(1),
  }));

  return { name: sheetName, headers, rows };
}

export function exportAllAuditSheetsExcel(params: {
  overview: OverviewAuditSummary;
  snapshotsInScope: DailyBedSnapshot[];
  allDailySummaries: DailyCloudSnapshotSummary[];
  selectedDates: string[];
  vteStartRule: VteStartRule;
  lang: Language;
}): void {
  const { overview, snapshotsInScope, allDailySummaries, selectedDates, vteStartRule } = params;
  const periodLabel =
    overview.datesCovered.length > 1
      ? `${overview.datesCovered[overview.datesCovered.length - 1]} to ${overview.datesCovered[0]}`
      : overview.todayDate;

  const sheets: ExcelSheetSpec[] = [
    buildCollectiveSummarySheet(overview),
    buildDailySheetsSummarySheet(allDailySummaries, selectedDates, vteStartRule),
    buildAdmittedPatientsSheet(snapshotsInScope, vteStartRule, 'All Admitted Patients'),
    buildDailyMissingAlertsSheet(overview),
    ...ALL_DOC_PAPER_IDS.map((fId) => buildSingleDocPaperSheet(overview.docReports[fId])),
    buildDepartmentAnalysisSheet(overview, periodLabel),
    buildDoctorAppraisalSheet(overview, periodLabel, 'Doctor Appraisal'),
  ];

  const fileTag =
    overview.datesCovered.length > 1
      ? `${overview.datesCovered[overview.datesCovered.length - 1]}_to_${overview.datesCovered[0]}`
      : overview.todayDate;
  exportWorkbookToExcel(sheets, `ELITEComply_All_Audit_Sheets_${fileTag}.xlsx`);
}

export function exportDoctorAnalysisExcel(params: {
  overview: OverviewAuditSummary;
  snapshotsInScope: DailyBedSnapshot[];
  periodLabel: string;
  vteStartRule: VteStartRule;
}): void {
  const { overview, snapshotsInScope, periodLabel, vteStartRule } = params;

  const sheets: ExcelSheetSpec[] = [
    buildDoctorAppraisalSheet(overview, periodLabel, 'All Doctors Summary'),
    buildAdmittedPatientsSheet(snapshotsInScope, vteStartRule, 'All Doctors Patient Sheets'),
    buildCollectiveSummarySheet(overview),
  ];

  const safeTag = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  exportWorkbookToExcel(sheets, `ELITEComply_Doctors_Analysis_${safeTag}.xlsx`);
}

export function exportDepartmentAnalysisExcel(params: {
  overview: OverviewAuditSummary;
  snapshotsInScope: DailyBedSnapshot[];
  periodLabel: string;
  vteStartRule: VteStartRule;
}): void {
  const { overview, snapshotsInScope, periodLabel, vteStartRule } = params;

  const sheets: ExcelSheetSpec[] = [
    buildDepartmentAnalysisSheet(overview, periodLabel),
    buildDoctorAppraisalSheet(overview, periodLabel, 'All Doctors Summary'),
    buildAdmittedPatientsSheet(snapshotsInScope, vteStartRule, 'All Patient Sheets'),
  ];

  const safeTag = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  exportWorkbookToExcel(sheets, `ELITEComply_Departments_Analysis_${safeTag}.xlsx`);
}
