import {
  AuditRequirement,
  CompositeWeights,
  CorrectiveAction,
  Department,
  Finding,
  PatientEpisode,
  Physician,
  RequirementStatus,
} from '../types/models';

export const REFERENCE_TODAY = '2026-12-08';

export interface ComplianceMetrics {
  completed: number;
  applicable: number;
  missing: number;
  overdue: number;
  pendingVerification: number;
  notApplicable: number;
  compliancePct: number | null; // null if applicable === 0
}

export interface ExecutiveSummaryMetrics {
  totalEpisodes: number;
  verifiedAuditedEpisodes: number;
  importedUnverifiedEpisodes: number;
  auditCoveragePct: number | null;
  verifiedCompliance: ComplianceMetrics;
  allRecordsCompliance: ComplianceMetrics;
  openActionsCount: number;
  overdueActionsCount: number;
  repeatFindingsCount: number;
}

export interface DepartmentMetrics {
  department: Department;
  totalEpisodes: number;
  verifiedAuditedEpisodes: number;
  importedUnverifiedEpisodes: number;
  auditCoveragePct: number | null;
  compliance: ComplianceMetrics;
  openActions: number;
  overdueActions: number;
  findingsCount: number;
  deficienciesCount: number;
  strengthsCount: number;
}

export interface PhysicianDomainBreakdown {
  initialAssessment: ComplianceMetrics;
  vte: ComplianceMetrics;
  progressNotes: ComplianceMetrics;
  consultantReview: ComplianceMetrics;
  operativeNotes: ComplianceMetrics;
  dischargeSummary: ComplianceMetrics;
}

export interface PhysicianMetrics {
  physician: Physician;
  department: Department | undefined;
  totalEpisodes: number;
  auditedEpisodes: number;
  importedUnverifiedEpisodes: number;
  compliance: ComplianceMetrics;
  domains: PhysicianDomainBreakdown;
  compositeScore: number | null;
  compositeDetails: Array<{
    key: keyof CompositeWeights;
    weightUsed: number;
    normalizedWeight: number;
    compliancePct: number;
    completed: number;
    applicable: number;
  }>;
  belowMinSample: boolean;
  repeatedDeficienciesCount: number;
  openActionsCount: number;
}

export interface RequirementMetric {
  requirement: AuditRequirement;
  metrics: ComplianceMetrics;
}

export interface PeriodTrendPoint {
  period: string;
  label: string;
  totalEpisodes: number;
  auditedEpisodes: number;
  auditCoveragePct: number | null;
  compliancePct: number | null;
  completed: number;
  applicable: number;
  missing: number;
  overdue: number;
  pendingVerification: number;
}

export function formatPct(val: number | null, decimals = 1): string {
  if (val === null || Number.isNaN(val)) return '—';
  return `${val.toFixed(decimals)}%`;
}

export function formatRatio(completed: number, applicable: number): string {
  return `${completed}/${applicable}`;
}

export function isActionOverdue(action: CorrectiveAction, today = REFERENCE_TODAY): boolean {
  if (action.status === 'effective_closed') return false;
  return action.targetDate < today;
}

export function isActionOpen(action: CorrectiveAction): boolean {
  return action.status !== 'effective_closed';
}

export function isRequirementApplicableByRule(
  req: AuditRequirement,
  episode: PatientEpisode,
  department?: Department
): boolean {
  if (req.applicability === 'surgical_only') return episode.hasSurgery;
  if (req.applicability === 'discharged_only') return episode.episodeStatus === 'discharged';
  if (req.applicability === 'critical_care_only') return Boolean(department?.isCriticalCare);
  return true;
}

/**
 * Core ELITEComply Compliance Calculation:
 * Documentation compliance = Completed applicable requirements / Total applicable requirements * 100
 * - Excludes Not Applicable
 * - Pending Verification is NEVER counted as Complete
 */
