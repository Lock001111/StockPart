import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Boxes,
  Compass,
  Cpu,
  Download,
  FileSpreadsheet,
  Grid3x3,
  Lock,
  Moon,
  Settings,
  Sun,
  Unlock,
  WifiOff,
} from 'lucide-react';
import { STANDARD_BEARING_REFS } from './constants/bearingCatalog';
import { ALL_STANDARD_REFS } from './constants/referenceCatalogs';
import {
  DEFAULT_AUTO_BACKUP,
  DEFAULT_DIMENSION_TYPES,
  DEFAULT_SEARCH_SYNONYMS,
  DEFAULT_SETTINGS,
  DEFAULT_UMUM_MACHINE_NAME,
  EMPTY_COLUMN_FILTERS,
  migrateColorRules,
  normalizePartCategory,
  SEED_VERSION,
  SETTINGS_VERSION,
  syncDimensionKeywordsWithSynonyms,
} from './constants/defaults';
import { DimensionFinderView, type DimensionViewState } from './components/DimensionFinderView';
import { IconBtn } from './components/IconBtn';
import { ImportExportModal } from './components/ImportExportModal';
import { ImportLogModal } from './components/ImportLogModal';
import { MachinesView } from './components/MachinesView';
import { PartEditModal } from './components/PartEditModal';
import { SettingsView, type SettingTab } from './components/SettingsView';
import { StockView } from './components/StockView';
import { SyncModal } from './components/SyncModal';
import { WarehouseMapView } from './components/WarehouseMapView';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  buildBackupBundle,
  createBackupSnapshot,
  downloadBackupBundle,
} from './lib/backup';
import {
  appendActivityLog,
  appendImportLog,
  bulkUpsertPartsAndOverrides,
  clearActivityLogs,
  clearDimensionRefs,
  clearImportLogs,
  deleteBackupSnapshot,
  deleteDimensionRef,
  deleteImportLog,
  deleteLocationSpaceUndoBatch,
  deleteMachineByCode,
  deletePartById,
  deletePartOverride,
  loadAllActivityLogs,
  loadAllBackups,
  loadAllDimensionRefs,
  loadAllImportLogs,
  loadAllLocationSpaceUndo,
  loadAllMachines,
  loadAllPartOverrides,
  loadAllParts,
  loadMeta,
  replaceFullDataset,
  saveBackupSnapshot,
  saveLocationSpaceUndoBatch,
  upsertDimensionRef,
  upsertDimensionRefs,
  upsertMachine,
  upsertPart,
  upsertPartOverride,
} from './lib/db';
import {
  extractMachineCode,
  isValidLocationFormat,
  isValidPartCodeFormat,
} from './lib/codeParser';
import { filterAndSortParts } from './lib/searchEngine';
import { loadSeedFromCsv } from './lib/seedLoader';
import type {
  ActivityLogCategory,
  ActivityLogEntry,
  AppMeta,
  AppSettings,
  AppView,
  BackupSnapshot,
  ImportDiffSummary,
  ImportLogEntry,
  ImportLogPartItem,
  LocationSpaceUndoBatch,
  LocationSpaceUndoItem,
  Machine,
  PartOverride,
  SavedDimensionRef,
  SearchOptions,
  SortDir,
  SortField,
  SparePart,
  SyncBundle,
} from './types';

interface NavSnapshot {
  fromLabel: string;
  view: AppView;
  targetView?: AppView;
  searchOptions: SearchOptions;
  sortField: SortField;
  sortDir: SortDir;
  pageSize: number;
  page: number;
  machineInitialSearch: string;
  warehouseTargetPart: SparePart | null;
  warehouseTargetMachineCode: string | null;
  warehouseSelectedZoneId: string | null;
  warehouseTestLoc: string;
  warehouseListScrollTop: number;
  warehouseInfoScrollTop: number;
  warehouseCanvasScroll: { left: number; top: number };
  settingsActiveTab: SettingTab;
  settingsFormatSubTab: 'code' | 'location' | 'registered' | 'insights';
  settingsLocationViewMode: 'grouped' | 'list';
  scrollTop: number;
}

const VIEW_LABELS: Record<AppView, string> = {
  stock: 'Stok',
  machines: 'Mesin',
  warehouse: 'Peta',
  dimensions: 'Dimensi',
  settings: 'Setting',
};

const SETTINGS_KEY = 'gp_settings_v1';
const SETTINGS_VERSION_KEY = 'gp_settings_version';
const BEARING_CATALOG_SEEDED_KEY = 'gp_bearing_catalog_seeded_v1';
const REF_CATALOGS_SEEDED_KEY = 'gp_ref_catalogs_seeded_v3';
const LOC_SPACE_UNDO_KEY = 'gp_loc_space_undo_v1';
const LEGACY_A1_NOTE = 'Kelompok A rak 1 (cth: A.1 - 3.4 atau A.1 - 5 penuh)';

