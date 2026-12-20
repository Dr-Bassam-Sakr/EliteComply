import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  ensureUserWorkspace,
  fetchCloudImportBatches,
  fetchCloudSnapshotRecords,
  fetchCloudSnapshotSummaries,
  pruneExpiredCloudData,
  saveBedUploadToCloudAndPrune,
  updateUserWorkspaceSettings,
} from '../services/cloudArchiveService';
import {
  bridgeBatchIdFromSha256,
  BridgeOccupancyFeed,
  BridgeSyncConfig,
  downloadAndParseBridgeFeed,
  fetchBridgeSyncConfig,
  fetchRecentBridgeFeeds,
  ParsedBridgeImportPayload,
  selectLatestFeedPerDate,
  updateBridgeSyncConfig,
} from '../services/bridgeFeedService';
import { getTranslations, TranslationSet } from '../i18n/translations';
import { storageRepository } from '../services/storageRepository';
import {
  AdmissionMatchLink,
  AppState,
  AuditPeriod,
  AuditRequirement,
  AuditRequirementEntry,
  BedOccupancyRecord,
  CorrectiveAction,
  DataSourceMode,
  Department,
  DischargeRecord,
  DrgRecord,
  Finding,
  HospitalImportBatch,
  HospitalInfo,
  ImportLog,
  Language,
  NavSectionId,
  PatientEpisode,
  PerformanceTargets,
  Physician,
  VteStartRule,
  Ward,
} from '../types/models';
import { computeSmartPatientMatches } from '../utils/hospitalImportEngine';
import {
  buildUploadedActiveDataset,
  UploadedDatasetSummary,
} from '../utils/uploadedDataAdapter';
import {
  BedWorkspaceTabId,
  OverviewAuditSummary,
  TrackingScope,
} from '../utils/bedFieldReviewEngine';
import { DailyBedSnapshot } from '../utils/bedOccupancyAuditEngine';
import {
  buildSummaryFromBedSnapshot,
  computeDatePresetSelection,
  computeDayToDayDiffReport,
  computeMultiDayTrendSeries,
  computeRetentionCutoffDate,
  DailyCloudSnapshotSummary,
  DateSelectionPreset,
  DayToDayDiffReport,
  isDateWithinRetention,
  MultiDayTrendPoint,
  RETENTION_WINDOW_DAYS,
} from '../utils/multiDayTrendEngine';

export type CloudSyncStatus = 'signed_out' | 'loading' | 'syncing' | 'synced' | 'error';

export interface CloudUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

function toCloudUser(user: SupabaseUser | null): CloudUser | null {
  if (!user) return null;
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const fullName =
    typeof meta.full_name === 'string'
      ? meta.full_name
      : typeof meta.name === 'string'
      ? meta.name
      : null;
  const avatarUrl =
    typeof meta.avatar_url === 'string'
      ? meta.avatar_url
      : typeof meta.picture === 'string'
      ? meta.picture
      : null;
  return {
    uid: user.id,
    email: user.email ?? null,
    displayName: fullName,
    avatarUrl,
  };
}

interface AppContextValue {
  state: AppState;
  rawState: AppState;
  dataSourceMode: DataSourceMode;
  setDataSourceMode: (mode: DataSourceMode) => void;
  trackingScope: TrackingScope;
  setTrackingScope: (scope: TrackingScope) => void;
  selectedReportingDate: string | null;
  setSelectedReportingDate: (date: string | null) => void;
  availableReportingDates: string[];

  // Multi-day header calendar & diff/trend state
  selectedDates: string[];
  datePreset: DateSelectionPreset;
  toggleSelectedDate: (date: string) => void;
  selectSingleDate: (date: string) => void;
  applyDatePreset: (preset: Exclude<DateSelectionPreset, 'custom'>) => void;
  diffCompareMode: 'prev_day' | 'range_start';
  setDiffCompareMode: (mode: 'prev_day' | 'range_start') => void;
  allDailySummaries: DailyCloudSnapshotSummary[];
  dayToDayDiff: DayToDayDiffReport | null;
  multiDayTrend: MultiDayTrendPoint[];
  retentionCutoffDate: string;

  // Supabase Auth & 45-Day Cloud History state
  authReady: boolean;
  cloudUser: CloudUser | null;
  cloudSyncStatus: CloudSyncStatus;
  cloudError: string | null;
  cloudSavedCount: number;
  loadingCloudDates: boolean;
  // Android Auto-Fetch Bridge state & controls
  bridgeConfig: BridgeSyncConfig | null;
  bridgeFeeds: BridgeOccupancyFeed[];
  bridgeSyncing: boolean;
  bridgeError: string | null;
  syncBridgeFeedsNow: (forceReingestLatest?: boolean) => Promise<void>;
  triggerBridgeFetchNow: () => Promise<void>;
  updateBridgeSchedule: (scheduleHours: number[], enabled: boolean) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutCloud: () => Promise<void>;
  refreshCloudArchive: () => Promise<void>;
  syncLocalUploadsToCloud: () => Promise<void>;

  vteStartRule: VteStartRule;
  setVteStartRule: (rule: VteStartRule) => void;
  uploadedSummary: UploadedDatasetSummary;
  uploadedBedOverview: OverviewAuditSummary | null;
  allBedSnapshots: DailyBedSnapshot[];
  activeBedSnapshot: DailyBedSnapshot | null;
  previousBedSnapshot: DailyBedSnapshot | null;
  loadDatesFromCloud: (dates: string[]) => Promise<void>;
  lang: Language;
  t: TranslationSet;
  activeNav: NavSectionId;
  setActiveNav: (nav: NavSectionId) => void;
  selectedEpisodeForAudit: string | null;
  openEpisodeInAudit: (episodeId: string) => void;
  requestedAuditPaperTab: BedWorkspaceTabId | null;
  openAuditPaperTab: (tabId: BedWorkspaceTabId) => void;
  clearRequestedAuditPaperTab: () => void;
  toggleLanguage: () => void;
  setLanguage: (lang: Language) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  importModalOpen: boolean;
  setImportModalOpen: (open: boolean) => void;

