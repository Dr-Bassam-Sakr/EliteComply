import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  Upload,
  BedDouble,
} from 'lucide-react';
import { Language, VteStartRule } from '../../../types/models';
import { DayToDayDiffReport, PaperDiffMetric } from '../../../utils/multiDayTrendEngine';

interface DayToDayDiffCardsProps {
  diff: DayToDayDiffReport;
  lang: Language;
  vteStartRule: VteStartRule;
  selectedDaysCount: number;
  compareMode: 'prev_day' | 'range_start';
  onChangeCompareMode: (mode: 'prev_day' | 'range_start') => void;
  onJumpToPaper?: (tabId: PaperDiffMetric['targetTabId']) => void;
  onUploadDay?: () => void;
}

function DeltaIndicator({
  delta,
  suffix = '%',
  invertGood = false,
  lang,
}: {
  delta: number | null;
  suffix?: string;
  invertGood?: boolean;
  lang: Language;
}) {
  if (delta === null) {
    return (
      <span className="text-[11px] font-mono-data text-slate-400">
        {lang === 'ar' ? 'يوم أساس واحد' : 'Single-day baseline'}
      </span>
    );
  }
  const isZero = Math.abs(delta) < 0.05;
  if (isZero) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-mono-data text-slate-500">
        <Minus className="w-3 h-3" />
        <span>0{suffix} {lang === 'ar' ? 'ثابت' : 'No change'}</span>
      </span>
    );
  }
  const isPositive = delta > 0;
  const isGood = invertGood ? !isPositive : isPositive;
  const formatted = `${isPositive ? '+' : ''}${suffix === '%' ? delta.toFixed(1) : Math.round(delta)}${suffix}`;
  const stateLabel = isGood
    ? lang === 'ar'
      ? 'تحسّن'
      : 'Improved'
    : lang === 'ar'
    ? 'تراجع'
    : 'Declined';

  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-mono-data font-semibold ${
        isGood ? 'text-emerald-700' : 'text-red-700'
      }`}
    >
      {isPositive ? (
        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>{formatted}</span>
      <span className="font-sans font-medium opacity-90">· {stateLabel}</span>
    </span>
  );
}

export function DayToDayDiffCards({
  diff,
  lang,
  vteStartRule,
  selectedDaysCount,
  compareMode,
  onChangeCompareMode,
  onJumpToPaper,
  onUploadDay,
}: DayToDayDiffCardsProps) {
  const { bedMovement } = diff;

  return (
    <section
      aria-label={lang === 'ar' ? 'بطاقات فروقات اليوم مقارنة باليوم السابق' : 'Day-to-Day Diff Stat Cards'}
      className="bg-white border border-slate-200 rounded-lg overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#0B1F3A]">
            {lang === 'ar'
              ? 'فروقات الأداء اليومي (اليوم مقابل اليوم السابق)'
              : 'Day-to-Day Diff Stat Cards'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            <span className="font-mono-data font-medium text-[#0B1F3A]">
              {lang === 'ar' ? diff.comparisonLabelAr : diff.comparisonLabelEn}
            </span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>
              {vteStartRule === 'next_day'
                ? lang === 'ar'
                  ? 'قاعدة VTE: أمس (دخول سابق) · اليوم (دخول حديث)'
                  : 'VTE Rule: Yesterday (Prior Adm) · Today (Recent Adm)'
                : lang === 'ar'
                ? 'قاعدة VTE: اليوم فقط (الكل)'
                : 'VTE Rule: Today Only (All)'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedDaysCount >= 2 && (
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => onChangeCompareMode('prev_day')}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  compareMode === 'prev_day'
                    ? 'bg-white text-[#0B1F3A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {lang === 'ar' ? 'مقابل اليوم السابق' : 'vs. Prior Day'}
              </button>
              <button
                type="button"
                onClick={() => onChangeCompareMode('range_start')}
                className={`px-2.5 py-1 rounded font-medium transition-colors whitespace-nowrap ${
                  compareMode === 'range_start'
                    ? 'bg-white text-[#0B1F3A] shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A]'
                }`}
              >
                {lang === 'ar' ? 'مقابل بداية النطاق' : 'vs. Range Start'}
              </button>
            </div>
          )}

          {!diff.hasComparison && onUploadDay && (
            <button
              type="button"
              onClick={onUploadDay}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'رفع يوم آخر للمقارنة' : 'Upload 2nd Day to Diff'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary 3 Headline Diff Columns */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        {/* 1. Overall Compliance % Diff */}
        <div className="p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500">
            {lang === 'ar' ? 'نسبة الامتثال الكلي للتوثيق' : 'Overall Documentation Compliance'}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-3xl font-bold font-mono-data text-[#0B1F3A] tracking-tight">
              {diff.overallComplianceTodayPct !== null
                ? `${diff.overallComplianceTodayPct.toFixed(1)}%`
                : '—'}
            </div>
            <DeltaIndicator delta={diff.overallComplianceDeltaPct} suffix="%" lang={lang} />
          </div>
          <div className="text-[11px] text-slate-500 font-mono-data">
            {diff.completedDocsToday}/{diff.eligibleDocsToday}{' '}
            {lang === 'ar' ? 'وثيقة مكتملة' : 'completed docs'}
            {diff.hasComparison && diff.overallCompliancePrevPct !== null && (
              <>
                <span className="mx-1.5">·</span>
                <span>
                  {lang === 'ar' ? 'السابق:' : 'Prev:'} {diff.overallCompliancePrevPct.toFixed(1)}%
                </span>
              </>
            )}
          </div>
        </div>

        {/* 2. Missing Docs Count Diff */}
        <div className="p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500">
            {lang === 'ar' ? 'الوثائق الناقصة / غير المكتملة' : 'Missing / Unverified Documentation'}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div
              className={`text-3xl font-bold font-mono-data tracking-tight ${
                diff.missingDocsToday > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {diff.missingDocsToday}
            </div>
            <DeltaIndicator
              delta={diff.hasComparison ? diff.missingDocsDelta : null}
              suffix={lang === 'ar' ? ' وثيقة' : ' docs'}
              invertGood
              lang={lang}
            />
          </div>
          <div className="text-[11px] text-slate-500 font-mono-data">
            {diff.hasComparison
              ? lang === 'ar'
                ? `السابق (${diff.previousDate}): ${diff.missingDocsPrev} وثيقة ناقصة`
                : `Prior (${diff.previousDate}): ${diff.missingDocsPrev} missing docs`
              : lang === 'ar'
              ? 'ارفع يوماً ثانياً لحساب التغير اليومي'
              : 'Upload a second day to track daily gap reduction'}
          </div>
        </div>

        {/* 3. Bed Movement (New Admissions vs Discharges) */}
        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              {lang === 'ar'
                ? 'حركة الأسرّة (دخول جديد مقابل خروج)'
                : 'Bed Movement (Admissions vs. Discharges)'}
            </span>
            <BedDouble className="w-3.5 h-3.5 text-[#0D7377]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-3xl font-bold font-mono-data text-[#0B1F3A] tracking-tight">
              {bedMovement.todayCensus}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">
                {lang === 'ar' ? 'سرير فعلي' : 'core beds'}
              </span>
            </div>
            {diff.hasComparison ? (
              <span className="text-[11px] font-mono-data font-semibold text-[#0B1F3A]">
                {bedMovement.netChange > 0
                  ? `+${bedMovement.netChange}`
                  : bedMovement.netChange}{' '}
                {lang === 'ar' ? 'صافي' : 'net'}
              </span>
            ) : (
              <span className="text-[11px] font-mono-data text-slate-400">
                {lang === 'ar' ? 'أساس واحد' : 'Baseline'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-data">
            {diff.hasComparison ? (
              <>
                <span className="text-[#0D7377] font-semibold">
                  +{bedMovement.newAdmissions}{' '}
                  <span className="font-sans font-normal text-slate-600">
                    {lang === 'ar' ? 'دخول جديد' : 'New Admits'}
                  </span>
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-amber-700 font-semibold">
                  -{bedMovement.dischargedCount}{' '}
                  <span className="font-sans font-normal text-slate-600">
                    {lang === 'ar' ? 'خروج' : 'Discharged'}
                  </span>
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="text-slate-600">
                  {bedMovement.carriedOverCount}{' '}
                  <span className="font-sans">{lang === 'ar' ? 'مستمر' : 'In-House'}</span>
                </span>
              </>
            ) : (
              <span className="font-sans text-slate-500">
                {lang === 'ar'
                  ? 'تُحسب حركة الدخول والخروج تلقائياً عند توفر يومين'
                  : 'Admissions & discharges calculate automatically across 2+ days'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Key 4 Clinical Paper Deltas Strip */}
      <div className="border-t border-slate-200 bg-slate-50/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        {diff.keyPapers.map((paper) => {
          const isPositive = (paper.deltaPct ?? 0) > 0.05;
          const isNegative = (paper.deltaPct ?? 0) < -0.05;
          return (
            <button
              key={paper.id}
              type="button"
              onClick={() => onJumpToPaper?.(paper.targetTabId)}
              className="px-5 py-3.5 text-start hover:bg-white transition-colors group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0B1F3A] group-hover:text-[#0D7377] transition-colors">
                  {lang === 'ar' ? paper.labelAr : paper.labelEn}
                </span>
                <span className="text-[11px] font-mono-data text-slate-500">
                  {paper.todayComplete}/{paper.todayEligible}
                </span>
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="text-xl font-bold font-mono-data text-[#0B1F3A]">
                  {paper.todayPct !== null ? `${paper.todayPct.toFixed(1)}%` : 'N/A'}
                </span>
                {paper.deltaPct !== null ? (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[11px] font-mono-data font-semibold ${
                      isPositive
                        ? 'text-emerald-700'
                        : isNegative
                        ? 'text-red-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {isPositive && <ArrowUpRight className="w-3.5 h-3.5" />}
                    {isNegative && <ArrowDownRight className="w-3.5 h-3.5" />}
                    {!isPositive && !isNegative && <Minus className="w-3 h-3" />}
                    <span>
                      {paper.deltaPct > 0 ? '+' : ''}
                      {paper.deltaPct.toFixed(1)}%
                    </span>
                  </span>
                ) : (
                  <span className="text-[11px] font-mono-data text-slate-400">—</span>
                )}
              </div>

              <div className="mt-1 text-[11px] text-slate-500 font-mono-data">
                {paper.previousPct !== null
                  ? `${lang === 'ar' ? 'السابق:' : 'Prev:'} ${paper.previousPct.toFixed(1)}%`
                  : lang === 'ar'
                  ? 'لا توجد بيانات سابقة'
                  : 'No prior day'}
                <span className="mx-1.5">·</span>
                <span className={paper.missingToday > 0 ? 'text-red-700' : 'text-emerald-700'}>
                  {paper.missingToday} {lang === 'ar' ? 'ناقص' : 'missing'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
