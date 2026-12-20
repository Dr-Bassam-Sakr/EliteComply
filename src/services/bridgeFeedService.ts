import { supabase, requireSupabase } from '../lib/supabase';
import {
  BedOccupancyRecord,
  DischargeRecord,
  DrgRecord,
  HospitalImportBatch,
} from '../types/models';
import {
  autoMapHospitalColumns,
  extractTableFromMatrix,
  readHospitalWorkbook,
  validateAndBuildHospitalRecords,
} from '../utils/hospitalImportEngine';

export interface BridgeSyncConfig {
  id: string;
  enabled: boolean;
  scheduleHours: number[];
  retentionDays: number;
  runNowRequestId: number;
  lastHeartbeatAt: string | null;
  lastFetchAt: string | null;
  lastStatus: string;
  lastError: string | null;
  runnerId: string | null;
  updatedAt: string;
}

export interface BridgeOccupancyFeed {
  id: string;
  cairoDate: string;
  slotLabel: string;
  storageBucket: string;
  storagePath: string;
  fileName: string;
  sha256: string;
  byteSize: number;
  rowCount: number;
  columnMode: string;
  status: 'ready' | 'unchanged' | 'failed';
  errorMessage: string | null;
  fetchedAt: string;
}

export interface ParsedBridgeImportPayload {
  feed: BridgeOccupancyFeed;
  batch: HospitalImportBatch;
  bedOccupancyRecords: BedOccupancyRecord[];
  dischargeRecords: DischargeRecord[];
  drgRecords: DrgRecord[];
}

export function bridgeBatchIdFromSha256(sha256: string): string {
  const clean = (sha256 || '').toLowerCase().replace(/[^a-f0-9]/g, '').slice(0, 16);
  return `bridge_${clean || 'unknown'}`;
}

export function parseScheduleHoursInput(raw: string): number[] {
  const parsed = new Set<number>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const n = Number(trimmed);
    if (Number.isInteger(n) && n >= 0 && n <= 23) {
      parsed.add(n);
    }
  }
  return Array.from(parsed).sort((a, b) => a - b);
}

function isMissingRelationError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

/**
 * Reads the singleton bridge_sync_config row. Returns null gracefully if migration 0002 is not applied yet.
 */
export async function fetchBridgeSyncConfig(): Promise<BridgeSyncConfig | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('bridge_sync_config')
    .select(
      'id, enabled, schedule_hours, retention_days, run_now_request_id, last_heartbeat_at, last_fetch_at, last_status, last_error, runner_id, updated_at'
    )
    .eq('id', 'default')
    .maybeSingle();

  if (error) {
    if (isMissingRelationError(error)) return null;
    throw new Error(`Unable to load bridge config: ${error.message}`);
  }
  if (!data) return null;

  const rawHours = Array.isArray(data.schedule_hours) ? data.schedule_hours : [0, 6, 12, 18];
  return {
    id: String(data.id || 'default'),
    enabled: Boolean(data.enabled),
    scheduleHours: rawHours
      .map((h) => Number(h))
      .filter((h) => Number.isInteger(h) && h >= 0 && h <= 23)
      .sort((a, b) => a - b),
    retentionDays: Number(data.retention_days || 45),
    runNowRequestId: Number(data.run_now_request_id || 0),
    lastHeartbeatAt: data.last_heartbeat_at ? String(data.last_heartbeat_at) : null,
    lastFetchAt: data.last_fetch_at ? String(data.last_fetch_at) : null,
    lastStatus: String(data.last_status || 'idle'),
    lastError: data.last_error ? String(data.last_error) : null,
    runnerId: data.runner_id ? String(data.runner_id) : null,
    updatedAt: String(data.updated_at || ''),
  };
}

/**
 * Updates bridge_sync_config (enabled flag, schedule_hours, or triggers remote Run-Now).
 */
export async function updateBridgeSyncConfig(patch: {
  enabled?: boolean;
  scheduleHours?: number[];
  triggerRunNow?: boolean;
}): Promise<BridgeSyncConfig | null> {
  const client = requireSupabase();
  const payload: Record<string, unknown> = {};
  if (typeof patch.enabled === 'boolean') {
    payload.enabled = patch.enabled;
  }
  if (Array.isArray(patch.scheduleHours) && patch.scheduleHours.length > 0) {
    payload.schedule_hours = Array.from(
      new Set(patch.scheduleHours.filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))
    ).sort((a, b) => a - b);
  }
  if (patch.triggerRunNow) {
    payload.run_now_request_id = Date.now();
  }

  const { error } = await client
    .from('bridge_sync_config')
    .update(payload)
    .eq('id', 'default');

  if (error) {
    throw new Error(`Unable to update bridge config: ${error.message}`);
  }
  return fetchBridgeSyncConfig();
}

