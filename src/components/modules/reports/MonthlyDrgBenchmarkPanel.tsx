import React, { useMemo, useState } from 'react';
import { Download, Filter, Search, Upload } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { DrgRecord } from '../../../types/models';
import { exportRowsToCsv } from '../../../utils/excelUtils';
import {
  cleanEntityLabel,
  getEffectiveExclusionCategory,
} from '../../../utils/hospitalImportEngine';
import {
  cleanSortLabel,
  compareNumbers,
  compareText,
  SortDirection,
  TableSortState,
  toggleSortState,
} from '../../../utils/tableSortUtils';
import { EmptyState, KpiCard, SectionCard } from '../../ui/CommonUI';
import {
  SortableTh,
  SpecialtyGroupDividerRow,
} from '../../ui/SortableTableHeader';

type DrgCaseSortKey =
  | 'patient'
  | 'specialty'
  | 'consultant'
  | 'drg'
  | 'los'
  | 'alos'
  | 'weight'
  | 'revenue'
  | 'cost'
  | 'cost_w_day';

const DRG_SORT_DEFAULT_DIR: Record<DrgCaseSortKey, SortDirection> = {
  patient: 'asc',
  specialty: 'asc',
  consultant: 'asc',
  drg: 'asc',
  los: 'desc',
  alos: 'desc',
  weight: 'desc',
  revenue: 'desc',
  cost: 'desc',
  cost_w_day: 'desc',
};

interface MonthlyDrgBenchmarkPanelProps {
  records: DrgRecord[];
  onFocusUploadPortal: () => void;
  onJumpToExcluded: () => void;
}

