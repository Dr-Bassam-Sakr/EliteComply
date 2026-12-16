/**
 * Shared natural sorting utilities for ELITEComply patient tables & alert lists.
 *
 * Key rules:
 * - Bed / Room: Natural hospital floor/unit order
 *   (1st Floor -> 2nd Floor -> 3rd Floor -> 4th Floor -> 5th+ -> General Wards
 *    -> ICU / ICU VIP -> CCU -> PICU -> NICU / Well Baby)
 *   and numeric bed ordering ("Bed 2" before "Bed 10", "ICU-02" before "ICU-10").
 * - Specialty: Alphabetical by cleaned Specialty name.
 * - Admission Date: Normalized YYYY-MM-DD / parseable date, newest or oldest first.
 * - LOS: Numeric Length of Stay (highest or lowest first), nulls always last.
 * - Responsible Specialist / Consultant: Case-insensitive alphabetical (unassigned last in asc).
 * - Status: Missing / Never Written / Outdated at top on first click, Complete first on second click.
 */

export type SortDirection = 'asc' | 'desc';

export interface TableSortState<K extends string = string> {
  key: K;
  direction: SortDirection;
}

/**
 * Toggle sort state when a column header is clicked.
 * If switching to a new column, uses `defaultDirection` (e.g. 'desc' for LOS & Admission Date, 'asc' for text/bed/status).
 */
