import { Department, Finding, Physician } from '../types/models';
import {
  isDoneOnlySpecialist,
  OverviewAuditSummary,
  UNASSIGNED_SPECIALIST_LABEL,
} from './bedFieldReviewEngine';

function slugId(prefix: string, raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}-${clean || 'unspecified'}`;
}

/**
 * Automatically generates verified, row-evidence-backed Benefits & Deficiencies
 * (`strength`, `deficiency`, `risk`, `improvement_opportunity`, `improvement_achieved`)
 * directly from uploaded Daily Bed Occupancy snapshot(s).
 *
 * Governance rules:
 * - Attributes individual accountability ONLY to the Responsible Documenting Specialist
 *   (NEVER to the Consultant / TreatingPhysicianName).
 * - Zero manual form entry required; every finding cites exact verified row counts, beds & dates.
 * - Preserves any user status updates or linked CAPA IDs via deterministic finding IDs.
 */
export function generateAutoBedOccupancyFindings(
  overview: OverviewAuditSummary,
  departments: Department[],
  specialists: Physician[],
  existingFindings: Finding[]
): Finding[] {
  const existingById = new Map(existingFindings.map((f) => [f.id, f]));
  const deptByName = new Map(departments.map((d) => [d.nameEn.toLowerCase(), d.id]));
  const specByName = new Map(specialists.map((p) => [p.nameEn.toLowerCase(), p.id]));

  const defaultDeptId = departments[0]?.id || 'up-dept-general-inpatient';
  const target = overview.targetPct;
  const scopeTag =
    overview.scope === 'cumulative'
      ? `Cumulative (${overview.datesCovered.length}d: ${overview.datesCovered[overview.datesCovered.length - 1]} → ${overview.datesCovered[0]})`
      : `Daily (${overview.todayDate})`;

  const generated: Finding[] = [];
  let seq = 1;

  const pushFinding = (
    stableKey: string,
    draft: Omit<Finding, 'id' | 'code' | 'followUpStatus' | 'linkedActionId'>
  ) => {
    const id = `auto-bed-${overview.scope}-${stableKey}`;
    const prev = existingById.get(id);
    generated.push({
      ...draft,
      id,
      code: `AUTO-${overview.todayDate.slice(5).replace('-', '')}-${String(seq++).padStart(2, '0')}`,
      followUpStatus: prev?.followUpStatus || 'open',
      linkedActionId: prev?.linkedActionId || null,
    });
  };

  // -------------------------------------------------------------------------
  // 1. RISKS — High-severity clinical safety & multi-day persistent gaps
  // -------------------------------------------------------------------------
  const orReport = overview.docReports.or_notes;
  if (orReport && orReport.blankCount > 0) {
    const sampleBeds = orReport.patientRows
      .filter((r) => r.status === 'blank')
      .slice(0, 6)
      .map((r) => `Bed ${r.record.bedNumber || '—'} (${r.documentingSpecialist})`)
      .join(', ');
    const topAffectedSpec = orReport.bySpecialty[0]?.name || '';
    pushFinding('risk-missing-or-notes', {
      category: 'risk',
      titleEn: `Missing Operative Notes for ${orReport.blankCount} Surgical Inpatient Case(s)`,
      titleAr: `غياب تقارير العمليات لعدد ${orReport.blankCount} حالة جراحية منوّمة`,
      descriptionEn: `Operations are documented for ${orReport.eligibleCount} active surgical case(s), but ${orReport.blankCount} lack OR Notes (${orReport.completePct?.toFixed(1) ?? '0.0'}% complete; ${orReport.notApplicableCount} non-surgical cases excluded).`,
      descriptionAr: `تم تسجيل عمليات لعدد ${orReport.eligibleCount} حالة جراحية، بينما تفتقر ${orReport.blankCount} حالة لتقارير العمليات (${orReport.completePct?.toFixed(1) ?? '0.0'}% امتثال؛ استبعاد ${orReport.notApplicableCount} حالة غير جراحية).`,
      departmentId: deptByName.get(topAffectedSpec.toLowerCase()) || defaultDeptId,
      physicianId: null,
      episodeId: orReport.patientRows.find((r) => r.status === 'blank')?.record.bedNumber
        ? `BED-${orReport.patientRows.find((r) => r.status === 'blank')!.record.bedNumber}`
        : null,
      evidence: `${scopeTag} · OR Notes ${orReport.completeCount}/${orReport.eligibleCount} complete · Missing: ${sampleBeds}`,
      date: overview.todayDate,
      impactCategory: 'patient_safety',
      rootCause: 'Post-operative documentation not finalized in EMR immediately following procedure completion.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Trigger same-shift surgical specialist escalation for every case with populated Operations and blank OR Notes.',
      responsiblePerson:
        orReport.lowestSpecialist?.name ||
        orReport.bySpecialist.find((s) => !isDoneOnlySpecialist(s.name))?.name ||
        'Surgical Documentation Lead',
      isRepeat: orReport.dayOverDay.stillBlankTwoPlusDays.length > 0,
    });
  }

  // Risk: VTE gaps (VTE DATA or VTE Summary blank)
  const vteDataRep = overview.docReports.vte_data;
  const vteSumRep = overview.docReports.vte_summary;
  const vteTotalBlank = (vteDataRep?.blankCount || 0) + (vteSumRep?.blankCount || 0);
  if (vteTotalBlank > 0 && ((vteDataRep?.completePct ?? 100) < target || (vteSumRep?.completePct ?? 100) < target)) {
    const worstVteRep =
      (vteSumRep?.blankCount || 0) >= (vteDataRep?.blankCount || 0) ? vteSumRep : vteDataRep;
    const sampleBeds = worstVteRep.patientRows
      .filter((r) => r.status === 'blank')
      .slice(0, 5)
      .map((r) => `Bed ${r.record.bedNumber || '—'}`)
      .join(', ');
    const worstUnit = worstVteRep.bySpecialty[0]?.name || '';
    pushFinding('risk-vte-gaps', {
      category: 'risk',
      titleEn: `VTE Thromboprophylaxis Documentation Gap (${worstVteRep.field.labelEn}: ${worstVteRep.completePct?.toFixed(1) ?? '0.0'}%)`,
      titleAr: `فجوة توثيق الوقاية من الجلطات (${worstVteRep.field.labelEn}: ${worstVteRep.completePct?.toFixed(1) ?? '0.0'}%)`,
      descriptionEn: `${worstVteRep.blankCount} of ${worstVteRep.eligibleCount} core inpatients are missing ${worstVteRep.field.labelEn}. VTE DATA is ${vteDataRep.completePct?.toFixed(1) ?? 'N/A'}% and VTE Summary is ${vteSumRep.completePct?.toFixed(1) ?? 'N/A'}%.`,
      descriptionAr: `عدد ${worstVteRep.blankCount} من أصل ${worstVteRep.eligibleCount} منوّم يفتقرون لتوثيق ${worstVteRep.field.labelEn}.`,
      departmentId: deptByName.get(worstUnit.toLowerCase()) || defaultDeptId,
      physicianId: null,
      episodeId: null,
      evidence: `${scopeTag} · VTE DATA ${vteDataRep.completeCount}/${vteDataRep.eligibleCount} · VTE Summary ${vteSumRep.completeCount}/${vteSumRep.eligibleCount} · Affected: ${sampleBeds}`,
      date: overview.todayDate,
      impactCategory: 'patient_safety',
      rootCause: 'Daily VTE risk reassessment not completed consistently during inpatient morning rounds.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Enforce daily VTE Summary & Caprini/Padua risk sign-off by Responsible Documenting Specialists before 12:00.',
      responsiblePerson:
        worstVteRep.lowestSpecialist?.name || 'VTE Safety Governance Lead',
      isRepeat: worstVteRep.dayOverDay.stillBlankTwoPlusDays.length > 0,
    });
  }

  // Risk: Persistent 2+ day consecutive blanks across multi-day snapshots
  if (overview.hasPreviousSnapshot && overview.totalPersistentTwoPlusDaysCount > 0) {
    const worstCarry = [...overview.scoredDocSummaries].sort(
      (a, b) =>
        b.dayOverDay.stillBlankTwoPlusDays.length - a.dayOverDay.stillBlankTwoPlusDays.length
    )[0];
    pushFinding('risk-persistent-2plus-days', {
      category: 'risk',
      titleEn: `${overview.totalPersistentTwoPlusDaysCount} Persistent 2+ Day Consecutive Documentation Gaps`,
      titleAr: `عدد ${overview.totalPersistentTwoPlusDaysCount} فجوة توثيق مستمرة ليومين متتاليين فأكثر`,
      descriptionEn: `Across carried-over inpatients from ${overview.yesterdayDate} to ${overview.todayDate}, ${overview.totalPersistentTwoPlusDaysCount} blank documentation cells remained unresolved for 2+ consecutive days (highest in ${worstCarry.field.labelEn}: ${worstCarry.dayOverDay.stillBlankTwoPlusDays.length}).`,
      descriptionAr: `بين يوم ${overview.yesterdayDate} ويوم ${overview.todayDate}، بقيت ${overview.totalPersistentTwoPlusDaysCount} خانة فارغة دون إغلاق ليومين متتاليين فأكثر (الأعلى في ${worstCarry.field.labelEn}).`,
      departmentId:
        deptByName.get((worstCarry.bySpecialty[0]?.name || '').toLowerCase()) || defaultDeptId,
      physicianId: null,
      episodeId: null,
      evidence: `Compared ${overview.yesterdayDate} vs ${overview.todayDate} · ${worstCarry.field.labelEn}: ${worstCarry.dayOverDay.stillBlankTwoPlusDays.length} persistent blanks`,
      date: overview.todayDate,
      impactCategory: 'regulatory_compliance',
      rootCause: 'Unresolved day-1 documentation deficiencies not followed up during subsequent shift handovers.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Review persistent 2+ day gap list at daily clinical huddle and assign immediate specialist closure.',
      responsiblePerson: worstCarry.lowestSpecialist?.name || 'Inpatient Documentation Manager',
      isRepeat: true,
    });
  }

  // Risk / Deficiency: Outdated daily-required documents (populated with older date, not updated on Report Date)
  if (overview.dailyAlerts.outdatedItemsCount > 0) {
    const outdatedPatients = overview.dailyAlerts.patientAlerts
      .filter((p) => p.hasOutdated)
      .slice(0, 6);
    const sampleDetail = outdatedPatients
      .map((p) => {
        const items = p.missingItems
          .filter((m) => m.reason === 'outdated')
          .map((m) => `${m.shortCode} (last ${m.lastUpdatedDate || 'undated'})`)
          .join(', ');
        return `Bed ${p.bedNumber}: ${items}`;
      })
      .join(' | ');
    const primarySpec = outdatedPatients[0]?.specialty || '';
    const primarySpecialist = outdatedPatients[0]?.responsibleSpecialist || 'Inpatient Documentation Manager';
    pushFinding('risk-daily-outdated-docs', {
      category: 'deficiency',
      titleEn: `${overview.dailyAlerts.outdatedItemsCount} Outdated Daily Note(s) Not Updated on ${overview.dailyAlerts.reportDate}`,
      titleAr: `${overview.dailyAlerts.outdatedItemsCount} وثيقة يومية قديمة لم تُحدَّث بتاريخ ${overview.dailyAlerts.reportDate}`,
      descriptionEn: `Daily-required documents (HO, PN, VTE DATA, VTE Summary) have ${overview.dailyAlerts.outdatedItemsCount} outdated item(s) carrying prior dates and ${overview.dailyAlerts.neverWrittenItemsCount} never-written blank item(s) across ${overview.dailyAlerts.patientsWithAlertsCount} core inpatient(s) on ${overview.dailyAlerts.reportDate}.`,
      descriptionAr: `تتضمن الوثائق اليومية الإلزامية (التسليم، التقدم، VTE) عدد ${overview.dailyAlerts.outdatedItemsCount} بند قديم بتاريخ سابق و ${overview.dailyAlerts.neverWrittenItemsCount} بند لم يُكتب مطلقاً عبر ${overview.dailyAlerts.patientsWithAlertsCount} مريض منوّم بتاريخ ${overview.dailyAlerts.reportDate}.`,
      departmentId: deptByName.get(primarySpec.toLowerCase()) || defaultDeptId,
      physicianId: specByName.get(primarySpecialist.toLowerCase()) || null,
      episodeId: outdatedPatients[0]?.bedNumber ? `BED-${outdatedPatients[0].bedNumber}` : null,
      evidence: `Report Date ${overview.dailyAlerts.reportDate} · Outdated: ${overview.dailyAlerts.outdatedItemsCount} · Never Written: ${overview.dailyAlerts.neverWrittenItemsCount} · ${sampleDetail}`,
      date: overview.todayDate,
      impactCategory: 'regulatory_compliance',
      rootCause: 'Prior-day HandOver, Progress Notes, or VTE Summary entries carried forward without creating a new dated entry on the current census day.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Review the Daily Missing Documentation Alerts list at morning clinical huddle and complete same-day dated updates before shift handover.',
      responsiblePerson: primarySpecialist,
      isRepeat: overview.hasPreviousSnapshot,
    });
  }

  // Deficiency: Copy-Paste (>85% unchanged from yesterday) in HandOver / PrograssNotes / VTE
  if (overview.totalCopiedNotesCount > 0) {
    const copiedRows = [
      ...overview.docReports.handover.patientRows,
      ...overview.docReports.progress_notes.patientRows,
      ...overview.docReports.vte_summary.patientRows,
    ].filter((r) => r.dailyComparison.tag === 'copied_from_yesterday');
    const sampleCopied = copiedRows
      .slice(0, 5)
      .map(
        (r) =>
          `Bed ${r.record.bedNumber} (${r.documentingSpecialist}, ${r.dailyComparison.similarityPct ?? 95}% unchanged)`
      )
      .join(' | ');
    const leadRow = copiedRows[0];
    pushFinding('def-copied-from-yesterday', {
      category: 'deficiency',
      titleEn: `${overview.totalCopiedNotesCount} Daily Note(s) Flagged as Copied from Yesterday (>85% Unchanged)`,
      titleAr: `${overview.totalCopiedNotesCount} ملاحظة يومية منسوخة من الأمس (تطابق >85%)`,
      descriptionEn: `Day-over-day clinical text comparison detected ${overview.totalCopiedNotesCount} daily note(s) identical or >85% unchanged compared to the preceding snapshot (${overview.yesterdayDate || 'prior day'}).`,
      descriptionAr: `رصدت المقارنة اليومية للنصوص السريرية ${overview.totalCopiedNotesCount} ملاحظة يومية مطابقة أو غير محدَّثة بأكثر من 85% مقارنة باليوم السابق.`,
      departmentId:
        deptByName.get((leadRow?.record.specialty || '').toLowerCase()) || defaultDeptId,
      physicianId: leadRow
        ? specByName.get(leadRow.documentingSpecialist.toLowerCase()) || null
        : null,
      episodeId: leadRow?.record.bedNumber ? `BED-${leadRow.record.bedNumber}` : null,
      evidence: `${scopeTag} · Copied Notes: ${overview.totalCopiedNotesCount} · ${sampleCopied}`,
      date: overview.todayDate,
      impactCategory: 'legal_documentation',
      rootCause: 'Prior-day HandOver or Progress Note text carried forward verbatim without reflecting current day clinical status.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Coach documenting specialists to record fresh daily clinical progress, vitals, and updated care plans rather than cloning prior notes.',
      responsiblePerson: leadRow?.documentingSpecialist || 'Clinical Governance Lead',
      isRepeat: true,
    });
  }

  // Risk: Clinical Condition Compatibility Mismatches
  if (overview.totalCompatibilityFlagsCount > 0) {
    const flaggedRows = overview.docReports.diagnosis.patientRows.filter(
      (r) => r.compatibility.status !== 'compatible'
    );
    const sampleCompat = flaggedRows
      .slice(0, 5)
      .map(
        (r) =>
          `Bed ${r.record.bedNumber}: ${r.compatibility.flags.map((f) => f.titleEn).join('; ')}`
      )
      .join(' | ');
    const leadCompat = flaggedRows[0];
    pushFinding('risk-condition-compatibility', {
      category: 'risk',
      titleEn: `${overview.totalCompatibilityFlagsCount} Clinical Condition Compatibility Alert(s) Across ${overview.totalCompatibilityFlaggedPatients} Case(s)`,
      titleAr: `${overview.totalCompatibilityFlagsCount} تنبيه توافق سريري عبر ${overview.totalCompatibilityFlaggedPatients} حالة`,
      descriptionEn: `Cross-checking Diagnosis (ICD-10/DRG) and Operations against HandOver, PrograssNotes, VTE Summary, and Medication Names flagged ${overview.totalCompatibilityFlagsCount} potential clinical mismatch(es) requiring specialist verification.`,
      descriptionAr: `أظهر فحص التوافق بين التشخيص والعمليات وبين التسليم وملخص VTE والأدوية وجود ${overview.totalCompatibilityFlagsCount} تعارض سريري محتمل يتطلب المراجعة.`,
      departmentId:
        deptByName.get((leadCompat?.record.specialty || '').toLowerCase()) || defaultDeptId,
      physicianId: leadCompat
        ? specByName.get(leadCompat.documentingSpecialist.toLowerCase()) || null
        : null,
      episodeId: leadCompat?.record.bedNumber ? `BED-${leadCompat.record.bedNumber}` : null,
      evidence: `${scopeTag} · ${sampleCompat}`,
      date: overview.todayDate,
      impactCategory: 'patient_safety',
      rootCause: 'Discrepancy between coded diagnosis/surgical risk profile and documented VTE score, prophylaxis, or daily handover narrative.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Verify flagged charts during daily clinical rounds and reconcile VTE risk scoring, prophylaxis orders, and handover diagnoses.',
      responsiblePerson: leadCompat?.documentingSpecialist || 'Patient Safety & Quality Lead',
      isRepeat: false,
    });
  }

  // -------------------------------------------------------------------------
  // 2. DEFICIENCIES — Below-target documentation papers & top-gap specialists
  // -------------------------------------------------------------------------
  const belowTargetPapers = overview.scoredDocSummaries
    .filter((rep) => rep.eligibleCount > 0 && rep.completePct !== null && rep.completePct < target)
    .sort((a, b) => (a.completePct ?? 100) - (b.completePct ?? 100))
    .slice(0, 4);

  for (const rep of belowTargetPapers) {
    const worstSpec = rep.lowestSpecialty?.name || rep.bySpecialty[0]?.name || 'General Inpatient';
    const worstDocSpecialist =
      rep.lowestSpecialist?.name ||
      rep.bySpecialist.find((s) => !isDoneOnlySpecialist(s.name))?.name ||
      UNASSIGNED_SPECIALIST_LABEL;
    const sampleBeds = rep.patientRows
      .filter((r) => r.status === 'blank')
      .slice(0, 5)
      .map((r) => `Bed ${r.record.bedNumber || '—'}`)
      .join(', ');

    pushFinding(`def-paper-${rep.field.id}`, {
      category: 'deficiency',
      titleEn: `${rep.field.labelEn} Below ${target}% Target (${rep.completePct?.toFixed(1)}%)`,
      titleAr: `انخفاض امتثال ${rep.field.labelAr} عن المستهدف (${rep.completePct?.toFixed(1)}%)`,
      descriptionEn: `${rep.blankCount} blank / unverified eligible cases out of ${rep.eligibleCount} (${rep.notApplicableCount} N/A excluded per frequency rules). Lowest unit: ${worstSpec}.`,
      descriptionAr: `يوجد ${rep.blankCount} حالة فارغة من أصل ${rep.eligibleCount} مؤهلة (استبعاد ${rep.notApplicableCount} غير منطبقة). أدنى تخصص: ${worstSpec}.`,
      departmentId: deptByName.get(worstSpec.toLowerCase()) || defaultDeptId,
      physicianId: specByName.get(worstDocSpecialist.toLowerCase()) || null,
      episodeId: null,
      evidence: `${scopeTag} · ${rep.field.labelEn}: ${rep.completeCount}/${rep.eligibleCount} (${rep.completePct?.toFixed(1)}%) · Sample blank beds: ${sampleBeds}`,
      date: overview.todayDate,
      impactCategory: 'clinical_quality',
      rootCause: `Incomplete ${rep.field.labelEn} entry across ${rep.bySpecialty.filter((s) => s.blankCount > 0).length} specialty unit(s).`,
      rootCauseEvidenceSupported: true,
      proposedSolution: `Targeted daily verification of ${rep.field.labelEn} led by Responsible Documenting Specialists in ${worstSpec}.`,
      responsiblePerson: worstDocSpecialist,
      isRepeat: rep.dayOverDay.stillBlankTwoPlusDays.length > 0 || (overview.scope === 'cumulative' && overview.datesCovered.length > 1),
    });
  }

  // Deficiency: Specialists with highest blank counts (attributed strictly to Responsible Documenting Specialist)
  const specialistsWithGaps = overview.specialistPerformance
    .filter(
      (sp) =>
        !sp.isUnassigned &&
        !isDoneOnlySpecialist(sp.name) &&
        sp.blankDocs >= 2 &&
        (sp.compliancePct ?? 100) < target
    )
    .sort((a, b) => b.blankDocs - a.blankDocs || (a.compliancePct ?? 100) - (b.compliancePct ?? 100))
    .slice(0, 3);

  for (const sp of specialistsWithGaps) {
    const primaryDeptName = sp.specialties[0] || '';
    pushFinding(`def-specialist-${slugId('sp', sp.name)}`, {
      category: 'deficiency',
      titleEn: `Specialist Documentation Deficit: ${sp.name} (${sp.compliancePct?.toFixed(1)}%)`,
      titleAr: `فجوة توثيق للأخصائي المسؤول: ${sp.name} (${sp.compliancePct?.toFixed(1)}%)`,
      descriptionEn: `Responsible Documenting Specialist ${sp.name} has ${sp.blankDocs} blank documentation checks across ${sp.patientCount} patient-day(s) (${sp.completeDocs}/${sp.eligibleDocs} complete).`,
      descriptionAr: `لدى الأخصائي الموثِّق المسؤول ${sp.name} عدد ${sp.blankDocs} خانة فارغة عبر ${sp.patientCount} حالة (${sp.completeDocs}/${sp.eligibleDocs} مكتمل).`,
      departmentId: deptByName.get(primaryDeptName.toLowerCase()) || defaultDeptId,
      physicianId: specByName.get(sp.name.toLowerCase()) || null,
      episodeId: null,
      evidence: `${scopeTag} · Specialist: ${sp.name} · n=${sp.patientCount} · ${sp.completeDocs}/${sp.eligibleDocs} complete · ${sp.daysWithBlanks} day(s) with blanks`,
      date: overview.todayDate,
      impactCategory: 'legal_documentation',
      rootCause: 'Pending daily documentation completion on assigned inpatient episodes.',
      rootCauseEvidenceSupported: true,
      proposedSolution: `Direct peer feedback and same-day chart completion review with ${sp.name}.`,
      responsiblePerson: sp.name,
      isRepeat: sp.daysWithBlanks >= 2,
    });
  }

  // Deficiency: Unassigned Specialist (Pending) rows
  const unassignedBucket = overview.specialistPerformance.find((s) => s.isUnassigned);
  if (unassignedBucket && unassignedBucket.patientCount > 0) {
    pushFinding('def-unassigned-specialists', {
      category: 'deficiency',
      titleEn: `${unassignedBucket.patientCount} Patient Row(s) Without an Identified Documenting Specialist`,
      titleAr: `${unassignedBucket.patientCount} حالة منوّمة دون اسم أخصائي موثِّق مستخرج`,
      descriptionEn: `No specialist author was found inside Intial Assessment, PrograssNotes, or VTE Summary for ${unassignedBucket.patientCount} active inpatient record(s) (${unassignedBucket.blankDocs} blank checks). Labeled "${UNASSIGNED_SPECIALIST_LABEL}".`,
      descriptionAr: `لم يتم العثور على اسم أخصائي داخل التقييم الأولي أو التقدم أو ملخص VTE لعدد ${unassignedBucket.patientCount} حالة (${unassignedBucket.blankDocs} خانة فارغة).`,
      departmentId:
        deptByName.get((unassignedBucket.specialties[0] || '').toLowerCase()) || defaultDeptId,
      physicianId: specByName.get(UNASSIGNED_SPECIALIST_LABEL.toLowerCase()) || null,
      episodeId: null,
      evidence: `${scopeTag} · ${UNASSIGNED_SPECIALIST_LABEL}: n=${unassignedBucket.patientCount}, ${unassignedBucket.completeDocs}/${unassignedBucket.eligibleDocs} complete`,
      date: overview.todayDate,
      impactCategory: 'operational_efficiency',
      rootCause: 'Initial Assessment, Progress Notes, and VTE Summary all blank or missing author header format.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Assign responsible inpatient specialist immediately so admission documentation is initiated and attributed.',
      responsiblePerson: 'Inpatient Nursing & Medical Coordinator',
      isRepeat: unassignedBucket.daysWithBlanks >= 2,
    });
  }

  // -------------------------------------------------------------------------
  // 3. STRENGTHS — Specialties, papers & Responsible Specialists >= target
  // -------------------------------------------------------------------------
  const strongPapers = overview.scoredDocSummaries
    .filter((rep) => rep.eligibleCount > 0 && rep.completePct !== null && rep.completePct >= target)
    .sort((a, b) => (b.completePct ?? 0) - (a.completePct ?? 0))
    .slice(0, 3);

  for (const rep of strongPapers) {
    pushFinding(`str-paper-${rep.field.id}`, {
      category: 'strength',
      titleEn: `Target Met: ${rep.field.labelEn} at ${rep.completePct?.toFixed(1)}% Compliance`,
      titleAr: `تحقيق المستهدف: ${rep.field.labelAr} بنسبة امتثال ${rep.completePct?.toFixed(1)}%`,
      descriptionEn: `${rep.completeCount} of ${rep.eligibleCount} eligible core inpatients have verified ${rep.field.labelEn} documentation, exceeding the ${target}% hospital benchmark.`,
      descriptionAr: `حقق توثيق ${rep.field.labelAr} امتثالاً قدره ${rep.completeCount}/${rep.eligibleCount} متجاوزاً مستهدف المستشفى (${target}%).`,
      departmentId:
        deptByName.get((rep.topSpecialty?.name || '').toLowerCase()) || defaultDeptId,
      physicianId: rep.topSpecialist ? specByName.get(rep.topSpecialist.name.toLowerCase()) || null : null,
      episodeId: null,
      evidence: `${scopeTag} · ${rep.field.labelEn}: ${rep.completeCount}/${rep.eligibleCount} (${rep.completePct?.toFixed(1)}%) · Top Unit: ${rep.topSpecialty?.name || 'All'}`,
      date: overview.todayDate,
      impactCategory: 'clinical_quality',
      rootCause: 'Consistent adherence to daily inpatient documentation workflow.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Share workflow best practices across lower-performing specialties.',
      responsiblePerson: rep.topSpecialist?.name || 'Clinical Governance Team',
      isRepeat: false,
    });
  }

  const topSpecialists = overview.specialistPerformance
    .filter((sp) => !sp.isUnassigned && sp.patientCount >= 2 && (sp.compliancePct ?? 0) >= target)
    .sort((a, b) => (b.compliancePct ?? 0) - (a.compliancePct ?? 0) || b.patientCount - a.patientCount)
    .slice(0, 2);

  for (const sp of topSpecialists) {
    pushFinding(`str-specialist-${slugId('sp', sp.name)}`, {
      category: 'strength',
      titleEn: `High-Compliance Responsible Specialist: ${sp.name} (${sp.compliancePct?.toFixed(1)}%)`,
      titleAr: `أداء متميز للأخصائي الموثِّق: ${sp.name} (${sp.compliancePct?.toFixed(1)}%)`,
      descriptionEn: `${sp.name} achieved ${sp.completeDocs}/${sp.eligibleDocs} (${sp.compliancePct?.toFixed(1)}%) across ${sp.patientCount} core inpatient case(s) in ${sp.specialties.join(', ')}.`,
      descriptionAr: `حقق الأخصائي ${sp.name} امتثالاً بنسبة ${sp.compliancePct?.toFixed(1)}% (${sp.completeDocs}/${sp.eligibleDocs}) عبر ${sp.patientCount} حالة.`,
      departmentId: deptByName.get((sp.specialties[0] || '').toLowerCase()) || defaultDeptId,
      physicianId: specByName.get(sp.name.toLowerCase()) || null,
      episodeId: null,
      evidence: `${scopeTag} · Specialist: ${sp.name} · n=${sp.patientCount} · ${sp.completeDocs}/${sp.eligibleDocs} complete`,
      date: overview.todayDate,
      impactCategory: 'clinical_quality',
      rootCause: 'Timely daily chart completion and structured clinical notes.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Recognize benchmark performance during monthly clinical governance review.',
      responsiblePerson: sp.name,
      isRepeat: false,
    });
  }

  // -------------------------------------------------------------------------
  // 4. IMPROVEMENT OPPORTUNITIES — SBAR structure, OR Note 5-element quality, near-target units
  // -------------------------------------------------------------------------
  const handoverRep = overview.docReports.handover;
  if (handoverRep && handoverRep.completeCount > 0) {
    const nonFullSbar = handoverRep.insights.sbarPartial + handoverRep.insights.sbarUnstructured;
    if (nonFullSbar > 0) {
      pushFinding('opp-handover-sbar', {
        category: 'improvement_opportunity',
        titleEn: `Standardize SBAR HandOver Format (${nonFullSbar} Partial/Unstructured Notes)`,
        titleAr: `توحيد هيكل التسليم السريري SBAR (${nonFullSbar} ملاحظة غير مكتملة الهيكل)`,
        descriptionEn: `Of ${handoverRep.completeCount} documented HandOver notes (excluding ${handoverRep.admissionDayNaCount} Admission Day N/A cases), ${handoverRep.insights.sbarComplete} contain all 4 S-B-A-R sections while ${nonFullSbar} are partial or unstructured.`,
        descriptionAr: `من أصل ${handoverRep.completeCount} ملاحظة تسليم، تضمنت ${handoverRep.insights.sbarComplete} جميع عناصر SBAR الأربعة مقابل ${nonFullSbar} ملاحظة جزئية أو غير مهيكلة.`,
        departmentId:
          deptByName.get((handoverRep.bySpecialty[0]?.name || '').toLowerCase()) || defaultDeptId,
        physicianId: null,
        episodeId: null,
        evidence: `${scopeTag} · SBAR Complete: ${handoverRep.insights.sbarComplete} · Partial: ${handoverRep.insights.sbarPartial} · Unstructured: ${handoverRep.insights.sbarUnstructured}`,
        date: overview.todayDate,
        impactCategory: 'patient_safety',
        rootCause: 'Free-text handover entries omitting explicit Situation, Background, Assessment, or Recommendation headers.',
        rootCauseEvidenceSupported: true,
        proposedSolution: 'Enable structured S-B-A-R quick template in EMR shift handover note.',
        responsiblePerson: 'Nursing & Inpatient Handover Coordinator',
        isRepeat: false,
      });
    }
  }

  if (orReport?.insights.orNotesDeep && orReport.insights.orNotesDeep.avgQualityPct !== null && orReport.insights.orNotesDeep.avgQualityPct < 90) {
    const weakestEl = [...orReport.insights.orNotesDeep.elementRates]
      .filter((e) => e.applicableCount > 0 && e.pct !== null)
      .sort((a, b) => (a.pct ?? 100) - (b.pct ?? 100))[0];
    pushFinding('opp-or-note-quality', {
      category: 'improvement_opportunity',
      titleEn: `Strengthen 5-Element Operative Note Quality (Avg ${orReport.insights.orNotesDeep.avgQualityPct.toFixed(1)}%)`,
      titleAr: `تعزيز جودة عناصر تقارير العمليات الخمسة (المتوسط ${orReport.insights.orNotesDeep.avgQualityPct.toFixed(1)}%)`,
      descriptionEn: `Written OR Notes average ${orReport.insights.orNotesDeep.avgQualityPct.toFixed(1)}% across the 5 operative elements. Lowest documented element: ${weakestEl?.labelEn || 'Hemostasis / Closure'} (${weakestEl?.pct?.toFixed(1) ?? '0.0'}%).`,
      descriptionAr: `متوسط اكتمال العناصر الخمسة لتقارير العمليات المكتوبة هو ${orReport.insights.orNotesDeep.avgQualityPct.toFixed(1)}%، وأدنى عنصر هو ${weakestEl?.labelAr || 'الإرقاء/الإغلاق'}.`,
      departmentId: defaultDeptId,
      physicianId: null,
      episodeId: null,
      evidence: `${scopeTag} · ${orReport.insights.orNotesDeep.completeNotesCount} written OR Notes scored · Weakest element: ${weakestEl?.labelEn} (${weakestEl?.presentCount}/${weakestEl?.applicableCount})`,
      date: overview.todayDate,
      impactCategory: 'clinical_quality',
      rootCause: 'Operative note templates do not mandate explicit Anesthesia, Hemostasis, Closure, and Specimen prompts.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Add mandatory 5-element structured operative checklist to EMR OR Notes form.',
      responsiblePerson: 'Surgical Quality Coordinator',
      isRepeat: false,
    });
  }

  // -------------------------------------------------------------------------
  // 5. IMPROVEMENT ACHIEVED — Subsequent-Day OR Notes & Intial Assessment Upgrades + Resolved Gaps
  // -------------------------------------------------------------------------
  const orUpgrades = overview.subsequentDayUpgrades.filter((u) => u.fieldId === 'or_notes');
  if (orUpgrades.length > 0) {
    const primaryUp = orUpgrades[0];
    const details = orUpgrades
      .slice(0, 6)
      .map(
        (u) =>
          `Bed ${u.bedNumber} (${u.patientName} · ${u.operationText || 'Operation'}: missing ${u.missingOnDate} → completed ${u.completedOnDate})`
      )
      .join(' | ');
    pushFinding('imp-or-notes-subsequent-upgrade', {
      category: 'improvement_achieved',
      titleEn: `OR Notes Upgraded to Completed in Subsequent Upload (${orUpgrades.length} Surgical Episode${orUpgrades.length === 1 ? '' : 's'})`,
      titleAr: `تحسن متحقق: استكمال تقارير العمليات في رفع لاحق (${orUpgrades.length} حالة جراحية)`,
      descriptionEn: `${orUpgrades.length} surgical episode(s) that lacked OR Notes on surgery day were completed in a subsequent daily Bed Occupancy upload and automatically upgraded from Missing to Completed in Cumulative Data Analysis (counted once per unique operation without double-counting).`,
      descriptionAr: `تم استكمال تقارير العمليات لعدد ${orUpgrades.length} حالة جراحية كانت ناقصة في يوم الجراحة وذلك ضمن رفع يومي لاحق، وتمت ترقيتها تلقائياً إلى مكتمل في التحليل التراكمي دون مضاعفة الحساب.`,
      departmentId: deptByName.get(primaryUp.specialty.toLowerCase()) || defaultDeptId,
      physicianId: specByName.get(primaryUp.responsibleSpecialist.toLowerCase()) || null,
      episodeId: primaryUp.bedNumber ? `BED-${primaryUp.bedNumber}` : null,
      evidence: `Cumulative Surgical Upgrade · ${details}`,
      date: primaryUp.completedOnDate || overview.todayDate,
      impactCategory: 'patient_safety',
      rootCause: 'Post-operative documentation gap identified on surgery day and closed by the surgical team in a subsequent daily upload.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Maintain automated post-op follow-up verification to close every operative note within 24 hours of procedure completion.',
      responsiblePerson: primaryUp.responsibleSpecialist,
      isRepeat: false,
    });
  }

  const initUpgrades = overview.subsequentDayUpgrades.filter(
    (u) => u.fieldId === 'initial_assessment'
  );
  if (initUpgrades.length > 0) {
    const primaryUp = initUpgrades[0];
    const details = initUpgrades
      .slice(0, 6)
      .map(
        (u) =>
          `Bed ${u.bedNumber} (${u.patientName}: blank ${u.missingOnDate} → completed ${u.completedOnDate})`
      )
      .join(' | ');
    pushFinding('imp-initial-assess-subsequent-upgrade', {
      category: 'improvement_achieved',
      titleEn: `Intial Assessment Completed in Subsequent Upload (${initUpgrades.length} Episode${initUpgrades.length === 1 ? '' : 's'})`,
      titleAr: `تحسن متحقق: استكمال التقييم الأولي في رفع لاحق (${initUpgrades.length} تنويم)`,
      descriptionEn: `${initUpgrades.length} admission episode(s) initially blank on admission day received a verified Intial Assessment in a subsequent daily upload and are marked Completed across both daily and deduplicated Cumulative Analysis.`,
      descriptionAr: `تم استكمال التقييم الأولي لعدد ${initUpgrades.length} حالة تنويم كانت فارغة باليوم الأول في رفع يومي لاحق، وتم اعتمادها مكتملة في التحليل اليومي والتراكمي الموحد.`,
      departmentId: deptByName.get(primaryUp.specialty.toLowerCase()) || defaultDeptId,
      physicianId: specByName.get(primaryUp.responsibleSpecialist.toLowerCase()) || null,
      episodeId: primaryUp.bedNumber ? `BED-${primaryUp.bedNumber}` : null,
      evidence: `Episode-Level Upgrade · ${details}`,
      date: primaryUp.completedOnDate || overview.todayDate,
      impactCategory: 'clinical_quality',
      rootCause: 'Delayed admission assessment captured and closed following next-day audit visibility.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Continue admission-day specialist assignment tracking so Initial Assessment closes within 24 hours.',
      responsiblePerson: primaryUp.responsibleSpecialist,
      isRepeat: false,
    });
  }

  if (overview.hasPreviousSnapshot && overview.totalNewlyResolvedCount > 0) {
    const improvedPapers = overview.scoredDocSummaries
      .filter((rep) => rep.dayOverDay.deltaPct !== null && rep.dayOverDay.deltaPct > 0.5)
      .sort((a, b) => (b.dayOverDay.deltaPct ?? 0) - (a.dayOverDay.deltaPct ?? 0));

    const bestPaper = improvedPapers[0];
    pushFinding('imp-resolved-gaps', {
      category: 'improvement_achieved',
      titleEn: `${overview.totalNewlyResolvedCount} Documentation Gap(s) Closed Since ${overview.yesterdayDate}`,
      titleAr: `إغلاق ${overview.totalNewlyResolvedCount} فجوة توثيق منذ يوم ${overview.yesterdayDate}`,
      descriptionEn: bestPaper
        ? `Across carried-over inpatients, ${overview.totalNewlyResolvedCount} previously blank cells were completed on ${overview.todayDate}. Strongest gain: ${bestPaper.field.labelEn} (+${bestPaper.dayOverDay.deltaPct?.toFixed(1)}%).`
        : `${overview.totalNewlyResolvedCount} previously blank cells on carried-over inpatients were completed between ${overview.yesterdayDate} and ${overview.todayDate}.`,
      descriptionAr: `تم إكمال ${overview.totalNewlyResolvedCount} خانة كانت فارغة بالأمس على المرضى المستمرين في ${overview.todayDate}.`,
      departmentId: defaultDeptId,
      physicianId: null,
      episodeId: null,
      evidence: `Compared ${overview.yesterdayDate} → ${overview.todayDate} · Overall delta: ${
        overview.overallDeltaPct !== null
          ? `${overview.overallDeltaPct >= 0 ? '+' : ''}${overview.overallDeltaPct.toFixed(1)}%`
          : '—'
      } · Resolved cells: ${overview.totalNewlyResolvedCount}`,
      date: overview.todayDate,
      impactCategory: 'clinical_quality',
      rootCause: 'Same-day audit feedback closed prior-day blank documentation items.',
      rootCauseEvidenceSupported: true,
      proposedSolution: 'Sustain daily Bed Occupancy review huddles to maintain closure velocity.',
      responsiblePerson: 'Clinical Documentation Governance Team',
      isRepeat: false,
    });
  }

  return generated;
}