function fmtMoney(v: number | null, naLabel = 'Unverified / N/A'): string {
  if (v === null || !Number.isFinite(v)) return naLabel;
  return v.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function fmtDec(v: number | null, dec = 1, naLabel = 'Unverified / N/A'): string {
  if (v === null || !Number.isFinite(v)) return naLabel;
  return v.toFixed(dec);
}

export function MonthlyDrgBenchmarkPanel({
  records,
  onFocusUploadPortal,
  onJumpToExcluded,
}: MonthlyDrgBenchmarkPanelProps) {
  const { lang, t } = useApp();
  const di = t.dataImport;

  const [search, setSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('all');
  const [physicianFilter, setPhysicianFilter] = useState('all');
  const [onlyOverAlos, setOnlyOverAlos] = useState(false);
  const [sortState, setSortState] = useState<TableSortState<DrgCaseSortKey>>({
    key: 'los',
    direction: 'desc',
  });
  const [showSpecialtyDividers, setShowSpecialtyDividers] = useState(true);

  const handleSortColumn = (key: DrgCaseSortKey) => {
    setSortState((prev) => toggleSortState(prev, key, DRG_SORT_DEFAULT_DIR[key]));
  };

  const { coreDrgs, excludedCount } = useMemo(() => {
    const core: DrgRecord[] = [];
    let excluded = 0;
    for (const r of records) {
      if (getEffectiveExclusionCategory(r) === 'inpatient') {
        core.push({
          ...r,
          patientName: cleanEntityLabel(r.patientName),
          physician: cleanEntityLabel(r.physician),
          parentSpecialty: cleanEntityLabel(r.parentSpecialty),
        });
      } else {
        excluded++;
      }
    }
    return { coreDrgs: core, excludedCount: excluded };
  }, [records]);

  const analytics = useMemo(() => {
    let sumActualLos = 0;
    let cntActualLos = 0;
    let sumEliteAlos = 0;
    let cntEliteAlos = 0;
    let sumWeight = 0;
    let cntWeight = 0;
    let totalRevenue = 0;
    let totalDirectCost = 0;
    let totalLabRadCost = 0;
    let totalMedConsCost = 0;
    let overAlosCount = 0;

    type GroupAgg = {
      name: string;
      secondary?: string;
      cases: number;
      sumLos: number;
      cntLos: number;
      sumAlos: number;
      cntAlos: number;
      sumWeight: number;
      cntWeight: number;
      revenue: number;
      directCost: number;
      labRadCost: number;
      overAlosCount: number;
    };

    const specMap = new Map<string, GroupAgg>();
    const phyMap = new Map<string, GroupAgg>();

    const ensure = (map: Map<string, GroupAgg>, rawName: string, secondary?: string) => {
      const key = rawName || 'Unspecified';
      if (!map.has(key)) {
        map.set(key, {
          name: key,
          secondary,
          cases: 0,
          sumLos: 0,
          cntLos: 0,
          sumAlos: 0,
          cntAlos: 0,
          sumWeight: 0,
          cntWeight: 0,
          revenue: 0,
          directCost: 0,
          labRadCost: 0,
          overAlosCount: 0,
        });
      }
      return map.get(key)!;
    };

    for (const g of coreDrgs) {
      const sp = ensure(specMap, g.parentSpecialty);
      const ph = ensure(phyMap, g.physician, g.parentSpecialty);

      sp.cases++;
      ph.cases++;

      if (g.dayNightsAdjusted !== null) {
        sumActualLos += g.dayNightsAdjusted;
        cntActualLos++;
        sp.sumLos += g.dayNightsAdjusted;
        sp.cntLos++;
        ph.sumLos += g.dayNightsAdjusted;
        ph.cntLos++;
      }
      if (g.eliteAlos !== null) {
        sumEliteAlos += g.eliteAlos;
        cntEliteAlos++;
        sp.sumAlos += g.eliteAlos;
        sp.cntAlos++;
        ph.sumAlos += g.eliteAlos;
        ph.cntAlos++;
      }
      if (
        g.dayNightsAdjusted !== null &&
        g.eliteAlos !== null &&
        g.dayNightsAdjusted > g.eliteAlos
      ) {
        overAlosCount++;
        sp.overAlosCount++;
        ph.overAlosCount++;
      }
      const w = g.eliteWeight ?? g.weight;
      if (w !== null) {
        sumWeight += w;
        cntWeight++;
        sp.sumWeight += w;
        sp.cntWeight++;
        ph.sumWeight += w;
        ph.cntWeight++;
      }
      if (g.revenue !== null) {
        totalRevenue += g.revenue;
        sp.revenue += g.revenue;
        ph.revenue += g.revenue;
      }
      if (g.directCost !== null) {
        totalDirectCost += g.directCost;
        sp.directCost += g.directCost;
        ph.directCost += g.directCost;
      }
      if (g.sumOfLabAndRadCost !== null) {
        totalLabRadCost += g.sumOfLabAndRadCost;
        sp.labRadCost += g.sumOfLabAndRadCost;
        ph.labRadCost += g.sumOfLabAndRadCost;
      }
      totalMedConsCost += (g.costForMedicine ?? 0) + (g.costForConsumables ?? 0);
    }

    const avgActualLos = cntActualLos > 0 ? sumActualLos / cntActualLos : null;
    const avgEliteAlos = cntEliteAlos > 0 ? sumEliteAlos / cntEliteAlos : null;
    const losVariance =
      avgActualLos !== null && avgEliteAlos !== null ? avgActualLos - avgEliteAlos : null;

    return {
      totalCases: coreDrgs.length,
      avgActualLos,
      avgEliteAlos,
      losVariance,
      avgWeight: cntWeight > 0 ? sumWeight / cntWeight : null,
      totalRevenue,
      totalDirectCost,
      netMargin: totalRevenue - totalDirectCost,
      totalLabRadCost,
      totalMedConsCost,
      overAlosCount,
      bySpecialty: Array.from(specMap.values()).sort((a, b) => b.cases - a.cases),
      byPhysician: Array.from(phyMap.values()).sort((a, b) => b.cases - a.cases),
    };
  }, [coreDrgs]);

  const filteredDrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coreDrgs.filter((g) => {
      if (specialtyFilter !== 'all' && (g.parentSpecialty || 'Unspecified') !== specialtyFilter) {
        return false;
      }
      if (physicianFilter !== 'all' && (g.physician || 'Unspecified') !== physicianFilter) {
        return false;
      }
      if (onlyOverAlos) {
        if (
          g.dayNightsAdjusted === null ||
          g.eliteAlos === null ||
          g.dayNightsAdjusted <= g.eliteAlos
        ) {
          return false;
        }
      }
      if (q) {
        const hay = `${g.patientName} ${g.physician} ${g.parentSpecialty} ${g.drg} ${g.drgName} ${g.lastDiagnose}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [coreDrgs, specialtyFilter, physicianFilter, onlyOverAlos, search]);

  const sortedDrgs = useMemo(() => {
    const list = [...filteredDrgs];
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortState.key) {
        case 'patient':
          cmp = compareText(a.patientName, b.patientName, sortState.direction);
          break;
        case 'specialty':
          cmp = compareText(
            a.parentSpecialty || 'Unspecified',
            b.parentSpecialty || 'Unspecified',
            sortState.direction
          );
          break;
        case 'consultant':
          cmp = compareText(a.physician, b.physician, sortState.direction);
          break;
        case 'drg':
          cmp = compareText(a.drg, b.drg, sortState.direction);
          break;
        case 'los':
          cmp = compareNumbers(a.dayNightsAdjusted, b.dayNightsAdjusted, sortState.direction);
          break;
        case 'alos':
          cmp = compareNumbers(a.eliteAlos, b.eliteAlos, sortState.direction);
          break;
        case 'weight':
          cmp = compareNumbers(a.eliteWeight ?? a.weight, b.eliteWeight ?? b.weight, sortState.direction);
          break;
        case 'revenue':
          cmp = compareNumbers(a.revenue, b.revenue, sortState.direction);
          break;
        case 'cost':
          cmp = compareNumbers(a.directCost, b.directCost, sortState.direction);
          break;
        case 'cost_w_day':
          cmp = compareNumbers(a.costPerWeightPerDay, b.costPerWeightPerDay, sortState.direction);
          break;
      }
      if (cmp !== 0) return cmp;
      return compareText(a.patientName, b.patientName, 'asc');
    });
    return list;
  }, [filteredDrgs, sortState]);

  const specialtyGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (sortState.key !== 'specialty' || !showSpecialtyDividers) return counts;
    for (const g of sortedDrgs) {
      const sp = cleanSortLabel(g.parentSpecialty) || 'Unspecified';
      counts.set(sp, (counts.get(sp) || 0) + 1);
    }
    return counts;
  }, [sortedDrgs, sortState.key, showSpecialtyDividers]);

  if (coreDrgs.length === 0) {
    return (
      <SectionCard
        title={
          lang === 'ar'
            ? 'معيار DRG الشهري ومقارنة التخصصات (LOS والتكلفة والإيرادات)'
            : 'Monthly DRG & Specialty Benchmark'
        }
        subtitle={
          lang === 'ar'
            ? 'تحليل مستقل لملف DRG: مدة الإقامة الفعلية (Day Nights Adjusted) مقابل EliteALOS، والتكاليف المباشرة، والإيرادات.'
            : 'Standalone review of the uploaded DRG sheet: actual LOS (Day Nights Adjusted) vs. EliteALOS, weights, direct cost, and revenue.'
        }
      >
        <div className="py-10 text-center space-y-4">
          <EmptyState
            message={
              lang === 'ar'
                ? 'لم يتم رفع ملف DRG بعد.'
                : 'No Core Inpatient DRG sheet has been uploaded yet.'
            }
          />
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onFocusUploadPortal}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? 'رفع ملف DRG من البوابة الموحدة'
                  : 'Upload DRG Sheet in Unified Portal'}
              </span>
            </button>
          </div>
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-5">
      {/* Standalone DRG Financial & LOS Benchmark KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard
          label={lang === 'ar' ? 'حالات DRG للمنوّمين' : 'Core Inpatient DRG Cases'}
          value={analytics.totalCases}
          subtext={
            excludedCount > 0
              ? `${excludedCount} non-inpatient / test excluded`
              : `Avg Weight: ${fmtDec(analytics.avgWeight, 2, 'N/A')}`
          }
          tone="teal"
        />
        <KpiCard
          label={lang === 'ar' ? 'متوسط الإقامة مقابل EliteALOS' : 'Actual LOS vs EliteALOS'}
          value={`${fmtDec(analytics.avgActualLos, 1, 'N/A')} / ${fmtDec(
            analytics.avgEliteAlos,
            1,
            'N/A'
          )}d`}
          subtext={
            analytics.losVariance !== null
              ? `Variance: ${analytics.losVariance > 0 ? '+' : ''}${analytics.losVariance.toFixed(
                  2
                )}d · ${analytics.overAlosCount} cases > ALOS`
              : 'Day Nights Adjusted vs EliteALOS'
          }
          tone={
            analytics.losVariance !== null && analytics.losVariance > 0.3
              ? 'danger'
              : 'positive'
          }
        />
        <KpiCard
          label={lang === 'ar' ? 'إجمالي الإيرادات (DRG)' : 'Total DRG Revenue'}
          value={fmtMoney(analytics.totalRevenue)}
          subtext={`Avg / Case: ${fmtMoney(
            analytics.totalCases > 0 ? analytics.totalRevenue / analytics.totalCases : null
          )}`}
        />
        <KpiCard
          label={lang === 'ar' ? 'إجمالي التكلفة المباشرة' : 'Total Direct Cost'}
          value={fmtMoney(analytics.totalDirectCost)}
          subtext={`Med+Cons: ${fmtMoney(analytics.totalMedConsCost)} · Lab+Rad: ${fmtMoney(
            analytics.totalLabRadCost
          )}`}
        />
        <KpiCard
          label={lang === 'ar' ? 'صافي الهامش (الإيراد - التكلفة)' : 'Net Contribution'}
          value={fmtMoney(analytics.netMargin)}
          subtext={
            analytics.totalRevenue > 0
              ? `Margin: ${((analytics.netMargin / analytics.totalRevenue) * 100).toFixed(1)}%`
              : 'Revenue - Direct Cost'
          }
          tone={analytics.netMargin >= 0 ? 'positive' : 'danger'}
        />
      </div>

      {/* Specialty Benchmark Table */}
      <SectionCard
        title={lang === 'ar' ? 'معيار التخصصات (F Parent Speciality)' : 'Specialty LOS & Financial Benchmark (F Parent Speciality)'}
        subtitle={
          lang === 'ar'
            ? 'اضغط على أي تخصص لتصفية حالات DRG التفصيلية أدناه'
            : 'Day Nights Adjusted (Actual LOS) vs. EliteALOS · Click any specialty row to filter cases below'
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 pe-3 text-start">F Parent Speciality</th>
                <th className="py-2.5 px-2 text-end">Cases (n)</th>
                <th className="py-2.5 px-2 text-end">Avg Actual LOS</th>
                <th className="py-2.5 px-2 text-end">Avg EliteALOS</th>
                <th className="py-2.5 px-2 text-end">Variance</th>
                <th className="py-2.5 px-2 text-end">Avg Weight</th>
                <th className="py-2.5 px-2 text-end">Revenue</th>
                <th className="py-2.5 px-2 text-end">Direct Cost</th>
                <th className="py-2.5 ps-2 text-end">Net Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analytics.bySpecialty.map((row) => {
                const avgLos = row.cntLos > 0 ? row.sumLos / row.cntLos : null;
                const avgAlos = row.cntAlos > 0 ? row.sumAlos / row.cntAlos : null;
                const diff = avgLos !== null && avgAlos !== null ? avgLos - avgAlos : null;
                const avgW = row.cntWeight > 0 ? row.sumWeight / row.cntWeight : null;
                const margin = row.revenue - row.directCost;
                const active = specialtyFilter === row.name;
                return (
                  <tr
                    key={row.name}
                    onClick={() =>
                      setSpecialtyFilter((cur) => (cur === row.name ? 'all' : row.name))
                    }
                    className={`cursor-pointer ${
                      active ? 'bg-[#0D7377]/10 font-medium' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 pe-3 font-medium text-[#0B1F3A]">{row.name}</td>
                    <td className="py-2.5 px-2 text-end font-mono-data font-semibold">
                      n={row.cases}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data text-[#0B1F3A]">
                      {fmtDec(avgLos, 2, '—')}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data text-[#0D7377]">
                      {fmtDec(avgAlos, 2, '—')}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data">
                      {diff !== null ? (
                        <span
                          className={
                            diff > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700 font-medium'
                          }
                        >
                          {diff > 0 ? '+' : ''}
                          {diff.toFixed(2)}d
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                      {fmtDec(avgW, 2, '—')}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data text-slate-800">
                      {fmtMoney(row.revenue)}
                    </td>
                    <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                      {fmtMoney(row.directCost)}
                    </td>
                    <td
                      className={`py-2.5 ps-2 text-end font-mono-data font-medium ${
                        margin >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {fmtMoney(margin)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Physician Benchmark Table */}
      <SectionCard
        title={lang === 'ar' ? 'معيار الأطباء (DRG & LOS)' : 'Physician DRG & LOS Benchmark'}
        subtitle={
          lang === 'ar'
            ? 'يعرض حجم العينة (n) دائماً بجانب متوسط الإقامة والتكلفة'
            : 'Always displays case sample size (n) alongside actual LOS, EliteALOS, revenue, and direct cost'
        }
      >
        <div className="overflow-x-auto max-h-[280px] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-medium sticky top-0 bg-white">
                <th className="py-2 pe-3 text-start">Physician</th>
                <th className="py-2 px-2 text-end">Cases (n)</th>
                <th className="py-2 px-2 text-end">Actual LOS</th>
                <th className="py-2 px-2 text-end">EliteALOS</th>
                <th className="py-2 px-2 text-end">Variance</th>
                <th className="py-2 px-2 text-end">Revenue</th>
                <th className="py-2 ps-2 text-end">Direct Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analytics.byPhysician.map((row) => {
                const avgLos = row.cntLos > 0 ? row.sumLos / row.cntLos : null;
                const avgAlos = row.cntAlos > 0 ? row.sumAlos / row.cntAlos : null;
                const diff = avgLos !== null && avgAlos !== null ? avgLos - avgAlos : null;
                const active = physicianFilter === row.name;
                return (
                  <tr
                    key={row.name}
                    onClick={() =>
                      setPhysicianFilter((cur) => (cur === row.name ? 'all' : row.name))
                    }
                    className={`cursor-pointer ${
                      active ? 'bg-[#0D7377]/10 font-medium' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 pe-3">
                      <div className="font-medium text-[#0B1F3A]">{row.name}</div>
                      {row.secondary && (
                        <div className="text-[10px] text-slate-500">{row.secondary}</div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-end font-mono-data">n={row.cases}</td>
                    <td className="py-2 px-2 text-end font-mono-data">{fmtDec(avgLos, 2, '—')}</td>
                    <td className="py-2 px-2 text-end font-mono-data text-[#0D7377]">
                      {fmtDec(avgAlos, 2, '—')}
                    </td>
                    <td className="py-2 px-2 text-end font-mono-data">
                      {diff !== null ? (
                        <span className={diff > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700'}>
                          {diff > 0 ? '+' : ''}
                          {diff.toFixed(2)}d
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2 px-2 text-end font-mono-data">{fmtMoney(row.revenue)}</td>
                    <td className="py-2 ps-2 text-end font-mono-data text-slate-600">
                      {fmtMoney(row.directCost)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* DRG Case-Level Table */}
      <SectionCard
        title={
          lang === 'ar'
            ? `تفاصيل حالات DRG (${filteredDrgs.length} من ${coreDrgs.length})`
            : `DRG Case Detail Table (${filteredDrgs.length} of ${coreDrgs.length})`
        }
        rightSlot={
          <div className="flex items-center gap-2">
            {excludedCount > 0 && (
              <button
                type="button"
                onClick={onJumpToExcluded}
                className="text-xs text-[#0D7377] font-medium hover:underline whitespace-nowrap"
              >
                {excludedCount} Excluded →
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  sortedDrgs.map((g) => ({
                    Patient_Name: g.patientName,
                    Physician: g.physician,
                    Specialty: g.parentSpecialty,
                    DRG: g.drg,
                    DRG_Name: g.drgName,
                    Day_Nights_Adjusted: g.dayNightsAdjusted ?? di.unverifiedNa,
                    EliteALOS: g.eliteAlos ?? di.unverifiedNa,
                    Weight: g.eliteWeight ?? g.weight ?? di.unverifiedNa,
                    Revenue: g.revenue ?? di.unverifiedNa,
                    Direct_Cost: g.directCost ?? di.unverifiedNa,
                    Medicine_Cost: g.costForMedicine ?? di.unverifiedNa,
                    Consumables_Cost: g.costForConsumables ?? di.unverifiedNa,
                    Lab_Rad_Cost: g.sumOfLabAndRadCost ?? di.unverifiedNa,
                  })),
                  'ELITEComply_Monthly_DRG_Benchmark.csv'
                )
              }
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.common.exportCsv}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setOnlyOverAlos((p) => !p)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md border font-medium whitespace-nowrap ${
                onlyOverAlos
                  ? 'bg-red-700 text-white border-red-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? `الإقامة > EliteALOS فقط (${analytics.overAlosCount})`
                  : `LOS > EliteALOS Only (${analytics.overAlosCount})`}
              </span>
            </button>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Patient, Physician, Specialty, DRG code/name..."
                className="w-full h-8 ps-8 pe-2.5 border border-slate-200 rounded bg-white"
              />
            </div>

            {(specialtyFilter !== 'all' || physicianFilter !== 'all' || onlyOverAlos || search) && (
              <button
                type="button"
                onClick={() => {
                  setSpecialtyFilter('all');
                  setPhysicianFilter('all');
                  setOnlyOverAlos(false);
                  setSearch('');
                }}
                className="text-xs text-[#0D7377] font-medium hover:underline whitespace-nowrap"
              >
                {t.common.resetFilters}
              </button>
            )}
          </div>

          <div className="overflow-auto max-h-[65vh] border border-slate-200 rounded-md">
            <table className="w-full text-[11px] border-separate border-spacing-0">
              <thead>
                <tr>
                  <SortableTh
                    label={lang === 'ar' ? 'المريض' : 'Patient'}
                    sortKey="patient"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    lang={lang}
                  />
                  <SortableTh
                    label={lang === 'ar' ? 'التخصص' : 'Specialty'}
                    sortKey="specialty"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    showDividerToggle
                    dividersEnabled={showSpecialtyDividers}
                    onToggleDividers={() => setShowSpecialtyDividers((v) => !v)}
                    lang={lang}
                  />
                  <SortableTh
                    label={lang === 'ar' ? 'الاستشاري' : 'Consultant'}
                    sortKey="consultant"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    lang={lang}
                  />
                  <SortableTh
                    label="DRG"
                    sortKey="drg"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    lang={lang}
                  />
                  <SortableTh
                    label={lang === 'ar' ? 'الإقامة الفعلية' : 'LOS'}
                    sortKey="los"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="EliteALOS"
                    sortKey="alos"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={lang === 'ar' ? 'الوزن' : 'Weight'}
                    sortKey="weight"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={lang === 'ar' ? 'الإيراد' : 'Revenue'}
                    sortKey="revenue"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label={lang === 'ar' ? 'التكلفة المباشرة' : 'Direct Cost'}
                    sortKey="cost"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                  <SortableTh
                    label="Cost/W/Day"
                    sortKey="cost_w_day"
                    activeSortKey={sortState.key}
                    direction={sortState.direction}
                    onSort={handleSortColumn}
                    align="end"
                    lang={lang}
                  />
                </tr>
              </thead>
              <tbody>
                {sortedDrgs.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-500">
                      {t.common.noData}
                    </td>
                  </tr>
                ) : (
                  sortedDrgs.map((g, idx) => {
                    const over =
                      g.dayNightsAdjusted !== null &&
                      g.eliteAlos !== null &&
                      g.dayNightsAdjusted > g.eliteAlos;
                    const cleanSpec = cleanSortLabel(g.parentSpecialty) || 'Unspecified';
                    const prevSpec =
                      idx > 0
                        ? cleanSortLabel(sortedDrgs[idx - 1].parentSpecialty) || 'Unspecified'
                        : null;
                    const showDivider =
                      sortState.key === 'specialty' &&
                      showSpecialtyDividers &&
                      cleanSpec !== prevSpec;

                    return (
                      <React.Fragment key={g.id}>
                        {showDivider && (
                          <SpecialtyGroupDividerRow
                            specialty={cleanSpec}
                            count={specialtyGroupCounts.get(cleanSpec) || 1}
                            colSpan={10}
                            lang={lang}
                          />
                        )}
                        <tr
                          className={over ? 'bg-red-50/30 hover:bg-red-50/60' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-2.5 px-2.5 font-medium text-[#0B1F3A] border-b border-slate-100">
                            {g.patientName || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap border-b border-slate-100">
                            <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                              {cleanSpec}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-700 whitespace-nowrap border-b border-slate-100">
                            {g.physician || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 min-w-[170px] border-b border-slate-100">
                            <div className="font-mono-data font-semibold text-[#0B1F3A]">
                              {g.drg || '—'}
                            </div>
                            <div className="text-[10px] text-slate-500 line-clamp-1">
                              {g.drgName || g.lastDiagnose || '—'}
                            </div>
                          </td>
                          <td
                            className={`py-2.5 px-2 text-end font-mono-data font-semibold whitespace-nowrap border-b border-slate-100 ${
                              over ? 'text-red-700' : 'text-[#0B1F3A]'
                            }`}
                          >
                            {fmtDec(g.dayNightsAdjusted, 1, di.unverifiedNa)}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-[#0D7377] whitespace-nowrap border-b border-slate-100">
                            {fmtDec(g.eliteAlos, 1, di.unverifiedNa)}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                            {fmtDec(g.eliteWeight ?? g.weight, 2, di.unverifiedNa)}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-slate-800 whitespace-nowrap border-b border-slate-100">
                            {fmtMoney(g.revenue, di.unverifiedNa)}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                            {fmtMoney(g.directCost, di.unverifiedNa)}
                          </td>
                          <td className="py-2.5 px-2 text-end font-mono-data text-slate-600 whitespace-nowrap border-b border-slate-100">
                            {fmtMoney(g.costPerWeightPerDay, di.unverifiedNa)}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
