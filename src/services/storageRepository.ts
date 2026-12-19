import { createInitialAppState } from '../data/sampleData';
import { AppState, Language } from '../types/models';

/**
 * Storage Repository
 * Persists workspace configuration and uploaded daily snapshots locally.
 */

const STATE_STORAGE_KEY = 'elitecomply_v1_state';
const LANG_STORAGE_KEY = 'elitecomply_v1_lang';
const DATA_SOURCE_STORAGE_KEY = 'elitecomply_v1_data_source';

export interface DataRepository {
  loadState(): AppState;
  saveState(state: AppState): void;
  resetState(): AppState;
  loadLanguage(): Language;
  saveLanguage(lang: Language): void;
  loadDataSourceMode(hasUploadedBatches: boolean): 'uploaded' | 'demo';
  saveDataSourceMode(mode: 'uploaded' | 'demo'): void;
}

class LocalStorageRepository implements DataRepository {
  loadState(): AppState {
    try {
      const raw = window.localStorage.getItem(STATE_STORAGE_KEY);
      if (!raw) {
        const initial = createInitialAppState();
        this.saveState(initial);
        return initial;
      }
      const parsed = JSON.parse(raw) as Partial<AppState>;
      const fallback = createInitialAppState();
      const mergedHospital = { ...fallback.hospital, ...(parsed.hospital || {}) };
      if (/al-?noor/i.test(mergedHospital.nameEn || '')) {
        mergedHospital.nameEn = fallback.hospital.nameEn;
      }
      if (/النور/.test(mergedHospital.nameAr || '')) {
        mergedHospital.nameAr = fallback.hospital.nameAr;
      }
      // Merge with defaults to prevent undefined keys across schema iterations
      return {
        ...fallback,
        ...parsed,
        hospital: mergedHospital,
        targets: {
          ...fallback.targets,
          ...(parsed.targets || {}),
          vteStartRule:
            parsed.targets?.vteStartRule === 'admission_day' ? 'admission_day' : 'next_day',
          compositeWeights: {
            ...fallback.targets.compositeWeights,
            ...(parsed.targets?.compositeWeights || {}),
          },
        },
        departments: Array.isArray(parsed.departments) ? parsed.departments : fallback.departments,
        wards: Array.isArray(parsed.wards) ? parsed.wards : fallback.wards,
        physicians: Array.isArray(parsed.physicians) ? parsed.physicians : fallback.physicians,
        requirements: Array.isArray(parsed.requirements) ? parsed.requirements : fallback.requirements,
        episodes: Array.isArray(parsed.episodes) ? parsed.episodes : fallback.episodes,
        findings: Array.isArray(parsed.findings) ? parsed.findings : fallback.findings,
        correctiveActions: Array.isArray(parsed.correctiveActions)
          ? parsed.correctiveActions
          : fallback.correctiveActions,
        auditPeriods: Array.isArray(parsed.auditPeriods) ? parsed.auditPeriods : fallback.auditPeriods,
        growthModules: Array.isArray(parsed.growthModules) ? parsed.growthModules : fallback.growthModules,
        importLogs: Array.isArray(parsed.importLogs) ? parsed.importLogs : fallback.importLogs,
        hospitalImports: {
          batches: Array.isArray(parsed.hospitalImports?.batches)
            ? parsed.hospitalImports.batches
            : [],
          bedOccupancyRecords: Array.isArray(parsed.hospitalImports?.bedOccupancyRecords)
            ? parsed.hospitalImports.bedOccupancyRecords
            : [],
          dischargeRecords: Array.isArray(parsed.hospitalImports?.dischargeRecords)
            ? parsed.hospitalImports.dischargeRecords
            : [],
          drgRecords: Array.isArray(parsed.hospitalImports?.drgRecords)
            ? parsed.hospitalImports.drgRecords
            : [],
          matchLinks: Array.isArray(parsed.hospitalImports?.matchLinks)
            ? parsed.hospitalImports.matchLinks
            : [],
        },
        uploadedAuditOverrides:
          parsed.uploadedAuditOverrides && typeof parsed.uploadedAuditOverrides === 'object'
            ? parsed.uploadedAuditOverrides
            : {},
      };
    } catch {
      return createInitialAppState();
    }
  }

  saveState(state: AppState): void {
    try {
      window.localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }

  resetState(): AppState {
    const fresh = createInitialAppState();
    this.saveState(fresh);
    this.saveDataSourceMode('uploaded');
    return fresh;
  }

  loadLanguage(): Language {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  }

  saveLanguage(lang: Language): void {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage errors
    }
  }

  loadDataSourceMode(_hasUploadedBatches: boolean): 'uploaded' | 'demo' {
    return 'uploaded';
  }

  saveDataSourceMode(_mode: 'uploaded' | 'demo'): void {
    try {
      window.localStorage.setItem(DATA_SOURCE_STORAGE_KEY, 'uploaded');
    } catch {
      // Ignore storage errors
    }
  }
}

export const storageRepository: DataRepository = new LocalStorageRepository();
