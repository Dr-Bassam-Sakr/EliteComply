import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DateSelectionPreset, RETENTION_WINDOW_DAYS } from '../../utils/multiDayTrendEngine';

const MONTH_NAMES_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_NAMES_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEKDAYS_AR = ['أح', 'إث', 'ثل', 'أر', 'خم', 'جم', 'سب'];

function parseIsoYearMonth(isoDate: string): { year: number; month: number } {
  const m = isoDate.match(/^(\d{4})-(\d{2})-/);
  if (m) return { year: Number(m[1]), month: Number(m[2]) - 1 };
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function formatCompactRangeLabel(datesAsc: string[], lang: 'en' | 'ar'): string {
  if (datesAsc.length === 0) return lang === 'ar' ? 'لا توجد تواريخ' : 'No Dates';
  if (datesAsc.length === 1) return datesAsc[0];
  const first = datesAsc[0].slice(5); // MM-DD
  const last = datesAsc[datesAsc.length - 1].slice(5);
  return lang === 'ar'
    ? `${datesAsc.length} أيام · ${first} → ${last}`
    : `${datesAsc.length} days · ${first} → ${last}`;
}

export function HeaderCalendarPopover() {
  const {
    availableReportingDates,
    selectedDates,
    datePreset,
    toggleSelectedDate,
    selectSingleDate,
    applyDatePreset,
    allDailySummaries,
    retentionCutoffDate,
    loadingCloudDates,
    lang,
  } = useApp();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const latestDate = availableReportingDates[0] || new Date().toISOString().slice(0, 10);
  const initialYM = parseIsoYearMonth(latestDate);
  const [viewYear, setViewYear] = useState<number>(initialYM.year);
  const [viewMonth, setViewMonth] = useState<number>(initialYM.month);

  // Sync displayed calendar month when newest date changes
  useEffect(() => {
    if (availableReportingDates.length > 0) {
      const ym = parseIsoYearMonth(availableReportingDates[0]);
      setViewYear(ym.year);
      setViewMonth(ym.month);
    }
  }, [availableReportingDates]);

  // Outside click and Escape dismissal
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const summaryByDate = useMemo(
    () => new Map(allDailySummaries.map((s) => [s.snapshotDate, s])),
    [allDailySummaries]
  );

  const selectedSet = useMemo(() => new Set(selectedDates), [selectedDates]);

  const calendarCells = useMemo(() => {
    const firstDow = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstDow; i += 1) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ day: d, iso: toIsoDate(viewYear, viewMonth, d) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const presets: Array<{
    id: Exclude<DateSelectionPreset, 'custom'>;
    labelEn: string;
    labelAr: string;
  }> = [
    { id: 'latest', labelEn: 'Latest', labelAr: 'الأحدث' },
    { id: '7d', labelEn: '7d', labelAr: '7أ' },
    { id: '14d', labelEn: '14d', labelAr: '14أ' },
    { id: '30d', labelEn: '30d', labelAr: '30أ' },
    { id: '45d', labelEn: '45d', labelAr: '45أ' },
    { id: 'all', labelEn: 'All', labelAr: 'الكل' },
  ];

  const triggerLabel = formatCompactRangeLabel(selectedDates, lang);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
          open || selectedDates.length >= 2
            ? 'bg-teal-50 border-[#0D7377] text-[#0B1F3A]'
            : 'bg-white border-slate-200 text-[#0B1F3A] hover:border-slate-300 hover:bg-slate-50'
        }`}
      >
        <Calendar className="w-3.5 h-3.5 text-[#0D7377] shrink-0" />
        <span className="font-mono-data font-semibold">{triggerLabel}</span>
        {loadingCloudDates && (
          <span className="text-[10px] text-[#0D7377]">
            {lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={lang === 'ar' ? 'اختيار تواريخ المقارنة' : 'Select comparison dates'}
          className="absolute end-0 mt-2 z-50 w-[308px] bg-white border border-slate-200 rounded-lg shadow-lg p-3.5 space-y-3"
        >
          {/* Quick Presets */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-medium text-[#0B1F3A]">
                {lang === 'ar' ? 'نطاق المقارنة السريع' : 'Quick Trend Range'}
              </span>
              <span className="font-mono-data">
                {selectedDates.length}/{availableReportingDates.length}{' '}
                {lang === 'ar' ? 'يوم' : 'days'}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1 p-0.5 bg-slate-100 rounded-md border border-slate-200">
              {presets.map((p) => {
                const active = datePreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyDatePreset(p.id)}
                    className={`h-7 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0D7377] text-white'
                        : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-white/70'
                    }`}
                  >
                    {lang === 'ar' ? p.labelAr : p.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Month Navigation */}
          <div className="flex items-center justify-between pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={goPrevMonth}
              className="p-1 rounded hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A]"
              aria-label={lang === 'ar' ? 'الشهر السابق' : 'Previous month'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-xs font-semibold text-[#0B1F3A]">
              {lang === 'ar' ? MONTH_NAMES_AR[viewMonth] : MONTH_NAMES_EN[viewMonth]} {viewYear}
            </div>
            <button
              type="button"
              onClick={goNextMonth}
              className="p-1 rounded hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A]"
              aria-label={lang === 'ar' ? 'الشهر التالي' : 'Next month'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 7-Column Calendar Grid */}
          <div>
            <div className="grid grid-cols-7 gap-1 mb-1">
              {(lang === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN).map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[10px] font-medium text-slate-400 py-0.5"
                >
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell.day || !cell.iso) {
                  return <div key={`empty-${idx}`} className="h-8" />;
                }
                const summary = summaryByDate.get(cell.iso);
                const hasData = Boolean(summary);
                const isSelected = selectedSet.has(cell.iso);
                const isFocal =
                  selectedDates.length > 0 &&
                  selectedDates[selectedDates.length - 1] === cell.iso;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={!hasData}
                    onClick={() => hasData && toggleSelectedDate(cell.iso!)}
                    onDoubleClick={() => {
                      if (hasData) {
                        selectSingleDate(cell.iso!);
                        setOpen(false);
                      }
                    }}
                    title={
                      summary
                        ? `${cell.iso} · ${summary.coreInpatientCount} Core Beds · ${summary.metricsNextDay.compliancePct.toFixed(1)}% (Click to toggle, double-click for solo day)`
                        : `${cell.iso} — No upload`
                    }
                    className={`relative h-8 rounded text-[11px] font-mono-data transition-colors flex flex-col items-center justify-center ${
                      isSelected
                        ? isFocal
                          ? 'bg-[#0D7377] text-white font-semibold'
                          : 'bg-[#0B1F3A] text-white font-medium'
                        : hasData
                        ? 'bg-teal-50/80 text-[#0B1F3A] font-medium border border-teal-200 hover:bg-teal-100'
                        : 'text-slate-300 cursor-not-allowed'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {hasData && !isSelected && (
                      <span className="w-3 h-0.5 rounded-full bg-[#0D7377] mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick uploaded dates list when multiple months exist */}
          {availableReportingDates.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="text-[10px] text-slate-500 flex items-center justify-between">
                <span>
                  {lang === 'ar'
                    ? 'انقر على الأيام المتاحة للتحديد المتعدد'
                    : 'Click uploaded days to toggle multi-day trend'}
                </span>
              </div>
              <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1">
                {availableReportingDates.slice(0, 12).map((d) => {
                  const active = selectedSet.has(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleSelectedDate(d)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono-data border transition-colors ${
                        active
                          ? 'bg-[#0D7377] text-white border-[#0D7377]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0D7377]'
                      }`}
                    >
                      {active && <Check className="w-2.5 h-2.5" />}
                      <span>{d}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer: 45-Day Retention Policy & Done */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <span>
              {lang === 'ar'
                ? `الاحتفاظ: ${RETENTION_WINDOW_DAYS} يوماً (منذ ${retentionCutoffDate})`
                : `${RETENTION_WINDOW_DAYS}d rolling archive · Cutoff ${retentionCutoffDate}`}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1 text-[11px] font-medium text-white bg-[#0B1F3A] hover:bg-[#132E52] rounded"
            >
              {lang === 'ar' ? 'تم' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
