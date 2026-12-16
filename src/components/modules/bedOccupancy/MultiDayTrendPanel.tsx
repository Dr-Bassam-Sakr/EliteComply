import React, { useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Calendar, Download, TrendingUp } from 'lucide-react';
import { Language } from '../../../types/models';
import {
  DateSelectionPreset,
  MultiDayTrendPoint,
} from '../../../utils/multiDayTrendEngine';

interface MultiDayTrendPanelProps {
  series: MultiDayTrendPoint[];
  totalAvailableDays: number;
  lang: Language;
  onSelectDate?: (date: string) => void;
  onApplyPreset?: (preset: Exclude<DateSelectionPreset, 'custom'>) => void;
  onUploadDay?: () => void;
}

type PaperKey = 'initialAssessmentPct' | 'vtePct' | 'handOverPct' | 'progressNotesPct';

const PAPER_SERIES: Array<{
  key: PaperKey;
  labelEn: string;
  labelAr: string;
  color: string;
}> = [
  { key: 'initialAssessmentPct', labelEn: 'Initial Assessment', labelAr: 'التقييم الأولي', color: '#0B1F3A' },
  { key: 'vtePct', labelEn: 'VTE Assessment', labelAr: 'تقييم الجلطات', color: '#0D7377' },
  { key: 'handOverPct', labelEn: 'HandOver (HO)', labelAr: 'التسليم السريري', color: '#D97706' },
  { key: 'progressNotesPct', labelEn: 'Progress Notes (PN)', labelAr: 'ملاحظات التقدم', color: '#15803D' },
];