export function toggleSortState<K extends string>(
  current: TableSortState<K>,
  nextKey: K,
  defaultDirection: SortDirection = 'asc'
): TableSortState<K> {
  if (current.key === nextKey) {
    return {
      key: nextKey,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }
  return {
    key: nextKey,
    direction: defaultDirection,
  };
}

/**
 * Natural alphanumeric comparator: compares numeric runs by integer value
 * so "Bed 2" comes before "Bed 10" and "3B-2" comes before "3B-10".
 */
export function naturalCompare(a: string, b: string): number {
  const sa = (a || '').trim().toLowerCase();
  const sb = (b || '').trim().toLowerCase();
  if (sa === sb) return 0;

  const tokenRegex = /(\d+)|(\D+)/g;
  const ta = sa.match(tokenRegex) || [];
  const tb = sb.match(tokenRegex) || [];
  const len = Math.min(ta.length, tb.length);

  for (let i = 0; i < len; i++) {
    const partA = ta[i];
    const partB = tb[i];
    if (partA === partB) continue;

    const numA = /^\d+$/.test(partA) ? Number(partA) : NaN;
    const numB = /^\d+$/.test(partB) ? Number(partB) : NaN;

    if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
      if (numA !== numB) return numA - numB;
      // Tie-break on leading zeros length (e.g., "02" vs "2")
      if (partA.length !== partB.length) return partA.length - partB.length;
    } else {
      const cmp = partA.localeCompare(partB, undefined, { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
    }
  }
  return ta.length - tb.length;
}

/**
 * Clean specialty / entity labels (trim whitespace & trailing dots).
 */
export function cleanSortLabel(raw: string | null | undefined): string {
  return (raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/g, '')
    .trim();
}

export interface BedSortKey {
  unitRank: number;
  normalizedBed: string;
  isEmpty: boolean;
}

/**
 * Parse a hospital Bed / Room string into a floor/unit priority rank:
 *   10 = 1st Floor
 *   20 = 2nd Floor
 *   30 = 3rd Floor
 *   40 = 4th Floor
 *   50..90 = 5th..9th Floor
 *   100 = Other named inpatient wards / rooms
 *   200 = ICU (Adult / SICU / MICU)
 *   205 = ICU VIP
 *   220 = CCU / Cardiac ICU
 *   240 = PICU
 *   260 = NICU
 *   265 = Well Baby / Nursery
 *   9999 = Blank / Empty
 */
export function parseBedSortKey(bedRaw: string | null | undefined): BedSortKey {
  const cleaned = cleanSortLabel(bedRaw);
  if (!cleaned) {
    return { unitRank: 9999, normalizedBed: '', isEmpty: true };
  }

  const lower = cleaned.toLowerCase();

  // Critical care & neonatal units checked first (specific before generic "icu")
  if (/\b(well\s*baby|wellbaby|nursery)\b/i.test(lower)) {
    return { unitRank: 265, normalizedBed: lower, isEmpty: false };
  }
  if (/\b(nicu|neonatal\s*icu)\b/i.test(lower)) {
    return { unitRank: 260, normalizedBed: lower, isEmpty: false };
  }
  if (/\b(picu|pediatric\s*icu|paediatric\s*icu)\b/i.test(lower)) {
    return { unitRank: 240, normalizedBed: lower, isEmpty: false };
  }
  if (/\b(ccu|cicu|coronary|cardiac\s*icu)\b/i.test(lower)) {
    return { unitRank: 220, normalizedBed: lower, isEmpty: false };
  }
  if (/\b(icu\s*vip|vip\s*icu|icu[-_\s]*vip)\b/i.test(lower)) {
    return { unitRank: 205, normalizedBed: lower, isEmpty: false };
  }
  if (/\b(icu|sicu|micu|aicu|tbi\s*icu|intensive\s*care)\b/i.test(lower) || /^icu/i.test(lower)) {
    return { unitRank: 200, normalizedBed: lower, isEmpty: false };
  }

  // Explicit floor ordinals / names: "1st Floor", "3rd Floor", "4th Floor", "Floor 3", "F3", "3F"
  const explicitFloor =
    lower.match(/\b([1-9])(?:st|nd|rd|th)\s*(?:fl|floor)?\b/) ||
    lower.match(/\b(?:floor|fl)\s*[-#:]?\s*([1-9])\b/) ||
    lower.match(/^f([1-9])(?:\b|[-_\s/])/) ||
    lower.match(/^([1-9])f(?:\b|[-_\s/])/);
  if (explicitFloor) {
    const floorNum = Number(explicitFloor[1]);
    return { unitRank: floorNum * 10, normalizedBed: lower, isEmpty: false };
  }

  // Arabic floor names (الدور الأول / الثاني / الثالث / الرابع)
  if (/الأول|الاول|دور\s*1/.test(lower)) {
    return { unitRank: 10, normalizedBed: lower, isEmpty: false };
  }
  if (/الثاني|دور\s*2/.test(lower)) {
    return { unitRank: 20, normalizedBed: lower, isEmpty: false };
  }
  if (/الثالث|دور\s*3/.test(lower)) {
    return { unitRank: 30, normalizedBed: lower, isEmpty: false };
  }
  if (/الرابع|دور\s*4/.test(lower)) {
    return { unitRank: 40, normalizedBed: lower, isEmpty: false };
  }

  // Hospital wing/room code starting with floor digit + letter (e.g. "1A-101", "3B-104", "4A-402", "2W-12")
  const wingPrefix = lower.match(/^([1-9])[a-z]{1,2}[-/\s]/);
  if (wingPrefix) {
    const floorNum = Number(wingPrefix[1]);
    return { unitRank: floorNum * 10, normalizedBed: lower, isEmpty: false };
  }

  // Pure 3-digit room number (e.g., "104", "312", "408", "Room 305", "Bed 402")
  const threeDigitRoom = lower.match(/^(?:room|rm|bed|ward)?\s*[-#:]?\s*([1-9])\d{2}(?:\b|[-/\s])/);
  if (threeDigitRoom) {
    const floorNum = Number(threeDigitRoom[1]);
    return { unitRank: floorNum * 10, normalizedBed: lower, isEmpty: false };
  }

  // Other general inpatient wards
  return { unitRank: 100, normalizedBed: lower, isEmpty: false };
}

/**
 * Compare two bed/room labels using natural hospital floor/unit order + numeric bed order.
 * Empty beds always stay at the bottom regardless of sort direction.
 */
export function compareBeds(
  bedA: string | null | undefined,
  bedB: string | null | undefined,
  direction: SortDirection = 'asc'
): number {
  const ka = parseBedSortKey(bedA);
  const kb = parseBedSortKey(bedB);

  if (ka.isEmpty && kb.isEmpty) return 0;
  if (ka.isEmpty) return 1;
  if (kb.isEmpty) return -1;

  const mult = direction === 'asc' ? 1 : -1;
  if (ka.unitRank !== kb.unitRank) {
    return (ka.unitRank - kb.unitRank) * mult;
  }
  return naturalCompare(ka.normalizedBed, kb.normalizedBed) * mult;
}

/**
 * Case-insensitive alphabetical compare with optional deprioritized sentinel values
 * (like "Unassigned / No Author Found" or blank values always pushed to bottom in asc).
 */
export function compareText(
  a: string | null | undefined,
  b: string | null | undefined,
  direction: SortDirection = 'asc',
  bottomSentinels: string[] = []
): number {
  const sa = cleanSortLabel(a);
  const sb = cleanSortLabel(b);

  const aIsEmpty = !sa || bottomSentinels.includes(sa);
  const bIsEmpty = !sb || bottomSentinels.includes(sb);

  if (aIsEmpty && bIsEmpty) return 0;
  if (aIsEmpty) return 1;
  if (bIsEmpty) return -1;

  const mult = direction === 'asc' ? 1 : -1;
  return naturalCompare(sa, sb) * mult;
}

/**
 * Parse a date string into numeric timestamp for sorting.
 * Supports YYYY-MM-DD, ISO timestamps, DD/MM/YYYY, MM/DD/YYYY fallback.
 */
export function parseSortableDateMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD (optionally with time)
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const ms = Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return Number.isFinite(ms) ? ms : null;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const ms = Date.UTC(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
    return Number.isFinite(ms) ? ms : null;
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Compare dates (empty/unparseable dates always stay at the bottom).
 */
export function compareDates(
  dateA: string | null | undefined,
  dateB: string | null | undefined,
  direction: SortDirection = 'desc'
): number {
  const ma = parseSortableDateMs(dateA);
  const mb = parseSortableDateMs(dateB);

  if (ma === null && mb === null) return 0;
  if (ma === null) return 1;
  if (mb === null) return -1;

  const mult = direction === 'asc' ? 1 : -1;
  return (ma - mb) * mult;
}

/**
 * Compare nullable numbers (null/NaN always stays at the bottom).
 */
export function compareNumbers(
  numA: number | null | undefined,
  numB: number | null | undefined,
  direction: SortDirection = 'desc'
): number {
  const aValid = typeof numA === 'number' && Number.isFinite(numA);
  const bValid = typeof numB === 'number' && Number.isFinite(numB);

  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;

  const mult = direction === 'asc' ? 1 : -1;
  return ((numA as number) - (numB as number)) * mult;
}

/**
 * Compare clinical documentation status rank.
 *
 * Ascending ('asc'): Missing / Outdated at the TOP for rapid action:
 *   0 = Never Written / Critical Missing / Blank (2+d carry-over)
 *   1 = Blank / Unverified
 *   2 = Outdated / Not Updated Today
 *   3 = Complete (Normal / Upgraded)
 *   4 = Not Applicable (always stays below actionable rows)
 *
 * Descending ('desc'): Complete at the TOP:
 *   Complete -> Outdated -> Blank -> Never Written -> Not Applicable
 */
export function compareStatusRank(
  rankA: number,
  rankB: number,
  direction: SortDirection = 'asc',
  naRank = 4
): number {
  const aIsNa = rankA >= naRank;
  const bIsNa = rankB >= naRank;
  if (aIsNa && bIsNa) return 0;
  if (aIsNa) return 1;
  if (bIsNa) return -1;

  if (direction === 'asc') {
    return rankA - rankB;
  }
  return rankB - rankA;
}