export function calculateEpisodeCompliance(
  episode: PatientEpisode,
  activeRequirements: AuditRequirement[]
): ComplianceMetrics {
  let completed = 0;
  let applicable = 0;
  let missing = 0;
  let overdue = 0;
  let pendingVerification = 0;
  let notApplicable = 0;

  for (const req of activeRequirements) {
    if (!req.active) continue;
    const entry = episode.requirements[req.id];
    const status: RequirementStatus = entry ? entry.status : 'missing';

    if (status === 'not_applicable') {
      notApplicable++;
      continue;
    }

    applicable++;
    if (status === 'complete') {
      completed++;
    } else if (status === 'missing') {
      missing++;
    } else if (status === 'overdue') {
      overdue++;
    } else if (status === 'pending_verification') {
      pendingVerification++;
    }
  }

  return {
    completed,
    applicable,
    missing,
    overdue,
    pendingVerification,
    notApplicable,
    compliancePct: applicable > 0 ? (completed / applicable) * 100 : null,
  };
}

export function calculateAggregateCompliance(
  episodes: PatientEpisode[],
  activeRequirements: AuditRequirement[],
  requirementIdsFilter?: string[]
): ComplianceMetrics {
  const reqs = activeRequirements.filter(
    (r) => r.active && (!requirementIdsFilter || requirementIdsFilter.includes(r.id))
  );

  let completed = 0;
  let applicable = 0;
  let missing = 0;
  let overdue = 0;
  let pendingVerification = 0;
  let notApplicable = 0;

  for (const ep of episodes) {
    const m = calculateEpisodeCompliance(ep, reqs);
    completed += m.completed;
    applicable += m.applicable;
    missing += m.missing;
    overdue += m.overdue;
    pendingVerification += m.pendingVerification;
    notApplicable += m.notApplicable;
  }

  return {
    completed,
    applicable,
    missing,
    overdue,
    pendingVerification,
    notApplicable,
    compliancePct: applicable > 0 ? (completed / applicable) * 100 : null,
  };
}

export function filterEpisodes(
  episodes: PatientEpisode[],
  opts: {
    departmentId?: string;
    physicianId?: string;
    period?: string;
    startDate?: string;
    endDate?: string;
    verifiedOnly?: boolean;
  }
): PatientEpisode[] {
  return episodes.filter((ep) => {
    if (opts.departmentId && opts.departmentId !== 'all' && ep.departmentId !== opts.departmentId) {
      return false;
    }
    if (opts.physicianId && opts.physicianId !== 'all' && ep.physicianId !== opts.physicianId) {
      return false;
    }
    if (opts.period && opts.period !== 'all' && ep.period !== opts.period) {
      return false;
    }
    if (opts.startDate && ep.admissionDate < opts.startDate) {
      return false;
    }
    if (opts.endDate && ep.admissionDate > opts.endDate) {
      return false;
    }
    if (opts.verifiedOnly && !ep.isVerifiedAudit) {
      return false;
    }
    return true;
  });
}

export function calculateExecutiveMetrics(
  episodes: PatientEpisode[],
  requirements: AuditRequirement[],
  actions: CorrectiveAction[],
  findings: Finding[]
): ExecutiveSummaryMetrics {
  const verifiedEpisodes = episodes.filter((e) => e.isVerifiedAudit);
  const importedUnverified = episodes.filter((e) => !e.isVerifiedAudit);

  const openActions = actions.filter(isActionOpen);
  const overdueActions = actions.filter((a) => isActionOverdue(a));
  const repeatFindings = findings.filter((f) => f.isRepeat);

  return {
    totalEpisodes: episodes.length,
    verifiedAuditedEpisodes: verifiedEpisodes.length,
    importedUnverifiedEpisodes: importedUnverified.length,
    auditCoveragePct: episodes.length > 0 ? (verifiedEpisodes.length / episodes.length) * 100 : null,
    verifiedCompliance: calculateAggregateCompliance(verifiedEpisodes, requirements),
    allRecordsCompliance: calculateAggregateCompliance(episodes, requirements),
    openActionsCount: openActions.length,
    overdueActionsCount: overdueActions.length,
    repeatFindingsCount: repeatFindings.length,
  };
}