/**
 * Fetches recent ready occupancy feeds uploaded by the Android bridge.
 */
export async function fetchRecentBridgeFeeds(limit = 40): Promise<BridgeOccupancyFeed[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('bridge_occupancy_feeds')
    .select(
      'id, cairo_date, slot_label, storage_bucket, storage_path, file_name, sha256, byte_size, row_count, column_mode, status, error_message, fetched_at'
    )
    .eq('status', 'ready')
    .order('fetched_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingRelationError(error)) return [];
    throw new Error(`Unable to load bridge feeds: ${error.message}`);
  }

  return (data || []).map((row) => ({
    id: String(row.id),
    cairoDate: String(row.cairo_date),
    slotLabel: String(row.slot_label || ''),
    storageBucket: String(row.storage_bucket || 'occupancy-exports'),
    storagePath: String(row.storage_path || ''),
    fileName: String(row.file_name || 'BedOccupancy.xlsx'),
    sha256: String(row.sha256 || ''),
    byteSize: Number(row.byte_size || 0),
    rowCount: Number(row.row_count || 0),
    columnMode: String(row.column_mode || 'elite_comply'),
    status: (row.status || 'ready') as BridgeOccupancyFeed['status'],
    errorMessage: row.error_message ? String(row.error_message) : null,
    fetchedAt: String(row.fetched_at || ''),
  }));
}

/**
 * Selects the newest ready snapshot for each distinct cairo_date (capped to maxDays).
 */
export function selectLatestFeedPerDate(
  feeds: BridgeOccupancyFeed[],
  maxDays = 7
): BridgeOccupancyFeed[] {
  const sorted = [...feeds].sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt));
  const byDate = new Map<string, BridgeOccupancyFeed>();
  for (const f of sorted) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.cairoDate)) continue;
    if (!byDate.has(f.cairoDate)) {
      byDate.set(f.cairoDate, f);
    }
  }
  return Array.from(byDate.values())
    .sort((a, b) => b.cairoDate.localeCompare(a.cairoDate))
    .slice(0, Math.max(1, maxDays));
}

/**
 * Downloads a raw .xlsx snapshot from Supabase Storage and parses it with Elite-Comply's
 * existing hospitalImportEngine so compliance, VTE, and documentation metrics match manual uploads 100%.
 */
export async function downloadAndParseBridgeFeed(
  feed: BridgeOccupancyFeed
): Promise<ParsedBridgeImportPayload> {
  const client = requireSupabase();
  const { data: blob, error } = await client.storage
    .from(feed.storageBucket || 'occupancy-exports')
    .download(feed.storagePath);

  if (error || !blob) {
    throw new Error(
      `Unable to download ${feed.storagePath} from ${feed.storageBucket}: ${error?.message || 'Empty response'}`
    );
  }

  const file = new File([blob], feed.fileName || `BedOccupancy_${feed.cairoDate}.xlsx`, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const rawWorkbook = await readHospitalWorkbook(file);
  const headerRowNumber = rawWorkbook.detectedHeaderRow || 3;
  const extracted = extractTableFromMatrix(rawWorkbook.matrix, headerRowNumber);
  const mapping = autoMapHospitalColumns(extracted.headers, 'bed_occupancy');
  const batchId = bridgeBatchIdFromSha256(feed.sha256);

  const finalized = validateAndBuildHospitalRecords(
    'bed_occupancy',
    extracted,
    mapping,
    batchId,
    feed.cairoDate
  );

  const batch: HospitalImportBatch = {
    id: batchId,
    fileName: feed.fileName,
    sheetName: rawWorkbook.sheetName || 'Power BI Auto-Fetch',
    reportType: 'bed_occupancy',
    uploadCadence: 'daily',
    uploadedAt: (feed.fetchedAt || new Date().toISOString()).slice(0, 19),
    reportingPeriodStart: feed.cairoDate,
    reportingPeriodEnd: feed.cairoDate,
    headerRowNumber,
    ignoredTitleRowCount: extracted.ignoredTitleRows.length,
    totalRows: finalized.totalRows,
    validRows: finalized.validRows,
    errorRowCount: finalized.errorRowCount,
    inpatientCount: finalized.inpatientCount,
    homeCareCount: finalized.homeCareCount,
    excludedNonInpatientCount: finalized.excludedNonInpatientCount,
    exclusionBreakdown: finalized.exclusionBreakdown,
    sanitizedNaCount: finalized.sanitizedNaCount,
    rowSignature: finalized.rowSignature,
    isDuplicateWarning: false,
    overlapsBatchIds: [],
    isDemoData: false,
    issues: finalized.issues,
  };

  return {
    feed,
    batch,
    bedOccupancyRecords: finalized.bedOccupancyRecords,
    dischargeRecords: finalized.dischargeRecords,
    drgRecords: finalized.drgRecords,
  };
}