function exportTrendCsv(series: MultiDayTrendPoint[]): void {
  const headers = [
    'Date',
    'Core Inpatient Census',
    'New Admissions',
    'Discharged',
    'Net Bed Change',
    'Overall Compliance %',
    'Completed Docs',
    'Eligible Docs',
    'Missing Docs',
    'Initial Assessment %',
    'VTE %',
    'HandOver %',
    'Progress Notes %',
  ];
  const rows = series.map((pt) => [
    pt.date,
    pt.coreCensus,
    pt.newAdmissions ?? '',
    pt.dischargedCount ?? '',
    pt.netBedChange ?? '',
    pt.overallCompliancePct.toFixed(1),
    pt.completedDocs,
    pt.eligibleDocs,
    pt.missingDocs,
    pt.initialAssessmentPct !== null ? pt.initialAssessmentPct.toFixed(1) : 'N/A',
    pt.vtePct !== null ? pt.vtePct.toFixed(1) : 'N/A',
    pt.handOverPct !== null ? pt.handOverPct.toFixed(1) : 'N/A',
    pt.progressNotesPct !== null ? pt.progressNotesPct.toFixed(1) : 'N/A',
  ]);
  const csv = [headers, ...rows].map((r) => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ELITEComply_MultiDay_Trend_${series[0]?.date || 'start'}_to_${
    series[series.length - 1]?.date || 'end'
  }.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function MultiDayTrendPanel({
  series,
  totalAvailableDays,
  lang,
  onSelectDate,
  onApplyPreset,
  onUploadDay,
}: MultiDayTrendPanelProps) {
  const [visiblePapers, setVisiblePapers] = useState<Record<PaperKey, boolean>>({
    initialAssessmentPct: true,
    vtePct: true,
    handOverPct: true,
    progressNotesPct: true,
  });

  const togglePaper = (k: PaperKey) => {
    setVisiblePapers((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (prev[k] && activeCount <= 1) return prev;
      return { ...prev, [k]: !prev[k] };
    });
  };

  if (series.length < 2) {
    return (
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1F3A]">
              <TrendingUp className="w-4 h-4 text-[#0D7377]" />
              <span>
                {lang === 'ar'
                  ? 'اتجاهات المقارنة متعددة الأيام'
                  : 'Multi-Day Compliance & Bed Movement Trends'}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {totalAvailableDays >= 2
                ? lang === 'ar'
                  ? `لديك ${totalAvailableDays} أيام محفوظة. اختر يومين أو أكثر من التقويم العلوي أو اضغط على نطاق سريع لعرض الرسوم البيانية متعددة الأيام.`
                  : `You have ${totalAvailableDays} saved days in your 45-day archive. Pick 2+ dates from the header calendar or choose a quick window below to plot multi-day trajectories.`
                : lang === 'ar'
                ? 'ارفع ملف إشغال أسرّة ليوم إضافي لتفعيل الرسوم البيانية متعددة الأيام وحركة الدخول والخروج.'
                : 'Upload at least 2 dated Bed Occupancy sheets to unlock multi-day compliance trajectories, key paper trends, and admissions vs. discharges tracking.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {totalAvailableDays >= 2 && onApplyPreset ? (
              <>
                <button
                  type="button"
                  onClick={() => onApplyPreset('7d')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'عرض آخر 7 أيام' : 'Show Last 7d'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onApplyPreset('all')}
                  className="h-8 px-3 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                >
                  {lang === 'ar' ? `جميع الأيام (${totalAvailableDays})` : `All Saved (${totalAvailableDays}d)`}
                </button>
              </>
            ) : (
              onUploadDay && (
                <button
                  type="button"
                  onClick={onUploadDay}
                  className="h-8 px-3.5 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md whitespace-nowrap"
                >
                  {lang === 'ar' ? 'رفع يوم جديد' : 'Upload Another Day'}
                </button>
              )
            )}
          </div>
        </div>
      </section>
    );
  }

  const first = series[0];
  const last = series[series.length - 1];
  const spanDelta = Number((last.overallCompliancePct - first.overallCompliancePct).toFixed(1));
  const missingSpanDelta = last.missingDocs - first.missingDocs;

  return (
    <section className="space-y-4">
      {/* Section Header */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#0B1F3A]">
            {lang === 'ar'
              ? `تحليل الاتجاه متعدد الأيام (${series.length} أيام محددة)`
              : `Multi-Day Trend Analysis (${series.length} Selected Days)`}
          </h2>
          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
            <span className="font-mono-data text-[#0B1F3A] font-medium">
              {first.date} → {last.date}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-mono-data font-semibold ${
                spanDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {spanDelta >= 0 ? '+' : ''}
              {spanDelta.toFixed(1)}% {lang === 'ar' ? 'الامتثال' : 'Compliance'}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-mono-data font-semibold ${
                missingSpanDelta <= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {missingSpanDelta > 0 ? `+${missingSpanDelta}` : missingSpanDelta}{' '}
              {lang === 'ar' ? 'وثائق ناقصة' : 'Missing Docs'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => exportTrendCsv(series)}
          className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-[#0D7377]" />
          <span>{lang === 'ar' ? 'تصدير CSV متعدد الأيام' : 'Export Multi-Day CSV'}</span>
        </button>
      </div>

      {/* Charts Grid Row 1: Compliance/Missing + 4 Key Papers */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Chart 1: Compliance % Line + Missing Docs Bars */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-3">
            <h3 className="text-xs font-semibold text-[#0B1F3A]">
              {lang === 'ar'
                ? 'نسبة الامتثال الكلي (%) مقابل عدد الوثائق الناقصة'
                : 'Overall Compliance (%) vs. Missing Documentation Count'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {lang === 'ar'
                ? 'الخط: الامتثال الكلي (%) · الأعمدة: إجمالي الوثائق الناقصة يومياً'
                : 'Line: Overall Compliance (%) · Bars: Daily Missing Documentation Count'}
            </p>
          </div>
          <div className="h-[250px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  yAxisId="left"
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                />
                <Tooltip
                  labelFormatter={(label) => {
                    const pt = series.find((s) => s.shortLabel === label);
                    return pt ? `${pt.date} (${pt.coreCensus} beds)` : String(label);
                  }}
                  contentStyle={{ fontSize: '12px', borderRadius: '6px', borderColor: '#E2E8F0' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  yAxisId="right"
                  dataKey="missingDocs"
                  name={lang === 'ar' ? 'وثائق ناقصة' : 'Missing Docs'}
                  fill="#FCA5A5"
                  radius={[3, 3, 0, 0]}
                  barSize={22}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="overallCompliancePct"
                  name={lang === 'ar' ? 'الامتثال الكلي (%)' : 'Compliance (%)'}
                  stroke="#0D7377"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#0D7377' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: 4 Key Clinical Papers Multi-Day Trajectory */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="text-xs font-semibold text-[#0B1F3A]">
                {lang === 'ar'
                  ? 'مسار الأوراق السريرية الأربع الرئيسية (%)'
                  : 'Key Clinical Papers Trajectory (%)'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'ar'
                  ? 'انقر على أي ورقة لإظهارها أو إخفائها'
                  : 'Toggle individual clinical papers to compare trends'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {PAPER_SERIES.map((ps) => {
                const active = visiblePapers[ps.key];
                return (
                  <button
                    key={ps.key}
                    type="button"
                    onClick={() => togglePaper(ps.key)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-500 border-slate-200 hover:text-slate-800'
                    }`}
                  >
                    {lang === 'ar' ? ps.labelAr : ps.labelEn.split(' ')[0]}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="h-[250px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  formatter={(val: unknown) => [`${Number(val ?? 0).toFixed(1)}%`, '']}
                  contentStyle={{ fontSize: '12px', borderRadius: '6px', borderColor: '#E2E8F0' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                {PAPER_SERIES.filter((ps) => visiblePapers[ps.key]).map((ps) => (
                  <Line
                    key={ps.key}
                    type="monotone"
                    dataKey={ps.key}
                    name={lang === 'ar' ? ps.labelAr : ps.labelEn}
                    stroke={ps.color}
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: ps.color }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Bed Movement Chart (Admissions vs Discharges) + Chronological Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-3">
            <h3 className="text-xs font-semibold text-[#0B1F3A]">
              {lang === 'ar'
                ? 'حركة الأسرّة اليومية: الدخول الجديد مقابل الخروج'
                : 'Daily Bed Movement: New Admissions vs. Discharges'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {lang === 'ar'
                ? 'استبعاد كامل للرعاية المنزلية والغسيل والطوارئ والعيادات والتجريبي'
                : 'Core inpatient beds only (Home Care, Dialysis, ER, OPD & Test excluded)'}
            </p>
          </div>
          <div className="h-[240px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{ fontSize: '12px', borderRadius: '6px', borderColor: '#E2E8F0' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  dataKey="newAdmissions"
                  name={lang === 'ar' ? 'دخول جديد' : 'New Admissions'}
                  fill="#0D7377"
                  radius={[3, 3, 0, 0]}
                  barSize={14}
                />
                <Bar
                  dataKey="dischargedCount"
                  name={lang === 'ar' ? 'خروج' : 'Discharged'}
                  fill="#D97706"
                  radius={[3, 3, 0, 0]}
                  barSize={14}
                />
                <Line
                  type="monotone"
                  dataKey="coreCensus"
                  name={lang === 'ar' ? 'إجمالي الأسرّة الفعلية' : 'Core Census'}
                  stroke="#0B1F3A"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#0B1F3A' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-[#0B1F3A]">
                {lang === 'ar'
                  ? 'جدول المقارنة الزمنية اليومي'
                  : 'Chronological Day-by-Day Breakdown'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'ar'
                  ? 'انقر على أي تاريخ لفتح تفاصيل ذلك اليوم'
                  : 'Click any row to inspect that single reporting date'}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[260px]">
            <table className="w-full text-[11px] border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="py-2 px-3 text-start">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                  <th className="py-2 px-2 text-end">{lang === 'ar' ? 'الأسرّة' : 'Beds'}</th>
                  <th className="py-2 px-2 text-end">{lang === 'ar' ? 'دخول/خروج' : '+Adm/-Dis'}</th>
                  <th className="py-2 px-2 text-end">{lang === 'ar' ? 'الامتثال' : 'Comp %'}</th>
                  <th className="py-2 px-2 text-end">{lang === 'ar' ? 'الناقص' : 'Missing'}</th>
                  <th className="py-2 px-2 text-end">IA</th>
                  <th className="py-2 px-2 text-end">VTE</th>
                  <th className="py-2 px-2 text-end">HO</th>
                  <th className="py-2 px-3 text-end">PN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-data">
                {[...series].reverse().map((row) => (
                  <tr
                    key={row.date}
                    onClick={() => onSelectDate?.(row.date)}
                    className="hover:bg-teal-50/50 cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-3 font-semibold text-[#0B1F3A] whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="py-2 px-2 text-end text-slate-700">{row.coreCensus}</td>
                    <td className="py-2 px-2 text-end whitespace-nowrap">
                      {row.newAdmissions !== null && row.dischargedCount !== null ? (
                        <>
                          <span className="text-[#0D7377]">+{row.newAdmissions}</span>
                          <span className="text-slate-300 mx-0.5">/</span>
                          <span className="text-amber-700">-{row.dischargedCount}</span>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-end font-semibold text-[#0D7377]">
                      {row.overallCompliancePct.toFixed(1)}%
                    </td>
                    <td
                      className={`py-2 px-2 text-end font-semibold ${
                        row.missingDocs > 0 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {row.missingDocs}
                    </td>
                    <td className="py-2 px-2 text-end text-slate-700">
                      {row.initialAssessmentPct !== null
                        ? `${row.initialAssessmentPct.toFixed(0)}%`
                        : '—'}
                    </td>
                    <td className="py-2 px-2 text-end text-slate-700">
                      {row.vtePct !== null ? `${row.vtePct.toFixed(0)}%` : '—'}
                    </td>
                    <td className="py-2 px-2 text-end text-slate-700">
                      {row.handOverPct !== null ? `${row.handOverPct.toFixed(0)}%` : '—'}
                    </td>
                    <td className="py-2 px-3 text-end text-slate-700">
                      {row.progressNotesPct !== null ? `${row.progressNotesPct.toFixed(0)}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