export function calculateDepartmentMetricsList(
  departments: Department[],
  episodes: PatientEpisode[],
  requirements: AuditRequirement[],
  actions: CorrectiveAction[],
  findings: Finding[]
): DepartmentMetrics[] {
  return departments
    .filter((d) => d.active)
    .map((dept) => {
      const deptEpisodes = episodes.filter((e) => e.departmentId === dept.id);
      const verified = deptEpisodes.filter((e) => e.isVerifiedAudit);
      const imported = deptEpisodes.filter((e) => !e.isVerifiedAudit);
      const deptActions = actions.filter((a) => a.departmentId === dept.id);
      const deptFindings = findings.filter((f) => f.departmentId === dept.id);

      return {
        department: dept,
        totalEpisodes: deptEpisodes.length,
        verifiedAuditedEpisodes: verified.length,
        importedUnverifiedEpisodes: imported.length,
        auditCoveragePct:
          deptEpisodes.length > 0 ? (verified.length / deptEpisodes.length) * 100 : null,
        compliance: calculateAggregateCompliance(verified, requirements),
        openActions: deptActions.filter(isActionOpen).length,
        overdueActions: deptActions.filter((a) => isActionOverdue(a)).length,
        findingsCount: deptFindings.length,
        deficienciesCount: deptFindings.filter((f) => f.category === 'deficiency').length,
        strengthsCount: deptFindings.filter(
          (f) => f.category === 'strength' || f.category === 'improvement_achieved'
        ).length,
      };
    });
}

export function calculatePhysicianMetricsList(
  physicians: Physician[],
  departments: Department[],
  episodes: PatientEpisode[],
  requirements: AuditRequirement[],
  actions: CorrectiveAction[],
  findings: Finding[],
  weights: CompositeWeights,
  minSampleSize: number
): PhysicianMetrics[] {
  const deptMap = new Map(departments.map((d) => [d.id, d]));

  return physicians
    .filter((p) => p.active)
    .map((phy) => {
      const phyEpisodes = episodes.filter((e) => e.physicianId === phy.id);
      const audited = phyEpisodes.filter((e) => e.isVerifiedAudit);
      const imported = phyEpisodes.filter((e) => !e.isVerifiedAudit);

      const domains: PhysicianDomainBreakdown = {
        initialAssessment: calculateAggregateCompliance(audited, requirements, ['req-init-assess']),
        vte: calculateAggregateCompliance(audited, requirements, ['req-vte-init', 'req-vte-reassess']),
        progressNotes: calculateAggregateCompliance(audited, requirements, ['req-progress']),
        consultantReview: calculateAggregateCompliance(audited, requirements, ['req-consultant']),
        operativeNotes: calculateAggregateCompliance(audited, requirements, ['req-opnote']),
        dischargeSummary: calculateAggregateCompliance(audited, requirements, ['req-discharge-sum']),
      };

      // Configurable composite score normalized across applicable domains ONLY
      const domainEntries: Array<{ key: keyof CompositeWeights; metrics: ComplianceMetrics }> = [
        { key: 'initialAssessment', metrics: domains.initialAssessment },
        { key: 'vte', metrics: domains.vte },
        { key: 'progressNotes', metrics: domains.progressNotes },
        { key: 'consultantReview', metrics: domains.consultantReview },
        { key: 'operativeNotes', metrics: domains.operativeNotes },
        { key: 'dischargeSummary', metrics: domains.dischargeSummary },
      ];

      const applicableDomains = domainEntries.filter(
        (d) => d.metrics.applicable > 0 && d.metrics.compliancePct !== null && weights[d.key] > 0
      );
      const totalActiveWeight = applicableDomains.reduce((acc, d) => acc + weights[d.key], 0);

      let compositeScore: number | null = null;
      const compositeDetails: PhysicianMetrics['compositeDetails'] = [];

      if (totalActiveWeight > 0 && audited.length > 0) {
        let weightedSum = 0;
        for (const item of applicableDomains) {
          const normalizedWeight = weights[item.key] / totalActiveWeight;
          const pct = item.metrics.compliancePct ?? 0;
          weightedSum += pct * normalizedWeight;
          compositeDetails.push({
            key: item.key,
            weightUsed: weights[item.key],
            normalizedWeight: normalizedWeight * 100,
            compliancePct: pct,
            completed: item.metrics.completed,
            applicable: item.metrics.applicable,
          });
        }
        compositeScore = weightedSum;
      }

      const phyFindings = findings.filter((f) => f.physicianId === phy.id);
      const repeatedDeficienciesCount = phyFindings.filter(
        (f) => f.isRepeat && (f.category === 'deficiency' || f.category === 'risk')
      ).length;
      const openActionsCount = actions.filter(
        (a) => a.physicianId === phy.id && isActionOpen(a)
      ).length;

      return {
        physician: phy,
        department: deptMap.get(phy.departmentId),
        totalEpisodes: phyEpisodes.length,
        auditedEpisodes: audited.length,
        importedUnverifiedEpisodes: imported.length,
        compliance: calculateAggregateCompliance(audited, requirements),
        domains,
        compositeScore,
        compositeDetails,
        belowMinSample: audited.length < minSampleSize,
        repeatedDeficienciesCount,
        openActionsCount,
      };
    });
}

