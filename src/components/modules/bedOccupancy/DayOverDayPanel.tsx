import React, { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Calendar, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { pickLang } from '../../../i18n/translations';
import {
  computeDayOverDayComparison,
  DailyBedSnapshot,
  DOC_AUDIT_CATEGORIES,
  DocAuditCategoryId,
} from '../../../utils/bedOccupancyAuditEngine';
import { computeAllColumnsDayOverDay } from '../../../utils/bedFieldReviewEngine';
import { SectionCard } from '../../ui/CommonUI';

interface DayOverDayPanelProps {
  snapshots: DailyBedSnapshot[];
  onUploadAnotherDay?: () => void;
}

function getCategoryLabel(catId: DocAuditCategoryId, lang: 'en' | 'ar'): string {
  const found = DOC_AUDIT_CATEGORIES.find((c) => c.id === catId);
  if (!found) return catId;
  return pickLang(lang, found.labelEn, found.labelAr);
}

function formatDelta(delta: number | null): { text: string; tone: string } {
  if (delta === null) return { text: 'N/A', tone: 'text-slate-400' };
  if (Math.abs(delta) < 0.05) return { text: '0.0% (No change)', tone: 'text-slate-500' };
  if (delta > 0) return { text: `+${delta.toFixed(1)}%`, tone: 'text-emerald-700 font-semibold' };
  return { text: `${delta.toFixed(1)}%`, tone: 'text-red-700 font-semibold' };
}

export function DayOverDayPanel({
  snapshots,
  onUploadAnotherDay,
}: DayOverDayPanelProps) {
  const { lang, t } = useApp();
  const di = t.dataImport;

  const [todayDateOverride, setTodayDateOverride] = useState<string>('');
  const [yesterdayDateOverride, setYesterdayDateOverride] = useState<string>('');

  const todaySnapshot = useMemo(() => {
    if (snapshots.length === 0) return null;
    if (todayDateOverride) {
      const match = snapshots.find((s) => s.date === todayDateOverride);
      if (match) return match;
    }
    return snapshots[0];
  }, [snapshots, todayDateOverride]);

  const yesterdaySnapshot = useMemo(() => {
    if (snapshots.length < 2 || !todaySnapshot) return null;
    if (yesterdayDateOverride && yesterdayDateOverride !== todaySnapshot.date) {
      const match = snapshots.find((s) => s.date === yesterdayDateOverride);
      if (match) return match;
    }
    // Default to the closest earlier dated snapshot before todaySnapshot
    const earlier = snapshots.find((s) => s.date < todaySnapshot.date);
    if (earlier) return earlier;
    return snapshots.find((s) => s.date !== todaySnapshot.date) || null;
  }, [snapshots, todaySnapshot, yesterdayDateOverride]);

  const comparison = useMemo(() => {
    if (!todaySnapshot || !yesterdaySnapshot) return null;
    return computeDayOverDayComparison(todaySnapshot, yesterdaySnapshot);
  }, [todaySnapshot, yesterdaySnapshot]);

  const columnDeltas = useMemo(() => {
    if (!todaySnapshot || !yesterdaySnapshot) return [];
    return computeAllColumnsDayOverDay(todaySnapshot, yesterdaySnapshot);
  }, [todaySnapshot, yesterdaySnapshot]);

  if (snapshots.length === 0) {
    return (
      <SectionCard title={di.dayOverDayTitle} subtitle={di.dayOverDaySubtitle}>
        <div className="py-10 text-center space-y-3">
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {lang === 'ar'
              ? 'ارفع ملفين لتاريخين مختلفين لمقارنة التغييرات اليومية بين الأمس واليوم.'
              : 'Upload at least two dated Bed Occupancy files to compare day-over-day changes.'}
          </p>
          {onUploadAnotherDay && (
            <button
              type="button"
              onClick={onUploadAnotherDay}
              className="inline-flex items-center gap-2 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'رفع ملفات يومية' : 'Upload Daily Sheets'}</span>
            </button>
          )}
        </div>
      </SectionCard>
    );
  }

  if (snapshots.length === 1 || !comparison) {
    return (
      <SectionCard title={di.dayOverDayTitle} subtitle={di.dayOverDaySubtitle}>
        <div className="py-8 text-center space-y-3">
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {lang === 'ar'
              ? `يوجد حالياً يوم واحد محفوظ (${snapshots[0].date}). ارفع ملف يوم آخر لعرض المقارنة اليومية.`
              : `1 day saved (${snapshots[0].date}). Upload another day's sheet to compare changes.`}
          </p>
          {onUploadAnotherDay && (
            <button
              type="button"
              onClick={onUploadAnotherDay}
              className="inline-flex items-center gap-2 h-9 px-4 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'رفع يوم إضافي' : 'Upload Another Day'}</span>
            </button>
          )}
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-6">
      {/* Snapshot Selection Bar + Category-by-Category Day-over-Day Delta */}
      <SectionCard
        title={di.dayOverDayTitle}
        subtitle={`${comparison.todayDate} (${comparison.todayInpatientCount} Core Inpatients) vs. ${comparison.yesterdayDate} (${comparison.yesterdayInpatientCount} Core Inpatients) · ${comparison.carriedOverPatientCount} in-house patients tracked across both days`}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">{di.compareTodayLabel}:</span>
              <select
                value={comparison.todayDate}
                onChange={(e) => setTodayDateOverride(e.target.value)}
                className="h-8 px-2 font-mono-data border border-slate-200 rounded bg-white text-[#0B1F3A]"
              >
                {snapshots.map((s) => (
                  <option key={s.date} value={s.date}>
                    {s.date}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">{di.compareYesterdayLabel}:</span>
              <select
                value={comparison.yesterdayDate}
                onChange={(e) => setYesterdayDateOverride(e.target.value)}
                className="h-8 px-2 font-mono-data border border-slate-200 rounded bg-white text-slate-700"
              >
                {snapshots
                  .filter((s) => s.date !== comparison.todayDate)
                  .map((s) => (
                    <option key={s.date} value={s.date}>
                      {s.date}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Quick Headline Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60">
              <div className="text-slate-500">Tracked Across Both Days</div>
              <div className="text-lg font-semibold font-mono-data text-[#0B1F3A] mt-0.5">
                {comparison.carriedOverPatientCount}{' '}
                <span className="text-xs font-normal text-slate-500">in-house patients</span>
              </div>
            </div>
            <div className="border border-emerald-200 rounded-md p-3 bg-emerald-50/40">
              <div className="text-emerald-900">Resolved Gaps Today</div>
              <div className="text-lg font-semibold font-mono-data text-emerald-700 mt-0.5">
                {comparison.resolvedGaps.reduce((s, g) => s + g.categories.length, 0)}{' '}
                <span className="text-xs font-normal text-emerald-800">
                  docs ({comparison.resolvedGaps.length} patients)
                </span>
              </div>
            </div>
            <div className="border border-red-200 rounded-md p-3 bg-red-50/50">
              <div className="text-red-900">Persistent Deficiencies (2+ Days)</div>
              <div className="text-lg font-semibold font-mono-data text-red-700 mt-0.5">
                {comparison.persistentDeficiencies.reduce((s, g) => s + g.categories.length, 0)}{' '}
                <span className="text-xs font-normal text-red-800">
                  docs ({comparison.persistentDeficiencies.length} patients)
                </span>
              </div>
            </div>
            <div className="border border-slate-200 rounded-md p-3 bg-slate-50/60">
              <div className="text-slate-500">Categories Improved vs. Declined</div>
              <div className="text-lg font-semibold font-mono-data text-[#0B1F3A] mt-0.5">
                <span className="text-emerald-700">
                  {comparison.categoryDeltas.filter((c) => (c.deltaPct ?? 0) > 0.05).length} up
                </span>
                <span className="text-slate-400 mx-1.5">/</span>
                <span className="text-red-700">
                  {comparison.categoryDeltas.filter((c) => (c.deltaPct ?? 0) < -0.05).length} down
                </span>
              </div>
            </div>
          </div>

          {/* Column-by-Column Day-over-Day Delta Matrix (All 11 Bed Occupancy Columns) */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2.5 px-3 text-start">Bed Occupancy Column</th>
                  <th className="py-2.5 px-2.5 text-end">
                    Day Before ({comparison.yesterdayDate})
                  </th>
                  <th className="py-2.5 px-2.5 text-end">Yesterday %</th>
                  <th className="py-2.5 px-2.5 text-end">Today ({comparison.todayDate})</th>
                  <th className="py-2.5 px-2.5 text-end">Today %</th>
                  <th className="py-2.5 px-2.5 text-end">Delta (+/- %)</th>
                  <th className="py-2.5 px-2.5 text-end">Newly Completed</th>
                  <th className="py-2.5 px-3 text-end">Carry-Over Blank (2+d)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {columnDeltas.map((row) => {
                  const d = formatDelta(row.deltaPct);
                  return (
                    <tr key={row.field.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#0B1F3A]">
                          {pickLang(lang, row.field.labelEn, row.field.labelAr)}
                        </div>
                        <div className="text-[10px] font-mono-data text-slate-500">
                          {row.field.excelColumn}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-600">
                        {row.yesterdayComplete} / {row.yesterdayEligible}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data text-slate-700">
                        {row.yesterdayPct !== null ? `${row.yesterdayPct.toFixed(1)}%` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data text-[#0B1F3A] font-medium">
                        {row.todayComplete} / {row.todayEligible}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data font-semibold text-[#0B1F3A]">
                        {row.todayPct !== null ? `${row.todayPct.toFixed(1)}%` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 ${d.tone}`}>
                          {row.deltaPct !== null && row.deltaPct > 0.05 && (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {row.deltaPct !== null && row.deltaPct < -0.05 && (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          )}
                          <span>{d.text}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-end font-mono-data">
                        <span
                          className={
                            row.newlyCompletedCount > 0
                              ? 'font-semibold text-emerald-700'
                              : 'text-slate-400'
                          }
                        >
                          {row.newlyCompletedCount}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-data">
                        <span
                          className={
                            row.carryOverBlankCount > 0
                              ? 'font-semibold text-red-700'
                              : 'text-slate-400'
                          }
                        >
                          {row.carryOverBlankCount}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>

      {/* Resolved Gaps vs. Persistent Deficiencies (Carried Over 2+ Consecutive Days) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          title={`${di.resolvedGapsTitle} (${comparison.resolvedGaps.length})`}
          subtitle="Patients who had Blank / Unverified documentation yesterday and now have Complete entries today."
        >
          {comparison.resolvedGaps.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No documentation gaps were resolved between {comparison.yesterdayDate} and{' '}
              {comparison.todayDate}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {comparison.resolvedGaps.map((item) => (
                <div
                  key={`${item.bedNumber}-${item.patientName}`}
                  className="py-3 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="font-mono-data font-semibold text-[#0B1F3A]">
                        {item.bedNumber}
                      </span>
                      <span className="font-medium text-[#0B1F3A]">{item.patientName}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 ps-5">
                      {item.specialty} · {item.physician}
                    </div>
                    <div className="text-[11px] text-emerald-800 font-medium mt-1 ps-5">
                      Resolved:{' '}
                      {item.categories.map((c) => getCategoryLabel(c, lang)).join(' · ')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title={`${di.persistentDeficienciesTitle} (${comparison.persistentDeficiencies.length})`}
          subtitle="In-house patients whose documentation remained Blank / Unverified across both consecutive daily snapshots (flagged for immediate escalation)."
        >
          {comparison.persistentDeficiencies.length === 0 ? (
            <p className="text-xs text-emerald-700 font-medium py-4">
              Zero persistent 2+ day deficiencies detected between {comparison.yesterdayDate} and{' '}
              {comparison.todayDate}.
            </p>
          ) : (
            <div className="divide-y divide-red-100">
              {comparison.persistentDeficiencies.map((item) => (
                <div
                  key={`${item.bedNumber}-${item.patientName}`}
                  className="py-3 px-3 -mx-3 rounded bg-red-50/50 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
                      <span className="font-mono-data font-semibold text-red-950">
                        {item.bedNumber}
                      </span>
                      <span className="font-semibold text-red-950">{item.patientName}</span>
                    </div>
                    <span className="text-[11px] font-mono-data font-semibold text-red-700 whitespace-nowrap">
                      2+ Days Overdue
                    </span>
                  </div>
                  <div className="text-[11px] text-red-900/80 mt-0.5 ps-5">
                    {item.specialty} · {item.physician} · Admitted {item.admissionDate}
                  </div>
                  <div className="text-[11px] text-red-800 font-semibold mt-1 ps-5">
                    Still Blank:{' '}
                    {item.categories.map((c) => getCategoryLabel(c, lang)).join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      {/* Top & Lowest Documenters (Today vs. Yesterday) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          title={di.topDocumentersTitle}
          subtitle="Physicians with the highest Core Inpatient documentation completion rates today vs. yesterday (showing eligible sample size)."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-2 text-start">Physician</th>
                  <th className="py-2 px-2 text-end">Patients / Docs</th>
                  <th className="py-2 px-2 text-end">Yesterday %</th>
                  <th className="py-2 px-2 text-end">Today %</th>
                  <th className="py-2 ps-2 text-end">Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparison.topDocumenters.map((p) => {
                  const d = formatDelta(p.deltaPct);
                  return (
                    <tr key={p.physician} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pe-2">
                        <div className="font-medium text-[#0B1F3A]">{p.physician}</div>
                        <div className="text-[10px] text-slate-500">{p.specialty}</div>
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                        {p.todayPatients} pts · {p.todayCompleteDocs}/{p.todayEligibleDocs}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-slate-500">
                        {p.yesterdayCompletionPct !== null
                          ? `${p.yesterdayCompletionPct.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data font-semibold text-emerald-700">
                        {p.todayCompletionPct !== null
                          ? `${p.todayCompletionPct.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className={`py-2.5 ps-2 text-end font-mono-data ${d.tone}`}>
                        {d.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <SectionCard
          title={di.lowestDocumentersTitle}
          subtitle="Physicians with the most pending Blank / Unverified documentation items today compared to yesterday."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2 pe-2 text-start">Physician</th>
                  <th className="py-2 px-2 text-end">Pending Yesterday</th>
                  <th className="py-2 px-2 text-end">Pending Today</th>
                  <th className="py-2 px-2 text-end">Today % (n)</th>
                  <th className="py-2 ps-2 text-end">Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {comparison.lowestDocumenters.map((p) => {
                  const d = formatDelta(p.deltaPct);
                  return (
                    <tr key={p.physician} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pe-2">
                        <div className="font-medium text-[#0B1F3A]">{p.physician}</div>
                        <div className="text-[10px] text-slate-500">{p.specialty}</div>
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-slate-600">
                        {p.yesterdayPendingDocs}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-end font-mono-data font-semibold ${
                          p.todayPendingDocs > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {p.todayPendingDocs}
                      </td>
                      <td className="py-2.5 px-2 text-end font-mono-data text-slate-700">
                        {p.todayCompletionPct !== null
                          ? `${p.todayCompletionPct.toFixed(1)}%`
                          : '—'}{' '}
                        <span className="text-slate-400">({p.todayEligibleDocs})</span>
                      </td>
                      <td className={`py-2.5 ps-2 text-end font-mono-data ${d.tone}`}>
                        {d.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
