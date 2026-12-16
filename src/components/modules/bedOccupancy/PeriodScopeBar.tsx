import React from 'react';
import { Calendar, CalendarRange, Loader2 } from 'lucide-react';
import { Language } from '../../../types/models';
import { DailyCloudSnapshotSummary, shiftIsoDate } from '../../../utils/multiDayTrendEngine';

export type RetrievalMode = 'single_day' | 'period';

export interface PeriodScopeValue {
  mode: RetrievalMode;
  singleDate: string;
  fromDate: string;
  toDate: string;
}

interface PeriodScopeBarProps {
  value: PeriodScopeValue;
  onChange: (next: PeriodScopeValue) => void;
  availableDates: string[]; // sorted newest -> oldest
  allDailySummaries: DailyCloudSnapshotSummary[];
  matchedSheetCount: number;
  loadingCloudDates?: boolean;
  lang: Language;
  rightSlot?: React.ReactNode;
}

export function resolvePeriodScopeDates(
  value: PeriodScopeValue,
  availableDates: string[]
): string[] {
  if (availableDates.length === 0) return [];
  const newest = availableDates[0];
  const oldest = availableDates[availableDates.length - 1];

  if (value.mode === 'single_day') {
    const target =
      value.singleDate && availableDates.includes(value.singleDate)
        ? value.singleDate
        : newest;
    return [target];
  }

  const from = value.fromDate || oldest;
  const to = value.toDate || newest;
  const lo = from <= to ? from : to;
  const hi = from <= to ? to : from;

  const matched = availableDates.filter((d) => d >= lo && d <= hi);
  return matched.length > 0 ? matched : [newest];
}

export function formatPeriodScopeLabel(
  value: PeriodScopeValue,
  matchedDates: string[],
  isAr: boolean
): string {
  if (matchedDates.length === 0) return '—';
  if (matchedDates.length === 1 || value.mode === 'single_day') {
    return matchedDates[0];
  }
  const hi = matchedDates[0];
  const lo = matchedDates[matchedDates.length - 1];
  return isAr
    ? `${lo} → ${hi} (${matchedDates.length} شيت)`
    : `${lo} to ${hi} (${matchedDates.length} sheets)`;
}

export function PeriodScopeBar({
  value,
  onChange,
  availableDates,
  allDailySummaries,
  matchedSheetCount,
  loadingCloudDates = false,
  lang,
  rightSlot,
}: PeriodScopeBarProps) {
  const isAr = lang === 'ar';
  const newest = availableDates[0] || '';
  const oldest = availableDates[availableDates.length - 1] || '';

  const summaryByDate = new Map(allDailySummaries.map((s) => [s.snapshotDate, s]));

  const applyRangePreset = (days: number | 'all') => {
    if (!newest) return;
    if (days === 'all') {
      onChange({
        mode: 'period',
        singleDate: value.singleDate || newest,
        fromDate: oldest || newest,
        toDate: newest,
      });
      return;
    }
    const targetStart = shiftIsoDate(newest, -(days - 1));
    const boundedStart = oldest && targetStart < oldest ? oldest : targetStart;
    onChange({
      mode: 'period',
      singleDate: value.singleDate || newest,
      fromDate: boundedStart,
      toDate: newest,
    });
  };

  if (availableDates.length === 0) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Mode Switch: Single Day vs Date Period */}
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 text-xs">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                mode: 'single_day',
                singleDate: value.singleDate || newest,
              })
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded transition-colors whitespace-nowrap ${
              value.mode === 'single_day'
                ? 'bg-[#0B1F3A] text-white font-medium'
                : 'text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{isAr ? 'يوم واحد' : 'Single Day'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...value,
                mode: 'period',
                fromDate: value.fromDate || oldest || newest,
                toDate: value.toDate || newest,
              })
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded transition-colors whitespace-nowrap ${
              value.mode === 'period'
                ? 'bg-[#0D7377] text-white font-medium'
                : 'text-slate-600 hover:text-[#0B1F3A]'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5" />
            <span>{isAr ? 'فترة زمنية' : 'Date Period'}</span>
          </button>
        </div>

        {/* Single Day Selector */}
        {value.mode === 'single_day' ? (
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-500 font-medium">
              {isAr ? 'تاريخ الشيت:' : 'Sheet Date:'}
            </label>
            <select
              value={value.singleDate || newest}
              onChange={(e) =>
                onChange({
                  ...value,
                  mode: 'single_day',
                  singleDate: e.target.value,
                })
              }
              className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-mono-data font-medium text-[#0B1F3A] focus:outline-none focus:border-[#0D7377]"
              aria-label={isAr ? 'تاريخ الشيت' : 'Sheet Date'}
            >
              {availableDates.map((d) => {
                const s = summaryByDate.get(d);
                return (
                  <option key={d} value={d}>
                    {d}
                    {s ? ` (${s.coreInpatientCount} ${isAr ? 'مريض' : 'pts'})` : ''}
                  </option>
                );
              })}
            </select>
          </div>
        ) : (
          /* Date Period Inputs + Quick Presets */
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">{isAr ? 'من:' : 'From:'}</span>
              <input
                type="date"
                value={value.fromDate || oldest}
                min={oldest}
                max={newest}
                onChange={(e) =>
                  onChange({
                    ...value,
                    mode: 'period',
                    fromDate: e.target.value,
                  })
                }
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-mono-data text-[#0B1F3A] focus:outline-none focus:border-[#0D7377]"
                aria-label={isAr ? 'من تاريخ' : 'From Date'}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">{isAr ? 'إلى:' : 'To:'}</span>
              <input
                type="date"
                value={value.toDate || newest}
                min={oldest}
                max={newest}
                onChange={(e) =>
                  onChange({
                    ...value,
                    mode: 'period',
                    toDate: e.target.value,
                  })
                }
                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-mono-data text-[#0B1F3A] focus:outline-none focus:border-[#0D7377]"
                aria-label={isAr ? 'إلى تاريخ' : 'To Date'}
              />
            </div>
            <div className="inline-flex items-center gap-1">
              {([7, 14, 30, 45] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => applyRangePreset(days)}
                  className="h-7 px-2 text-[11px] font-mono-data font-medium rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-teal-50 hover:text-[#0D7377] hover:border-teal-200 transition-colors"
                >
                  {days}d
                </button>
              ))}
              <button
                type="button"
                onClick={() => applyRangePreset('all')}
                className="h-7 px-2 text-[11px] font-medium rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-teal-50 hover:text-[#0D7377] hover:border-teal-200 transition-colors"
              >
                {isAr ? `الكل (${availableDates.length})` : `All (${availableDates.length})`}
              </button>
            </div>
          </div>
        )}

        {/* Active Retrieved Sheets Indicator */}
        <div className="flex items-center gap-2 text-xs font-mono-data text-slate-600 ps-1">
          {loadingCloudDates ? (
            <span className="inline-flex items-center gap-1.5 text-[#0D7377] font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {isAr ? 'جاري استرجاع الشيتات من السحابة...' : 'Retrieving sheets from cloud...'}
            </span>
          ) : (
            <span>
              {isAr
                ? `تم استرجاع ${matchedSheetCount} شيت`
                : `${matchedSheetCount} ${matchedSheetCount === 1 ? 'sheet' : 'sheets'} retrieved`}
            </span>
          )}
        </div>
      </div>

      {rightSlot && <div className="flex flex-wrap items-center gap-2 shrink-0">{rightSlot}</div>}
    </div>
  );
}