export function calculateRequirementBreakdown(
  episodes: PatientEpisode[],
  requirements: AuditRequirement[]
): RequirementMetric[] {
  const verified = episodes.filter((e) => e.isVerifiedAudit);
  return requirements
    .filter((r) => r.active)
    .map((req) => ({
      requirement: req,
      metrics: calculateAggregateCompliance(verified, requirements, [req.id]),
    }));
}

export function calculateMonthlyTrend(
  episodes: PatientEpisode[],
  requirements: AuditRequirement[],
  periods: { code: string; labelEn: string; labelAr: string }[],
  lang: 'en' | 'ar'
): PeriodTrendPoint[] {
  return periods.map((p) => {
    const periodEps = episodes.filter((e) => e.period === p.code);
    const verified = periodEps.filter((e) => e.isVerifiedAudit);
    const m = calculateAggregateCompliance(verified, requirements);

    return {
      period: p.code,
      label: lang === 'ar' ? p.labelAr : p.labelEn,
      totalEpisodes: periodEps.length,
      auditedEpisodes: verified.length,
      auditCoveragePct: periodEps.length > 0 ? (verified.length / periodEps.length) * 100 : null,
      compliancePct: m.compliancePct,
      completed: m.completed,
      applicable: m.applicable,
      missing: m.missing,
      overdue: m.overdue,
      pendingVerification: m.pendingVerification,
    };
  });
}

export interface EffectivenessSummary {
  totalActions: number;
  completedOrSubmittedCount: number; // pending_verification + effective_closed
  completionRatePct: number | null;
  reviewedForEffectivenessCount: number; // effective + ineffective
  verifiedEffectiveCount: number; // ONLY status === 'effective_closed' && effectivenessOutcome === 'effective'
  ineffectiveReopenedCount: number;
  effectivenessRatePct: number | null; // verifiedEffective / totalActions (strict governance definition)
  repeatDeficiencyRatePct: number | null;
}

/**
 * Strict Governance Effectiveness Calculation:
 * Never counts an action as effective merely because it is completed or pending verification.
 */
export function calculateEffectivenessSummary(
  actions: CorrectiveAction[],
  findings: Finding[]
): EffectivenessSummary {
  const totalActions = actions.length;
  const completedOrSubmittedCount = actions.filter(
    (a) => a.status === 'pending_verification' || a.status === 'effective_closed'
  ).length;

  const verifiedEffectiveCount = actions.filter(
    (a) => a.status === 'effective_closed' && a.effectivenessOutcome === 'effective'
  ).length;

  const ineffectiveReopenedCount = actions.filter(
    (a) => a.status === 'ineffective_reopened' || a.effectivenessOutcome === 'ineffective'
  ).length;

  const reviewedForEffectivenessCount = actions.filter(
    (a) => a.effectivenessOutcome === 'effective' || a.effectivenessOutcome === 'ineffective'
  ).length;

  const deficiencyFindings = findings.filter(
    (f) => f.category === 'deficiency' || f.category === 'risk'
  );
  const repeatDeficiencies = deficiencyFindings.filter((f) => f.isRepeat);

  return {
    totalActions,
    completedOrSubmittedCount,
    completionRatePct: totalActions > 0 ? (completedOrSubmittedCount / totalActions) * 100 : null,
    reviewedForEffectivenessCount,
    verifiedEffectiveCount,
    ineffectiveReopenedCount,
    effectivenessRatePct: totalActions > 0 ? (verifiedEffectiveCount / totalActions) * 100 : null,
    repeatDeficiencyRatePct:
      deficiencyFindings.length > 0
        ? (repeatDeficiencies.length / deficiencyFindings.length) * 100
        : null,
  };
}