function readLegacyLocationSpaceUndo(): LocationSpaceUndoBatch[] {
  try {
    const raw = window.localStorage.getItem(LOC_SPACE_UNDO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeAndMigrateSettings(
  parsed: Partial<AppSettings>,
  savedVer: number,
): AppSettings {
  // Migrate v1 dimension types to include autoCalcMode & autoParamKey (Lip Seal/Oil Seal/Bearing -> 'none')
  let migratedDimTypes =
    Array.isArray(parsed.dimensionTypes) && parsed.dimensionTypes.length > 0
      ? parsed.dimensionTypes.map((dt) => {
          const isOring = dt.id === 'oring' || dt.template === 'torus';
          const category =
            dt.category ||
            (dt.template === 'electrical' || dt.template === 'generic'
              ? 'electrical'
              : 'mechanical');
          if (dt.autoCalcMode !== undefined) return { ...dt, category };
          return {
            ...dt,
            category,
            autoCalcMode: (isOring ? 'torus' : 'none') as 'none' | 'torus',
            autoParamKey: isOring ? 'OD' : null,
          };
        })
      : DEFAULT_SETTINGS.dimensionTypes;

  // One-time v3 seed of starter electrical component types without overwriting user customizations
  if (savedVer < 3) {
    const existingIds = new Set(migratedDimTypes.map((d) => d.id));
    const starterElec = DEFAULT_DIMENSION_TYPES.filter(
      (d) => d.category === 'electrical' && !existingIds.has(d.id),
    );
    if (starterElec.length > 0) {
      migratedDimTypes = [...migratedDimTypes, ...starterElec];
    }
  }

  // One-time v5 enrichment of bearing keywords (needle bearing, thrust bearing, etc.)
  if (savedVer < 5) {
    const extraBearingKws = ['needle bearing', 'thrust bearing', 'roller bearing', 'tapered bearing'];
    migratedDimTypes = migratedDimTypes.map((dt) => {
      if (dt.id !== 'bearing') return dt;
      const existing = new Set(dt.keywords.map((k) => k.trim().toLowerCase()));
      const additions = extraBearingKws.filter((k) => !existing.has(k));
      return additions.length > 0 ? { ...dt, keywords: [...dt.keywords, ...additions] } : dt;
    });
  }

  // One-time v6 enrichment: merge newly added default dimension types without overwriting user customizations
  if (savedVer < 6) {
    const existingIds = new Set(migratedDimTypes.map((d) => d.id));
    const additions = DEFAULT_DIMENSION_TYPES.filter((d) => !existingIds.has(d.id));
    if (additions.length > 0) {
      migratedDimTypes = [...migratedDimTypes, ...additions];
    }
  }

  let resolvedSynonyms = Array.isArray(parsed.searchSynonyms)
    ? parsed.searchSynonyms
    : DEFAULT_SEARCH_SYNONYMS;

  // One-time v6 tightening: split legacy mixed default synonym groups into strict single-part-type groups
  if (savedVer < 6 && Array.isArray(parsed.searchSynonyms)) {
    const strictById = new Map(DEFAULT_SEARCH_SYNONYMS.map((s) => [s.id, s]));
    const broadChecks: Record<string, string[]> = {
      syn_lipseal: ['oil seal', 'oilseal', 'rotary seal', 'shaft seal', 'mechanical seal'],
      syn_oilseal: ['lip seal', 'lipseal', 'rotary seal', 'mechanical seal'],
      syn_bearing: ['ball bearing', 'needle bearing', 'thrust bearing', 'roller bearing', 'tapered bearing'],
      syn_vbelt: ['timing belt', 'tooth belt', 'toothed belt', 'fan belt', 'fanbelt', 'poly belt'],
    };
    resolvedSynonyms = resolvedSynonyms.map((syn) => {
      const markers = broadChecks[syn.id];
      const strictDefault = strictById.get(syn.id);
      if (!markers || !strictDefault) return syn;
      const hasMixed = syn.terms.some((t) => markers.includes(t.trim().toLowerCase()));
      return hasMixed ? { ...strictDefault, enabled: syn.enabled } : syn;
    });
    const existingSynIds = new Set(resolvedSynonyms.map((s) => s.id));
    const missingSyns = DEFAULT_SEARCH_SYNONYMS.filter((s) => !existingSynIds.has(s.id));
    if (missingSyns.length > 0) {
      resolvedSynonyms = [...resolvedSynonyms, ...missingSyns];
    }
  }

  // One-time v7 migration: updated snap_ring, fastener, pin_key, hose_tubing, and syn_selang
  if (savedVer < 7) {
    const v7DimIds = new Set(['snap_ring', 'fastener', 'pin_key', 'hose_tubing']);
    const v7Defaults = new Map(DEFAULT_DIMENSION_TYPES.filter((d) => v7DimIds.has(d.id)).map((d) => [d.id, d]));
    migratedDimTypes = migratedDimTypes.map((dt) => (v7Defaults.has(dt.id) ? v7Defaults.get(dt.id)! : dt));
    resolvedSynonyms = resolvedSynonyms.map((syn) => {
      if (syn.id !== 'syn_selang') return syn;
      const existing = new Set(syn.terms.map((t) => t.trim().toLowerCase()));
      ['tubing', 'tube', 'hose'].forEach((t) => existing.add(t));
      return { ...syn, label: syn.label === 'Selang' ? 'Selang / Tubing' : syn.label, terms: Array.from(existing) };
    });
  }

  // One-time v8 migration: rename generic 'Bearing (Bola Radial)' to 'Bearing (Semua Jenis)' & add subtype keywords
  if (savedVer < 8) {
    const defaultBearing = DEFAULT_DIMENSION_TYPES.find((d) => d.id === 'bearing');
    if (defaultBearing) {
      migratedDimTypes = migratedDimTypes.map((dt) => {
        if (dt.id !== 'bearing') return dt;
        const nextName =
          dt.name.trim().toLowerCase() === 'bearing (bola radial)'
            ? defaultBearing.name
            : dt.name;
        const existingKw = new Set(dt.keywords.map((k) => k.trim().toLowerCase()));
        const additions = defaultBearing.keywords.filter((k) => !existingKw.has(k.trim().toLowerCase()));
        const nextParams = dt.params.map((p) => {
          if (p.key === 'W' && p.label === 'Lebar (B)') {
            return { ...p, label: 'Lebar / Tinggi (B / T)', shortLabel: 'B/T' };
          }
          return p;
        });
        return {
          ...dt,
          name: nextName,
          keywords: additions.length > 0 ? [...dt.keywords, ...additions] : dt.keywords,
          params: nextParams,
          notes:
            dt.notes === 'Contoh seri 6204: d=20 mm, D=47 mm, B=14 mm.'
              ? defaultBearing.notes
              : dt.notes,
        };
      });
    }
  }

  const baseWarehouseLayout =
    parsed.warehouseLayout?.zones?.length &&
    !(
      parsed.warehouseLayout.zones.some(
        (z) => z.id === 'rack-A' || z.id === 'rack-B' || z.id === 'rack-C' || z.id === 'rack-E',
      ) &&
      !parsed.warehouseLayout.zones.some((z) => (z.rackArea || '').includes('.'))
    )
      ? parsed.warehouseLayout
      : DEFAULT_SETTINGS.warehouseLayout;

  // Strip legacy A.1 descriptive note while keeping user positions & custom notes intact
  const cleanedWarehouseLayout = {
    ...baseWarehouseLayout,
    zones: baseWarehouseLayout.zones.map((z) =>
      (z.note || '').trim() === LEGACY_A1_NOTE ? { ...z, note: '' } : z,
    ),
  };

  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    // Migrate color rules to v4 while preserving user edits
    colorRules:
      Array.isArray(parsed.colorRules) && parsed.colorRules.length > 0
        ? migrateColorRules(parsed.colorRules)
        : DEFAULT_SETTINGS.colorRules,
    warehouseLayout: cleanedWarehouseLayout,
    dimensionTypes: syncDimensionKeywordsWithSynonyms(migratedDimTypes, resolvedSynonyms),
    searchSynonyms: resolvedSynonyms,
    customLocationRules: Array.isArray(parsed.customLocationRules)
      ? parsed.customLocationRules
      : [],
    autoBackup: {
      ...DEFAULT_AUTO_BACKUP,
      ...(parsed.autoBackup || {}),
    },
  };
}

function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const savedVer = Number(localStorage.getItem(SETTINGS_VERSION_KEY) || '1');
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const needsV2Migration = savedVer < SETTINGS_VERSION;
    const nextSettings = normalizeAndMigrateSettings(parsed, savedVer);
    if (needsV2Migration) {
      localStorage.setItem(SETTINGS_VERSION_KEY, String(SETTINGS_VERSION));
    }
    return nextSettings;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('stock');
  const [settings, setSettings] = useState<AppSettings>(loadSavedSettings);
  const [isDark, setIsDark] = useState<boolean>(false);

  const [parts, setParts] = useState<SparePart[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [dimensionRefs, setDimensionRefs] = useState<SavedDimensionRef[]>([]);
  const [partOverrides, setPartOverrides] = useState<PartOverride[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [importLogs, setImportLogs] = useState<ImportLogEntry[]>([]);
  const [meta, setMeta] = useState<AppMeta>({
    lastBulkUpdateAt: new Date().toISOString(),
    lastSyncAt: null,
    lastSourceFile: 'STOCK BARANG edit.csv',
    totalRowsAtLastUpdate: 0,
    seedVersion: SEED_VERSION,
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editMode, setEditMode] = useState(false);

  // Search, sort, pagination — default matchMode comes from Setting (default: 'or')
  const [searchOptions, setSearchOptions] = useState<SearchOptions>(() => ({
    query: '',
    engineMode: 'smart',
    matchMode: settings.defaultMatchMode || 'or',
    inStockOnly: false,
    includeHashtags: true,
    includeNotes: true,
    activePartTypeId: settings.dimensionTypes[0]?.id || 'lip_seal',
    columnFilters: { ...EMPTY_COLUMN_FILTERS },
  }));
  const deferredSearchOptions = useDeferredValue(searchOptions);
  const [sortField, setSortField] = useState<SortField>('kode');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [pageSize, setPageSize] = useState<number>(settings.defaultPageSize || 50);
  const [page, setPage] = useState<number>(1);
  const [machineInitialSearch, setMachineInitialSearch] = useState('');
  const [dimViewState, setDimViewState] = useState<DimensionViewState>({
    quickQuery: '',
    matchedTypeId: null,
    inputs: {},
    showNearby: false,
    inStockOnly: false,
    includeHashtags: true,
    includeNotes: true,
    schematicScale: 'auto',
  });

  // Universal Back Stack preserving source filters/state + scroll position (#6, #17)
  const [navStack, setNavStack] = useState<NavSnapshot[]>([]);
  const scrollTopByViewRef = useRef<Record<AppView, number>>({
    stock: 0,
    machines: 0,
    warehouse: 0,
    dimensions: 0,
    settings: 0,
  });
  const [restoredScrolls, setRestoredScrolls] = useState<Record<AppView, number>>({
    stock: 0,
    machines: 0,
    warehouse: 0,
    dimensions: 0,
    settings: 0,
  });

  // Modals & cross-view target state
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);
  const [isAdjustingInvalid, setIsAdjustingInvalid] = useState(false);
  const [partAdjustMode, setPartAdjustMode] = useState<'code' | 'location' | null>(null);
  const [settingsRequestedTab, setSettingsRequestedTab] = useState<SettingTab | null>(null);
  const [settingsActiveTab, setSettingsActiveTab] = useState<SettingTab>('dimensions');
  const [settingsFormatSubTab, setSettingsFormatSubTab] = useState<
    'code' | 'location' | 'registered' | 'insights'
  >('code');
  const [settingsLocationViewMode, setSettingsLocationViewMode] = useState<'grouped' | 'list'>('grouped');
  const [locationSpaceUndoHistory, setLocationSpaceUndoHistory] = useState<LocationSpaceUndoBatch[]>([]);
  const [partModalOpen, setPartModalOpen] = useState(false);
  const [warehouseTargetPart, setWarehouseTargetPart] = useState<SparePart | null>(null);
  const [warehouseTargetMachineCode, setWarehouseTargetMachineCode] = useState<string | null>(null);
  const [warehouseSelectedZoneId, setWarehouseSelectedZoneId] = useState<string | null>(null);
  const [warehouseTestLoc, setWarehouseTestLoc] = useState<string>('');
  const warehouseScrollRef = useRef<{
    listTop: number;
    infoTop: number;
    canvas: { left: number; top: number };
  }>({ listTop: 0, infoTop: 0, canvas: { left: 0, top: 0 } });
  const [restoredWarehouseScroll, setRestoredWarehouseScroll] = useState<{
    listTop: number;
    infoTop: number;
    canvas: { left: number; top: number };
  }>({ listTop: 0, infoTop: 0, canvas: { left: 0, top: 0 } });
  const [ioModalOpen, setIoModalOpen] = useState(false);
  const [ioTab, setIoTab] = useState<'export' | 'import'>('export');
  const [importLogModalOpen, setImportLogModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'part'; item: SparePart } | { kind: 'machine'; code: string } | null
  >(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [toast, setToast] = useState('');

  // LIFO overlay stack with single balanced sentinel history entry for ESC + mobile Back (#13)
  const overlayStackRef = useRef<{ id: string; close: () => void }[]>([]);
  const sentinelPushedRef = useRef(false);
  const ignoringPopRef = useRef(false);

  const registerOverlay = useCallback((id: string, closer: (() => void) | null) => {
    const stack = overlayStackRef.current;
    const prevLen = stack.length;
    const idx = stack.findIndex((item) => item.id === id);
    if (closer) {
      if (idx >= 0) stack.splice(idx, 1);
      stack.push({ id, close: closer });
      if (prevLen === 0 && !sentinelPushedRef.current) {
        try {
          window.history.pushState({ gpOverlaySentinel: true }, '');
          sentinelPushedRef.current = true;
        } catch {
          // ignore history error in sandbox
        }
      }
    } else if (idx >= 0) {
      stack.splice(idx, 1);
      if (stack.length === 0 && sentinelPushedRef.current) {
        sentinelPushedRef.current = false;
        ignoringPopRef.current = true;
        try {
          window.history.back();
        } catch {
          ignoringPopRef.current = false;
        }
      }
    }
  }, []);

  // Register App-level modals into the LIFO stack
  useEffect(() => {
    if (confirmDelete) registerOverlay('app-confirm-delete', () => setConfirmDelete(null));
    else registerOverlay('app-confirm-delete', null);
  }, [confirmDelete, registerOverlay]);

  useEffect(() => {
    if (partModalOpen) {
      registerOverlay('app-part-modal', () => {
        setPartModalOpen(false);
        setIsAdjustingInvalid(false);
      });
    } else {
      registerOverlay('app-part-modal', null);
    }
  }, [partModalOpen, registerOverlay]);

  useEffect(() => {
    if (ioModalOpen) registerOverlay('app-io-modal', () => setIoModalOpen(false));
    else registerOverlay('app-io-modal', null);
  }, [ioModalOpen, registerOverlay]);

  useEffect(() => {
    if (syncModalOpen) registerOverlay('app-sync-modal', () => setSyncModalOpen(false));
    else registerOverlay('app-sync-modal', null);
  }, [syncModalOpen, registerOverlay]);

  useEffect(() => {
    if (showIOSGuide) registerOverlay('app-ios-guide', () => setShowIOSGuide(false));
    else registerOverlay('app-ios-guide', null);
  }, [showIOSGuide, registerOverlay]);

  useEffect(() => {
    if (importLogModalOpen) registerOverlay('app-import-log-modal', () => setImportLogModalOpen(false));
    else registerOverlay('app-import-log-modal', null);
  }, [importLogModalOpen, registerOverlay]);

  // Global ESC key + mobile Back (popstate) listener closing topmost open popup sequentially (#13)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const stack = overlayStackRef.current;
      if (stack.length === 0) return;
      e.preventDefault();
      const top = stack[stack.length - 1];
      top?.close();
    };

    const onPopState = () => {
      if (ignoringPopRef.current) {
        ignoringPopRef.current = false;
        return;
      }
      const stack = overlayStackRef.current;
      if (stack.length > 0) {
        const top = stack.pop();
        if (stack.length > 0) {
          try {
            window.history.pushState({ gpOverlaySentinel: true }, '');
            sentinelPushedRef.current = true;
          } catch {
            sentinelPushedRef.current = false;
          }
        } else {
          sentinelPushedRef.current = false;
        }
        top?.close();
      } else {
        sentinelPushedRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const pwa = usePWAInstall();
  const toastTimerRef = useRef<number>(0);

  const notify = useCallback((msg: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = 0;
    }, 2800);
  }, []);

  // Comprehensive Activity Logger (#12)
  const logActivity = useCallback(
    (category: ActivityLogCategory, action: string, summary: string, details?: string) => {
      const entry: ActivityLogEntry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        category,
        action,
        summary,
        details,
      };
      setActivityLogs((prev) => [entry, ...prev].slice(0, 2000));
      appendActivityLog(entry).catch(() => {});
    },
    [],
  );

  // Debounced search query logging (#12)
  const lastLoggedQueryRef = useRef<string>('');
  useEffect(() => {
    if (loading) return;
    const key = JSON.stringify({
      q: searchOptions.query.trim(),
      m: searchOptions.engineMode,
      op: searchOptions.matchMode,
      st: !!searchOptions.inStockOnly,
      f: searchOptions.columnFilters,
    });
    if (key === lastLoggedQueryRef.current) return;
    const hasFilter =
      searchOptions.query.trim() !== '' ||
      !!searchOptions.inStockOnly ||
      Object.values(searchOptions.columnFilters).some((v) => v.trim() !== '');
    if (!hasFilter) {
      lastLoggedQueryRef.current = key;
      return;
    }
    const timer = window.setTimeout(() => {
      lastLoggedQueryRef.current = key;
      const activeCols = Object.entries(searchOptions.columnFilters)
        .filter(([, v]) => v.trim() !== '')
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      const partsDesc = [
        searchOptions.query.trim() ? `"${searchOptions.query.trim()}"` : '',
        searchOptions.inStockOnly ? 'saldo>0' : '',
        activeCols ? `filter(${activeCols})` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      logActivity(
        'search',
        'Pencarian Stok',
        partsDesc || 'Filter stok diubah',
        `Mode: ${searchOptions.engineMode.toUpperCase()} / ${searchOptions.matchMode.toUpperCase()}`,
      );
    }, 800);
    return () => window.clearTimeout(timer);
  }, [loading, searchOptions, logActivity]);

  // Dual-theme management synced to prefers-color-scheme
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark =
        settings.themeMode === 'dark' || (settings.themeMode === 'system' && mq.matches);
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
      try {
        localStorage.setItem('gp_theme_mode', settings.themeMode);
      } catch {
        // ignore
      }
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.themeMode]);

  // Persist settings locally
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      localStorage.setItem(SETTINGS_VERSION_KEY, String(SETTINGS_VERSION));
    } catch {
      // ignore
    }
  }, [settings]);

  // Boot offline dataset from IndexedDB (with auto-migration for #8 letter codes & #11 categories)
  const bootData = useCallback(async (forceReset = false) => {
    setLoading(true);
    setLoadError('');
    try {
      if (!forceReset) {
        const [
          storedParts,
          storedMachines,
          storedRefs,
          storedMeta,
          storedOverrides,
          storedBackups,
          storedLogs,
          storedImportLogs,
          storedLocUndo,
        ] = await Promise.all([
          loadAllParts(),
          loadAllMachines(),
          loadAllDimensionRefs(),
          loadMeta(),
          loadAllPartOverrides(),
          loadAllBackups(),
          loadAllActivityLogs(),
          loadAllImportLogs(),
          loadAllLocationSpaceUndo(),
        ]);
        setPartOverrides(storedOverrides);
        setBackups(storedBackups);
        setActivityLogs(storedLogs);
        setImportLogs(storedImportLogs);

        // Migrate any legacy localStorage locationSpaceUndo batches into IndexedDB once
        const legacyUndo = readLegacyLocationSpaceUndo();
        if (legacyUndo.length > 0) {
          const existingIds = new Set(storedLocUndo.map((b) => b.id));
          const mergedUndo = [...storedLocUndo];
          for (const batch of legacyUndo) {
            if (!existingIds.has(batch.id)) {
              await saveLocationSpaceUndoBatch(batch).catch(() => {});
              mergedUndo.push(batch);
            }
          }
          mergedUndo.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
          setLocationSpaceUndoHistory(mergedUndo.slice(0, 30));
          try {
            window.localStorage.removeItem(LOC_SPACE_UNDO_KEY);
          } catch {
            // ignore
          }
        } else {
          setLocationSpaceUndoHistory(storedLocUndo);
        }

        if (storedParts.length > 0) {
          // Migrate legacy letter-prefixed machine codes (e.g. "E-401" -> "E") and categories ("Umum" -> "SPAREPART", "Subkode" -> "SUBKODE")
          let needsMigration = false;
          const migratedParts = storedParts.map((p) => {
            const link = extractMachineCode(p.kode, p.section);
            const nextCat = p.kategori
              ? normalizePartCategory(p.kategori, p.section)
              : p.kategori;
            const nextColorKey = p.colorKey === 'available' ? 'biru-muda' : p.colorKey;
            if (link.isLetterPrefixed && p.machineCode !== link.machineCode) {
              needsMigration = true;
              return {
                ...p,
                machineCode: link.machineCode,
                isLetterPrefixed: true,
                kategori: nextCat,
                colorKey: nextColorKey,
              };
            }
            if (nextCat !== p.kategori || nextColorKey !== p.colorKey) {
              needsMigration = true;
              return { ...p, kategori: nextCat, colorKey: nextColorKey };
            }
            return p;
          });

          const machMap = new Map<string, Machine>();
          for (const m of storedMachines) {
            const nextCat = m.category
              ? normalizePartCategory(m.category, 'SPAREPART')
              : m.category;
            let key = m.code;
            let isLetter = m.isLetterPrefixed;
            let letter = m.prefixLetter;
            const mLetter = m.code.match(/^([A-Za-z]{1,3})-\d{3}$/);
            if (mLetter) {
              key = mLetter[1].toUpperCase();
              isLetter = true;
              letter = key;
              needsMigration = true;
            }
            if (nextCat !== m.category) needsMigration = true;

            const existing = machMap.get(key);
            if (!existing) {
              machMap.set(key, {
                ...m,
                code: key,
                isLetterPrefixed: isLetter,
                prefixLetter: letter,
                name: mLetter ? `Kelompok Subkode ${key}` : m.name,
                category: nextCat,
              });
            } else {
              // Merge preserving user-entered location/notes/hashtags
              machMap.set(key, {
                ...existing,
                location: existing.location || m.location,
                notes: existing.notes || m.notes,
                hashtags: Array.from(new Set([...(existing.hashtags || []), ...(m.hashtags || [])])),
              });
            }
          }
          const migratedMachines = Array.from(machMap.values()).sort((a, b) =>
            a.code.localeCompare(b.code, 'id', { numeric: true }),
          );

          if (needsMigration) {
            const nextMeta = storedMeta || {
              lastBulkUpdateAt: new Date().toISOString(),
              lastSyncAt: null,
              lastSourceFile: 'STOCK BARANG edit.csv',
              totalRowsAtLastUpdate: migratedParts.length,
              seedVersion: SEED_VERSION,
            };
            await replaceFullDataset(
              migratedParts,
              migratedMachines,
              storedRefs,
              nextMeta,
              storedOverrides,
            );
          }

          let finalRefs = storedRefs;
          try {
            if (localStorage.getItem(REF_CATALOGS_SEEDED_KEY) !== '1') {
              const stdById = new Map(ALL_STANDARD_REFS.map((r) => [r.id, r]));
              const existingIds = new Set(storedRefs.map((r) => r.id));
              const hadLegacyV1 =
                localStorage.getItem('gp_ref_catalogs_seeded_v1') === '1' ||
                localStorage.getItem('gp_ref_catalogs_seeded_v2') === '1';
              // If user intentionally wiped all refs on v1/v2 (storedRefs empty & legacy flag set), don't re-populate
              const toUpsert: SavedDimensionRef[] = [];
              if (!(hadLegacyV1 && storedRefs.length === 0)) {
                for (const stdRef of ALL_STANDARD_REFS) {
                  if (!existingIds.has(stdRef.id)) {
                    toUpsert.push(stdRef);
                  }
                }
              }
              const upgradedStored = storedRefs.map((r) => {
                const stdRef = stdById.get(r.id);
                if (!stdRef) return r;
                const needsUpgrade =
                  (!r.searchCodes && !!stdRef.searchCodes) ||
                  (!r.specValues && !!stdRef.specValues) ||
                  (Object.keys(r.values || {}).length === 0 && Object.keys(stdRef.values || {}).length > 0);
                if (!needsUpgrade) return r;
                const patched: SavedDimensionRef = {
                  ...r,
                  values:
                    Object.keys(r.values || {}).length > 0 ? r.values : stdRef.values,
                  orderSnapshot:
                    r.orderSnapshot.length > 0 ? r.orderSnapshot : stdRef.orderSnapshot,
                  ...(stdRef.specValues ? { specValues: { ...stdRef.specValues, ...(r.specValues || {}) } } : {}),
                  ...(stdRef.searchCodes ? { searchCodes: r.searchCodes || stdRef.searchCodes } : {}),
                };
                toUpsert.push(patched);
                return patched;
              });
              if (toUpsert.length > 0) {
                await upsertDimensionRefs(toUpsert);
                const upgradedIds = new Set(upgradedStored.map((r) => r.id));
                const newlyAdded = toUpsert.filter((r) => !upgradedIds.has(r.id));
                finalRefs = [...upgradedStored, ...newlyAdded];
              }
              localStorage.setItem(BEARING_CATALOG_SEEDED_KEY, '1');
              localStorage.setItem(REF_CATALOGS_SEEDED_KEY, '1');
            }
          } catch {
            // keep existing storedRefs if localStorage/IDB seed fails
          }

          setParts(migratedParts);
          setMachines(migratedMachines);
          setDimensionRefs(finalRefs);
          if (storedMeta) setMeta(storedMeta);
          setLoading(false);
          return;
        }
      }

      const seed = await loadSeedFromCsv();
      await replaceFullDataset(seed.parts, seed.machines, ALL_STANDARD_REFS, seed.meta, []);
      try {
        localStorage.setItem(BEARING_CATALOG_SEEDED_KEY, '1');
        localStorage.setItem(REF_CATALOGS_SEEDED_KEY, '1');
      } catch {
        // ignore
      }
      setParts(seed.parts);
      setMachines(seed.machines);
      setDimensionRefs(ALL_STANDARD_REFS);
      setPartOverrides([]);
      setMeta(seed.meta);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Gagal memuat data inventaris offline.');
    } finally {
      setLoading(false);
    }
  }, []);

  const settingsJsonRef = useRef<string>('');
  useEffect(() => {
    try {
      settingsJsonRef.current = JSON.stringify(settings);
    } catch {
      // ignore
    }
  }, [settings]);

  const refreshMapData = useCallback(async () => {
    try {
      const [latestParts, latestOverrides] = await Promise.all([
        loadAllParts(),
        loadAllPartOverrides(),
      ]);
      if (latestParts.length > 0) {
        setParts((prev) => {
          if (prev.length !== latestParts.length) return latestParts;
          for (let i = 0; i < prev.length; i++) {
            if (
              prev[i].id !== latestParts[i].id ||
              prev[i].lokasi !== latestParts[i].lokasi ||
              prev[i].saldo !== latestParts[i].saldo ||
              prev[i].relocationNote !== latestParts[i].relocationNote ||
              prev[i].updatedAt !== latestParts[i].updatedAt
            ) {
              return latestParts;
            }
          }
          return prev;
        });
      }
      setPartOverrides((prev) => {
        if (prev.length !== latestOverrides.length) return latestOverrides;
        for (let i = 0; i < prev.length; i++) {
          if (
            prev[i].originalKode !== latestOverrides[i].originalKode ||
            prev[i].adjustedLokasi !== latestOverrides[i].adjustedLokasi ||
            prev[i].adjustedKode !== latestOverrides[i].adjustedKode
          ) {
            return latestOverrides;
          }
        }
        return prev;
      });
      const rawSettings = localStorage.getItem(SETTINGS_KEY);
      if (rawSettings && rawSettings !== settingsJsonRef.current) {
        const nextSettings = loadSavedSettings();
        settingsJsonRef.current = rawSettings;
        setSettings(nextSettings);
      }
    } catch {
      // silent background refresh failure should not disrupt map view
    }
  }, []);

  useEffect(() => {
    bootData(false);
  }, [bootData]);

  const machineMap = useMemo(() => {
    const m = new Map<string, Machine>();
    for (const item of machines) m.set(item.code, item);
    return m;
  }, [machines]);

  // Detect whether dataset has non-default font colors from Excel (#2)
  const hasNonDefaultColors = useMemo(
    () =>
      parts.some(
        (p) =>
          p.colorKey &&
          p.colorKey !== 'empty' &&
          p.colorKey !== 'default' &&
          p.colorKey !== 'white' &&
          p.colorKey !== 'black' &&
          p.colorKey !== 'putih' &&
          p.colorKey !== 'hitam',
      ),
    [parts],
  );

  const overrideByAnyKode = useMemo(() => {
    const map = new Map<string, PartOverride>();
    for (const ov of partOverrides) {
      if (ov.originalKode.trim()) map.set(ov.originalKode.trim(), ov);
      if (ov.adjustedKode?.trim()) map.set(ov.adjustedKode.trim(), ov);
    }
    return map;
  }, [partOverrides]);

  // Separate valid-format codes (plus user-adjusted codes) from unadjusted invalid-format codes (#3)
  const { validParts, invalidParts } = useMemo(() => {
    const valid: SparePart[] = [];
    const invalid: { part: SparePart; reason: string }[] = [];
    for (const p of parts) {
      const check = isValidPartCodeFormat(p.kode);
      if (check.valid) {
        valid.push(p);
      } else {
        const ov = overrideByAnyKode.get(p.kode.trim());
        const wasCodeAdjusted =
          !!ov &&
          ov.adjustedKode.trim() === p.kode.trim() &&
          (ov.adjustKind === 'code' ||
            ov.adjustKind === 'both' ||
            ov.originalKode.trim() !== ov.adjustedKode.trim());
        if (wasCodeAdjusted) {
          valid.push(p);
        } else {
          invalid.push({ part: p, reason: check.reason || 'Format tidak valid' });
        }
      }
    }
    return { validParts: valid, invalidParts: invalid };
  }, [parts, overrideByAnyKode]);

  const invalidLocationCount = useMemo(() => {
    const customRules = settings.customLocationRules || [];
    let count = 0;
    for (const p of parts) {
      const check = isValidLocationFormat(p.lokasi, customRules);
      if (!check.valid && !check.isEmpty) {
        const ov = overrideByAnyKode.get(p.kode.trim());
        const isLocAdjusted =
          !!ov &&
          !!ov.adjustedLokasi?.trim() &&
          ov.adjustedLokasi.trim() === p.lokasi.trim();
        if (!isLocAdjusted) count++;
      }
    }
    return count;
  }, [parts, settings.customLocationRules, overrideByAnyKode]);

  const filteredParts = useMemo(
    () =>
      filterAndSortParts(
        deferredSearchOptions.includeInvalidCodes ? parts : validParts,
        machineMap,
        deferredSearchOptions,
        sortField,
        sortDir,
        settings.dimensionTypes,
        settings.searchSynonyms,
        settings.customLocationRules,
      ),
    [
      parts,
      validParts,
      machineMap,
      deferredSearchOptions,
      sortField,
      sortDir,
      settings.dimensionTypes,
      settings.searchSynonyms,
      settings.customLocationRules,
    ],
  );

  const handleChangeSearchOptions = useCallback((patch: Partial<SearchOptions>) => {
    setSearchOptions((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }, []);

  const handleToggleSort = useCallback(
    (field: SortField) => {
      if (sortField === field) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortField(field);
        setSortDir('asc');
      }
    },
    [sortField],
  );

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = { ...prev, ...patch };
      const effectiveSynonyms = patch.searchSynonyms ?? prev.searchSynonyms ?? [];
      if (patch.searchSynonyms || patch.dimensionTypes) {
        next.dimensionTypes = syncDimensionKeywordsWithSynonyms(
          next.dimensionTypes,
          effectiveSynonyms,
          patch.searchSynonyms ? prev.searchSynonyms : undefined,
        );
      }
      return next;
    });
  }, []);

  const handleChangePageSize = useCallback(
    (size: number) => {
      setPageSize(size);
      setPage(1);
      handleUpdateSettings({ defaultPageSize: size });
    },
    [handleUpdateSettings],
  );

  // Backup snapshot helper (#5)
  const saveSnapshotWithLimit = useCallback(
    async (
      reason: BackupSnapshot['reason'],
      label?: string,
      downloadAlso = false,
      overrideParts?: SparePart[],
      overrideMachines?: Machine[],
    ) => {
      const bundle = buildBackupBundle({
        sourceLabel: meta.lastSourceFile,
        parts: overrideParts ?? parts,
        machines: overrideMachines ?? machines,
        dimensionRefs,
        partOverrides,
        settings,
        meta,
      });
      const snap = createBackupSnapshot(bundle, reason, label);
      const maxKeep = Math.max(1, settings.autoBackup.maxSnapshots || 5);
      await saveBackupSnapshot(snap, maxKeep);
      setBackups((prev) =>
        [snap, ...prev.filter((b) => b.id !== snap.id)]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, maxKeep),
      );
      setSettings((prev) => ({
        ...prev,
        autoBackup: { ...prev.autoBackup, lastBackupAt: snap.createdAt },
      }));
      if (downloadAlso) downloadBackupBundle(bundle);
      return snap;
    },
    [meta, parts, machines, dimensionRefs, partOverrides, settings],
  );

  // Automatic scheduled backup timer (#5)
  const autoBackupFailedRef = useRef(false);
  useEffect(() => {
    if (loading || parts.length === 0 || !settings.autoBackup.enabled) return;
    const checkDue = () => {
      const intervalMs = Math.max(1, settings.autoBackup.intervalHours || 24) * 3600 * 1000;
      const parsedLastMs = settings.autoBackup.lastBackupAt
        ? new Date(settings.autoBackup.lastBackupAt).getTime()
        : 0;
      const lastMs = Number.isFinite(parsedLastMs) ? parsedLastMs : 0;
      if (Date.now() - lastMs >= intervalMs) {
        saveSnapshotWithLimit(
          'auto-interval',
          `Backup otomatis (${settings.autoBackup.intervalHours} jam)`,
          settings.autoBackup.autoDownloadFile,
        )
          .then(() => {
            autoBackupFailedRef.current = false;
          })
          .catch((err) => {
            if (!autoBackupFailedRef.current) {
              autoBackupFailedRef.current = true;
              notify(
                err instanceof Error
                  ? `Backup otomatis gagal: ${err.message}`
                  : 'Backup otomatis gagal disimpan. Periksa ruang penyimpanan browser.',
              );
            }
          });
      }
    };
    const timer = window.setInterval(checkDue, 60_000);
    // Run initial check after 10 seconds idle
    const initTimer = window.setTimeout(checkDue, 10_000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(initTimer);
    };
  }, [
    loading,
    parts.length,
    settings.autoBackup.enabled,
    settings.autoBackup.intervalHours,
    settings.autoBackup.lastBackupAt,
    settings.autoBackup.autoDownloadFile,
    saveSnapshotWithLimit,
    notify,
  ]);

  // Universal Back Stack helpers preserving scroll position (#6, #17)
  const pushNavSnapshot = useCallback((targetView?: AppView) => {
    const currentScroll = scrollTopByViewRef.current[view] || 0;
    setNavStack((prev) => [
      ...prev,
      {
        fromLabel: VIEW_LABELS[view],
        view,
        targetView,
        searchOptions: {
          ...searchOptions,
          columnFilters: { ...searchOptions.columnFilters },
        },
        sortField,
        sortDir,
        pageSize,
        page,
        machineInitialSearch,
        warehouseTargetPart,
        warehouseTargetMachineCode,
        warehouseSelectedZoneId,
        warehouseTestLoc,
        warehouseListScrollTop: warehouseScrollRef.current.listTop,
        warehouseInfoScrollTop: warehouseScrollRef.current.infoTop,
        warehouseCanvasScroll: { ...warehouseScrollRef.current.canvas },
        settingsActiveTab,
        settingsFormatSubTab,
        settingsLocationViewMode,
        scrollTop: currentScroll,
      },
    ]);
  }, [
    view,
    searchOptions,
    sortField,
    sortDir,
    pageSize,
    page,
    machineInitialSearch,
    warehouseTargetPart,
    warehouseTargetMachineCode,
    warehouseSelectedZoneId,
    warehouseTestLoc,
    settingsActiveTab,
    settingsFormatSubTab,
    settingsLocationViewMode,
  ]);

  const popNavSnapshot = useCallback(() => {
    if (navStack.length === 0) return;
    const last = navStack[navStack.length - 1];
    setNavStack((prev) => prev.slice(0, -1));
    setView(last.view);
    setSearchOptions(last.searchOptions);
    setSortField(last.sortField);
    setSortDir(last.sortDir);
    setPageSize(last.pageSize);
    setPage(last.page);
    setMachineInitialSearch(last.machineInitialSearch);
    setWarehouseTargetPart(last.warehouseTargetPart);
    setWarehouseTargetMachineCode(last.warehouseTargetMachineCode);
    setWarehouseSelectedZoneId(last.warehouseSelectedZoneId);
    setWarehouseTestLoc(last.warehouseTestLoc);
    warehouseScrollRef.current = {
      listTop: last.warehouseListScrollTop,
      infoTop: last.warehouseInfoScrollTop,
      canvas: { ...last.warehouseCanvasScroll },
    };
    setRestoredWarehouseScroll({
      listTop: last.warehouseListScrollTop,
      infoTop: last.warehouseInfoScrollTop,
      canvas: { ...last.warehouseCanvasScroll },
    });
    setSettingsActiveTab(last.settingsActiveTab);
    setSettingsFormatSubTab(last.settingsFormatSubTab);
    setSettingsLocationViewMode(last.settingsLocationViewMode);
    scrollTopByViewRef.current[last.view] = last.scrollTop;
    setRestoredScrolls((cur) => ({ ...cur, [last.view]: last.scrollTop }));
    logActivity('navigation', 'Kembali', `Kembali ke ${VIEW_LABELS[last.view]}`);
  }, [navStack, logActivity]);

  // Main nav click switches views; if abandoning a cross-view jump without clicking "Kembali ke ...",
  // clear the back button and reset any temporary filter/target applied by that jump.
  const handleMainNavClick = useCallback(
    (target: AppView) => {
      if (target !== view) {
        if (navStack.length > 0) {
          let stockResetSnap: NavSnapshot | null = null;
          let clearWarehouseTarget = false;
          let machineResetSnap: NavSnapshot | null = null;
          for (let i = navStack.length - 1; i >= 0; i--) {
            const snap = navStack[i];
            if (snap.targetView === 'stock') {
              stockResetSnap = snap;
            } else if (snap.targetView === 'warehouse') {
              clearWarehouseTarget = true;
            } else if (snap.targetView === 'machines') {
              machineResetSnap = snap;
            }
          }
          if (stockResetSnap) {
            setSearchOptions(stockResetSnap.searchOptions);
            setSortField(stockResetSnap.sortField);
            setSortDir(stockResetSnap.sortDir);
            setPageSize(stockResetSnap.pageSize);
            setPage(stockResetSnap.page);
          }
          if (clearWarehouseTarget) {
            setWarehouseTargetPart(null);
            setWarehouseTargetMachineCode(null);
          }
          if (machineResetSnap) {
            setMachineInitialSearch(machineResetSnap.machineInitialSearch);
          }
          setNavStack([]);
        }
        logActivity('navigation', 'Pindah Menu', `${VIEW_LABELS[view]} → ${VIEW_LABELS[target]}`);
      }
      setView(target);
      const savedScroll = scrollTopByViewRef.current[target] || 0;
      setRestoredScrolls((cur) => ({ ...cur, [target]: savedScroll }));
      if (target === 'warehouse') {
        setRestoredWarehouseScroll({
          listTop: warehouseScrollRef.current.listTop,
          infoTop: warehouseScrollRef.current.infoTop,
          canvas: { ...warehouseScrollRef.current.canvas },
        });
      }
    },
    [view, navStack, logActivity],
  );

  const currentBackEntry = navStack.length > 0 ? navStack[navStack.length - 1] : null;
  const currentBackLabel = currentBackEntry ? `Kembali ke ${currentBackEntry.fromLabel}` : undefined;

  const findExistingOverride = useCallback(
    (kodeA: string, kodeB?: string): PartOverride | undefined => {
      const a = kodeA.trim();
      const b = (kodeB || '').trim();
      return partOverrides.find(
        (ov) =>
          ov.originalKode.trim() === a ||
          ov.adjustedKode.trim() === a ||
          (b !== '' && (ov.originalKode.trim() === b || ov.adjustedKode.trim() === b)),
      );
    },
    [partOverrides],
  );

  // Part CRUD (+ save PartOverride when adjusting invalid format codes or locations)
  const handleSavePart = async (
    part: SparePart,
    autoMachine?: Machine,
    originalKode?: string,
    adjustKind?: 'code' | 'location',
  ) => {
    try {
      const existingPartBefore = parts.find((p) => p.id === part.id);
      await upsertPart(part);
      if (autoMachine) {
        await upsertMachine(autoMachine);
        setMachines((prev) =>
          [...prev, autoMachine].sort((a, b) => a.code.localeCompare(b.code, 'id', { numeric: true })),
        );
      }
      setParts((prev) => {
        const idx = prev.findIndex((p) => p.id === part.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = part;
          return next;
        }
        return [part, ...prev];
      });
      if (originalKode) {
        const prevOv = findExistingOverride(part.kode, originalKode);
        const rootOrigKode = prevOv ? prevOv.originalKode : originalKode.trim();
        const isLocOnly = adjustKind === 'location' && rootOrigKode === part.kode.trim();
        const ov: PartOverride = {
          originalKode: rootOrigKode,
          prevLokasi:
            prevOv?.prevLokasi !== undefined
              ? prevOv.prevLokasi
              : existingPartBefore?.lokasi ?? part.lokasi,
          prevMachineCode:
            prevOv?.prevMachineCode !== undefined
              ? prevOv.prevMachineCode
              : existingPartBefore?.machineCode,
          prevNamaBarang:
            prevOv?.prevNamaBarang !== undefined
              ? prevOv.prevNamaBarang
              : isLocOnly
                ? undefined
                : existingPartBefore?.namaBarang,
          prevSatuan:
            prevOv?.prevSatuan !== undefined
              ? prevOv.prevSatuan
              : isLocOnly
                ? undefined
                : existingPartBefore?.satuan,
          prevColorKey:
            prevOv?.prevColorKey !== undefined
              ? prevOv.prevColorKey
              : isLocOnly
                ? undefined
                : existingPartBefore?.colorKey,
          adjustedKode: part.kode,
          adjustedMachineCode: part.machineCode,
          adjustedNamaBarang: isLocOnly ? prevOv?.adjustedNamaBarang || '' : part.namaBarang,
          adjustedSatuan: isLocOnly ? prevOv?.adjustedSatuan || '' : part.satuan,
          adjustedLokasi: part.lokasi,
          adjustedColorKey: isLocOnly ? prevOv?.adjustedColorKey || '' : part.colorKey,
          adjustKind:
            prevOv?.adjustKind === 'code' || prevOv?.adjustKind === 'both'
              ? isLocOnly
                ? 'both'
                : 'code'
              : isLocOnly
                ? 'location'
                : 'code',
          reason: isLocOnly ? 'Penyesuaian lokasi manual' : 'Penyesuaian kode/part manual',
          updatedAt: new Date().toISOString(),
        };
        await upsertPartOverride(ov);
        setPartOverrides((prev) => [
          ov,
          ...prev.filter((x) => x.originalKode !== ov.originalKode),
        ]);
        notify(
          isLocOnly
            ? `Lokasi ${part.kode} disesuaikan (${part.lokasi || '-'}) & diingat saat impor ulang.`
            : `Sparepart ${part.kode} disesuaikan & akan diingat saat impor ulang.`,
        );
        logActivity(
          'crud',
          isLocOnly ? 'Sesuaikan Lokasi' : 'Sesuaikan Kode',
          isLocOnly
            ? `${part.kode} → Lokasi: ${part.lokasi || '-'}`
            : `${rootOrigKode} → ${part.kode} (${part.namaBarang || '-'})`,
          `Mesin: ${part.machineCode} · Lokasi: ${part.lokasi || '-'}`,
        );
      } else {
        const existed = parts.some((p) => p.id === part.id);
        notify(`Sparepart ${part.kode} disimpan.`);
        logActivity(
          'crud',
          existed ? 'Edit Sparepart' : 'Tambah Sparepart',
          `${part.kode} — ${part.namaBarang || '-'}`,
          `Mesin: ${part.machineCode} · Saldo: ${part.saldoRaw || (part.saldo ?? '-')} · Lokasi: ${part.lokasi || '-'}`,
        );
      }
    } catch (err) {
      notify(err instanceof Error ? `Gagal menyimpan: ${err.message}` : 'Gagal menyimpan ke penyimpanan lokal.');
    }
  };

  const handleApplySuggestedLocation = async (part: SparePart, suggestedLokasi: string) => {
    try {
      const nowIso = new Date().toISOString();
      const updatedPart: SparePart = {
        ...part,
        lokasi: suggestedLokasi,
        updatedAt: nowIso,
      };
      const prevOv = findExistingOverride(part.kode);
      const ov: PartOverride = {
        originalKode: prevOv ? prevOv.originalKode : part.kode.trim(),
        prevLokasi: prevOv?.prevLokasi !== undefined ? prevOv.prevLokasi : part.lokasi,
        prevMachineCode: prevOv?.prevMachineCode,
        prevNamaBarang: prevOv?.prevNamaBarang,
        prevSatuan: prevOv?.prevSatuan,
        prevColorKey: prevOv?.prevColorKey,
        adjustedKode: prevOv?.adjustedKode || part.kode,
        adjustedMachineCode: prevOv?.adjustedMachineCode || part.machineCode,
        adjustedNamaBarang: prevOv?.adjustedNamaBarang || '',
        adjustedSatuan: prevOv?.adjustedSatuan || '',
        adjustedLokasi: suggestedLokasi,
        adjustedColorKey: prevOv?.adjustedColorKey || '',
        adjustKind: prevOv?.adjustKind === 'code' || prevOv?.adjustKind === 'both' ? 'both' : 'location',
        reason: 'Saran format lokasi standar',
        updatedAt: nowIso,
      };
      await bulkUpsertPartsAndOverrides([updatedPart], [ov]);
      setParts((prev) => prev.map((p) => (p.id === updatedPart.id ? updatedPart : p)));
      setPartOverrides((prev) => [ov, ...prev.filter((x) => x.originalKode !== ov.originalKode)]);
      notify(`Lokasi ${part.kode} diubah menjadi ${suggestedLokasi}.`);
      logActivity('crud', 'Perbaiki Format Lokasi', `${part.kode}: "${part.lokasi}" → "${suggestedLokasi}"`);
    } catch (err) {
      notify(err instanceof Error ? `Gagal menyimpan lokasi: ${err.message}` : 'Gagal memperbarui lokasi.');
    }
  };

  const handleBatchApplySuggestedLocations = async (
    items: { part: SparePart; suggestedLokasi: string }[],
  ) => {
    if (items.length === 0) return;
    try {
      const nowIso = new Date().toISOString();
      const updatedMap = new Map<string, SparePart>();
      const overrides: PartOverride[] = [];
      for (const { part, suggestedLokasi } of items) {
        const upd: SparePart = { ...part, lokasi: suggestedLokasi, updatedAt: nowIso };
        updatedMap.set(part.id, upd);
        const prevOv = findExistingOverride(part.kode);
        overrides.push({
          originalKode: prevOv ? prevOv.originalKode : part.kode.trim(),
          prevLokasi: prevOv?.prevLokasi !== undefined ? prevOv.prevLokasi : part.lokasi,
          prevMachineCode: prevOv?.prevMachineCode,
          prevNamaBarang: prevOv?.prevNamaBarang,
          prevSatuan: prevOv?.prevSatuan,
          prevColorKey: prevOv?.prevColorKey,
          adjustedKode: prevOv?.adjustedKode || part.kode,
          adjustedMachineCode: prevOv?.adjustedMachineCode || part.machineCode,
          adjustedNamaBarang: prevOv?.adjustedNamaBarang || '',
          adjustedSatuan: prevOv?.adjustedSatuan || '',
          adjustedLokasi: suggestedLokasi,
          adjustedColorKey: prevOv?.adjustedColorKey || '',
          adjustKind: prevOv?.adjustKind === 'code' || prevOv?.adjustKind === 'both' ? 'both' : 'location',
          reason: 'Perbaikan massal format lokasi',
          updatedAt: nowIso,
        });
      }
      await bulkUpsertPartsAndOverrides(Array.from(updatedMap.values()), overrides);
      setParts((prev) => prev.map((p) => updatedMap.get(p.id) || p));
      setPartOverrides((prev) => {
        const ovKeys = new Set(overrides.map((o) => o.originalKode));
        return [...overrides, ...prev.filter((x) => !ovKeys.has(x.originalKode))];
      });
      notify(`${items.length.toLocaleString('id-ID')} format lokasi diperbaiki & diingat otomatis.`);
      logActivity(
        'crud',
        'Perbaikan Massal Lokasi',
        `${items.length} sparepart disesuaikan ke format standar`,
      );
    } catch (err) {
      notify(err instanceof Error ? `Gagal perbaikan massal: ${err.message}` : 'Gagal menyimpan perubahan massal.');
    }
  };

  const handleBatchNormalizeLocationSpaces = async (
    items: { part: SparePart; suggestedLokasi: string }[],
    label: string,
  ) => {
    const changed = items.filter((x) => x.part.lokasi.trim() !== x.suggestedLokasi.trim());
    if (changed.length === 0) return;
    try {
      const nowIso = new Date().toISOString();
      const updatedMap = new Map<string, SparePart>();
      const overrides: PartOverride[] = [];
      const undoItems: LocationSpaceUndoItem[] = [];

      for (const { part, suggestedLokasi } of changed) {
        const prevOv = findExistingOverride(part.kode) || null;
        const origKode = prevOv ? prevOv.originalKode : part.kode.trim();
        undoItems.push({
          partId: part.id,
          kode: part.kode,
          prevLokasi: part.lokasi,
          nextLokasi: suggestedLokasi,
          hadOverrideBefore: !!prevOv,
          prevOverride: prevOv ? { ...prevOv } : null,
        });
        updatedMap.set(part.id, { ...part, lokasi: suggestedLokasi, updatedAt: nowIso });
        overrides.push({
          originalKode: origKode,
          prevLokasi: prevOv?.prevLokasi !== undefined ? prevOv.prevLokasi : part.lokasi,
          prevMachineCode: prevOv?.prevMachineCode,
          prevNamaBarang: prevOv?.prevNamaBarang,
          prevSatuan: prevOv?.prevSatuan,
          prevColorKey: prevOv?.prevColorKey,
          adjustedKode: prevOv?.adjustedKode || part.kode,
          adjustedMachineCode: prevOv?.adjustedMachineCode || part.machineCode,
          adjustedNamaBarang: prevOv?.adjustedNamaBarang || '',
          adjustedSatuan: prevOv?.adjustedSatuan || '',
          adjustedLokasi: suggestedLokasi,
          adjustedColorKey: prevOv?.adjustedColorKey || '',
          adjustKind:
            prevOv?.adjustKind === 'code' || prevOv?.adjustKind === 'both' ? 'both' : 'space_dot',
          reason: prevOv?.reason || 'Normalisasi spasi & titik lokasi',
          updatedAt: nowIso,
        });
      }

      const batch: LocationSpaceUndoBatch = {
        id: `locspace_${Date.now()}`,
        timestamp: nowIso,
        label,
        items: undoItems,
      };
      await bulkUpsertPartsAndOverrides(Array.from(updatedMap.values()), overrides);
      await saveLocationSpaceUndoBatch(batch);

      setParts((prev) => prev.map((p) => updatedMap.get(p.id) || p));
      setPartOverrides((prev) => {
        const ovKeys = new Set(overrides.map((o) => o.originalKode));
        return [...overrides, ...prev.filter((x) => !ovKeys.has(x.originalKode))];
      });
      setLocationSpaceUndoHistory((prev) => [batch, ...prev].slice(0, 30));

      notify(
        `${changed.length.toLocaleString('id-ID')} lokasi disesuaikan (${label}). Tersimpan di Catatan Penyesuaian.`,
      );
      logActivity(
        'crud',
        'Penyesuaian Cepat Lokasi',
        `${label} (${changed.length} item)`,
        undoItems
          .slice(0, 8)
          .map((u) => `${u.kode}: "${u.prevLokasi}" → "${u.nextLokasi}"`)
          .join(' · '),
      );
    } catch (err) {
      notify(err instanceof Error ? `Gagal normalisasi lokasi: ${err.message}` : 'Gagal menyimpan normalisasi lokasi.');
    }
  };

  const handleRevertLocationSpaceBatch = async (batchId: string) => {
    const batch = locationSpaceUndoHistory.find((b) => b.id === batchId);
    if (!batch) return;
    try {
      const nowIso = new Date().toISOString();
      const partById = new Map<string, SparePart>();
      for (const p of parts) partById.set(p.id, p);

      const revertedParts: SparePart[] = [];
      const revertedMap = new Map<string, SparePart>();
      const restoreOverrides: PartOverride[] = [];
      const deleteOverrideKodes: string[] = [];

      for (const item of batch.items) {
        const cur = partById.get(item.partId);
        if (cur) {
          const upd: SparePart = { ...cur, lokasi: item.prevLokasi, updatedAt: nowIso };
          revertedParts.push(upd);
          revertedMap.set(upd.id, upd);
        }
        if (item.hadOverrideBefore && item.prevOverride) {
          restoreOverrides.push({ ...item.prevOverride });
        } else {
          const matchedOv = findExistingOverride(item.kode);
          deleteOverrideKodes.push(matchedOv ? matchedOv.originalKode : item.kode.trim());
        }
      }

      await bulkUpsertPartsAndOverrides(revertedParts, restoreOverrides);
      for (const origKode of deleteOverrideKodes) {
        await deletePartOverride(origKode);
      }
      await deleteLocationSpaceUndoBatch(batchId);

      setParts((prev) => prev.map((p) => revertedMap.get(p.id) || p));
      setPartOverrides((prev) => {
        const delSet = new Set(deleteOverrideKodes);
        const resSet = new Set(restoreOverrides.map((o) => o.originalKode));
        return [
          ...restoreOverrides,
          ...prev.filter((o) => !delSet.has(o.originalKode) && !resSet.has(o.originalKode)),
        ];
      });
      setLocationSpaceUndoHistory((prev) => prev.filter((b) => b.id !== batchId));

      notify(`${batch.items.length.toLocaleString('id-ID')} lokasi dikembalikan seperti semula.`);
      logActivity(
        'crud',
        'Kembalikan Spasi & Titik Lokasi',
        `Undo: ${batch.label} (${batch.items.length} item)`,
      );
    } catch (err) {
      notify(err instanceof Error ? `Gagal mengembalikan batch: ${err.message}` : 'Gagal mengembalikan lokasi.');
    }
  };

  const handleRevertLocationSpaceItem = async (batchId: string, partId: string) => {
    const batch = locationSpaceUndoHistory.find((b) => b.id === batchId);
    if (!batch) return;
    const item = batch.items.find((x) => x.partId === partId);
    if (!item) return;
    try {
      const nowIso = new Date().toISOString();
      const cur = parts.find((p) => p.id === item.partId);
      const updatedPart: SparePart | null = cur ? { ...cur, lokasi: item.prevLokasi, updatedAt: nowIso } : null;
      const matchedOv = findExistingOverride(item.kode);
      const delKey = matchedOv ? matchedOv.originalKode : item.kode.trim();

      if (item.hadOverrideBefore && item.prevOverride) {
        await bulkUpsertPartsAndOverrides(updatedPart ? [updatedPart] : [], [item.prevOverride]);
      } else {
        if (updatedPart) await upsertPart(updatedPart);
        await deletePartOverride(delKey);
      }

      const remaining = batch.items.filter((x) => x.partId !== partId);
      if (remaining.length === 0) {
        await deleteLocationSpaceUndoBatch(batchId);
      } else {
        await saveLocationSpaceUndoBatch({ ...batch, items: remaining });
      }

      if (updatedPart) {
        setParts((prev) => prev.map((p) => (p.id === updatedPart.id ? updatedPart : p)));
      }
      setPartOverrides((prev) => {
        if (item.hadOverrideBefore && item.prevOverride) {
          return [
            item.prevOverride,
            ...prev.filter((o) => o.originalKode !== item.prevOverride!.originalKode),
          ];
        }
        return prev.filter((o) => o.originalKode !== delKey);
      });
      setLocationSpaceUndoHistory((prev) =>
        remaining.length === 0
          ? prev.filter((b) => b.id !== batchId)
          : prev.map((b) => (b.id === batchId ? { ...b, items: remaining } : b)),
      );

      notify(`Lokasi ${item.kode} dikembalikan ke "${item.prevLokasi}".`);
      logActivity(
        'crud',
        'Kembalikan Item Lokasi',
        `${item.kode}: "${item.nextLokasi}" → "${item.prevLokasi}"`,
      );
    } catch (err) {
      notify(err instanceof Error ? `Gagal mengembalikan item: ${err.message}` : 'Gagal mengembalikan item.');
    }
  };

  const handleDismissLocationSpaceUndo = async (batchId: string) => {
    try {
      await deleteLocationSpaceUndoBatch(batchId);
      setLocationSpaceUndoHistory((prev) => prev.filter((b) => b.id !== batchId));
    } catch {
      setLocationSpaceUndoHistory((prev) => prev.filter((b) => b.id !== batchId));
    }
  };

  const handleRevertPartOverride = async (originalKode: string) => {
    const ov = partOverrides.find((o) => o.originalKode === originalKode);
    if (!ov) return;
    try {
      const nowIso = new Date().toISOString();
      const targetPart = parts.find(
        (p) => p.kode.trim() === ov.adjustedKode.trim() || p.kode.trim() === ov.originalKode.trim(),
      );
      if (targetPart) {
        const restoredKode = ov.originalKode;
        const link = extractMachineCode(restoredKode, targetPart.section);
        const restoredPart: SparePart = {
          ...targetPart,
          kode: restoredKode,
          machineCode:
            ov.prevMachineCode !== undefined
              ? ov.prevMachineCode
              : link.machineCode !== 'UMUM'
                ? link.machineCode
                : targetPart.machineCode,
          isLetterPrefixed: link.isLetterPrefixed,
          namaBarang: ov.prevNamaBarang !== undefined ? ov.prevNamaBarang : targetPart.namaBarang,
          satuan: ov.prevSatuan !== undefined ? ov.prevSatuan : targetPart.satuan,
          lokasi: ov.prevLokasi !== undefined ? ov.prevLokasi : targetPart.lokasi,
          colorKey: ov.prevColorKey !== undefined ? ov.prevColorKey : targetPart.colorKey,
          updatedAt: nowIso,
        };
        await upsertPart(restoredPart);
        setParts((prev) => prev.map((p) => (p.id === restoredPart.id ? restoredPart : p)));
      }
      await deletePartOverride(originalKode);
      setPartOverrides((prev) => prev.filter((o) => o.originalKode !== originalKode));
      notify(`Penyesuaian ${ov.adjustedKode} dikembalikan ke kondisi semula.`);
      logActivity(
        'crud',
        'Kembalikan Penyesuaian',
        `${ov.adjustedKode} → ${ov.originalKode}`,
        ov.prevLokasi !== undefined ? `Lokasi → ${ov.prevLokasi || '-'}` : undefined,
      );
    } catch (err) {
      notify(err instanceof Error ? `Gagal mengembalikan penyesuaian: ${err.message}` : 'Gagal mengembalikan data.');
    }
  };

  const handleQuickAddNote = async (part: SparePart, noteText: string) => {
    try {
      const updated: SparePart = {
        ...part,
        notes: [
          ...part.notes,
          {
            id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: noteText,
            createdAt: new Date().toISOString(),
          },
        ],
        updatedAt: new Date().toISOString(),
      };
      await upsertPart(updated);
      setParts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      notify('Catatan ditambahkan.');
      logActivity('crud', 'Tambah Catatan', `Catatan pada ${part.kode}`, noteText);
    } catch (err) {
      notify(err instanceof Error ? `Gagal menambah catatan: ${err.message}` : 'Gagal menyimpan catatan.');
    }
  };

  const handleQuickDeleteNote = async (part: SparePart, noteId: string) => {
    try {
      const updated: SparePart = {
        ...part,
        notes: part.notes.filter((n) => n.id !== noteId),
        updatedAt: new Date().toISOString(),
      };
      await upsertPart(updated);
      setParts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      notify('Catatan dihapus.');
      logActivity('crud', 'Hapus Catatan', `Hapus catatan pada ${part.kode}`);
    } catch (err) {
      notify(err instanceof Error ? `Gagal menghapus catatan: ${err.message}` : 'Gagal menghapus catatan.');
    }
  };

  // Machine CRUD
  const handleSaveMachine = async (machine: Machine) => {
    try {
      const existed = machines.some((m) => m.code === machine.code);
      await upsertMachine(machine);
      setMachines((prev) => {
        const idx = prev.findIndex((m) => m.code === machine.code);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = machine;
          return next;
        }
        return [...prev, machine].sort((a, b) => a.code.localeCompare(b.code, 'id', { numeric: true }));
      });
      notify(`Mesin ${machine.code} disimpan.`);
      logActivity(
        'crud',
        existed ? 'Edit Mesin' : 'Tambah Mesin',
        `${machine.code} — ${machine.name}`,
        `Gedung: ${machine.location || '-'}`,
      );
    } catch (err) {
      notify(err instanceof Error ? `Gagal menyimpan mesin: ${err.message}` : 'Gagal menyimpan mesin.');
    }
  };

  // Confirmed deletion
  const executeDelete = async (reassignOrphanToUmum = false) => {
    if (!confirmDelete) return;
    try {
      if (confirmDelete.kind === 'part') {
        const victim = confirmDelete.item;
        await deletePartById(victim.id);
        const remainingParts = parts.filter((p) => p.id !== victim.id);
        const stillHasKode = remainingParts.some((p) => p.kode.trim() === victim.kode.trim());
        if (!stillHasKode) {
          const orphanOvs = partOverrides.filter(
            (o) =>
              o.originalKode.trim() === victim.kode.trim() ||
              o.adjustedKode.trim() === victim.kode.trim(),
          );
          for (const ov of orphanOvs) {
            await deletePartOverride(ov.originalKode);
          }
          if (orphanOvs.length > 0) {
            const delKeys = new Set(orphanOvs.map((o) => o.originalKode));
            setPartOverrides((prev) => prev.filter((o) => !delKeys.has(o.originalKode)));
          }
        }
        setParts(remainingParts);
        notify(`Sparepart ${victim.kode} dihapus.`);
        logActivity(
          'crud',
          'Hapus Sparepart',
          `${victim.kode} — ${victim.namaBarang || '-'}`,
        );
      } else {
        const victimCode = confirmDelete.code;
        let movedCount = 0;
        if (reassignOrphanToUmum && victimCode !== 'UMUM') {
          const nowIso = new Date().toISOString();
          const linked = parts.filter((p) => p.machineCode === victimCode);
          if (linked.length > 0) {
            movedCount = linked.length;
            const updatedLinked = linked.map((p) => ({
              ...p,
              machineCode: 'UMUM',
              isLetterPrefixed: false,
              updatedAt: nowIso,
            }));
            await bulkUpsertPartsAndOverrides(updatedLinked, []);
            const updMap = new Map(updatedLinked.map((p) => [p.id, p]));
            setParts((prev) => prev.map((p) => updMap.get(p.id) || p));
            if (!machines.some((m) => m.code === 'UMUM')) {
              const umumMachine: Machine = {
                code: 'UMUM',
                isLetterPrefixed: false,
                name: DEFAULT_UMUM_MACHINE_NAME,
                location: '',
                category: 'SPAREPART',
                hashtags: [],
                notes: '',
                updatedAt: nowIso,
              };
              await upsertMachine(umumMachine);
              setMachines((prev) =>
                [...prev.filter((m) => m.code !== victimCode), umumMachine].sort((a, b) =>
                  a.code.localeCompare(b.code, 'id', { numeric: true }),
                ),
              );
            }
          }
        }
        await deleteMachineByCode(victimCode);
        setMachines((prev) => prev.filter((m) => m.code !== victimCode));
        notify(
          movedCount > 0
            ? `Mesin ${victimCode} dihapus & ${movedCount} part terkait dipindahkan ke UMUM.`
            : `Mesin ${victimCode} dihapus.`,
        );
        logActivity(
          'crud',
          'Hapus Mesin',
          `Kode mesin ${victimCode} dihapus${movedCount > 0 ? ` (${movedCount} part terkait dipindah ke UMUM)` : ''}`,
        );
      }
      setConfirmDelete(null);
    } catch (err) {
      notify(err instanceof Error ? `Gagal menghapus: ${err.message}` : 'Gagal menghapus data.');
    }
  };

  // Dimension Reference Archive (auto-saved offline)
  const handleSaveDimRef = async (ref: SavedDimensionRef) => {
    try {
      await upsertDimensionRef(ref);
      setDimensionRefs((prev) => {
        const idx = prev.findIndex((r) => r.id === ref.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = ref;
          return next;
        }
        return [ref, ...prev];
      });
      logActivity(
        'crud',
        'Simpan Referensi Dimensi',
        ref.referenceTitle,
        `${ref.partTypeName} · ${ref.queryKey} (${ref.source})`,
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Gagal menyimpan arsip dimensi: ${err.message}`
          : 'Gagal menyimpan arsip dimensi ke penyimpanan lokal.';
      notify(msg);
      throw err;
    }
  };

  const handleDeleteDimRef = async (id: string) => {
    try {
      await deleteDimensionRef(id);
      setDimensionRefs((prev) => prev.filter((r) => r.id !== id));
      notify('Arsip dimensi dihapus.');
      logActivity('crud', 'Hapus Referensi Dimensi', `Arsip ID: ${id}`);
    } catch (err) {
      notify(
        err instanceof Error
          ? `Gagal menghapus arsip dimensi: ${err.message}`
          : 'Gagal menghapus arsip dimensi.',
      );
    }
  };

  const handleClearDimRefs = async () => {
    try {
      await clearDimensionRefs();
      setDimensionRefs([]);
      notify('Semua arsip dimensi dihapus.');
      logActivity('crud', 'Hapus Semua Arsip Dimensi', 'Seluruh referensi dimensi dibersihkan');
    } catch (err) {
      notify(
        err instanceof Error
          ? `Gagal membersihkan arsip dimensi: ${err.message}`
          : 'Gagal membersihkan arsip dimensi.',
      );
    }
  };

  const handleLoadBearingCatalog = async () => {
    try {
      const existingIds = new Set(dimensionRefs.map((r) => r.id));
      const missing = STANDARD_BEARING_REFS.filter((r) => !existingIds.has(r.id));
      if (missing.length === 0) {
        notify('Seluruh katalog standar bearing sudah tersimpan di arsip.');
        return;
      }
      await upsertDimensionRefs(missing);
      setDimensionRefs((prev) => [...prev, ...missing]);
      try {
        localStorage.setItem(BEARING_CATALOG_SEEDED_KEY, '1');
      } catch {
        // ignore
      }
      notify(`${missing.length} arsip dimensi bearing standar ditambahkan.`);
      logActivity(
        'crud',
        'Muat Katalog Bearing',
        `Menambahkan ${missing.length} referensi dimensi bearing standar (Ball, Needle, Thrust, Tapered, Roller)`,
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? `Gagal memuat katalog bearing: ${err.message}`
          : 'Gagal memuat katalog bearing standar.',
      );
    }
  };

  const handleLoadAllStandardCatalogs = async () => {
    try {
      const existingIds = new Set(dimensionRefs.map((r) => r.id));
      const missing = ALL_STANDARD_REFS.filter((r) => !existingIds.has(r.id));
      if (missing.length === 0) {
        notify('Seluruh katalog standar dimensi sudah tersimpan di arsip.');
        return;
      }
      await upsertDimensionRefs(missing);
      setDimensionRefs((prev) => [...prev, ...missing]);
      try {
        localStorage.setItem(BEARING_CATALOG_SEEDED_KEY, '1');
        localStorage.setItem(REF_CATALOGS_SEEDED_KEY, '1');
      } catch {
        // ignore
      }
      notify(`${missing.length} arsip referensi standar ditambahkan.`);
      logActivity(
        'crud',
        'Muat Semua Katalog Standar',
        `Menambahkan ${missing.length} referensi standar offline (Bearing, O-Ring, Belt, Seal, Snap Ring, Rantai, Baut, Flange, Pneumatik, Bushing, Kabel, Baterai)`,
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? `Gagal memuat katalog standar: ${err.message}`
          : 'Gagal memuat katalog referensi standar.',
      );
    }
  };

  // Import & Sync commits (with auto-backup before import if enabled, #5)
  const handleCommitImport = async (summary: ImportDiffSummary) => {
    if (settings.autoBackup.backupOnImport && parts.length > 0) {
      try {
        await saveSnapshotWithLimit('auto-import', `Sebelum impor ${summary.sourceLabel}`, false);
      } catch {
        // continue import even if snapshot fails
      }
    }
    const nextMeta: AppMeta = {
      ...meta,
      lastBulkUpdateAt: new Date().toISOString(),
      lastSourceFile: summary.sourceLabel,
      totalRowsAtLastUpdate: summary.mergedParts.length,
    };
    const toLogItem = (item: ImportDiffSummary['partsAdded'][number]): ImportLogPartItem => ({
      kode: item.kode,
      namaBarang: item.namaBarang,
      status: item.status,
      changes: item.changes,
      saldoBefore: item.before ? (item.before.saldoRaw || String(item.before.saldo ?? '-')) : undefined,
      saldoAfter: item.after ? (item.after.saldoRaw || String(item.after.saldo ?? '-')) : undefined,
      machineCode: item.after?.machineCode || item.before?.machineCode,
      satuan: item.after?.satuan || item.before?.satuan,
      lokasi: item.after?.lokasi || item.before?.lokasi,
    });
    const logEntry: ImportLogEntry = {
      id: `imp_${Date.now()}`,
      timestamp: nextMeta.lastBulkUpdateAt,
      sourceLabel: summary.sourceLabel,
      mode: summary.mode,
      totalBefore: parts.length,
      totalAfter: summary.mergedParts.length,
      addedCount: summary.partsAdded.length,
      modifiedCount: summary.partsModified.length,
      removedCount: summary.partsRemoved.length,
      unchangedCount: summary.partsUnchangedCount,
      saldoChangedCount: summary.partsModified.filter((p) =>
        (p.changes || []).some((c) => c.field === 'Saldo'),
      ).length,
      partsAdded: summary.partsAdded.map(toLogItem),
      partsModified: summary.partsModified.map(toLogItem),
      partsRemoved: summary.partsRemoved.map(toLogItem),
    };
    try {
      await replaceFullDataset(
        summary.mergedParts,
        summary.mergedMachines,
        summary.mergedDimensionRefs,
        nextMeta,
        partOverrides,
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Gagal menyimpan hasil impor: ${err.message}`
          : 'Gagal menyimpan hasil impor ke penyimpanan lokal.';
      notify(msg);
      throw err;
    }
    try {
      await appendImportLog(logEntry);
      setImportLogs(await loadAllImportLogs());
    } catch {
      // keep import successful even if log persistence fails
    }
    setParts(summary.mergedParts);
    setMachines(summary.mergedMachines);
    setDimensionRefs(summary.mergedDimensionRefs);
    setMeta(nextMeta);
    setPage(1);
    notify(`Data diperbarui dari ${summary.sourceLabel}.`);
    logActivity(
      'import_export',
      'Impor Data',
      `Sumber: ${summary.sourceLabel} (mode ${summary.mode})`,
      `+${summary.partsAdded.length} baru, ~${summary.partsModified.length} ubah, -${summary.partsRemoved.length} hapus`,
    );
  };

  const handleRestoreBundle = async (bundle: SyncBundle) => {
    const nextMeta: AppMeta = {
      ...meta,
      ...(bundle.meta || {}),
      lastBulkUpdateAt:
        bundle.meta?.lastBulkUpdateAt || bundle.exportedAt || new Date().toISOString(),
      lastSourceFile: bundle.meta?.lastSourceFile || bundle.sourceLabel,
      totalRowsAtLastUpdate: bundle.meta?.totalRowsAtLastUpdate ?? bundle.parts.length,
    };
    const nextOverrides = Array.isArray(bundle.partOverrides) ? bundle.partOverrides : [];
    try {
      await replaceFullDataset(
        bundle.parts,
        bundle.machines,
        bundle.dimensionRefs || [],
        nextMeta,
        nextOverrides,
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Gagal memulihkan backup: ${err.message}`
          : 'Gagal memulihkan backup ke penyimpanan lokal.';
      notify(msg);
      throw err;
    }
    setParts(bundle.parts);
    setMachines(bundle.machines);
    setDimensionRefs(bundle.dimensionRefs || []);
    setPartOverrides(nextOverrides);
    setMeta(nextMeta);
    if (bundle.settings) {
      setSettings((prev) =>
        normalizeAndMigrateSettings({ ...prev, ...bundle.settings }, SETTINGS_VERSION),
      );
    }
    notify('Data berhasil dipulihkan dari backup.');
    logActivity(
      'backup',
      'Restore Backup',
      `Pulihkan ${bundle.parts.length} part & ${bundle.machines.length} mesin`,
      `Sumber: ${bundle.sourceLabel}`,
    );
  };

  const handleApplySyncDiff = async (
    summary: ImportDiffSummary,
    incomingSettings?: Partial<AppSettings>,
    incomingOverrides?: PartOverride[],
  ) => {
    try {
      const nextMeta: AppMeta = {
        ...meta,
        lastSyncAt: new Date().toISOString(),
        lastBulkUpdateAt: new Date().toISOString(),
        totalRowsAtLastUpdate: summary.mergedParts.length,
      };
      let nextOverrides = partOverrides;
      if (incomingOverrides && incomingOverrides.length > 0) {
        const ovMap = new Map<string, PartOverride>();
        for (const o of partOverrides) ovMap.set(o.originalKode, o);
        for (const o of incomingOverrides) ovMap.set(o.originalKode, o);
        nextOverrides = Array.from(ovMap.values());
      }
      await replaceFullDataset(
        summary.mergedParts,
        summary.mergedMachines,
        summary.mergedDimensionRefs,
        nextMeta,
        nextOverrides,
      );
      setParts(summary.mergedParts);
      setMachines(summary.mergedMachines);
      setDimensionRefs(summary.mergedDimensionRefs);
      setPartOverrides(nextOverrides);
      setMeta(nextMeta);
      if (incomingSettings) {
        setSettings((prev) =>
          normalizeAndMigrateSettings({ ...prev, ...incomingSettings }, SETTINGS_VERSION),
        );
      }
      notify('Sinkronisasi lokal berhasil diterapkan.');
      logActivity(
        'sync',
        'Sinkronisasi Lokal',
        `Sinkronisasi P2P diterapkan (${summary.mergedParts.length} part)`,
        `+${summary.partsAdded.length} baru, ~${summary.partsModified.length} ubah`,
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Sinkronisasi gagal: ${err.message}`
          : 'Gagal menyimpan data sinkronisasi.';
      notify(msg);
      throw err;
    }
  };

  const cycleTheme = () => {
    const next = settings.themeMode === 'system' ? 'light' : settings.themeMode === 'light' ? 'dark' : 'system';
    handleUpdateSettings({ themeMode: next });
    notify(`Tema: ${next === 'system' ? 'Ikuti Sistem' : next === 'light' ? 'Terang' : 'Gelap'}`);
    logActivity('settings', 'Ubah Tema', `Tema diubah ke ${next}`);
  };

  const navItems: { id: AppView; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'stock', label: 'Stok', icon: Boxes },
    { id: 'machines', label: 'Mesin', icon: Cpu },
    { id: 'warehouse', label: 'Peta', icon: Grid3x3 },
    { id: 'dimensions', label: 'Dimensi', icon: Compass },
    { id: 'settings', label: 'Setting', icon: Settings },
  ];

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Compact 3-zone top bar tuned for 1366x768 (#11) */}
      <header className="sticky top-0 z-40 flex h-11 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-slate-900 md:gap-6 md:px-4">
        {/* Zone 1: Single-line wordmark */}
        <button
          type="button"
          onClick={() => handleMainNavClick('stock')}
          className="font-display whitespace-nowrap shrink-0 text-sm font-bold tracking-tight text-slate-900 dark:text-white cursor-pointer md:text-base"
        >
          GudangPart
        </button>

        {/* Zone 2: Desktop single-line nav links */}
        <nav className="hidden items-center gap-5 text-xs font-medium md:flex">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleMainNavClick(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-2.5 transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Compact icon-only action toolbar with downward tooltips (Req #10) */}
        <div className="flex shrink-0 items-center gap-1">
          <IconBtn
            size="sm"
            tooltipPlacement="bottom"
            active={editMode}
            tooltip={editMode ? 'Mode Edit AKTIF (klik untuk kunci)' : 'Mode Baca (klik untuk aktifkan Edit)'}
            onClick={() => {
              setEditMode((v) => !v);
              notify(!editMode ? 'Mode Edit diaktifkan.' : 'Mode Edit dikunci (Mode Baca).');
            }}
          >
            {editMode ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          </IconBtn>
          <IconBtn
            size="sm"
            tooltipPlacement="bottom"
            tooltip="Impor / Ekspor Excel & PDF"
            onClick={() => {
              setIoTab('export');
              setIoModalOpen(true);
            }}
          >
            <FileSpreadsheet className="h-4 w-4" />
          </IconBtn>
          <IconBtn
            size="sm"
            tooltipPlacement="bottom"
            tooltip="Sinkronisasi Lokal HP ↔ PC (Tanpa Internet)"
            onClick={() => setSyncModalOpen(true)}
          >
            <ArrowLeftRight className="h-4 w-4" />
          </IconBtn>
          <IconBtn
            size="sm"
            tooltipPlacement="bottom-end"
            tooltip={`Ubah Tema (Saat ini: ${settings.themeMode})`}
            onClick={cycleTheme}
          >
            {isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </IconBtn>
          {!pwa.isInstalled && (pwa.isInstallable || pwa.isIOS) && (
            <IconBtn
              size="sm"
              tooltipPlacement="bottom-end"
              tone="primary"
              tooltip="Install Aplikasi (PC / HP Offline)"
              onClick={() => {
                if (pwa.isInstallable) pwa.install();
                else setShowIOSGuide(true);
              }}
            >
              <Download className="h-4 w-4" />
            </IconBtn>
          )}
        </div>
      </header>

      {/* Main Content Viewport — fits 1366x768 with zero outer scroll (#11) */}
      <main className="min-h-0 flex-1 overflow-hidden p-2">
        {loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600" />
            <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Menyiapkan inventaris offline...
            </div>
            <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">
              Saat pembukaan pertama, data sparepart dan daftar mesin otomatis disimpan ke penyimpanan lokal perangkat.
            </p>
          </div>
        ) : loadError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm font-medium text-red-600 dark:text-red-400">{loadError}</p>
            <button
              type="button"
              onClick={() => bootData(true)}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : view === 'stock' ? (
          <StockView
            filteredParts={filteredParts}
            totalPartsCount={validParts.length}
            invalidParts={invalidParts}
            invalidLocationCount={invalidLocationCount}
            machines={machines}
            machineMap={machineMap}
            colorRules={settings.colorRules}
            dimensionTypes={settings.dimensionTypes}
            searchOptions={searchOptions}
            onChangeSearchOptions={handleChangeSearchOptions}
            sortField={sortField}
            sortDir={sortDir}
            onToggleSort={handleToggleSort}
            pageSize={pageSize}
            onChangePageSize={handleChangePageSize}
            page={page}
            onChangePage={setPage}
            importLogsCount={importLogs.length}
            onOpenImportLog={() => setImportLogModalOpen(true)}
            editMode={editMode}
            isDark={isDark}
            lastBulkUpdateAt={meta.lastBulkUpdateAt}
            showColumnFilters={settings.showColumnFilters}
            onToggleColumnFilters={() =>
              handleUpdateSettings({ showColumnFilters: !settings.showColumnFilters })
            }
            pinSearchToolbar={settings.pinSearchToolbar ?? true}
            onTogglePinSearch={() => {
              const next = !(settings.pinSearchToolbar ?? true);
              handleUpdateSettings({ pinSearchToolbar: next });
              logActivity(
                'settings',
                'Pin Toolbar Pencarian',
                next ? 'Toolbar pencarian di-pin' : 'Toolbar pencarian dilepas',
              );
            }}
            initialScrollTop={restoredScrolls.stock}
            onScrollTopChange={(top) => {
              scrollTopByViewRef.current.stock = top;
            }}
            onCheckLocation={(part) => {
              pushNavSnapshot('warehouse');
              setWarehouseSelectedZoneId(null);
              setWarehouseTestLoc('');
              setWarehouseTargetMachineCode(null);
              setWarehouseTargetPart(part);
              setView('warehouse');
              logActivity('navigation', 'Lihat Lokasi di Peta', `${part.kode} (${part.lokasi || '-'})`);
            }}
            onAddPart={() => {
              setEditingPart(null);
              setIsAdjustingInvalid(false);
              setPartAdjustMode(null);
              setPartModalOpen(true);
            }}
            onEditPart={(part) => {
              setEditingPart(part);
              setIsAdjustingInvalid(false);
              setPartAdjustMode(null);
              setPartModalOpen(true);
            }}
            onOpenFormatIssues={() => {
              pushNavSnapshot('settings');
              setSettingsRequestedTab('formats');
              setView('settings');
              logActivity('navigation', 'Cek Format Kode & Lokasi', 'Stok → Setting (Format Kode & Lokasi)');
            }}
            onDeletePart={(part) => setConfirmDelete({ kind: 'part', item: part })}
            onQuickAddNote={handleQuickAddNote}
            onQuickDeleteNote={handleQuickDeleteNote}
            onFilterByMachine={(code) => {
              setSearchOptions((prev) => ({
                ...prev,
                columnFilters: {
                  ...prev.columnFilters,
                  machineCode: prev.columnFilters.machineCode === code ? '' : code,
                },
              }));
              setPage(1);
            }}
            onBack={currentBackEntry ? popNavSnapshot : undefined}
            backLabel={currentBackLabel}
          />
        ) : view === 'machines' ? (
          <MachinesView
            machines={machines}
            parts={parts}
            invalidPartsCount={invalidParts.length}
            editMode={editMode}
            initialSearch={machineInitialSearch}
            initialScrollTop={restoredScrolls.machines}
            onScrollTopChange={(top) => {
              scrollTopByViewRef.current.machines = top;
            }}
            onSaveMachine={handleSaveMachine}
            onDeleteMachine={(code) => setConfirmDelete({ kind: 'machine', code })}
            onViewMachineParts={(code) => {
              const hasInvalidForMachine = invalidParts.some(
                (ip) => ip.part.machineCode === code,
              );
              pushNavSnapshot('stock');
              setSearchOptions((prev) => ({
                ...prev,
                query: '',
                archiveFilter: null,
                includeInvalidCodes: hasInvalidForMachine,
                columnFilters: { ...EMPTY_COLUMN_FILTERS, machineCode: code },
              }));
              setPage(1);
              setView('stock');
              logActivity('navigation', 'Filter Mesin ke Stok', `Mesin ${code}`);
            }}
            onViewMachineOnMap={(code) => {
              pushNavSnapshot('warehouse');
              setWarehouseSelectedZoneId(null);
              setWarehouseTestLoc('');
              setWarehouseTargetPart(null);
              setWarehouseTargetMachineCode(code);
              setView('warehouse');
              logActivity('navigation', 'Lihat Mesin di Peta', `Mesin ${code}`);
            }}
            onBack={currentBackEntry ? popNavSnapshot : undefined}
            backLabel={currentBackLabel}
            onOverlayChange={registerOverlay}
          />
        ) : view === 'warehouse' ? (
          <WarehouseMapView
            layout={settings.warehouseLayout}
            editMode={editMode}
            allParts={parts}
            customLocationRules={settings.customLocationRules || []}
            targetPart={warehouseTargetPart}
            targetMachineCode={warehouseTargetMachineCode}
            persistedSelectedZoneId={warehouseSelectedZoneId}
            onSelectedZoneIdChange={setWarehouseSelectedZoneId}
            persistedTestLoc={warehouseTestLoc}
            onTestLocChange={setWarehouseTestLoc}
            initialListScrollTop={restoredWarehouseScroll.listTop}
            onListScrollTopChange={(top) => {
              warehouseScrollRef.current.listTop = top;
            }}
            initialInfoScrollTop={restoredWarehouseScroll.infoTop}
            onInfoScrollTopChange={(top) => {
              warehouseScrollRef.current.infoTop = top;
            }}
            initialCanvasScroll={restoredWarehouseScroll.canvas}
            onCanvasScrollChange={(pos) => {
              warehouseScrollRef.current.canvas = pos;
            }}
            onClearTarget={() => {
              setWarehouseTargetPart(null);
              setWarehouseTargetMachineCode(null);
            }}
            onBack={currentBackEntry ? popNavSnapshot : undefined}
            backLabel={currentBackLabel}
            onSelectRackCell={(cellCode) => {
              const hasInvalidMatch = invalidParts.length > 0 &&
                filterAndSortParts(
                  invalidParts.map((ip) => ip.part),
                  machineMap,
                  {
                    query: '',
                    engineMode: 'smart',
                    matchMode: 'and',
                    includeHashtags: false,
                    includeNotes: false,
                    activePartTypeId: searchOptions.activePartTypeId,
                    columnFilters: { ...EMPTY_COLUMN_FILTERS, lokasi: cellCode },
                  },
                  'kode',
                  'asc',
                  settings.dimensionTypes,
                  settings.searchSynonyms,
                  settings.customLocationRules,
                ).length > 0;
              pushNavSnapshot('stock');
              setSearchOptions((prev) => ({
                ...prev,
                query: '',
                archiveFilter: null,
                includeInvalidCodes: hasInvalidMatch,
                columnFilters: { ...EMPTY_COLUMN_FILTERS, lokasi: cellCode },
              }));
              setPage(1);
              setView('stock');
              logActivity('navigation', 'Filter Rak dari Peta', `Lokasi ${cellCode}`);
            }}
            onRefreshData={refreshMapData}
            onUpdateLayout={(next, summary) => {
              handleUpdateSettings({ warehouseLayout: next });
              notify('Layout peta gudang disimpan.');
              logActivity('crud', 'Ubah Peta Gudang', summary || 'Layout peta diperbarui');
            }}
            onOverlayChange={registerOverlay}
          />
        ) : view === 'dimensions' ? (
          <DimensionFinderView
            dimensionTypes={settings.dimensionTypes}
            searchSynonyms={settings.searchSynonyms}
            savedRefs={dimensionRefs}
            parts={validParts}
            excludedInvalidCount={invalidParts.length}
            machineMap={machineMap}
            isDark={isDark}
            isOnline={pwa.isOnline}
            persistedState={dimViewState}
            onStateChange={setDimViewState}
            initialScrollTop={restoredScrolls.dimensions}
            onScrollTopChange={(top) => {
              scrollTopByViewRef.current.dimensions = top;
            }}
            onSaveRef={handleSaveDimRef}
            onDeleteRef={handleDeleteDimRef}
            onUpdateDimensionTypes={(next) => {
              handleUpdateSettings({ dimensionTypes: next });
              logActivity('settings', 'Update Tipe Dimensi', `${next.length} tipe part terdaftar`);
            }}
            onSearchInStock={(partTypeId, tupleQuery, opts) => {
              pushNavSnapshot('stock');
              if (opts?.archiveFilter) {
                setSearchOptions((prev) => ({
                  ...prev,
                  engineMode: 'smart',
                  matchMode: 'and',
                  inStockOnly: opts.inStockOnly ?? prev.inStockOnly,
                  includeHashtags: opts.includeHashtags ?? prev.includeHashtags,
                  includeNotes: opts.includeNotes ?? prev.includeNotes,
                  activePartTypeId: partTypeId,
                  query: '',
                  archiveFilter: opts.archiveFilter,
                  columnFilters: { ...EMPTY_COLUMN_FILTERS },
                }));
                setPage(1);
                setView('stock');
                logActivity(
                  'navigation',
                  'Arsip Dimensi ke Stok',
                  `${opts.archiveFilter.label} (${opts.archiveFilter.partIds.length} part)`,
                );
                return;
              }
              const useSmart = !!opts?.isSmart;
              const cleanedQuery = useSmart
                ? tupleQuery
                    .replace(/\s*[\/&]\s*/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                : tupleQuery.replace(/x/g, ' x ');
              setSearchOptions((prev) => ({
                ...prev,
                engineMode: useSmart ? 'smart' : 'defined',
                matchMode: opts?.matchMode ?? (useSmart ? 'and' : prev.matchMode),
                inStockOnly: opts?.inStockOnly ?? prev.inStockOnly,
                includeHashtags: opts?.includeHashtags ?? prev.includeHashtags,
                includeNotes: opts?.includeNotes ?? prev.includeNotes,
                activePartTypeId: partTypeId,
                query: cleanedQuery,
                archiveFilter: null,
                columnFilters: { ...EMPTY_COLUMN_FILTERS },
              }));
              setPage(1);
              setView('stock');
              logActivity('navigation', 'Cari Dimensi ke Stok', `Ukuran/Spek: ${cleanedQuery}`);
            }}
            onCheckLocation={(part) => {
              pushNavSnapshot('warehouse');
              setWarehouseSelectedZoneId(null);
              setWarehouseTestLoc('');
              setWarehouseTargetMachineCode(null);
              setWarehouseTargetPart(part);
              setView('warehouse');
              logActivity('navigation', 'Dimensi ke Peta', `${part.kode} (${part.lokasi || '-'})`);
            }}
            onOverlayChange={registerOverlay}
          />
        ) : (
          <SettingsView
            settings={settings}
            meta={meta}
            editMode={editMode}
            totalParts={parts.length}
            totalMachines={machines.length}
            totalRefs={dimensionRefs.length}
            allParts={parts}
            invalidParts={invalidParts}
            savedRefs={dimensionRefs}
            partOverrides={partOverrides}
            backups={backups}
            activityLogs={activityLogs}
            hasNonDefaultColors={hasNonDefaultColors}
            requestedTab={settingsRequestedTab}
            onClearRequestedTab={() => setSettingsRequestedTab(null)}
            persistedActiveTab={settingsActiveTab}
            onActiveTabChange={setSettingsActiveTab}
            persistedFormatSubTab={settingsFormatSubTab}
            onFormatSubTabChange={setSettingsFormatSubTab}
            persistedLocationViewMode={settingsLocationViewMode}
            onLocationViewModeChange={setSettingsLocationViewMode}
            initialScrollTop={restoredScrolls.settings}
            onScrollTopChange={(top) => {
              scrollTopByViewRef.current.settings = top;
            }}
            onBack={currentBackEntry ? popNavSnapshot : undefined}
            backLabel={currentBackLabel}
            pwaState={pwa}
            onUpdateSettings={(patch) => {
              handleUpdateSettings(patch);
              if (patch.defaultMatchMode) {
                setSearchOptions((prev) => ({
                  ...prev,
                  matchMode: patch.defaultMatchMode!,
                }));
              }
              if (patch.defaultPageSize) {
                setPageSize(patch.defaultPageSize);
                setPage(1);
              }
              const keys = Object.keys(patch).join(', ');
              logActivity('settings', 'Ubah Setting', `Parameter diperbarui: ${keys}`);
            }}
            onResetFromSeed={async () => {
              await bootData(true);
              notify('Data dikembalikan ke CSV awal.');
              logActivity('system', 'Reset CSV Awal', 'Seluruh data dikembalikan ke CSV bawaan');
            }}
            onDownloadManualBackup={async () => {
              await saveSnapshotWithLimit('manual', 'Backup manual', true);
              logActivity('backup', 'Unduh Backup Manual', 'File backup diunduh & snapshot disimpan');
            }}
            onCreateSnapshotNow={async () => {
              await saveSnapshotWithLimit('manual', 'Snapshot manual lokal', false);
              logActivity('backup', 'Snapshot Manual', 'Snapshot lokal dibuat');
            }}
            onRestoreBundle={handleRestoreBundle}
            onDownloadSnapshot={(snap) => {
              downloadBackupBundle(snap.bundle);
              logActivity('backup', 'Unduh Snapshot', snap.label);
            }}
            onDeleteSnapshot={async (id) => {
              await deleteBackupSnapshot(id);
              setBackups((prev) => prev.filter((b) => b.id !== id));
              notify('Snapshot dihapus.');
              logActivity('backup', 'Hapus Snapshot', `Snapshot ID: ${id}`);
            }}
            onDeleteOverride={async (origKode) => {
              await deletePartOverride(origKode);
              setPartOverrides((prev) => prev.filter((o) => o.originalKode !== origKode));
              notify('Penyesuaian kode dihapus.');
              logActivity('crud', 'Hapus Override Kode', `Kode asal: ${origKode}`);
            }}
            onSaveRef={handleSaveDimRef}
            onDeleteRef={handleDeleteDimRef}
            onClearRefs={handleClearDimRefs}
            onLoadBearingCatalog={handleLoadBearingCatalog}
            onLoadAllStandardCatalogs={handleLoadAllStandardCatalogs}
            onClearActivityLogs={async () => {
              await clearActivityLogs();
              setActivityLogs([]);
              notify('Log aktivitas dibersihkan.');
            }}
            onAdjustInvalidPart={(part) => {
              setEditingPart(part);
              setIsAdjustingInvalid(true);
              setPartAdjustMode('code');
              setPartModalOpen(true);
            }}
            onAdjustLocationPart={(part) => {
              setEditingPart(part);
              setIsAdjustingInvalid(false);
              setPartAdjustMode('location');
              setPartModalOpen(true);
            }}
            onApplySuggestedLocation={handleApplySuggestedLocation}
            onBatchApplySuggestedLocations={handleBatchApplySuggestedLocations}
            locationSpaceUndoHistory={locationSpaceUndoHistory}
            onBatchNormalizeLocationSpaces={handleBatchNormalizeLocationSpaces}
            onRevertLocationSpaceBatch={handleRevertLocationSpaceBatch}
            onRevertLocationSpaceItem={handleRevertLocationSpaceItem}
            onDismissLocationSpaceUndo={handleDismissLocationSpaceUndo}
            onRevertPartOverride={handleRevertPartOverride}
            onRefreshFormats={(summaryText) => {
              notify(summaryText);
              logActivity('settings', 'Cek Ulang Format', summaryText);
            }}
            onCheckLocation={(part) => {
              pushNavSnapshot('warehouse');
              setWarehouseSelectedZoneId(null);
              setWarehouseTestLoc('');
              setWarehouseTargetMachineCode(null);
              setWarehouseTargetPart(part);
              setView('warehouse');
              logActivity('navigation', 'Format ke Peta', `${part.kode} (${part.lokasi || '-'})`);
            }}
            onOverlayChange={registerOverlay}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (Thumb Zone) */}
      <nav
        aria-label="Navigasi utama"
        className="relative z-30 grid shrink-0 grid-cols-5 border-t border-slate-200 bg-white/95 pb-safe backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleMainNavClick(item.id)}
              className={`flex h-14 min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Offline Subtle Indicator (static, no pulsing dot) */}
      {!pwa.isOnline && (
        <div className="pointer-events-none fixed bottom-16 left-3 z-40 inline-flex items-center gap-1.5 rounded bg-slate-900/90 px-2.5 py-1 text-[11px] font-medium text-white shadow md:bottom-3">
          <WifiOff className="h-3.5 w-3.5 text-amber-400" />
          <span>Mode Offline</span>
        </div>
      )}

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-16 right-3 z-50 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-lg dark:bg-slate-100 dark:text-slate-900 md:bottom-4 md:right-4">
          {toast}
        </div>
      )}

      {/* Note: Clicking Lokasi Rak now opens the full Warehouse Map view directly with a Back button preserving Stock state */}

      {/* Add/Edit Part Modal */}
      <PartEditModal
        open={partModalOpen}
        initialPart={editingPart}
        existingParts={parts}
        isAdjustingInvalid={isAdjustingInvalid}
        adjustMode={partAdjustMode}
        machines={machines}
        colorRules={settings.colorRules}
        customLocationRules={settings.customLocationRules || []}
        onClose={() => {
          setPartModalOpen(false);
          setIsAdjustingInvalid(false);
          setPartAdjustMode(null);
        }}
        onSave={handleSavePart}
      />

      {/* Import / Export Modal */}
      <ImportExportModal
        open={ioModalOpen}
        initialTab={ioTab}
        allParts={parts}
        filteredParts={filteredParts}
        machines={machines}
        dimensionRefs={dimensionRefs}
        partOverrides={partOverrides}
        colorRules={settings.colorRules}
        isDark={isDark}
        lastUpdatedAt={meta.lastBulkUpdateAt}
        onClose={() => setIoModalOpen(false)}
        onCommitImport={handleCommitImport}
        onUpdateColorRules={(nextRules) => handleUpdateSettings({ colorRules: nextRules })}
      />

      {/* Local Offline P2P WebRTC Sync Modal */}
      <SyncModal
        open={syncModalOpen}
        parts={parts}
        machines={machines}
        dimensionRefs={dimensionRefs}
        partOverrides={partOverrides}
        settings={settings}
        meta={meta}
        onClose={() => setSyncModalOpen(false)}
        onApplySyncDiff={handleApplySyncDiff}
      />

      {/* In-app Delete Confirmation Modal */}
      {confirmDelete && (() => {
        const linkedPartsCount =
          confirmDelete.kind === 'machine'
            ? parts.filter((p) => p.machineCode === confirmDelete.code).length
            : 0;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi Hapus"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          >
            <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Konfirmasi Hapus
              </h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                {confirmDelete.kind === 'part'
                  ? `Hapus sparepart ${confirmDelete.item.kode} (${confirmDelete.item.namaBarang || 'tanpa nama'})?`
                  : `Hapus kode mesin ${confirmDelete.code}?`}
              </p>
              {confirmDelete.kind === 'machine' && linkedPartsCount > 0 && (
                <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                  Masih ada <strong>{linkedPartsCount.toLocaleString('id-ID')} sparepart</strong> yang merujuk ke mesin ini. Anda dapat memindahkannya ke <strong>UMUM</strong> agar tidak kehilangan relasi mesin.
                </p>
              )}
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                {confirmDelete.kind === 'machine' && linkedPartsCount > 0 && confirmDelete.code !== 'UMUM' ? (
                  <button
                    type="button"
                    onClick={() => executeDelete(true)}
                    className="rounded bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 cursor-pointer"
                  >
                    Hapus &amp; Pindah ke UMUM
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => executeDelete(false)}
                    className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* iOS Safari Install Guide */}
      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install di iPhone / iPad"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Install di iPhone / iPad
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              1. Ketuk tombol <strong>Share</strong> pada bilah Safari.
              <br />
              2. Gulir ke bawah lalu pilih <strong>Add to Home Screen</strong>.
              <br />
              3. Buka dari layar utama — seluruh aplikasi siap digunakan tanpa internet.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 h-10 w-full rounded-md bg-blue-600 text-xs font-medium text-white cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Import Change Log Modal */}
      <ImportLogModal
        open={importLogModalOpen}
        logs={importLogs}
        onClose={() => setImportLogModalOpen(false)}
        onDeleteLog={async (id) => {
          await deleteImportLog(id);
          setImportLogs((prev) => prev.filter((l) => l.id !== id));
          notify('Tab log impor dihapus.');
        }}
        onClearAllLogs={async () => {
          await clearImportLogs();
          setImportLogs([]);
          notify('Log perubahan impor dibersihkan.');
        }}
      />
    </div>
  );
}
