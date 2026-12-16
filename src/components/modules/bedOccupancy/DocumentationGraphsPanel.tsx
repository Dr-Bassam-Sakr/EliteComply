import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Language } from '../../../types/models';
import { pickLang } from '../../../i18n/translations';
import {
  BedFieldTabId,
  OverviewAuditSummary,
  SingleFieldAuditReport,
  UNASSIGNED_SPECIALIST_LABEL,
} from '../../../utils/bedFieldReviewEngine';
import { SectionCard } from '../../ui/CommonUI';

interface DocumentationGraphsPanelProps {
  overview: OverviewAuditSummary;
  lang: Language;
  onSelectDocTab?: (fieldId: BedFieldTabId) => void;
  onUploadSecondDay?: () => void;
}

function getComplianceBarColor(pct: number, target: number): string {
  if (pct >= target) return '#0D7377';
  if (pct >= Math.max(0, target - 15)) return '#D97706';
  return '#DC2626';
}

function truncateLabel(text: string, maxLen = 22): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export function DocumentationGraphsPanel({
  overview,
  lang,
  onSelectDocTab,
  onUploadSecondDay,
}: DocumentationGraphsPanelProps) {
  const isAr = lang === 'ar';
  const target = overview.targetPct;
  const [trendView, setTrendView] = useState<'trend_line' | 'dod_bars'>('trend_line');

  // 1. Bar Chart — Compliance % by Documentation Type (all 8 scored papers)
  const docTypeData = useMemo(
    () =>
      overview.scoredDocSummaries.map((rep) => ({
        fieldId: rep.field.id,
        name: pickLang(lang, rep.field.shortLabelEn, rep.field.shortLabelAr),
        fullLabel: pickLang(lang, rep.field.labelEn, rep.field.labelAr),
        pct: rep.completePct !== null ? Number(rep.completePct.toFixed(1)) : 0,
        hasEligible: rep.eligibleCount > 0,
        complete: rep.completeCount,
        eligible: rep.eligibleCount,
        blank: rep.blankCount,
        na: rep.notApplicableCount,
      })),
    [overview.scoredDocSummaries, lang]
  );

  // 2. Grouped Bar Chart — Documentation Compliance by Specialty / Department (top 8 by census)
  const specialtyGroupedData = useMemo(
    () =>
      overview.specialtyMatrix.slice(0, 8).map((s) => ({
        specialty: truncateLabel(s.specialty, 16),
        fullSpecialty: s.specialty,
        patients: s.patientCount,
        initial: s.initialPct !== null ? Number(s.initialPct.toFixed(1)) : 0,
        vte: s.vtePct !== null ? Number(s.vtePct.toFixed(1)) : 0,
        handover: s.handoverPct !== null ? Number(s.handoverPct.toFixed(1)) : 0,
        progress: s.progressPct !== null ? Number(s.progressPct.toFixed(1)) : 0,
        meds: s.medicationPct !== null ? Number(s.medicationPct.toFixed(1)) : 0,
      })),
    [overview.specialtyMatrix]
  );

  // 3. Horizontal Bar Chart — Responsible Documenting Specialist Performance ONLY (NEVER Consultant)
  const specialistChartData = useMemo(() => {
    const named = overview.specialistPerformance.filter((c) => !c.isUnassigned);
    const list = named.length > 0 ? named : overview.specialistPerformance;
    return list.slice(0, 10).map((c) => ({
      name: `${truncateLabel(c.name, 20)} (n=${c.patientCount})`,
      fullName: c.name,
      patients: c.patientCount,
      daysActive: c.daysActive,
      complete: c.completeDocs,
      blank: c.blankDocs,
      eligible: c.eligibleDocs,
      pct: c.compliancePct !== null ? Number(c.compliancePct.toFixed(1)) : 0,
    }));
  }, [overview.specialistPerformance]);

  // 4. Daily Trend & Day-over-Day Series
  const dodChartData = useMemo(
    () =>
      overview.scoredDocSummaries.map((rep) => ({
        name: pickLang(lang, rep.field.shortLabelEn, rep.field.shortLabelAr),
        fullLabel: pickLang(lang, rep.field.labelEn, rep.field.labelAr),
        today: rep.completePct !== null ? Number(rep.completePct.toFixed(1)) : 0,
        yesterday:
          rep.dayOverDay.yesterdayPct !== null
            ? Number(rep.dayOverDay.yesterdayPct.toFixed(1))
            : 0,
        delta:
          rep.dayOverDay.deltaPct !== null ? Number(rep.dayOverDay.deltaPct.toFixed(1)) : null,
      })),
    [overview.scoredDocSummaries, lang]
  );

  const hasMultiDay = overview.dailyTrendSeries.length >= 2;

  return (
    <div className="space-y-6">
      {/* Row 1: Compliance % by Documentation Type + Daily Trend Across Uploaded Dates */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 1: Compliance % by Documentation Type */}
        <SectionCard
          title={
            isAr
              ? 'نسبة الامتثال حسب نوع الورقة التوثيقية (8 أوراق)'
              : 'Compliance % by Documentation Paper (8 Scored Papers)'
          }
          subtitle={
            isAr
              ? `الخط المتقطع = المستهدف (${target}%) · استبعاد يوم الدخول والعمليات غير المنطبقة من المقام`
              : `Dashed line = Hospital Target (${target}%) · Admission-Day & No-Operation N/A excluded`
          }
        >
          <div className="h-[300px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={docTypeData}
                margin={{ top: 14, right: 16, left: 0, bottom: 26 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#334155' }}
                  interval={0}
                  angle={-18}
                  textAnchor="end"
                  height={48}
                />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(11, 31, 58, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const item = payload[0].payload as (typeof docTypeData)[number];
                    return (
                      <div className="bg-white border border-slate-200 rounded-md shadow-md px-3 py-2 text-xs space-y-1">
                        <div className="font-semibold text-[#0B1F3A]">{item.fullLabel}</div>
                        <div className="font-mono-data text-[#0D7377] font-semibold">
                          {item.hasEligible ? `${item.pct.toFixed(1)}%` : 'N/A'} (
                          {item.complete}/{item.eligible})
                        </div>
                        <div className="text-slate-500 font-mono-data">
                          Blank: {item.blank} · N/A: {item.na}
                        </div>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  y={target}
                  stroke="#0B1F3A"
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Target ${target}%`,
                    position: 'insideTopRight',
                    fill: '#0B1F3A',
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                />
                <Bar
                  dataKey="pct"
                  radius={[4, 4, 0, 0]}
                  barSize={28}
                  onClick={(barData) => {
                    const candidate = barData as unknown as {
                      fieldId?: BedFieldTabId;
                      payload?: { fieldId?: BedFieldTabId };
                    };
                    const clickedId = candidate?.payload?.fieldId || candidate?.fieldId;
                    if (onSelectDocTab && clickedId) {
                      onSelectDocTab(clickedId);
                    }
                  }}
                  style={{ cursor: onSelectDocTab ? 'pointer' : 'default' }}
                >
                  {docTypeData.map((entry) => (
                    <Cell
                      key={entry.fieldId}
                      fill={
                        !entry.hasEligible
                          ? '#CBD5E1'
                          : getComplianceBarColor(entry.pct, target)
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {onSelectDocTab && (
            <div className="mt-2 text-[11px] text-slate-400">
              {isAr
                ? 'انقر على أي عمود للانتقال مباشرة إلى تبويب تدقيق تلك الورقة.'
                : 'Click any bar to jump directly to that documentation paper tab.'}
            </div>
          )}
        </SectionCard>

        {/* Chart 2: Daily Trend Line across Uploaded Dates + Day-over-Day Toggle */}
        <SectionCard
          title={
            trendView === 'trend_line'
              ? isAr
                ? 'الاتجاه اليومي عبر التواريخ المرفوعة'
                : 'Daily Compliance Trend Across Uploaded Dates'
              : isAr
              ? 'مقارنة اليوم مقابل اليوم السابق'
              : 'Today vs. Day Before by Paper'
          }
          subtitle={
            hasMultiDay
              ? isAr
                ? `${overview.dailyTrendSeries.length} تواريخ مرفوعة (${overview.dailyTrendSeries[0].date} → ${overview.dailyTrendSeries[overview.dailyTrendSeries.length - 1].date})`
                : `${overview.dailyTrendSeries.length} uploaded dates (${overview.dailyTrendSeries[0].date} → ${overview.dailyTrendSeries[overview.dailyTrendSeries.length - 1].date})`
              : isAr
              ? `تاريخ واحد مرفوع (${overview.todayDate}) — ارفع ملفات أيام إضافية لتفعيل خط الاتجاه`
              : `1 date loaded (${overview.todayDate}) — upload additional daily Bed Occupancy sheets to expand trend`
          }
          rightSlot={
            hasMultiDay ? (
              <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setTrendView('trend_line')}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                    trendView === 'trend_line'
                      ? 'bg-white text-[#0B1F3A] font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {isAr ? 'خط الاتجاه' : 'Daily Trend'}
                </button>
                <button
                  type="button"
                  onClick={() => setTrendView('dod_bars')}
                  className={`px-2.5 py-1 text-[11px] rounded transition-colors whitespace-nowrap ${
                    trendView === 'dod_bars'
                      ? 'bg-white text-[#0B1F3A] font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {isAr ? 'اليوم مقابل السابق' : 'Today vs. Prior'}
                </button>
              </div>
            ) : onUploadSecondDay ? (
              <button
                type="button"
                onClick={onUploadSecondDay}
                className="h-7 px-2.5 text-[11px] font-medium text-[#0D7377] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap"
              >
                {isAr ? '+ إضافة يوم آخر' : '+ Add Day'}
              </button>
            ) : undefined
          }
        >
          {trendView === 'trend_line' ? (
            <div className="h-[300px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={overview.dailyTrendSeries}
                  margin={{ top: 14, right: 20, left: 0, bottom: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#334155' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0].payload as OverviewAuditSummary['dailyTrendSeries'][number];
                      return (
                        <div className="bg-white border border-slate-200 rounded-md shadow-md px-3 py-2 text-xs space-y-1">
                          <div className="font-semibold text-[#0B1F3A] font-mono-data">
                            {pt.date} · n={pt.coreInpatients}
                          </div>
                          <div className="font-mono-data text-[#0D7377] font-semibold">
                            Overall: {pt.overallPct.toFixed(1)}%
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] font-mono-data text-slate-600 pt-1 border-t border-slate-100">
                            <span>Intial: {pt.initial_assessment ?? '—'}%</span>
                            <span>VTE DATA: {pt.vte_data ?? '—'}%</span>
                            <span>HandOver: {pt.handover ?? '—'}%</span>
                            <span>Progress: {pt.progress_notes ?? '—'}%</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine
                    y={target}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                    label={{
                      value: `${target}%`,
                      position: 'insideTopRight',
                      fill: '#64748B',
                      fontSize: 10,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="overallPct"
                    name={isAr ? 'الامتثال الكلي' : 'Overall Compliance %'}
                    stroke="#0B1F3A"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#0B1F3A' }}
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="initial_assessment"
                    name={isAr ? 'التقييم الأولي' : 'Intial Assess.'}
                    stroke="#0D7377"
                    strokeWidth={1.8}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="progress_notes"
                    name={isAr ? 'التقدم اليومي' : 'PrograssNotes'}
                    stroke="#2563EB"
                    strokeWidth={1.8}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="handover"
                    name={isAr ? 'التسليم' : 'HandOver'}
                    stroke="#D97706"
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[300px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dodChartData}
                  margin={{ top: 14, right: 16, left: 0, bottom: 26 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#334155' }}
                    interval={0}
                    angle={-18}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    cursor={{ fill: 'rgba(11, 31, 58, 0.04)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const item = payload[0].payload as (typeof dodChartData)[number];
                      return (
                        <div className="bg-white border border-slate-200 rounded-md shadow-md px-3 py-2 text-xs space-y-1">
                          <div className="font-semibold text-[#0B1F3A]">{item.fullLabel}</div>
                          <div className="font-mono-data text-[#0D7377]">
                            Today ({overview.todayDate}): <strong>{item.today.toFixed(1)}%</strong>
                          </div>
                          <div className="font-mono-data text-slate-600">
                            Prior ({overview.yesterdayDate}):{' '}
                            <strong>{item.yesterday.toFixed(1)}%</strong>
                          </div>
                          {item.delta !== null && (
                            <div
                              className={`font-mono-data font-semibold ${
                                item.delta > 0
                                  ? 'text-emerald-700'
                                  : item.delta < 0
                                  ? 'text-red-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              Delta: {item.delta > 0 ? `+${item.delta.toFixed(1)}%` : `${item.delta.toFixed(1)}%`}
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="yesterday"
                    name={
                      isAr
                        ? `اليوم السابق (${overview.yesterdayDate})`
                        : `Prior (${overview.yesterdayDate})`
                    }
                    fill="#94A3B8"
                    radius={[4, 4, 0, 0]}
                    barSize={14}
                  />
                  <Bar
                    dataKey="today"
                    name={isAr ? `الأحدث (${overview.todayDate})` : `Latest (${overview.todayDate})`}
                    fill="#0D7377"
                    radius={[4, 4, 0, 0]}
                    barSize={14}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Row 2: Grouped Bar Chart by Specialty + Horizontal Bar Chart for Responsible Documenting Specialist */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Chart 3: Grouped Bar Chart — Documentation Compliance by Specialty / Department */}
        <SectionCard
          title={
            isAr
              ? 'الامتثال التوثيقي حسب التخصص / القسم'
              : 'Documentation Compliance by Specialty / Department'
          }
          subtitle={
            isAr
              ? 'أكبر التخصصات من حيث عدد المنوّمين الفعليين (التقييم الأولي و VTE والتسليم والتقدم والأدوية)'
              : 'Top active specialties comparing Intial Assessment, VTE, HandOver, PrograssNotes & Medications'
          }
        >
          <div className="h-[320px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={specialtyGroupedData}
                margin={{ top: 10, right: 16, left: 0, bottom: 28 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="specialty"
                  tick={{ fontSize: 11, fill: '#334155' }}
                  interval={0}
                  angle={-18}
                  textAnchor="end"
                  height={50}
                />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(11, 31, 58, 0.04)' }}
                  formatter={(value: unknown, name: unknown) => [
                    `${Number(value ?? 0).toFixed(1)}%`,
                    String(name),
                  ]}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as (typeof specialtyGroupedData)[number] | undefined;
                    return row ? `${row.fullSpecialty} (n=${row.patients})` : '';
                  }}
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '6px',
                    borderColor: '#E2E8F0',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine y={target} stroke="#94A3B8" strokeDasharray="4 4" />
                <Bar
                  dataKey="initial"
                  name={isAr ? 'التقييم الأولي' : 'Intial Assess.'}
                  fill="#0B1F3A"
                  radius={[3, 3, 0, 0]}
                />
                <Bar dataKey="vte" name="VTE" fill="#0D7377" radius={[3, 3, 0, 0]} />
                <Bar
                  dataKey="handover"
                  name={isAr ? 'التسليم' : 'HandOver'}
                  fill="#2563EB"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="progress"
                  name={isAr ? 'التقدم اليومي' : 'PrograssNotes'}
                  fill="#14B8A6"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="meds"
                  name={isAr ? 'الأدوية' : 'Medications'}
                  fill="#64748B"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        {/* Chart 4: Horizontal Bar Chart — Responsible Documenting Specialist Performance ONLY */}
        <SectionCard
          title={
            isAr
              ? 'أداء الأخصائي الموثِّق المسؤول (مكتمل مقابل فارغ)'
              : 'Responsible Documenting Specialist (Completed vs. Blank)'
          }
          subtitle={
            isAr
              ? 'مستخرج من ملاحظات المريض (التقييم الأولي، التقدم، ملخص VTE) · الاستشاري غير مُدرج في التقييم'
              : 'Extracted from Intial Assessment, PrograssNotes & VTE Summary · Consultants are never ranked'
          }
        >
          {specialistChartData.length === 0 ? (
            <div className="h-[320px] flex items-center justify-center text-xs text-slate-400">
              {isAr
                ? 'لا توجد بيانات كافية للأخصائيين الموثِّقين.'
                : 'No Responsible Documenting Specialist data available.'}
            </div>
          ) : (
            <div className="h-[320px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={specialistChartData}
                  layout="vertical"
                  margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={165}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(11, 31, 58, 0.04)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const row = payload[0].payload as (typeof specialistChartData)[number];
                      return (
                        <div className="bg-white border border-slate-200 rounded-md shadow-md px-3 py-2 text-xs space-y-1">
                          <div className="font-semibold text-[#0B1F3A]">{row.fullName}</div>
                          <div className="text-slate-500 font-mono-data">
                            Cases: n={row.patients} · Days: {row.daysActive} · Compliance:{' '}
                            <strong className="text-[#0D7377]">{row.pct.toFixed(1)}%</strong>
                          </div>
                          <div className="font-mono-data">
                            <span className="text-emerald-700">Complete: {row.complete}</span>
                            {' · '}
                            <span className="text-amber-700">Blank: {row.blank}</span>
                            {' · '}
                            <span className="text-slate-500">Eligible: {row.eligible}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="complete"
                    stackId="docs"
                    name={isAr ? 'مكتمل' : 'Completed'}
                    fill="#0D7377"
                    barSize={16}
                  />
                  <Bar
                    dataKey="blank"
                    stackId="docs"
                    name={isAr ? 'فارغ / غير موثّق' : 'Blank / Missing'}
                    fill="#F59E0B"
                    barSize={16}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

/**
 * Dedicated per-paper interactive charts rendered inside EVERY individual documentation tab:
 * 1) Specialty Compliance Bar Chart for this paper
 * 2) Responsible Documenting Specialist Completed vs. Blank Horizontal Bar Chart for this paper
 * 3) Daily Trend Line Chart for this specific paper across uploaded dates (for scored papers)
 */
export function SingleDocumentGraphsStrip({
  report,
  overview,
  lang,
}: {
  report: SingleFieldAuditReport;
  overview: OverviewAuditSummary;
  lang: Language;
}) {
  const isAr = lang === 'ar';
  const target = overview.targetPct;
  const fieldId = report.field.id;

  const specialtyData = useMemo(
    () =>
      report.bySpecialty
        .filter((s) => s.eligibleCount > 0)
        .slice(0, 8)
        .map((s) => ({
          name: truncateLabel(s.name, 14),
          fullName: s.name,
          pct: s.compliancePct !== null ? Number(s.compliancePct.toFixed(1)) : 0,
          complete: s.completeCount,
          blank: s.blankCount,
          eligible: s.eligibleCount,
        })),
    [report.bySpecialty]
  );

  const specialistData = useMemo(() => {
    const named = report.bySpecialist.filter(
      (s) => s.eligibleCount > 0 && s.name !== UNASSIGNED_SPECIALIST_LABEL
    );
    const list = named.length > 0 ? named : report.bySpecialist.filter((s) => s.eligibleCount > 0);
    return list.slice(0, 7).map((s) => ({
      name: `${truncateLabel(s.name, 18)} (n=${s.eligibleCount})`,
      fullName: s.name,
      complete: s.completeCount,
      blank: s.blankCount,
      eligible: s.eligibleCount,
      pct: s.compliancePct !== null ? Number(s.compliancePct.toFixed(1)) : 0,
    }));
  }, [report.bySpecialist]);

  const trendKey = report.field.isScoredDocPaper
    ? (fieldId as
        | 'initial_assessment'
        | 'vte_data'
        | 'vte_summary'
        | 'handover'
        | 'progress_notes'
        | 'or_notes'
        | 'medication_names'
        | 'nutrition')
    : null;

  const trendData = useMemo(() => {
    if (!trendKey) return [];
    return overview.dailyTrendSeries.map((pt) => ({
      date: pt.date,
      pct: pt[trendKey],
      overallPct: pt.overallPct,
      coreInpatients: pt.coreInpatients,
    }));
  }, [overview.dailyTrendSeries, trendKey]);

  const fieldLabel = pickLang(lang, report.field.labelEn, report.field.labelAr);

  return (
    <div
      className={`grid grid-cols-1 gap-5 ${
        trendKey ? 'xl:grid-cols-3' : 'xl:grid-cols-2'
      }`}
    >
      {/* 1. Specialty Compliance Bar Chart for this paper */}
      <SectionCard
        title={
          isAr
            ? `امتثال التخصصات — ${fieldLabel}`
            : `Specialty Compliance — ${fieldLabel}`
        }
        subtitle={
          isAr
            ? `النسبة المئوية مقابل المستهدف (${target}%)`
            : `Completion % vs. Target (${target}%)`
        }
      >
        {specialtyData.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-xs text-slate-400">
            {isAr ? 'لا توجد حالات مؤهلة.' : 'No eligible records for this paper.'}
          </div>
        ) : (
          <div className="h-[220px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={specialtyData} margin={{ top: 10, right: 12, left: -8, bottom: 22 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#334155' }}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={42}
                />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(11, 31, 58, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0].payload as (typeof specialtyData)[number];
                    return (
                      <div className="bg-white border border-slate-200 rounded-md shadow-md px-2.5 py-2 text-xs space-y-0.5">
                        <div className="font-semibold text-[#0B1F3A]">{row.fullName}</div>
                        <div className="font-mono-data text-[#0D7377] font-semibold">
                          {row.pct.toFixed(1)}% ({row.complete}/{row.eligible})
                        </div>
                        <div className="font-mono-data text-amber-700">Blank: {row.blank}</div>
                      </div>
                    );
                  }}
                />
                <ReferenceLine y={target} stroke="#0B1F3A" strokeDasharray="4 4" />
                <Bar dataKey="pct" radius={[4, 4, 0, 0]} barSize={20}>
                  {specialtyData.map((entry) => (
                    <Cell key={entry.fullName} fill={getComplianceBarColor(entry.pct, target)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      {/* 2. Responsible Documenting Specialist Horizontal Bar Chart for this paper */}
      <SectionCard
        title={
          isAr
            ? `الأخصائيون الموثِّقون — ${fieldLabel}`
            : `Responsible Specialists — ${fieldLabel}`
        }
        subtitle={
          isAr
            ? 'مكتمل مقابل فارغ (الأخصائي المسؤول فقط)'
            : 'Completed vs. Blank (Responsible Specialist ONLY)'
        }
      >
        {specialistData.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-xs text-slate-400">
            {isAr ? 'لا توجد حالات مؤهلة.' : 'No specialist data for this paper.'}
          </div>
        ) : (
          <div className="h-[220px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={specialistData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={142}
                  tick={{ fontSize: 10, fill: '#334155' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(11, 31, 58, 0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0].payload as (typeof specialistData)[number];
                    return (
                      <div className="bg-white border border-slate-200 rounded-md shadow-md px-2.5 py-2 text-xs space-y-0.5">
                        <div className="font-semibold text-[#0B1F3A]">{row.fullName}</div>
                        <div className="font-mono-data text-[#0D7377] font-semibold">
                          {row.pct.toFixed(1)}% ({row.complete}/{row.eligible})
                        </div>
                        <div className="font-mono-data text-amber-700">Blank: {row.blank}</div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="complete" stackId="a" name={isAr ? 'مكتمل' : 'Complete'} fill="#0D7377" barSize={14} />
                <Bar
                  dataKey="blank"
                  stackId="a"
                  name={isAr ? 'فارغ' : 'Blank'}
                  fill="#F59E0B"
                  barSize={14}
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      {/* 3. Daily Trend Line Chart for this specific paper */}
      {trendKey && (
        <SectionCard
          title={
            isAr
              ? `الاتجاه اليومي — ${fieldLabel}`
              : `Daily Trend — ${fieldLabel}`
          }
          subtitle={
            isAr
              ? `عبر ${trendData.length} يوم مرفوع مقارنة بالامتثال الكلي`
              : `Across ${trendData.length} uploaded date(s) vs. Overall`
          }
        >
          <div className="h-[220px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 10, right: 16, left: -8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#334155' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip
                  formatter={(val: unknown, name: unknown) => [
                    val === null || val === undefined ? 'N/A' : `${Number(val).toFixed(1)}%`,
                    String(name),
                  ]}
                  contentStyle={{ fontSize: '11px', borderRadius: '6px', borderColor: '#E2E8F0' }}
                />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <ReferenceLine y={target} stroke="#94A3B8" strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="pct"
                  name={fieldLabel}
                  stroke="#0D7377"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#0D7377' }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="overallPct"
                  name={isAr ? 'الكلي' : 'Overall'}
                  stroke="#94A3B8"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  dot={{ r: 2.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
