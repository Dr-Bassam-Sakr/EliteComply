import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Rows3 } from 'lucide-react';
import { SortDirection } from '../../utils/tableSortUtils';
import { Language } from '../../types/models';

export interface SortableThProps<K extends string = string> {
  label: string;
  sortKey: K;
  activeSortKey: K;
  direction: SortDirection;
  onSort: (key: K) => void;
  align?: 'start' | 'end';
  className?: string;
  /** Optional inline section-divider toggle shown right inside the active Specialty header */
  showDividerToggle?: boolean;
  dividersEnabled?: boolean;
  onToggleDividers?: () => void;
  lang?: Language;
}

/**
 * Clean sticky, clickable table column header cell with subtle ↕ icon on inactive columns
 * and teal highlight + ↑ / ↓ direction arrow on the currently active sorted column.
 */
export function SortableTh<K extends string = string>({
  label,
  sortKey,
  activeSortKey,
  direction,
  onSort,
  align = 'start',
  className = '',
  showDividerToggle = false,
  dividersEnabled = false,
  onToggleDividers,
  lang = 'en',
}: SortableThProps<K>) {
  const isActive = activeSortKey === sortKey;
  const isAr = lang === 'ar';

  return (
    <th
      scope="col"
      aria-sort={isActive ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`sticky top-0 z-10 p-0 whitespace-nowrap select-none transition-colors border-b ${
        isActive
          ? 'bg-teal-50 text-[#0D7377] border-b-2 border-b-[#0D7377]'
          : 'bg-slate-50 text-slate-600 border-b-slate-200 hover:bg-slate-100/90 hover:text-[#0B1F3A]'
      } ${className}`}
    >
      <div
        className={`flex items-center gap-1 ${
          align === 'end' ? 'justify-end' : 'justify-start'
        }`}
      >
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          className={`group flex items-center gap-1.5 py-2.5 px-2.5 text-[11px] font-semibold tracking-tight cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0D7377] ${
            align === 'end' ? 'justify-end flex-row-reverse' : 'justify-start'
          } ${showDividerToggle && isActive ? '' : 'w-full'}`}
          title={
            isActive
              ? direction === 'asc'
                ? isAr
                  ? `مرتّب تصاعدياً حسب ${label} — انقر للعكس`
                  : `Sorted ascending by ${label} — click to reverse`
                : isAr
                ? `مرتّب تنازلياً حسب ${label} — انقر للعكس`
                : `Sorted descending by ${label} — click to reverse`
              : isAr
              ? `انقر للترتيب حسب ${label}`
              : `Click to sort by ${label}`
          }
        >
          <span>{label}</span>
          {isActive ? (
            <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-[#0D7377] text-white shrink-0">
              {direction === 'asc' ? (
                <ArrowUp className="w-3 h-3 stroke-[2.5]" />
              ) : (
                <ArrowDown className="w-3 h-3 stroke-[2.5]" />
              )}
            </span>
          ) : (
            <ArrowUpDown className="w-3 h-3 text-slate-400 group-hover:text-[#0D7377] shrink-0 transition-colors" />
          )}
        </button>

        {showDividerToggle && isActive && onToggleDividers && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleDividers();
            }}
            title={
              dividersEnabled
                ? isAr
                  ? 'إخفاء فواصل التخصصات'
                  : 'Hide Specialty section dividers'
                : isAr
                ? 'إظهار فواصل التخصصات'
                : 'Show Specialty section dividers'
            }
            className={`me-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition cursor-pointer shrink-0 ${
              dividersEnabled
                ? 'bg-[#0D7377] text-white border-[#0D7377]'
                : 'bg-white text-slate-600 border-slate-300 hover:border-[#0D7377] hover:text-[#0D7377]'
            }`}
          >
            <Rows3 className="w-3 h-3" />
            <span className="hidden xl:inline">{isAr ? 'فواصل' : 'Groups'}</span>
          </button>
        )}
      </div>
    </th>
  );
}

/**
 * Non-sortable sticky header cell matching SortableTh height & background.
 */
export function StaticStickyTh({
  label,
  align = 'start',
  className = '',
}: {
  label: string;
  align?: 'start' | 'end';
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={`sticky top-0 z-10 py-2.5 px-2.5 text-[11px] font-semibold text-slate-500 bg-slate-50 border-b border-slate-200 whitespace-nowrap select-none ${
        align === 'end' ? 'text-end' : 'text-start'
      } ${className}`}
    >
      {label}
    </th>
  );
}

/**
 * Section divider row rendered when sorted by Specialty with section dividers enabled.
 */
export function SpecialtyGroupDividerRow({
  specialty,
  count,
  colSpan,
  lang = 'en',
}: {
  specialty: string;
  count: number;
  colSpan: number;
  lang?: Language;
}) {
  const isAr = lang === 'ar';
  return (
    <tr className="bg-teal-50/60 border-y border-teal-200/80">
      <td colSpan={colSpan} className="py-1.5 px-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-4 rounded-full bg-[#0D7377] shrink-0" />
            <span className="text-[11px] font-bold text-[#0B1F3A] tracking-tight">
              {specialty || (isAr ? 'غير محدد' : 'Unspecified')}
            </span>
          </div>
          <span className="font-mono-data text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-teal-200 text-[#0D7377]">
            {count} {isAr ? (count === 1 ? 'حالة' : 'حالات') : count === 1 ? 'case' : 'cases'}
          </span>
        </div>
      </td>
    </tr>
  );
}