  // Domain mutations
  addEpisode: (ep: PatientEpisode) => void;
  saveEpisodeAudit: (
    episodeId: string,
    updatedRequirements: Record<string, AuditRequirementEntry>,
    auditorName: string,
    auditDate: string,
    markVerified: boolean
  ) => void;
  applyImportedEpisodes: (
    newEpisodes: PatientEpisode[],
    updatedEpisodes: PatientEpisode[],
    log: ImportLog
  ) => void;
  addFinding: (finding: Finding) => void;
  updateFinding: (finding: Finding) => void;
  addCorrectiveAction: (action: CorrectiveAction) => void;
  updateCorrectiveAction: (action: CorrectiveAction) => void;
  updateHospitalInfo: (info: HospitalInfo) => void;
  updateTargets: (targets: PerformanceTargets) => void;
  upsertDepartment: (dept: Department) => void;
  toggleDepartmentActive: (deptId: string) => void;
  upsertWard: (ward: Ward) => void;
  upsertPhysician: (phy: Physician) => void;
  upsertRequirement: (req: AuditRequirement) => void;
  toggleRequirementActive: (reqId: string) => void;
  addAuditPeriod: (period: AuditPeriod) => void;
  toggleAuditPeriodStatus: (periodId: string) => void;
  saveHospitalImportBatch: (payload: {
    batch: HospitalImportBatch;
    bedOccupancyRecords: BedOccupancyRecord[];
    dischargeRecords: DischargeRecord[];
    drgRecords: DrgRecord[];
  }) => void;
  saveHospitalImportBatches: (
    payloads: Array<{
      batch: HospitalImportBatch;
      bedOccupancyRecords: BedOccupancyRecord[];
      dischargeRecords: DischargeRecord[];
      drgRecords: DrgRecord[];
    }>
  ) => void;
  createManualAdmissionMatch: (
    link: Omit<AdmissionMatchLink, 'id' | 'matchMethod' | 'matchedAt'>
  ) => void;
  verifyPendingMatch: (linkId: string) => void;
  removeAdmissionMatch: (linkId: string) => void;
  resetAllData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function pruneLocalHospitalImportsTo45Days(
  hi: AppState['hospitalImports'],
  latestAnchorDate?: string | null
): {
  nextImports: AppState['hospitalImports'];
  prunedLocalDates: string[];
  cutoffDate: string;
} {
  const allBedDates = hi.bedOccupancyRecords
    .map((r) => (r.censusDate || '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => b.localeCompare(a));
  const anchor = latestAnchorDate || allBedDates[0] || null;
  const cutoffDate = computeRetentionCutoffDate(anchor, RETENTION_WINDOW_DAYS);

  const prunedDatesSet = new Set<string>();
  const keptBed = hi.bedOccupancyRecords.filter((r) => {
    const d = (r.censusDate || '').slice(0, 10);
    if (!d || isDateWithinRetention(d, cutoffDate)) return true;
    prunedDatesSet.add(d);
    return false;
  });

  const keptBatches = hi.batches.filter((b) => {
    const start = (b.reportingPeriodStart || '').slice(0, 10);
    if (!start || b.isDemoData) return true;
    return isDateWithinRetention(start, cutoffDate);
  });

  const keptBatchIds = new Set(keptBatches.map((b) => b.id));
  const keptDischarge = hi.dischargeRecords.filter((r) => keptBatchIds.has(r.batchId));
  const keptDrg = hi.drgRecords.filter((r) => keptBatchIds.has(r.batchId));

  return {
    nextImports: {
      ...hi,
      batches: keptBatches,
      bedOccupancyRecords: keptBed,
      dischargeRecords: keptDischarge,
      drgRecords: keptDrg,
    },
    prunedLocalDates: Array.from(prunedDatesSet).sort(),
    cutoffDate,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [rawState, setState] = useState<AppState>(() => storageRepository.loadState());
  const [dataSourceMode, setDataSourceModeState] = useState<DataSourceMode>(() => {
    const initial = storageRepository.loadState();
    return storageRepository.loadDataSourceMode(initial.hospitalImports.batches.length > 0);
  });
  const [trackingScope, setTrackingScope] = useState<TrackingScope>('daily');
  const [selectedReportingDate, setSelectedReportingDateState] = useState<string | null>(null);
  const [selectedDates, setSelectedDatesState] = useState<string[]>([]);
  const [datePreset, setDatePreset] = useState<DateSelectionPreset>('latest');
  const [diffCompareMode, setDiffCompareMode] = useState<'prev_day' | 'range_start'>('prev_day');

  // Supabase Auth & Cloud History state
  const [authReady, setAuthReady] = useState(false);
  const [bridgeConfig, setBridgeConfig] = useState<BridgeSyncConfig | null>(null);
  const [bridgeFeeds, setBridgeFeeds] = useState<BridgeOccupancyFeed[]>([]);
  const [bridgeSyncing, setBridgeSyncing] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const bridgeSyncInFlightRef = useRef(false);
  const ingestedBridgeBatchIdsRef = useRef<Set<string>>(new Set());
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('signed_out');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSummaries, setCloudSummaries] = useState<DailyCloudSnapshotSummary[]>([]);
  const [loadingCloudDates, setLoadingCloudDates] = useState(false);
  const loadedCloudDatesRef = useRef<Set<string>>(new Set());

  const [lang, setLangState] = useState<Language>(() => storageRepository.loadLanguage());
  const [activeNav, setActiveNav] = useState<NavSectionId>('executive_dashboard');
  const [selectedEpisodeForAudit, setSelectedEpisodeForAudit] = useState<string | null>(null);
  const [requestedAuditPaperTab, setRequestedAuditPaperTab] = useState<BedWorkspaceTabId | null>(
    null
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const vteStartRule: VteStartRule = rawState.targets.vteStartRule || 'next_day';

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const uploadedBundle = useMemo(
    () =>
      buildUploadedActiveDataset(
        rawState,
        trackingScope,
        selectedReportingDate,
        vteStartRule,
        selectedDates.length > 0 ? selectedDates : undefined
      ),
    [rawState, trackingScope, selectedReportingDate, vteStartRule, selectedDates]
  );
  const uploadedSummary = uploadedBundle.summary;
  const uploadedBedOverview = uploadedBundle.bedOverview;

  // Combine cloud lightweight summaries + locally loaded DailyBedSnapshots (deduplicated by date)
  const allDailySummaries: DailyCloudSnapshotSummary[] = useMemo(() => {
    const byDate = new Map<string, DailyCloudSnapshotSummary>();
    for (const cs of cloudSummaries) {
      byDate.set(cs.snapshotDate, cs);
    }
    const batchById = new Map(rawState.hospitalImports.batches.map((b) => [b.id, b]));
    for (const snap of uploadedBundle.snapshots) {
      const existingCloud = byDate.get(snap.date);
      const batch = batchById.get(snap.batchId) || null;
      byDate.set(
        snap.date,
        buildSummaryFromBedSnapshot(
          snap,
          batch,
          existingCloud?.chunkCount || 1,
          existingCloud ? 'cloud' : 'local'
        )
      );
    }
    return Array.from(byDate.values()).sort((a, b) =>
      b.snapshotDate.localeCompare(a.snapshotDate)
    );
  }, [cloudSummaries, uploadedBundle.snapshots, rawState.hospitalImports.batches]);

  const availableReportingDates = useMemo(
    () => allDailySummaries.map((s) => s.snapshotDate),
    [allDailySummaries]
  );

  const retentionCutoffDate = useMemo(
    () => computeRetentionCutoffDate(availableReportingDates[0] || null, RETENTION_WINDOW_DAYS),
    [availableReportingDates]
  );

  // Normalize selectedDates against currently available dates
  const effectiveSelectedDates = useMemo(() => {
    if (availableReportingDates.length === 0) return [];
    const availSet = new Set(availableReportingDates);
    const valid = selectedDates.filter((d) => availSet.has(d)).sort((a, b) => a.localeCompare(b));
    if (valid.length > 0) return valid;
    if (selectedReportingDate && availSet.has(selectedReportingDate)) {
      return [selectedReportingDate];
    }
    return [availableReportingDates[0]];
  }, [availableReportingDates, selectedDates, selectedReportingDate]);

  const effectiveReportingDate = useMemo(() => {
    if (effectiveSelectedDates.length > 0) {
      return effectiveSelectedDates[effectiveSelectedDates.length - 1];
    }
    return uploadedSummary.selectedSnapshotDate;
  }, [effectiveSelectedDates, uploadedSummary.selectedSnapshotDate]);

  const { activeBedSnapshot, previousBedSnapshot } = useMemo(() => {
    const snaps = uploadedBundle.snapshots;
    if (snaps.length === 0) {
      return { activeBedSnapshot: null, previousBedSnapshot: null };
    }
    const idx = effectiveReportingDate
      ? snaps.findIndex((s) => s.date === effectiveReportingDate)
      : 0;
    const resolvedIdx = idx >= 0 ? idx : 0;
    return {
      activeBedSnapshot: snaps[resolvedIdx] || null,
      previousBedSnapshot:
        resolvedIdx + 1 < snaps.length ? snaps[resolvedIdx + 1] : null,
    };
  }, [uploadedBundle.snapshots, effectiveReportingDate]);

  // Day-to-Day Diff Stat Cards & Multi-Day Trend series
  const dayToDayDiff = useMemo(
    () =>
      computeDayToDayDiffReport(
        allDailySummaries,
        effectiveSelectedDates,
        vteStartRule,
        diffCompareMode
      ),
    [allDailySummaries, effectiveSelectedDates, vteStartRule, diffCompareMode]
  );

  const multiDayTrend = useMemo(
    () => computeMultiDayTrendSeries(allDailySummaries, effectiveSelectedDates, vteStartRule),
    [allDailySummaries, effectiveSelectedDates, vteStartRule]
  );

  // Hydrate full row chunks on demand whenever user selects a cloud date not yet loaded in memory
  const ensureCloudDatesLoaded = useCallback(
    async (uid: string, datesToLoad: string[], maxDates: number = 6) => {
      const missing = datesToLoad.filter(
        (d) =>
          cloudSummaries.some((cs) => cs.snapshotDate === d) &&
          !loadedCloudDatesRef.current.has(d)
      );
      if (missing.length === 0) return;

      setLoadingCloudDates(true);
      try {
        const targets = missing.slice(0, maxDates);
        const incomingRecords: BedOccupancyRecord[] = [];
        const loadedTargets: string[] = [];

        // Fetch in batches of 8 to keep Supabase queries responsive across full 45-day retrievals
        const chunkSize = 8;
        for (let i = 0; i < targets.length; i += chunkSize) {
          const slice = targets.slice(i, i + chunkSize);
          const fetchedEntries = await Promise.all(
            slice.map(async (d) => ({
              date: d,
              records: await fetchCloudSnapshotRecords(uid, d),
            }))
          );
          for (const entry of fetchedEntries) {
            loadedCloudDatesRef.current.add(entry.date);
            loadedTargets.push(entry.date);
            incomingRecords.push(...entry.records);
          }
        }

        if (incomingRecords.length > 0) {
          const loadedDateSet = new Set(loadedTargets);
          setState((prev) => {
            const keptExisting = prev.hospitalImports.bedOccupancyRecords.filter(
              (r) => !loadedDateSet.has((r.censusDate || '').slice(0, 10))
            );
            const nextBed = [...incomingRecords, ...keptExisting];
            const nextLinks = computeSmartPatientMatches(
              nextBed,
              prev.hospitalImports.dischargeRecords,
              prev.hospitalImports.drgRecords,
              prev.hospitalImports.matchLinks
            );
            return {
              ...prev,
              hospitalImports: {
                ...prev.hospitalImports,
                bedOccupancyRecords: nextBed,
                matchLinks: nextLinks,
              },
            };
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud snapshot load failed';
        setCloudError(msg);
      } finally {
        setLoadingCloudDates(false);
      }
    },
    [cloudSummaries]
  );

  const loadDatesFromCloud = useCallback(
    async (dates: string[]) => {
      if (!cloudUser || dates.length === 0) return;
      await ensureCloudDatesLoaded(cloudUser.uid, dates, RETENTION_WINDOW_DAYS);
    },
    [cloudUser, ensureCloudDatesLoaded]
  );

  useEffect(() => {
    if (!cloudUser || effectiveSelectedDates.length === 0) return;
    // Also prefetch the immediately preceding date of the focal day for copy-paste comparison
    const focal = effectiveSelectedDates[effectiveSelectedDates.length - 1];
    const prevDate = availableReportingDates.find((d) => d < focal);
    const toEnsure = prevDate
      ? Array.from(new Set([...effectiveSelectedDates.slice(-4), prevDate]))
      : effectiveSelectedDates.slice(-4);
    void ensureCloudDatesLoaded(cloudUser.uid, toEnsure);
  }, [cloudUser, effectiveSelectedDates, availableReportingDates, ensureCloudDatesLoaded]);

  // Sync auto-fetched Android Bridge .xlsx snapshots from occupancy-exports into dashboard & 45-day archive
  const syncBridgeFeedsForUser = useCallback(
    async (
      user: CloudUser,
      knownCloudBatchIds?: Set<string>,
      forceReingestLatest = false
    ) => {
      if (bridgeSyncInFlightRef.current) return;
      bridgeSyncInFlightRef.current = true;
      setBridgeSyncing(true);
      setBridgeError(null);
      try {
        const [cfg, feeds] = await Promise.all([
          fetchBridgeSyncConfig(),
          fetchRecentBridgeFeeds(40),
        ]);
        setBridgeConfig(cfg);
        setBridgeFeeds(feeds);

        const latestPerDate = selectLatestFeedPerDate(feeds, 7);
        if (latestPerDate.length === 0) return;

        const knownIds = new Set<string>(ingestedBridgeBatchIdsRef.current);
        if (knownCloudBatchIds) {
          knownCloudBatchIds.forEach((id) => knownIds.add(id));
        }
        rawState.hospitalImports.batches.forEach((b) => knownIds.add(b.id));

        let toIngest = latestPerDate.filter(
          (f) => !knownIds.has(bridgeBatchIdFromSha256(f.sha256))
        );
        if (forceReingestLatest && toIngest.length === 0 && latestPerDate.length > 0) {
          toIngest = [latestPerDate[0]];
        }
        if (toIngest.length === 0) return;

        const parsedPayloads: ParsedBridgeImportPayload[] = [];
        for (const feed of toIngest) {
          try {
            const parsed = await downloadAndParseBridgeFeed(feed);
            if (parsed.bedOccupancyRecords.length > 0) {
              parsedPayloads.push(parsed);
            }
          } catch (feedErr) {
            console.error(`Failed to parse bridge feed ${feed.storagePath}:`, feedErr);
          }
        }
        if (parsedPayloads.length === 0) return;

        // Sort oldest -> newest so the newest snapshot wins as the active focus date
        parsedPayloads.sort((a, b) => a.feed.cairoDate.localeCompare(b.feed.cairoDate));
        const newestDate = parsedPayloads[parsedPayloads.length - 1].feed.cairoDate;

        // 1. Update in-memory dashboard state immediately
        setState((prev) => {
          const incomingDates = new Set(parsedPayloads.map((p) => p.feed.cairoDate));
          const incomingBatchIds = new Set(parsedPayloads.map((p) => p.batch.id));
          const keptBatches = prev.hospitalImports.batches.filter(
            (b) => !b.isDemoData && !incomingBatchIds.has(b.id)
          );
          const keptBed = prev.hospitalImports.bedOccupancyRecords.filter((r) => {
            const d = (r.censusDate || '').slice(0, 10);
            return !incomingDates.has(d) && !r.batchId.includes('demo');
          });
          const mergedBed = [
            ...keptBed,
            ...parsedPayloads.flatMap((p) => p.bedOccupancyRecords),
          ];
          const mergedBatches = [
            ...keptBatches,
            ...parsedPayloads.map((p) => p.batch),
          ];
          const pruned = pruneLocalHospitalImportsTo45Days(
            {
              ...prev.hospitalImports,
              batches: mergedBatches,
              bedOccupancyRecords: mergedBed,
            },
            newestDate
          );
          const nextLinks = computeSmartPatientMatches(
            pruned.nextImports.bedOccupancyRecords,
            pruned.nextImports.dischargeRecords,
            pruned.nextImports.drgRecords,
            prev.hospitalImports.matchLinks
          );
          return {
            ...prev,
            hospitalImports: {
              ...pruned.nextImports,
              matchLinks: nextLinks,
            },
          };
        });

        setSelectedReportingDateState(newestDate);
        setSelectedDatesState([newestDate]);
        setDatePreset('latest');
        setTrackingScope('daily');
        setDataSourceModeState('uploaded');
        storageRepository.saveDataSourceMode('uploaded');

        // 2. Persist parsed snapshots to user's 45-day cloud archive
        const allSaved: DailyCloudSnapshotSummary[] = [];
        const allPruned = new Set<string>();
        for (const item of parsedPayloads) {
          const res = await saveBedUploadToCloudAndPrune(
            user.uid,
            item.batch,
            item.bedOccupancyRecords,
            {
              displayName: user.displayName || 'Hospital Auditor',
              hospitalNameEn: rawState.hospital.nameEn,
              hospitalNameAr: rawState.hospital.nameAr,
              vteStartRule: rawState.targets.vteStartRule || 'next_day',
              retentionDays: RETENTION_WINDOW_DAYS,
              overallComplianceTarget: rawState.targets.overallComplianceTarget,
            }
          );
          ingestedBridgeBatchIdsRef.current.add(item.batch.id);
          allSaved.push(...res.savedSummaries);
          res.prunedDates.forEach((d) => allPruned.add(d));
          res.savedSummaries.forEach((s) => loadedCloudDatesRef.current.add(s.snapshotDate));
        }

        if (allSaved.length > 0) {
          setCloudSummaries((prev) => {
            const map = new Map(prev.map((s) => [s.snapshotDate, s]));
            allSaved.forEach((s) => map.set(s.snapshotDate, s));
            allPruned.forEach((d) => map.delete(d));
            return Array.from(map.values()).sort((a, b) =>
              b.snapshotDate.localeCompare(a.snapshotDate)
            );
          });
        }

        showToast(
          lang === 'ar'
            ? `تم تحميل ${parsedPayloads.length} تقرير إشغال تلقائي من الجسر (${newestDate})`
            : `Auto-synced ${parsedPayloads.length} Occupancy snapshot${parsedPayloads.length > 1 ? 's' : ''} from Android Bridge (${newestDate})`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Bridge auto-sync failed';
        setBridgeError(msg);
        console.error('Bridge auto-sync error:', err);
      } finally {
        bridgeSyncInFlightRef.current = false;
        setBridgeSyncing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang]
  );

  // Load cloud history on auth state change
  const hydrateCloudArchiveForUser = useCallback(
    async (user: CloudUser) => {
      setCloudSyncStatus('loading');
      setCloudError(null);
      try {
        const ws = await ensureUserWorkspace(user.uid, {
          displayName: user.displayName || 'Hospital Auditor',
          hospitalNameEn: rawState.hospital.nameEn,
          hospitalNameAr: rawState.hospital.nameAr,
          vteStartRule: rawState.targets.vteStartRule || 'next_day',
          retentionDays: RETENTION_WINDOW_DAYS,
          overallComplianceTarget: rawState.targets.overallComplianceTarget,
        });

        // Apply saved cloud VTE rule & compliance target
        setState((prev) => ({
          ...prev,
          targets: {
            ...prev.targets,
            vteStartRule: ws.vteStartRule,
            overallComplianceTarget: ws.overallComplianceTarget,
          },
        }));

        // Fetch summaries & auto-prune anything older than 45 days
        let summaries = await fetchCloudSnapshotSummaries(user.uid);
        if (summaries.length > 0) {
          const newest = summaries[0].snapshotDate;
          const pruneResult = await pruneExpiredCloudData(user.uid, newest);
          if (pruneResult.prunedDates.length > 0) {
            summaries = summaries.filter((s) => !pruneResult.prunedDates.includes(s.snapshotDate));
            showToast(
              lang === 'ar'
                ? `تمت المزامنة السحابية وحذف ${pruneResult.prunedDates.length} أيام أقدم من 45 يوماً تلقائياً`
                : `Cloud archive synced · Auto-pruned ${pruneResult.prunedDates.length} snapshot(s) older than 45 days`
            );
          }
        }

        const batches = await fetchCloudImportBatches(user.uid);
        setCloudSummaries(summaries);
        loadedCloudDatesRef.current.clear();

        if (summaries.length > 0) {
          // Immediately load the latest 2 days of full row chunks so daily audit + copy-paste diff are ready
          const initialDates = summaries.slice(0, 2).map((s) => s.snapshotDate);
          const chunkResults = await Promise.all(
            initialDates.map(async (d) => ({
              date: d,
              records: await fetchCloudSnapshotRecords(user.uid, d),
            }))
          );
          const initialRecords: BedOccupancyRecord[] = [];
          for (const res of chunkResults) {
            loadedCloudDatesRef.current.add(res.date);
            initialRecords.push(...res.records);
          }

          setState((prev) => {
            const loadedDateSet = new Set(initialDates);
            const nonDemoBatches = prev.hospitalImports.batches.filter((b) => !b.isDemoData);
            const batchById = new Map<string, HospitalImportBatch>();
            for (const b of batches) batchById.set(b.id, b);
            for (const b of nonDemoBatches) {
              if (!batchById.has(b.id)) batchById.set(b.id, b);
            }
            const keptLocalBed = prev.hospitalImports.bedOccupancyRecords.filter((r) => {
              const d = (r.censusDate || '').slice(0, 10);
              return !loadedDateSet.has(d) && !r.batchId.includes('demo');
            });
            const mergedBed = [...initialRecords, ...keptLocalBed];
            const pruned = pruneLocalHospitalImportsTo45Days(
              {
                ...prev.hospitalImports,
                batches: Array.from(batchById.values()),
                bedOccupancyRecords: mergedBed,
              },
              summaries[0].snapshotDate
            );
            return {
              ...prev,
              hospitalImports: pruned.nextImports,
            };
          });

          setSelectedReportingDateState(summaries[0].snapshotDate);
          setSelectedDatesState([summaries[0].snapshotDate]);
          setDatePreset('latest');
          setDataSourceModeState('uploaded');
          storageRepository.saveDataSourceMode('uploaded');
        }

        setCloudSyncStatus('synced');

        // Auto-ingest any new 6-hour Android Bridge Occupancy .xlsx snapshots
        const knownCloudBatchIds = new Set(batches.map((b) => b.id));
        void syncBridgeFeedsForUser(user, knownCloudBatchIds, false);
      } catch (err) {
        console.error('Cloud history sync failed:', err);
        setCloudSyncStatus('error');
        setCloudError(err instanceof Error ? err.message : 'Unable to sync with Supabase');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang]
  );

  useEffect(() => {
    if (!supabase) {
      setCloudUser(null);
      setAuthReady(true);
      setCloudSyncStatus('signed_out');
      return;
    }

    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const mapped = toCloudUser(data.session?.user ?? null);
      setCloudUser(mapped);
      setAuthReady(true);
      if (mapped) {
        void hydrateCloudArchiveForUser(mapped);
      } else {
        setCloudSyncStatus('signed_out');
        setCloudSummaries([]);
        setBridgeConfig(null);
        setBridgeFeeds([]);
        ingestedBridgeBatchIdsRef.current.clear();
        loadedCloudDatesRef.current.clear();
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const mapped = toCloudUser(session?.user ?? null);
      setCloudUser(mapped);
      setAuthReady(true);
      if (mapped) {
        void hydrateCloudArchiveForUser(mapped);
      } else {
        setCloudSyncStatus('signed_out');
        setCloudSummaries([]);
        setBridgeConfig(null);
        setBridgeFeeds([]);
        ingestedBridgeBatchIdsRef.current.clear();
        loadedCloudDatesRef.current.clear();
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [hydrateCloudArchiveForUser]);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase || !isSupabaseConfigured) {
      const msg =
        lang === 'ar'
          ? 'يرجى إضافة بيانات Supabase في ملف .env لتفعيل تسجيل الدخول بحساب Google.'
          : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable Google sign-in.';
      setCloudError(msg);
      showToast(msg);
      return;
    }

    try {
      setCloudError(null);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) throw error;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed';
      setCloudError(msg);
      showToast(msg);
    }
  }, [lang, showToast]);

  const signOutCloud = useCallback(async () => {
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setCloudSummaries([]);
      loadedCloudDatesRef.current.clear();
      setCloudSyncStatus('signed_out');
      showToast(lang === 'ar' ? 'تم تسجيل الخروج.' : 'Signed out.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-out failed';
      setCloudError(msg);
    }
  }, [lang, showToast]);

  const refreshCloudArchive = useCallback(async () => {
    if (!cloudUser) return;
    await hydrateCloudArchiveForUser(cloudUser);
  }, [cloudUser, hydrateCloudArchiveForUser]);

  // Selection handlers for header collapsible calendar
  const selectSingleDate = useCallback((date: string) => {
    setSelectedReportingDateState(date);
    setSelectedDatesState([date]);
    setDatePreset('latest');
    setTrackingScope('daily');
  }, []);

  const toggleSelectedDate = useCallback(
    (date: string) => {
      setSelectedDatesState((prev) => {
        const base = prev.length > 0 ? prev : effectiveSelectedDates;
        const exists = base.includes(date);
        let next: string[];
        if (exists) {
          if (base.length <= 1) return base; // Keep at least 1 active date
          next = base.filter((d) => d !== date);
        } else {
          next = [...base, date].sort((a, b) => a.localeCompare(b));
        }
        const newest = next[next.length - 1] || date;
        setSelectedReportingDateState(newest);
        setTrackingScope(next.length >= 2 ? 'cumulative' : 'daily');
        setDatePreset('custom');
        return next;
      });
    },
    [effectiveSelectedDates]
  );

  const applyDatePreset = useCallback(
    (preset: Exclude<DateSelectionPreset, 'custom'>) => {
      const next = computeDatePresetSelection(availableReportingDates, preset);
      if (next.length === 0) return;
      setSelectedDatesState(next);
      setDatePreset(preset);
      setSelectedReportingDateState(next[next.length - 1]);
      setTrackingScope(next.length >= 2 ? 'cumulative' : 'daily');
    },
    [availableReportingDates]
  );

  const setSelectedReportingDate = useCallback((date: string | null) => {
    setSelectedReportingDateState(date);
    if (date) {
      setSelectedDatesState([date]);
      setDatePreset('latest');
      setTrackingScope('daily');
    }
  }, []);

  const setVteStartRule = useCallback(
    (rule: VteStartRule) => {
      setState((prev) => {
        const nextTargets = { ...prev.targets, vteStartRule: rule };
        if (cloudUser) {
          void updateUserWorkspaceSettings(cloudUser.uid, {
            displayName: cloudUser.displayName || 'Hospital Auditor',
            hospitalNameEn: prev.hospital.nameEn,
            hospitalNameAr: prev.hospital.nameAr,
            vteStartRule: rule,
            retentionDays: RETENTION_WINDOW_DAYS,
            overallComplianceTarget: nextTargets.overallComplianceTarget,
          }).catch((e) => console.error('VTE rule cloud sync failed:', e));
        }
        return { ...prev, targets: nextTargets };
      });
      showToast(
        lang === 'ar'
          ? rule === 'next_day'
            ? 'قاعدة VTE: البدء من اليوم التالي (LOS ≥ 1)'
            : 'قاعدة VTE: البدء من يوم الدخول (LOS ≥ 0)'
          : rule === 'next_day'
          ? 'VTE Rule updated: Count from Next Day (LOS ≥ 1)'
          : 'VTE Rule updated: Count from Admission Day (LOS ≥ 0)'
      );
    },
    [lang, cloudUser, showToast]
  );

  const activeState: AppState = useMemo(() => {
    return uploadedBundle.projectedState;
  }, [uploadedBundle.projectedState]);

  const setDataSourceMode = useCallback((_mode: DataSourceMode) => {
    setDataSourceModeState('uploaded');
    storageRepository.saveDataSourceMode('uploaded');
  }, []);

  useEffect(() => {
    storageRepository.saveState(rawState);
  }, [rawState]);

  useEffect(() => {
    storageRepository.saveLanguage(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const toggleLanguage = useCallback(() => {
    setLangState((prev) => (prev === 'en' ? 'ar' : 'en'));
  }, []);

  const setLanguage = useCallback((next: Language) => {
    setLangState(next);
  }, []);

  const openEpisodeInAudit = useCallback((episodeId: string) => {
    setSelectedEpisodeForAudit(episodeId);
    setActiveNav('clinical_audit');
  }, []);

  const openAuditPaperTab = useCallback((tabId: BedWorkspaceTabId) => {
    setSelectedEpisodeForAudit(null);
    setRequestedAuditPaperTab(tabId);
    setActiveNav('clinical_audit');
  }, []);

  const clearRequestedAuditPaperTab = useCallback(() => {
    setRequestedAuditPaperTab(null);
  }, []);

  const addEpisode = useCallback(
    (ep: PatientEpisode) => {
      setState((prev) => ({
        ...prev,
        episodes: [ep, ...prev.episodes],
      }));
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const saveEpisodeAudit = useCallback(
    (
      episodeId: string,
      updatedRequirements: Record<string, AuditRequirementEntry>,
      auditorName: string,
      auditDate: string,
      markVerified: boolean
    ) => {
      const nowIso = new Date().toISOString().slice(0, 19);

      const applyAuditToEpisode = (ep: PatientEpisode): PatientEpisode => {
        const newHistory = [...ep.auditHistory];
        for (const [reqId, nextEntry] of Object.entries(updatedRequirements)) {
          const oldEntry = ep.requirements[reqId];
          const changed =
            !oldEntry ||
            oldEntry.status !== nextEntry.status ||
            oldEntry.comments !== nextEntry.comments ||
            oldEntry.evidenceRef !== nextEntry.evidenceRef;
          if (changed) {
            newHistory.unshift({
              id: `hist-${Date.now()}-${reqId}`,
              timestamp: nowIso,
              requirementId: reqId,
              previousStatus: oldEntry ? oldEntry.status : 'unassigned',
              newStatus: nextEntry.status,
              auditorName,
              comments: nextEntry.comments,
              evidenceRef: nextEntry.evidenceRef,
              source: markVerified ? 'verified_audit' : ep.recordSource,
            });
          }
        }

        const stampedReqs: Record<string, AuditRequirementEntry> = {};
        for (const [reqId, entry] of Object.entries(updatedRequirements)) {
          stampedReqs[reqId] = {
            ...entry,
            auditorName,
            auditDate,
            source: markVerified ? 'verified_audit' : entry.source,
          };
        }

        return {
          ...ep,
          requirements: stampedReqs,
          isVerifiedAudit: markVerified ? true : ep.isVerifiedAudit,
          recordSource: markVerified ? 'verified_audit' : ep.recordSource,
          lastAuditedDate: auditDate,
          lastAuditor: auditorName,
          auditHistory: newHistory.slice(0, 60),
        };
      };

      setState((prev) => {
        if (episodeId.startsWith('up-')) {
          const baseEp = uploadedBundle.projectedState.episodes.find((e) => e.id === episodeId);
          if (!baseEp) return prev;
          const updated = applyAuditToEpisode(baseEp);
          return {
            ...prev,
            uploadedAuditOverrides: {
              ...(prev.uploadedAuditOverrides || {}),
              [episodeId]: updated,
            },
          };
        }

        return {
          ...prev,
          episodes: prev.episodes.map((ep) =>
            ep.id === episodeId ? applyAuditToEpisode(ep) : ep
          ),
        };
      });
      showToast(getTranslations(lang).audit.auditSaved);
    },
    [lang, showToast, uploadedBundle.projectedState.episodes]
  );

  const applyImportedEpisodes = useCallback(
    (newEpisodes: PatientEpisode[], updatedEpisodes: PatientEpisode[], log: ImportLog) => {
      setState((prev) => {
        const updateMap = new Map(updatedEpisodes.map((e) => [e.id, e]));
        const merged = prev.episodes.map((e) => updateMap.get(e.id) || e);
        return {
          ...prev,
          episodes: [...newEpisodes, ...merged],
          importLogs: [log, ...prev.importLogs],
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const addFinding = useCallback(
    (finding: Finding) => {
      setState((prev) => ({
        ...prev,
        findings: [finding, ...prev.findings],
      }));
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const updateFinding = useCallback(
    (finding: Finding) => {
      setState((prev) => {
        const exists = prev.findings.some((f) => f.id === finding.id);
        return {
          ...prev,
          findings: exists
            ? prev.findings.map((f) => (f.id === finding.id ? finding : f))
            : [finding, ...prev.findings],
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const addCorrectiveAction = useCallback(
    (action: CorrectiveAction) => {
      setState((prev) => {
        let nextFindings = prev.findings;
        if (action.findingId) {
          const existsInRaw = prev.findings.some((f) => f.id === action.findingId);
          if (existsInRaw) {
            nextFindings = prev.findings.map((f) =>
              f.id === action.findingId
                ? { ...f, linkedActionId: action.id, followUpStatus: 'action_assigned' }
                : f
            );
          } else {
            const autoFinding = uploadedBundle.projectedState.findings.find(
              (f) => f.id === action.findingId
            );
            if (autoFinding) {
              nextFindings = [
                { ...autoFinding, linkedActionId: action.id, followUpStatus: 'action_assigned' },
                ...prev.findings,
              ];
            }
          }
        }
        return {
          ...prev,
          correctiveActions: [action, ...prev.correctiveActions],
          findings: nextFindings,
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast, uploadedBundle.projectedState.findings]
  );

  const updateCorrectiveAction = useCallback(
    (action: CorrectiveAction) => {
      setState((prev) => ({
        ...prev,
        correctiveActions: prev.correctiveActions.map((a) => (a.id === action.id ? action : a)),
      }));
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const updateHospitalInfo = useCallback(
    (info: HospitalInfo) => {
      setState((prev) => {
        if (cloudUser) {
          void updateUserWorkspaceSettings(cloudUser.uid, {
            displayName: cloudUser.displayName || 'Hospital Auditor',
            hospitalNameEn: info.nameEn,
            hospitalNameAr: info.nameAr,
            vteStartRule: prev.targets.vteStartRule || 'next_day',
            retentionDays: RETENTION_WINDOW_DAYS,
            overallComplianceTarget: prev.targets.overallComplianceTarget,
          }).catch((e) => console.error('Hospital info cloud sync failed:', e));
        }
        return { ...prev, hospital: info };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, cloudUser, showToast]
  );

  const updateTargets = useCallback(
    (targets: PerformanceTargets) => {
      setState((prev) => {
        if (cloudUser) {
          void updateUserWorkspaceSettings(cloudUser.uid, {
            displayName: cloudUser.displayName || 'Hospital Auditor',
            hospitalNameEn: prev.hospital.nameEn,
            hospitalNameAr: prev.hospital.nameAr,
            vteStartRule: targets.vteStartRule || 'next_day',
            retentionDays: RETENTION_WINDOW_DAYS,
            overallComplianceTarget: targets.overallComplianceTarget,
          }).catch((e) => console.error('Targets cloud sync failed:', e));
        }
        return { ...prev, targets };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, cloudUser, showToast]
  );

  const upsertDepartment = useCallback(
    (dept: Department) => {
      setState((prev) => {
        const exists = prev.departments.some((d) => d.id === dept.id);
        return {
          ...prev,
          departments: exists
            ? prev.departments.map((d) => (d.id === dept.id ? dept : d))
            : [...prev.departments, dept],
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const toggleDepartmentActive = useCallback((deptId: string) => {
    setState((prev) => ({
      ...prev,
      departments: prev.departments.map((d) =>
        d.id === deptId ? { ...d, active: !d.active } : d
      ),
    }));
  }, []);

  const upsertWard = useCallback(
    (ward: Ward) => {
      setState((prev) => {
        const exists = prev.wards.some((w) => w.id === ward.id);
        return {
          ...prev,
          wards: exists
            ? prev.wards.map((w) => (w.id === ward.id ? ward : w))
            : [...prev.wards, ward],
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const upsertPhysician = useCallback(
    (phy: Physician) => {
      setState((prev) => {
        const exists = prev.physicians.some((p) => p.id === phy.id);
        return {
          ...prev,
          physicians: exists
            ? prev.physicians.map((p) => (p.id === phy.id ? phy : p))
            : [...prev.physicians, phy],
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const upsertRequirement = useCallback(
    (req: AuditRequirement) => {
      setState((prev) => {
        const exists = prev.requirements.some((r) => r.id === req.id);
        return {
          ...prev,
          requirements: exists
            ? prev.requirements.map((r) => (r.id === req.id ? req : r))
            : [...prev.requirements, req],
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const toggleRequirementActive = useCallback((reqId: string) => {
    setState((prev) => ({
      ...prev,
      requirements: prev.requirements.map((r) =>
        r.id === reqId ? { ...r, active: !r.active } : r
      ),
    }));
  }, []);

  const addAuditPeriod = useCallback(
    (period: AuditPeriod) => {
      setState((prev) => ({
        ...prev,
        auditPeriods: [...prev.auditPeriods, period],
      }));
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const toggleAuditPeriodStatus = useCallback((periodId: string) => {
    setState((prev) => ({
      ...prev,
      auditPeriods: prev.auditPeriods.map((p) =>
        p.id === periodId ? { ...p, status: p.status === 'open' ? 'closed' : 'open' } : p
      ),
    }));
  }, []);

  const saveHospitalImportBatches = useCallback(
    (
      payloads: Array<{
        batch: HospitalImportBatch;
        bedOccupancyRecords: BedOccupancyRecord[];
        dischargeRecords: DischargeRecord[];
        drgRecords: DrgRecord[];
      }>
    ) => {
      if (payloads.length === 0) return;
      const hasRealUpload = payloads.some((p) => !p.batch.isDemoData);

      const latestBedBatch = payloads
        .filter((p) => p.batch.reportType === 'bed_occupancy')
        .sort((a, b) =>
          (b.batch.reportingPeriodStart || '').localeCompare(a.batch.reportingPeriodStart || '')
        )[0];

      let prunedLocalCount = 0;

      setState((prev) => {
        const keptBatches = hasRealUpload
          ? prev.hospitalImports.batches.filter((b) => !b.isDemoData)
          : prev.hospitalImports.batches;
        const keptBatchIds = new Set(keptBatches.map((b) => b.id));

        const baseBed = hasRealUpload
          ? prev.hospitalImports.bedOccupancyRecords.filter((r) => keptBatchIds.has(r.batchId))
          : prev.hospitalImports.bedOccupancyRecords;
        const baseDischarge = hasRealUpload
          ? prev.hospitalImports.dischargeRecords.filter((r) => keptBatchIds.has(r.batchId))
          : prev.hospitalImports.dischargeRecords;
        const baseDrg = hasRealUpload
          ? prev.hospitalImports.drgRecords.filter((r) => keptBatchIds.has(r.batchId))
          : prev.hospitalImports.drgRecords;
        const baseLinks = hasRealUpload
          ? prev.hospitalImports.matchLinks.filter((l) => l.matchMethod === 'manual_verified')
          : prev.hospitalImports.matchLinks;

        const incomingBatches = payloads.map((p) => p.batch);
        const incomingBed = payloads.flatMap((p) => p.bedOccupancyRecords);
        const incomingDischarge = payloads.flatMap((p) => p.dischargeRecords);
        const incomingDrg = payloads.flatMap((p) => p.drgRecords);

        // Replace same-day bed records cleanly if user re-uploads the same reporting date
        const incomingDates = new Set(
          incomingBed.map((r) => (r.censusDate || '').slice(0, 10)).filter(Boolean)
        );
        const dedupedBaseBed = baseBed.filter(
          (r) => !incomingDates.has((r.censusDate || '').slice(0, 10))
        );

        const nextBatches = [...incomingBatches, ...keptBatches];
        const nextBed = [...incomingBed, ...dedupedBaseBed];
        const nextDischarge = [...incomingDischarge, ...baseDischarge];
        const nextDrg = [...incomingDrg, ...baseDrg];

        // Enforce 45-day rolling retention locally immediately
        const pruned = pruneLocalHospitalImportsTo45Days(
          {
            batches: nextBatches,
            bedOccupancyRecords: nextBed,
            dischargeRecords: nextDischarge,
            drgRecords: nextDrg,
            matchLinks: baseLinks,
          },
          latestBedBatch?.batch.reportingPeriodStart || null
        );
        prunedLocalCount = pruned.prunedLocalDates.length;

        const nextLinks = computeSmartPatientMatches(
          pruned.nextImports.bedOccupancyRecords,
          pruned.nextImports.dischargeRecords,
          pruned.nextImports.drgRecords,
          baseLinks
        );
        return {
          ...prev,
          hospitalImports: {
            ...pruned.nextImports,
            matchLinks: nextLinks,
          },
        };
      });

      if (latestBedBatch?.batch.reportingPeriodStart) {
        const focusDate = latestBedBatch.batch.reportingPeriodStart;
        setSelectedReportingDateState(focusDate);
        setSelectedDatesState([focusDate]);
        setDatePreset('latest');
        setTrackingScope('daily');
      }
      setDataSourceModeState('uploaded');
      storageRepository.saveDataSourceMode('uploaded');

      // Persist real Bed Occupancy uploads to Supabase Postgres & auto-prune > 45 days
      const cloudBedPayloads = payloads.filter(
        (p) => p.batch.reportType === 'bed_occupancy' && p.bedOccupancyRecords.length > 0
      );

      if (cloudUser && cloudBedPayloads.length > 0) {
        setCloudSyncStatus('syncing');
        setCloudError(null);
        void (async () => {
          try {
            const allSaved: DailyCloudSnapshotSummary[] = [];
            const allPruned = new Set<string>();
            for (const item of cloudBedPayloads) {
              const res = await saveBedUploadToCloudAndPrune(
                cloudUser.uid,
                item.batch,
                item.bedOccupancyRecords,
                {
                  displayName: cloudUser.displayName || 'Hospital Auditor',
                  hospitalNameEn: rawState.hospital.nameEn,
                  hospitalNameAr: rawState.hospital.nameAr,
                  vteStartRule: rawState.targets.vteStartRule || 'next_day',
                  retentionDays: RETENTION_WINDOW_DAYS,
                  overallComplianceTarget: rawState.targets.overallComplianceTarget,
                }
              );
              allSaved.push(...res.savedSummaries);
              res.prunedDates.forEach((d) => allPruned.add(d));
              res.savedSummaries.forEach((s) => loadedCloudDatesRef.current.add(s.snapshotDate));
            }

            setCloudSummaries((prev) => {
              const map = new Map(prev.map((s) => [s.snapshotDate, s]));
              allSaved.forEach((s) => map.set(s.snapshotDate, s));
              allPruned.forEach((d) => map.delete(d));
              return Array.from(map.values()).sort((a, b) =>
                b.snapshotDate.localeCompare(a.snapshotDate)
              );
            });
            setCloudSyncStatus('synced');

            const pruneSuffix =
              allPruned.size > 0
                ? lang === 'ar'
                  ? ` · حذف تلقائي لـ ${allPruned.size} أيام أقدم من 45 يوماً`
                  : ` · Auto-pruned ${allPruned.size} day(s) > 45d`
                : '';
            showToast(
              lang === 'ar'
                ? `تم الحفظ في السحابة (${allSaved.length} يوم)${pruneSuffix}`
                : `Saved to 45-day cloud archive (${allSaved.length} day${allSaved.length > 1 ? 's' : ''})${pruneSuffix}`
            );
          } catch (err) {
            setCloudSyncStatus('error');
            const msg = err instanceof Error ? err.message : 'Cloud save failed';
            setCloudError(msg);
            showToast(
              lang === 'ar'
                ? 'تم الاستيراد محلياً لكن تعذّر الحفظ السحابي'
                : 'Imported locally, but cloud sync failed. Check connection.'
            );
          }
        })();
      } else {
        const pruneSuffix =
          prunedLocalCount > 0
            ? lang === 'ar'
              ? ` · حذف تلقائي لـ ${prunedLocalCount} أيام أقدم من 45 يوماً`
              : ` · Auto-pruned ${prunedLocalCount} day(s) older than 45 days`
            : '';
        showToast(
          payloads.length > 1
            ? lang === 'ar'
              ? `تم رفع وتفعيل ${payloads.length} ملفات مستشفى بنجاح${pruneSuffix}`
              : `${payloads.length} hospital reports imported and activated${pruneSuffix}`
            : `${getTranslations(lang).dataImport.batchSavedToast}${pruneSuffix}`
        );
      }
    },
    [cloudUser, lang, rawState.hospital, rawState.targets, showToast]
  );

  // Periodic 5-minute check for new 6-hour Android Bridge snapshots while tab is visible
  useEffect(() => {
    if (!cloudUser) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void syncBridgeFeedsForUser(cloudUser, undefined, false);
      }
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [cloudUser, syncBridgeFeedsForUser]);

  const syncBridgeFeedsNow = useCallback(
    async (forceReingestLatest = false) => {
      if (!cloudUser) return;
      await syncBridgeFeedsForUser(cloudUser, undefined, forceReingestLatest);
    },
    [cloudUser, syncBridgeFeedsForUser]
  );

  const triggerBridgeFetchNow = useCallback(async () => {
    if (!cloudUser) return;
    setBridgeError(null);
    try {
      const updated = await updateBridgeSyncConfig({ triggerRunNow: true });
      setBridgeConfig(updated);
      showToast(
        lang === 'ar'
          ? 'تم إرسال طلب التحديث الفوري إلى جسر الأندرويد (~30 ثانية)'
          : 'Fetch-Now requested — Android Bridge will run within ~30s'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to trigger Fetch Now';
      setBridgeError(msg);
      showToast(msg);
    }
  }, [cloudUser, lang, showToast]);

  const updateBridgeSchedule = useCallback(
    async (scheduleHours: number[], enabled: boolean) => {
      if (!cloudUser) return;
      setBridgeError(null);
      try {
        const updated = await updateBridgeSyncConfig({ scheduleHours, enabled });
        setBridgeConfig(updated);
        showToast(
          lang === 'ar'
            ? 'تم حفظ إعدادات جدول الجسر التلقائي'
            : 'Bridge auto-fetch schedule updated'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to update bridge schedule';
        setBridgeError(msg);
        showToast(msg);
      }
    },
    [cloudUser, lang, showToast]
  );

  const saveHospitalImportBatch = useCallback(
    (payload: {
      batch: HospitalImportBatch;
      bedOccupancyRecords: BedOccupancyRecord[];
      dischargeRecords: DischargeRecord[];
      drgRecords: DrgRecord[];
    }) => {
      saveHospitalImportBatches([payload]);
    },
    [saveHospitalImportBatches]
  );

  const syncLocalUploadsToCloud = useCallback(async () => {
    if (!cloudUser) return;
    const localOnlySnapshots = uploadedBundle.snapshots.filter(
      (snap) => !cloudSummaries.some((cs) => cs.snapshotDate === snap.date)
    );
    if (localOnlySnapshots.length === 0) {
      showToast(
        lang === 'ar'
          ? 'جميع الأيام المرفوعة محفوظة بالفعل في السحابة'
          : 'All uploaded days are already synced to the 45-day cloud archive.'
      );
      return;
    }

    setCloudSyncStatus('syncing');
    setCloudError(null);
    try {
      const allSaved: DailyCloudSnapshotSummary[] = [];
      const allPruned = new Set<string>();
      const batchMap = new Map(rawState.hospitalImports.batches.map((b) => [b.id, b]));

      for (const snap of localOnlySnapshots) {
        const snapAllRows = [
          ...snap.coreInpatients,
          ...snap.excludedRecords.map((e) => e.record),
        ];
        const batch: HospitalImportBatch =
          batchMap.get(snap.batchId) || {
            id: `sync_${snap.date}`,
            reportType: 'bed_occupancy',
            uploadCadence: 'daily',
            fileName: snap.fileName || `BedOccupancy_${snap.date}.xlsx`,
            sheetName: 'Bed Occupancy',
            uploadedAt: snap.uploadedAt || new Date().toISOString(),
            reportingPeriodStart: snap.date,
            reportingPeriodEnd: snap.date,
            headerRowNumber: 3,
            ignoredTitleRowCount: 2,
            totalRows: snapAllRows.length,
            validRows: snapAllRows.length,
            errorRowCount: 0,
            inpatientCount: snap.coreInpatients.length,
            homeCareCount: 0,
            excludedNonInpatientCount: snap.excludedRecords.length,
            rowSignature: `sync_${snap.date}`,
            isDuplicateWarning: false,
            overlapsBatchIds: [],
            isDemoData: false,
            issues: [],
          };

        const res = await saveBedUploadToCloudAndPrune(
          cloudUser.uid,
          batch,
          snapAllRows,
          {
            displayName: cloudUser.displayName || 'Hospital Auditor',
            hospitalNameEn: rawState.hospital.nameEn,
            hospitalNameAr: rawState.hospital.nameAr,
            vteStartRule: rawState.targets.vteStartRule || 'next_day',
            retentionDays: RETENTION_WINDOW_DAYS,
            overallComplianceTarget: rawState.targets.overallComplianceTarget,
          }
        );
        allSaved.push(...res.savedSummaries);
        res.prunedDates.forEach((d) => allPruned.add(d));
        res.savedSummaries.forEach((s) => loadedCloudDatesRef.current.add(s.snapshotDate));
      }

      setCloudSummaries((prev) => {
        const map = new Map(prev.map((s) => [s.snapshotDate, s]));
        allSaved.forEach((s) => map.set(s.snapshotDate, s));
        allPruned.forEach((d) => map.delete(d));
        return Array.from(map.values()).sort((a, b) =>
          b.snapshotDate.localeCompare(a.snapshotDate)
        );
      });
      setCloudSyncStatus('synced');
      showToast(
        lang === 'ar'
          ? `تم رفع ${allSaved.length} أيام إلى أرشيف 45 يوماً السحابي`
          : `Synced ${allSaved.length} uploaded day(s) to 45-day cloud archive`
      );
    } catch (err) {
      setCloudSyncStatus('error');
      setCloudError(err instanceof Error ? err.message : 'Sync failed');
    }
  }, [
    cloudUser,
    uploadedBundle.snapshots,
    cloudSummaries,
    rawState.hospitalImports.batches,
    rawState.hospital,
    rawState.targets,
    lang,
    showToast,
  ]);

  const createManualAdmissionMatch = useCallback(
    (input: Omit<AdmissionMatchLink, 'id' | 'matchMethod' | 'matchedAt'>) => {
      setState((prev) => {
        const newLink: AdmissionMatchLink = {
          ...input,
          id: `manual-${Date.now()}`,
          matchMethod: 'manual_verified',
          matchStatus: 'verified',
          matchedCriteria: input.matchedCriteria || ['Manual Verification'],
          matchedAt: new Date().toISOString().slice(0, 19),
        };
        const updatedManual = [newLink, ...prev.hospitalImports.matchLinks];
        const recomputed = computeSmartPatientMatches(
          prev.hospitalImports.bedOccupancyRecords,
          prev.hospitalImports.dischargeRecords,
          prev.hospitalImports.drgRecords,
          updatedManual
        );
        return {
          ...prev,
          hospitalImports: {
            ...prev.hospitalImports,
            matchLinks: recomputed,
          },
        };
      });
      showToast(getTranslations(lang).common.savedToast);
    },
    [lang, showToast]
  );

  const verifyPendingMatch = useCallback(
    (linkId: string) => {
      setState((prev) => {
        const updatedLinks: AdmissionMatchLink[] = prev.hospitalImports.matchLinks.map((l) => {
          if (l.id !== linkId) return l;
          const criteria = Array.from(
            new Set([...(l.matchedCriteria || []), 'Reviewer Verified'])
          );
          return {
            ...l,
            matchMethod: 'manual_verified' as const,
            matchStatus: 'verified' as const,
            matchedCriteria: criteria,
            matchedAt: new Date().toISOString().slice(0, 19),
            matchedBy: 'Clinical Governance Reviewer',
            notes: `${l.notes} [Verified by reviewer]`,
          };
        });
        const recomputed = computeSmartPatientMatches(
          prev.hospitalImports.bedOccupancyRecords,
          prev.hospitalImports.dischargeRecords,
          prev.hospitalImports.drgRecords,
          updatedLinks
        );
        return {
          ...prev,
          hospitalImports: {
            ...prev.hospitalImports,
            matchLinks: recomputed,
          },
        };
      });
      showToast(getTranslations(lang).dataImport.matchVerifiedToast);
    },
    [lang, showToast]
  );

  const removeAdmissionMatch = useCallback((linkId: string) => {
    setState((prev) => ({
      ...prev,
      hospitalImports: {
        ...prev.hospitalImports,
        matchLinks: prev.hospitalImports.matchLinks.filter((l) => l.id !== linkId),
      },
    }));
  }, []);

  const resetAllData = useCallback(() => {
    const fresh = storageRepository.resetState();
    setState(fresh);
    setSelectedDatesState([]);
    setSelectedReportingDateState(null);
    setDatePreset('latest');
    setDataSourceModeState('uploaded');
    showToast(getTranslations(lang).common.savedToast);
  }, [lang, showToast]);

  const t = getTranslations(lang);

  return (
    <AppContext.Provider
      value={{
        state: activeState,
        rawState,
        dataSourceMode,
        setDataSourceMode,
        trackingScope,
        setTrackingScope,
        selectedReportingDate: effectiveReportingDate,
        setSelectedReportingDate,
        availableReportingDates,
        selectedDates: effectiveSelectedDates,
        datePreset,
        toggleSelectedDate,
        selectSingleDate,
        applyDatePreset,
        diffCompareMode,
        setDiffCompareMode,
        allDailySummaries,
        dayToDayDiff,
        multiDayTrend,
        retentionCutoffDate,
        authReady,
        cloudUser,
        cloudSyncStatus,
        cloudError,
        cloudSavedCount: cloudSummaries.length,
        loadingCloudDates,
        bridgeConfig,
        bridgeFeeds,
        bridgeSyncing,
        bridgeError,
        syncBridgeFeedsNow,
        triggerBridgeFetchNow,
        updateBridgeSchedule,
        signInWithGoogle,
        signOutCloud,
        refreshCloudArchive,
        syncLocalUploadsToCloud,
        vteStartRule,
        setVteStartRule,
        uploadedSummary,
        uploadedBedOverview,
        allBedSnapshots: uploadedBundle.snapshots,
        activeBedSnapshot,
        previousBedSnapshot,
        loadDatesFromCloud,
        lang,
        t,
        activeNav,
        setActiveNav,
        selectedEpisodeForAudit,
        openEpisodeInAudit,
        requestedAuditPaperTab,
        openAuditPaperTab,
        clearRequestedAuditPaperTab,
        toggleLanguage,
        setLanguage,
        toastMessage,
        showToast,
        importModalOpen,
        setImportModalOpen,
        addEpisode,
        saveEpisodeAudit,
        applyImportedEpisodes,
        addFinding,
        updateFinding,
        addCorrectiveAction,
        updateCorrectiveAction,
        updateHospitalInfo,
        updateTargets,
        upsertDepartment,
        toggleDepartmentActive,
        upsertWard,
        upsertPhysician,
        upsertRequirement,
        toggleRequirementActive,
        addAuditPeriod,
        toggleAuditPeriodStatus,
        saveHospitalImportBatch,
        saveHospitalImportBatches,
        createManualAdmissionMatch,
        verifyPendingMatch,
        removeAdmissionMatch,
        resetAllData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
