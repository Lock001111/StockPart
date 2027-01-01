import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronUp,
  ClipboardList,
  Database,
  Download,
  ExternalLink,
  History,
  Info,
  Laptop,
  Layers,
  MapPin,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Ruler,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { STANDARD_BEARING_REFS } from '../constants/bearingCatalog';
import { resolveBearingDisplayTypeName } from '../constants/bearingVariants';
import { ALL_STANDARD_REFS, STANDARD_CATALOG_SUMMARY } from '../constants/referenceCatalogs';
import {
  buildKeywordsWithPartName,
  buildPageSizeOptions,
  DEFAULT_COLOR_RULES,
  extractSynonymGroupTokens,
  formatSaldoId,
  formatTimestampId,
  isLightSwatch,
  normalizeHex6,
  syncDimensionKeywordsWithSynonyms,
} from '../constants/defaults';
import { formatBytesId, parseBackupFile } from '../lib/backup';
import {
  buildTemplateSamples,
  extractDisplayPartCode,
  formatTemplateSyntax,
  groupInvalidLocations,
  isSpaceOrDotOnlyDiff,
  isValidLocationFormat,
  matchCustomLocationRule,
  normalizeDashes,
  stripSpacesAndDotsLower,
  type SmartLocationGroup,
} from '../lib/codeParser';
import {
  classifyPartCategory,
  extractPartMetadata,
  findSimilarNameGroups,
  findStoreNotesInNames,
} from '../lib/partIntelligence';
import { getArchiveCountByType } from '../lib/archiveSearch';
import { sanitizeCsvCell } from '../lib/safeData';
import { getSafeHttpUrl, isValidOptionalHttpUrl } from '../lib/urlSafety';
import type {
  ActivityLogCategory,
  ActivityLogEntry,
  AppMeta,
  AppSettings,
  AutoBackupSettings,
  BackupSnapshot,
  ColorRule,
  CustomLocationRule,
  CustomLocationSegment,
  CustomLocationSegmentKind,
  CustomLocationSegmentRole,
  DimParamDef,
  DimParamInputType,
  DimTemplate,
  LocationSpaceUndoBatch,
  PartDimensionType,
  PartOverride,
  SavedDimensionRef,
  SearchSynonymGroup,
  SmartMatchMode,
  SparePart,
  SyncBundle,
  ThemeMode,
} from '../types';
import { IconBtn } from './IconBtn';

export type SettingTab =
  | 'dimensions'
  | 'refs'
  | 'formats'
  | 'changes'
  | 'appearance'
  | 'colors'
  | 'backup'
  | 'logs'
  | 'system';

const LOG_CATEGORY_LABELS: Record<ActivityLogCategory, string> = {
  crud: 'Perubahan Data',
  search: 'Pencarian',
  import_export: 'Impor/Ekspor',
  backup: 'Backup/Restore',
  sync: 'Sinkronisasi',
  settings: 'Setting',
  navigation: 'Navigasi',
  system: 'Sistem',
};

const LOG_CATEGORY_STYLES: Record<ActivityLogCategory, string> = {
  crud: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  search: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  import_export: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
  backup: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  sync: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300',
  settings: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  navigation: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300',
  system: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
};

interface SettingsViewProps {
  settings: AppSettings;
  meta: AppMeta;
  editMode: boolean;
  totalParts: number;
  totalMachines: number;
  totalRefs: number;
  allParts?: SparePart[];
  invalidParts?: { part: SparePart; reason: string }[];
  savedRefs: SavedDimensionRef[];
  partOverrides: PartOverride[];
  backups: BackupSnapshot[];
  activityLogs: ActivityLogEntry[];
  hasNonDefaultColors: boolean;
  requestedTab?: SettingTab | null;
  onClearRequestedTab?: () => void;
  persistedActiveTab?: SettingTab;
  onActiveTabChange?: (tab: SettingTab) => void;
  persistedFormatSubTab?: 'code' | 'location' | 'registered' | 'insights';
  onFormatSubTabChange?: (sub: 'code' | 'location' | 'registered' | 'insights') => void;
  persistedLocationViewMode?: 'grouped' | 'list';
  onLocationViewModeChange?: (mode: 'grouped' | 'list') => void;
  initialScrollTop?: number;
  onScrollTopChange?: (top: number) => void;
  locationSpaceUndoHistory?: LocationSpaceUndoBatch[];
  onBatchNormalizeLocationSpaces?: (
    items: { part: SparePart; suggestedLokasi: string }[],
    label: string,
  ) => Promise<void> | void;
  onRevertLocationSpaceBatch?: (batchId: string) => Promise<void> | void;
  onRevertLocationSpaceItem?: (batchId: string, partId: string) => Promise<void> | void;
  onDismissLocationSpaceUndo?: (batchId: string) => void;
  onRevertPartOverride?: (originalKode: string) => Promise<void> | void;
  onRefreshFormats?: (summaryText: string) => void;
  onBack?: () => void;
  backLabel?: string;
  pwaState: {
    isInstallable: boolean;
    isInstalled: boolean;
    isIOS: boolean;
    isOnline: boolean;
    swReady: boolean;
    install: () => Promise<boolean>;
  };
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetFromSeed: () => Promise<void>;
  onDownloadManualBackup: () => Promise<void>;
  onCreateSnapshotNow: () => Promise<void>;
  onRestoreBundle: (bundle: SyncBundle) => Promise<void>;
  onDownloadSnapshot: (snap: BackupSnapshot) => void;
  onDeleteSnapshot: (id: string) => Promise<void>;
  onDeleteOverride: (originalKode: string) => Promise<void>;
  onSaveRef: (ref: SavedDimensionRef) => Promise<void> | void;
  onDeleteRef: (id: string) => Promise<void> | void;
  onClearRefs: () => Promise<void> | void;
  onLoadBearingCatalog?: () => Promise<void> | void;
  onLoadAllStandardCatalogs?: () => Promise<void> | void;
  onClearActivityLogs: () => Promise<void>;
  onAdjustInvalidPart?: (part: SparePart) => void;
  onAdjustLocationPart?: (part: SparePart) => void;
  onApplySuggestedLocation?: (part: SparePart, suggestedLokasi: string) => Promise<void> | void;
  onBatchApplySuggestedLocations?: (
    items: { part: SparePart; suggestedLokasi: string }[],
  ) => Promise<void> | void;
  onCheckLocation?: (part: SparePart) => void;
  onOverlayChange?: (id: string, closer: (() => void) | null) => void;
}

const SETTING_TABS: {
  id: SettingTab;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'dimensions', label: 'Ukuran & Search', desc: 'Susunan & alias part', icon: Ruler },
  { id: 'refs', label: 'Arsip Dimensi', desc: 'Kelola referensi offline', icon: BookmarkCheck },
  { id: 'formats', label: 'Format Kode & Lokasi', desc: 'Cek & perbaiki format', icon: AlertTriangle },
  { id: 'changes', label: 'Catatan Penyesuaian', desc: 'Riwayat ubah & undo', icon: History },
  { id: 'appearance', label: 'Tampilan', desc: 'Tema & instalasi PWA', icon: Monitor },
  { id: 'colors', label: 'Warna Font', desc: 'Aturan warna teks stok', icon: Palette },
  { id: 'backup', label: 'Backup & Restore', desc: 'Otomatis & manual', icon: Archive },
  { id: 'logs', label: 'Log Aktivitas', desc: 'Riwayat lengkap aksi', icon: ClipboardList },
  { id: 'system', label: 'Data & Sistem', desc: 'Ringkasan & reset data', icon: Database },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  meta,
  editMode,
  totalParts,
  totalMachines,
  totalRefs,
  allParts = [],
  invalidParts = [],
  savedRefs,
  partOverrides,
  backups,
  activityLogs,
  hasNonDefaultColors,
  requestedTab = null,
  onClearRequestedTab,
  persistedActiveTab,
  onActiveTabChange,
  persistedFormatSubTab,
  onFormatSubTabChange,
  persistedLocationViewMode,
  onLocationViewModeChange,
  initialScrollTop = 0,
  onScrollTopChange,
  locationSpaceUndoHistory = [],
  onBatchNormalizeLocationSpaces,
  onRevertLocationSpaceBatch,
  onRevertLocationSpaceItem,
  onDismissLocationSpaceUndo,
  onRevertPartOverride,
  onRefreshFormats,
  onBack,
  backLabel,
  pwaState,
  onUpdateSettings,
  onResetFromSeed,
  onDownloadManualBackup,
  onCreateSnapshotNow,
  onRestoreBundle,
  onDownloadSnapshot,
  onDeleteSnapshot,
  onDeleteOverride,
  onSaveRef,
  onDeleteRef,
  onClearRefs,
  onLoadBearingCatalog,
  onLoadAllStandardCatalogs,
  onClearActivityLogs,
  onAdjustInvalidPart,
  onAdjustLocationPart,
  onApplySuggestedLocation,
  onBatchApplySuggestedLocations,
  onCheckLocation,
  onOverlayChange,
}) => {
  const [localActiveTab, setLocalActiveTab] = useState<SettingTab>(
    requestedTab || persistedActiveTab || 'dimensions',
  );
  const activeTab = persistedActiveTab !== undefined && !requestedTab ? persistedActiveTab : localActiveTab;
  const setActiveTab = (tab: SettingTab) => {
    setLocalActiveTab(tab);
    onActiveTabChange?.(tab);
  };
  const archiveCountByType = useMemo(
    () => getArchiveCountByType(settings.dimensionTypes, savedRefs),
    [settings.dimensionTypes, savedRefs],
  );
  const [expandedDimId, setExpandedDimId] = useState<string | null>(null);
  const [synSearch, setSynSearch] = useState('');
  const [synStatusFilter, setSynStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [synGroupFilter, setSynGroupFilter] = useState<string>('all');
  const [collapsedSynGroups, setCollapsedSynGroups] = useState<Record<string, boolean>>({
    seal_bearing: true,
    mech: true,
    piping: true,
    electric: true,
    custom: true,
  });
  const [dimSearch, setDimSearch] = useState('');
  const [dimCatFilter, setDimCatFilter] = useState<'all' | 'mechanical' | 'electrical' | 'custom'>('all');
  const [collapsedDimGroups, setCollapsedDimGroups] = useState<Record<string, boolean>>({
    mechanical: true,
    electrical: true,
    custom: true,
  });
  const [showColorNotice, setShowColorNotice] = useState(false);
  const [showRefsInfo, setShowRefsInfo] = useState(false);
  const [showFormatInfo, setShowFormatInfo] = useState(false);
  const [viewingFormatLocs, setViewingFormatLocs] = useState<{
    kind: 'builtin' | 'custom';
    id: string;
    title: string;
    subtitle: string;
  } | null>(null);
  const [viewingLocSearch, setViewingLocSearch] = useState('');
  const [viewingLocMode, setViewingLocMode] = useState<'unique' | 'parts'>('unique');

  // Format Kode & Lokasi state
  const [localFormatSubTab, setLocalFormatSubTab] = useState<
    'code' | 'location' | 'registered' | 'insights'
  >(persistedFormatSubTab || 'code');
  const formatSubTab = persistedFormatSubTab !== undefined ? persistedFormatSubTab : localFormatSubTab;
  const setFormatSubTab = (sub: 'code' | 'location' | 'registered' | 'insights') => {
    setLocalFormatSubTab(sub);
    onFormatSubTabChange?.(sub);
  };
  const [insightMode, setInsightMode] = useState<'categories' | 'meta' | 'similar' | 'store'>('categories');
  const [formatSearch, setFormatSearch] = useState('');
  const [locationKindFilter, setLocationKindFilter] = useState<string>('all');
  const [includeEmptyLocations, setIncludeEmptyLocations] = useState(false);
  const [formatPage, setFormatPage] = useState(1);
  const [formatPageSize, setFormatPageSize] = useState<number>(settings.defaultPageSize || 25);
  const [formatScanTick, setFormatScanTick] = useState(0);
  const [batchFixingLocations, setBatchFixingLocations] = useState(false);
  const [fixingSpaceKey, setFixingSpaceKey] = useState<string | null>(null);
  const [expandedBuiltinFormatId, setExpandedBuiltinFormatId] = useState<string | null>(null);
  const [expandedCustomRuleIds, setExpandedCustomRuleIds] = useState<Record<string, boolean>>({});
  const [changesSearch, setChangesSearch] = useState('');
  const [changesFilter, setChangesFilter] = useState<'all' | 'space_dot' | 'manual'>('all');
  const [changesPage, setChangesPage] = useState(1);
  const [changesPageSize, setChangesPageSize] = useState<number>(settings.defaultPageSize || 25);
  const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});
  const [localLocationViewMode, setLocalLocationViewMode] = useState<'grouped' | 'list'>(
    persistedLocationViewMode || 'grouped',
  );
  const locationViewMode =
    persistedLocationViewMode !== undefined ? persistedLocationViewMode : localLocationViewMode;
  const setLocationViewMode = (mode: 'grouped' | 'list') => {
    setLocalLocationViewMode(mode);
    onLocationViewModeChange?.(mode);
  };
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({});
  const [ruleFormOpen, setRuleFormOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleError, setRuleError] = useState('');
  type SegmentDraft = {
    id: string;
    kind: CustomLocationSegmentKind;
    value: string;
    startFrom: string;
    maxValue: string;
    optionsText: string;
    role: CustomLocationSegmentRole;
    optional: boolean;
  };
  const makeSegmentDraft = (
    kind: CustomLocationSegmentKind,
    overrides?: Partial<SegmentDraft>,
  ): SegmentDraft => ({
    id: `seg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    kind,
    value: '',
    startFrom: '1',
    maxValue: '',
    optionsText: '',
    role: kind === 'number' ? 'tier' : 'none',
    optional: false,
    ...overrides,
  });
  const draftsToSegments = (drafts: SegmentDraft[]): CustomLocationSegment[] =>
    drafts.map((d) => {
      if (d.kind === 'text') {
        return {
          id: d.id,
          kind: 'text',
          value: d.value.trim(),
          optional: d.optional || undefined,
        };
      }
      if (d.kind === 'number') {
        const startParsed = Number.parseInt(d.startFrom, 10);
        const startFrom = Number.isFinite(startParsed) && startParsed >= 0 ? startParsed : 1;
        const maxParsed = Number.parseInt(d.maxValue, 10);
        const maxValue = Number.isFinite(maxParsed) && maxParsed >= startFrom ? maxParsed : undefined;
        return {
          id: d.id,
          kind: 'number',
          startFrom,
          maxValue,
          role: d.role,
          optional: d.optional || undefined,
        };
      }
      const options = d.optionsText
        .split(/[,|;]/)
        .map((o) => o.trim())
        .filter(Boolean);
      return {
        id: d.id,
        kind: 'choice',
        options,
        role: d.role,
        optional: d.optional || undefined,
      };
    });
  const segmentsToDrafts = (segs: CustomLocationSegment[] = []): SegmentDraft[] =>
    segs.map((s) => ({
      id: s.id || `seg_${Math.random().toString(36).slice(2, 8)}`,
      kind: s.kind,
      value: s.value || '',
      startFrom: s.startFrom !== undefined ? String(s.startFrom) : '1',
      maxValue: s.maxValue !== undefined ? String(s.maxValue) : '',
      optionsText: (s.options || []).join(', '),
      role: s.role || (s.kind === 'number' ? 'tier' : 'none'),
      optional: !!s.optional,
    }));

  const [ruleDraft, setRuleDraft] = useState<{
    mode: 'simple' | 'template';
    name: string;
    matchType: 'contains' | 'prefix';
    patternsText: string;
    rackArea: string;
    parseOrder: 'auto' | 'tier-box' | 'box-tier';
    defaultBox: string;
    defaultTier: string;
    segments: SegmentDraft[];
  }>({
    mode: 'template',
    name: '',
    matchType: 'contains',
    patternsText: '',
    rackArea: '',
    parseOrder: 'auto',
    defaultBox: '',
    defaultTier: '',
    segments: [
      makeSegmentDraft('text', { value: '' }),
      makeSegmentDraft('number', { startFrom: '1', role: 'tier' }),
    ],
  });

  // Activity Log filters + pagination (#12)
  const [logSearch, setLogSearch] = useState('');
  const [logCategory, setLogCategory] = useState<'all' | ActivityLogCategory>('all');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [logDateTo, setLogDateTo] = useState('');
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState<number>(settings.defaultPageSize || 25);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const logScrollRef = useRef<HTMLDivElement | null>(null);
  const formatTableScrollRef = useRef<HTMLDivElement | null>(null);
  const formatGroupedScrollRef = useRef<HTMLDivElement | null>(null);
  const changesScrollRef = useRef<HTMLDivElement | null>(null);
  const prevLogPageRef = useRef(logPage);
  const prevFormatPageRef = useRef(formatPage);
  const prevChangesPageRef = useRef(changesPage);
  const didRestoreScrollRef = useRef(false);

  useEffect(() => {
    const def = settings.defaultPageSize || 25;
    setFormatPageSize(def);
    setLogPageSize(def);
    setChangesPageSize(def);
  }, [settings.defaultPageSize]);

  useEffect(() => {
    if (didRestoreScrollRef.current) return;
    if (initialScrollTop > 0) {
      const id = window.requestAnimationFrame(() => {
        if (mainScrollRef.current) {
          mainScrollRef.current.scrollTop = initialScrollTop;
        }
      });
      didRestoreScrollRef.current = true;
      return () => window.cancelAnimationFrame(id);
    }
    didRestoreScrollRef.current = true;
  }, [initialScrollTop]);

  // Reset scroll ONLY inside the paginated log container (never the outer main page)
  useEffect(() => {
    if (prevLogPageRef.current !== logPage) {
      prevLogPageRef.current = logPage;
      if (logScrollRef.current) logScrollRef.current.scrollTop = 0;
    }
  }, [logPage]);

  // Reset scroll ONLY inside the paginated format table container (never the outer main page)
  useEffect(() => {
    if (prevFormatPageRef.current !== formatPage) {
      prevFormatPageRef.current = formatPage;
      if (formatTableScrollRef.current) formatTableScrollRef.current.scrollTop = 0;
    }
  }, [formatPage]);

  // Reset scroll ONLY inside the paginated Catatan Penyesuaian container (never the outer main page)
  useEffect(() => {
    if (prevChangesPageRef.current !== changesPage) {
      prevChangesPageRef.current = changesPage;
      if (changesScrollRef.current) changesScrollRef.current.scrollTop = 0;
    }
  }, [changesPage]);

  // Reset Catatan Penyesuaian page to 1 when search/filter changes
  useEffect(() => {
    setChangesPage(1);
  }, [changesSearch, changesFilter]);

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab);
      if (requestedTab === 'formats' && invalidParts.length === 0) {
        setFormatSubTab('location');
      }
      onClearRequestedTab?.();
    }
  }, [requestedTab, onClearRequestedTab, invalidParts.length]);

  // Offline dimension reference archive manager state
  const [refTypeFilter, setRefTypeFilter] = useState<string>('');
  const [refSort, setRefSort] = useState<'title-asc' | 'title-desc' | 'id-asc' | 'newest'>('title-asc');
  const [refSearch, setRefSearch] = useState('');
  const [confirmClearRefs, setConfirmClearRefs] = useState(false);
  const [editingRefId, setEditingRefId] = useState<string | null>(null);
  const [newRefUrlErr, setNewRefUrlErr] = useState('');
  const [editRefUrlErr, setEditRefUrlErr] = useState('');
  const [editRefDraft, setEditRefDraft] = useState<{
    referenceTitle: string;
    referenceUrl: string;
    notes: string;
    valuesText: string;
    specValuesText: string;
    searchCodesText: string;
  }>({
    referenceTitle: '',
    referenceUrl: '',
    notes: '',
    valuesText: '',
    specValuesText: '',
    searchCodesText: '',
  });
  const [newRefDraft, setNewRefDraft] = useState<{
    partTypeId: string;
    queryKey: string;
    referenceTitle: string;
    referenceUrl: string;
    notes: string;
    valuesText: string;
    specValuesText: string;
    searchCodesText: string;
  }>({
    partTypeId: settings.dimensionTypes[0]?.id || '',
    queryKey: '',
    referenceTitle: '',
    referenceUrl: '',
    notes: '',
    valuesText: '',
    specValuesText: '',
    searchCodesText: '',
  });

  useEffect(() => {
    if (!onOverlayChange) return;
    if (showColorNotice) onOverlayChange('settings-color-notice', () => setShowColorNotice(false));
    else onOverlayChange('settings-color-notice', null);
    return () => onOverlayChange('settings-color-notice', null);
  }, [showColorNotice, onOverlayChange]);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (showRefsInfo) onOverlayChange('settings-refs-info', () => setShowRefsInfo(false));
    else onOverlayChange('settings-refs-info', null);
    return () => onOverlayChange('settings-refs-info', null);
  }, [showRefsInfo, onOverlayChange]);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (showFormatInfo) onOverlayChange('settings-format-info', () => setShowFormatInfo(false));
    else onOverlayChange('settings-format-info', null);
    return () => onOverlayChange('settings-format-info', null);
  }, [showFormatInfo, onOverlayChange]);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (viewingFormatLocs) {
      onOverlayChange('settings-format-locations', () => setViewingFormatLocs(null));
    } else {
      onOverlayChange('settings-format-locations', null);
    }
    return () => onOverlayChange('settings-format-locations', null);
  }, [viewingFormatLocs, onOverlayChange]);

  const customLocationRules = settings.customLocationRules || [];

  const overrideByAnyKode = useMemo(() => {
    const map = new Map<string, PartOverride>();
    for (const ov of partOverrides) {
      if (ov.originalKode?.trim()) map.set(ov.originalKode.trim(), ov);
      if (ov.adjustedKode?.trim()) map.set(ov.adjustedKode.trim(), ov);
    }
    return map;
  }, [partOverrides]);

  const invalidLocationsAll = useMemo(() => {
    const out: {
      part: SparePart;
      reason: string;
      suggested?: string;
      isEmpty?: boolean;
    }[] = [];
    for (const p of allParts) {
      const check = isValidLocationFormat(p.lokasi, customLocationRules);
      if (!check.valid) {
        if (!check.isEmpty) {
          const ov = overrideByAnyKode.get(p.kode.trim());
          if (ov?.adjustedLokasi?.trim() && ov.adjustedLokasi.trim() === p.lokasi.trim()) {
            continue;
          }
        }
        out.push({
          part: p,
          reason: check.reason || 'Format lokasi tidak sesuai standar',
          suggested: check.suggested,
          isEmpty: check.isEmpty,
        });
      }
    }
    return out;
  }, [allParts, customLocationRules, overrideByAnyKode, formatScanTick]);

  const nonEmptyInvalidLocations = useMemo(
    () => invalidLocationsAll.filter((x) => !x.isEmpty),
    [invalidLocationsAll],
  );
  const emptyLocationCount = invalidLocationsAll.length - nonEmptyInvalidLocations.length;
  const fixableLocations = useMemo(
    () =>
      nonEmptyInvalidLocations
        .filter((x) => !!x.suggested)
        .map((x) => ({ part: x.part, suggestedLokasi: x.suggested! })),
    [nonEmptyInvalidLocations],
  );

  const smartLocationGroups = useMemo(
    () => groupInvalidLocations(nonEmptyInvalidLocations),
    [nonEmptyInvalidLocations],
  );

  // Detect space AND dot-only location differences (e.g. "A1 - 3.4" vs "A.1 - 3.4", "NO 12" vs "NO. 12")
  const { groupSpaceFixesMap, allSpaceFixes } = useMemo(() => {
    const suggestedByPartId = new Map<string, string>();
    for (const x of nonEmptyInvalidLocations) {
      if (x.suggested && isSpaceOrDotOnlyDiff(x.part.lokasi, x.suggested)) {
        suggestedByPartId.set(x.part.id, x.suggested);
      }
    }

    const byGroup = new Map<string, { part: SparePart; suggestedLokasi: string }[]>();
    const allMap = new Map<string, { part: SparePart; suggestedLokasi: string }>();

    for (const x of nonEmptyInvalidLocations) {
      const sug = suggestedByPartId.get(x.part.id);
      if (sug) {
        allMap.set(x.part.id, { part: x.part, suggestedLokasi: sug });
      }
    }

    for (const group of smartLocationGroups) {
      const buckets = new Map<string, { text: string; count: number }[]>();
      for (const v of group.variants) {
        const key = stripSpacesAndDotsLower(v.text);
        const list = buckets.get(key) || [];
        list.push(v);
        buckets.set(key, list);
      }

      const canonicalByKey = new Map<string, string>();
      for (const [key, variants] of buckets.entries()) {
        if (variants.length < 2) continue;
        // Prefer a valid-format variant, otherwise most frequent, tie-break single-spaced normalized form
        const validOne = variants.find((v) => isValidLocationFormat(v.text, customLocationRules).valid);
        if (validOne) {
          canonicalByKey.set(key, validOne.text.trim());
        } else {
          const sorted = [...variants].sort((a, b) => b.count - a.count || a.text.length - b.text.length);
          const singleSpaced = normalizeDashes(sorted[0].text).replace(/\s+/g, ' ').trim();
          canonicalByKey.set(key, singleSpaced);
        }
      }

      const fixesForGroup: { part: SparePart; suggestedLokasi: string }[] = [];
      for (const part of group.parts) {
        const curLoc = (part.lokasi || '').trim();
        if (!curLoc) continue;
        const stdSug = suggestedByPartId.get(part.id);
        const key = stripSpacesAndDotsLower(curLoc);
        const target = stdSug || canonicalByKey.get(key);
        if (target && target !== curLoc && isSpaceOrDotOnlyDiff(curLoc, target)) {
          fixesForGroup.push({ part, suggestedLokasi: target });
          if (!allMap.has(part.id)) {
            allMap.set(part.id, { part, suggestedLokasi: target });
          }
        }
      }
      if (fixesForGroup.length > 0) {
        byGroup.set(group.id, fixesForGroup);
      }
    }

    return {
      groupSpaceFixesMap: byGroup,
      allSpaceFixes: Array.from(allMap.values()),
    };
  }, [nonEmptyInvalidLocations, smartLocationGroups, customLocationRules]);

  // Detect deterministic suggested fixes per Smart Group (for 'Typo Format Standar' quick-apply button)
  const groupTypoFixesMap = useMemo(() => {
    const sugById = new Map<string, string>();
    for (const x of nonEmptyInvalidLocations) {
      if (x.suggested && x.suggested.trim() !== x.part.lokasi.trim()) {
        sugById.set(x.part.id, x.suggested.trim());
      }
    }
    const map = new Map<string, { part: SparePart; suggestedLokasi: string }[]>();
    for (const group of smartLocationGroups) {
      if (group.kindLabel !== 'Typo Format Standar') continue;
      const items: { part: SparePart; suggestedLokasi: string }[] = [];
      for (const p of group.parts) {
        const sug = sugById.get(p.id);
        if (sug) items.push({ part: p, suggestedLokasi: sug });
      }
      if (items.length > 0) map.set(group.id, items);
    }
    return map;
  }, [nonEmptyInvalidLocations, smartLocationGroups]);

  // Group-kind filter options derived from active smartLocationGroups
  const locationKindOptions = useMemo(() => {
    const counts = new Map<string, { kindLabel: string; groupCount: number; partCount: number }>();
    for (const g of smartLocationGroups) {
      const cur = counts.get(g.kindLabel) || { kindLabel: g.kindLabel, groupCount: 0, partCount: 0 };
      cur.groupCount += 1;
      cur.partCount += g.totalParts;
      counts.set(g.kindLabel, cur);
    }
    return Array.from(counts.values()).sort((a, b) => b.partCount - a.partCount);
  }, [smartLocationGroups]);

  // Built-in standard rack formats + live match counts in stock
  const builtinFormatStats = useMemo(() => {
    let rackBox = 0;
    let fullTier = 0;
    let areaBox = 0;
    let stackedPos = 0;
    for (const p of allParts) {
      const raw = normalizeDashes((p.lokasi || '').trim()).replace(/\s+/g, ' ');
      if (!raw) continue;
      if (/\b(?:atas|bawah)\b/i.test(raw)) stackedPos++;
      if (/^(?:[IVX]+|[A-Z]{1,2})\.\d+\s*-\s*\d+\.\d+/i.test(raw)) rackBox++;
      else if (/^(?:[IVX]+|[A-Z]{1,2})\.\d+\s*-\s*\d+(?:\s|$)/i.test(raw)) fullTier++;
      else if (/^(?:[IVX]+|[A-Z]{1,2})\s*-\s*(?:[A-Z]|\d+)\.\d+/i.test(raw)) areaBox++;
    }
    return { rackBox, fullTier, areaBox, stackedPos };
  }, [allParts]);

  const viewingFormatMatches = useMemo(() => {
    if (!viewingFormatLocs) {
      return {
        parts: [] as SparePart[],
        uniqueLocs: [] as { lokasi: string; count: number; sampleNames: string[] }[],
      };
    }
    let matched: SparePart[] = [];
    if (viewingFormatLocs.kind === 'custom') {
      const rule = customLocationRules.find((r) => r.id === viewingFormatLocs.id);
      if (rule) {
        const activeRule: CustomLocationRule = { ...rule, enabled: true };
        matched = allParts.filter(
          (p) => p.lokasi.trim() && !!matchCustomLocationRule(p.lokasi, [activeRule]),
        );
      }
    } else {
      matched = allParts.filter((p) => {
        const raw = normalizeDashes((p.lokasi || '').trim()).replace(/\s+/g, ' ');
        if (!raw) return false;
        if (viewingFormatLocs.id === 'stacked-pos') {
          return /\b(?:atas|bawah)\b/i.test(raw);
        }
        if (viewingFormatLocs.id === 'rack-box') {
          return /^(?:[IVX]+|[A-Z]{1,2})\.\d+\s*-\s*\d+\.\d+/i.test(raw);
        }
        if (viewingFormatLocs.id === 'full-tier') {
          return (
            !/^(?:[IVX]+|[A-Z]{1,2})\.\d+\s*-\s*\d+\.\d+/i.test(raw) &&
            /^(?:[IVX]+|[A-Z]{1,2})\.\d+\s*-\s*\d+(?:\s|$)/i.test(raw)
          );
        }
        if (viewingFormatLocs.id === 'area-romawi') {
          return (
            !/^(?:[IVX]+|[A-Z]{1,2})\.\d+\s*-\s*\d+/i.test(raw) &&
            /^(?:[IVX]+|[A-Z]{1,2})\s*-\s*(?:[A-Z]|\d+)\.\d+/i.test(raw)
          );
        }
        return false;
      });
    }

    const q = viewingLocSearch.trim().toLowerCase();
    const filteredParts = q
      ? matched.filter((p) =>
          `${p.lokasi} ${p.kode} ${p.namaBarang}`.toLowerCase().includes(q),
        )
      : matched;

    const bucket = new Map<string, { lokasi: string; count: number; sampleNames: string[] }>();
    for (const p of filteredParts) {
      const cleanLoc = normalizeDashes((p.lokasi || '').trim()).replace(/\s+/g, ' ');
      const key = cleanLoc.toLowerCase();
      const prev = bucket.get(key) || { lokasi: cleanLoc, count: 0, sampleNames: [] };
      prev.count += 1;
      if (prev.sampleNames.length < 2 && p.namaBarang && !prev.sampleNames.includes(p.namaBarang)) {
        prev.sampleNames.push(p.namaBarang);
      }
      bucket.set(key, prev);
    }

    const uniqueLocs = Array.from(bucket.values()).sort((a, b) =>
      a.lokasi.localeCompare(b.lokasi, 'id', { numeric: true }),
    );
    return { parts: filteredParts, uniqueLocs };
  }, [viewingFormatLocs, viewingLocSearch, allParts, customLocationRules]);

  const selectedGroup = useMemo(
    () => (selectedGroupId ? smartLocationGroups.find((g) => g.id === selectedGroupId) || null : null),
    [selectedGroupId, smartLocationGroups],
  );

  const filteredSmartGroups = useMemo(() => {
    const q = formatSearch.trim().toLowerCase();
    return smartLocationGroups.filter((g) => {
      if (locationKindFilter !== 'all' && g.kindLabel !== locationKindFilter) return false;
      if (!q) return true;
      return (
        g.label.toLowerCase().includes(q) ||
        g.kindLabel.toLowerCase().includes(q) ||
        g.suggestedRule.rackArea.toLowerCase().includes(q) ||
        g.variants.some((v) => v.text.toLowerCase().includes(q))
      );
    });
  }, [smartLocationGroups, formatSearch, locationKindFilter]);

  const ruleMatchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (customLocationRules.length === 0) return counts;
    for (const r of customLocationRules) counts.set(r.id, 0);
    for (const p of allParts) {
      if (!p.lokasi.trim()) continue;
      const hit = matchCustomLocationRule(p.lokasi, customLocationRules);
      if (hit) counts.set(hit.rule.id, (counts.get(hit.rule.id) || 0) + 1);
    }
    return counts;
  }, [allParts, customLocationRules]);

  const ruleDraftPreview = useMemo(() => {
    const empty = { count: 0, samples: [] as string[], syntax: '', sampleExamples: [] as string[] };
    const defBox = Number.parseInt(ruleDraft.defaultBox, 10);
    const defTier = Number.parseInt(ruleDraft.defaultTier, 10);

    let tempRule: CustomLocationRule | null = null;
    let syntax = '';
    let sampleExamples: string[] = [];

    if (ruleDraft.mode === 'template') {
      const segs = draftsToSegments(ruleDraft.segments);
      const validSegs = segs.filter((s) =>
        s.kind === 'text' ? !!s.value : s.kind === 'choice' ? (s.options?.length || 0) > 0 : true,
      );
      if (validSegs.length === 0) return empty;
      syntax = formatTemplateSyntax(segs);
      sampleExamples = buildTemplateSamples(segs);
      tempRule = {
        id: 'preview',
        name: ruleDraft.name || 'Preview',
        mode: 'template',
        segments: segs,
        matchType: 'contains',
        patterns: [],
        rackArea: ruleDraft.rackArea || 'KUSTOM',
        defaultBox: Number.isFinite(defBox) && defBox > 0 ? defBox : undefined,
        defaultTier: Number.isFinite(defTier) && defTier > 0 ? defTier : undefined,
        enabled: true,
        createdAt: new Date().toISOString(),
      };
    } else {
      const patterns = ruleDraft.patternsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (patterns.length === 0) return empty;
      tempRule = {
        id: 'preview',
        name: ruleDraft.name || 'Preview',
        mode: 'simple',
        matchType: ruleDraft.matchType,
        patterns,
        rackArea: ruleDraft.rackArea || 'KUSTOM',
        parseOrder: ruleDraft.parseOrder,
        defaultBox: Number.isFinite(defBox) && defBox > 0 ? defBox : undefined,
        defaultTier: Number.isFinite(defTier) && defTier > 0 ? defTier : undefined,
        enabled: true,
        createdAt: new Date().toISOString(),
      };
    }

    let c = 0;
    const samples: string[] = [];
    for (const p of allParts) {
      const loc = p.lokasi.trim();
      if (!loc) continue;
      if (matchCustomLocationRule(loc, [tempRule])) {
        c++;
        if (samples.length < 4 && !samples.includes(loc)) {
          samples.push(loc);
        }
      }
    }
    return { count: c, samples, syntax, sampleExamples };
  }, [allParts, ruleDraft]);

  const applyTemplatePreset = (preset: 'saft-no' | 'almari-choice') => {
    setRuleError('');
    if (preset === 'saft-no') {
      setRuleDraft((prev) => ({
        ...prev,
        mode: 'template',
        name: prev.name.trim() ? prev.name : 'Rak Dalam Saft',
        rackArea: prev.rackArea.trim() ? prev.rackArea : 'RAKSAFT',
        segments: [
          makeSegmentDraft('text', { value: 'Rak Dalam Saft' }),
          makeSegmentDraft('number', { startFrom: '1', role: 'tier' }),
          makeSegmentDraft('text', { value: 'No.' }),
          makeSegmentDraft('number', { startFrom: '1', role: 'box' }),
        ],
      }));
    } else {
      setRuleDraft((prev) => ({
        ...prev,
        mode: 'template',
        name: prev.name.trim() ? prev.name : 'Almari Kaca',
        rackArea: prev.rackArea.trim() ? prev.rackArea : 'ALMARIKACA',
        segments: [
          makeSegmentDraft('text', { value: 'Almari Kaca' }),
          makeSegmentDraft('choice', { optionsText: 'Kanan, Kiri', role: 'box' }),
          makeSegmentDraft('choice', { optionsText: 'Atas, Bawah', role: 'tier' }),
        ],
      }));
    }
  };

  const addDraftSegment = (kind: CustomLocationSegmentKind) => {
    setRuleDraft((prev) => ({
      ...prev,
      segments: [...prev.segments, makeSegmentDraft(kind)],
    }));
  };

  const updateDraftSegment = (id: string, patch: Partial<SegmentDraft>) => {
    setRuleDraft((prev) => ({
      ...prev,
      segments: prev.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const moveDraftSegment = (idx: number, dir: -1 | 1) => {
    setRuleDraft((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.segments.length) return prev;
      const copy = [...prev.segments];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, segments: copy };
    });
  };

  const removeDraftSegment = (id: string) => {
    setRuleDraft((prev) => ({
      ...prev,
      segments: prev.segments.filter((s) => s.id !== id),
    }));
  };

  const openNewRuleForm = () => {
    setEditingRuleId(null);
    setRuleError('');
    setRuleDraft({
      mode: 'template',
      name: '',
      matchType: 'contains',
      patternsText: '',
      rackArea: '',
      parseOrder: 'auto',
      defaultBox: '',
      defaultTier: '',
      segments: [
        makeSegmentDraft('text', { value: '' }),
        makeSegmentDraft('number', { startFrom: '1', role: 'tier' }),
      ],
    });
    setRuleFormOpen(true);
  };

  const openRegisterFromGroup = (group: SmartLocationGroup) => {
    setEditingRuleId(null);
    setRuleError('');
    const starterText = group.suggestedRule.patterns[0] || group.label || '';
    setRuleDraft({
      mode: 'simple',
      name: group.suggestedRule.name,
      matchType: group.suggestedRule.matchType,
      patternsText: group.suggestedRule.patterns.join(', '),
      rackArea: group.suggestedRule.rackArea,
      parseOrder: group.suggestedRule.parseOrder,
      defaultBox: '',
      defaultTier: '',
      segments: [
        makeSegmentDraft('text', { value: starterText }),
        makeSegmentDraft('number', { startFrom: '1', role: 'tier' }),
      ],
    });
    setRuleFormOpen(true);
  };

  const openEditRuleForm = (rule: CustomLocationRule) => {
    setEditingRuleId(rule.id);
    setRuleError('');
    const mode: 'simple' | 'template' = rule.mode === 'template' ? 'template' : 'simple';
    const segDrafts =
      rule.segments && rule.segments.length > 0
        ? segmentsToDrafts(rule.segments)
        : [
            makeSegmentDraft('text', { value: rule.patterns[0] || rule.name }),
            makeSegmentDraft('number', { startFrom: '1', role: 'tier' }),
          ];
    setRuleDraft({
      mode,
      name: rule.name,
      matchType: rule.matchType,
      patternsText: rule.patterns.join(', '),
      rackArea: rule.rackArea,
      parseOrder: rule.parseOrder || 'auto',
      defaultBox: rule.defaultBox ? String(rule.defaultBox) : '',
      defaultTier: rule.defaultTier ? String(rule.defaultTier) : '',
      segments: segDrafts,
    });
    setRuleFormOpen(true);
  };

  const handleSaveCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = ruleDraft.name.trim();
    const cleanArea = ruleDraft.rackArea
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '');
    if (!cleanName) {
      setRuleError('Nama format lokasi wajib diisi.');
      return;
    }
    if (!cleanArea) {
      setRuleError('Kode Area/Rak di peta wajib diisi (mis. RAKSAFT, ALMARIKACA, AL).');
      return;
    }

    const defBox = Number.parseInt(ruleDraft.defaultBox, 10);
    const defTier = Number.parseInt(ruleDraft.defaultTier, 10);
    const existingRule = editingRuleId
      ? customLocationRules.find((r) => r.id === editingRuleId)
      : undefined;

    let nextRule: CustomLocationRule;

    if (ruleDraft.mode === 'template') {
      const segs = draftsToSegments(ruleDraft.segments);
      if (segs.length === 0) {
        setRuleError('Tambahkan minimal 1 bagian (teks, urutan angka, atau pilihan kustom).');
        return;
      }
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.kind === 'text' && !s.value) {
          setRuleError(`Bagian #${i + 1} (Teks) tidak boleh kosong.`);
          return;
        }
        if (s.kind === 'choice' && (!s.options || s.options.length === 0)) {
          setRuleError(`Bagian #${i + 1} (Pilihan Kustom) minimal harus berisi 1 pilihan.`);
          return;
        }
      }
      const firstText = segs.find((s) => s.kind === 'text' && s.value)?.value;
      nextRule = {
        id: editingRuleId || `locrule_${Date.now()}`,
        name: cleanName,
        mode: 'template',
        segments: segs,
        matchType: 'prefix',
        patterns: firstText ? [firstText] : [cleanName],
        rackArea: cleanArea,
        parseOrder: 'auto',
        defaultBox: Number.isFinite(defBox) && defBox > 0 ? defBox : undefined,
        defaultTier: Number.isFinite(defTier) && defTier > 0 ? defTier : undefined,
        enabled: existingRule ? existingRule.enabled : true,
        createdAt: existingRule?.createdAt || new Date().toISOString(),
      };
    } else {
      const patterns = ruleDraft.patternsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (patterns.length === 0) {
        setRuleError('Minimal isi 1 pola teks / awalan yang dikenali.');
        return;
      }
      nextRule = {
        id: editingRuleId || `locrule_${Date.now()}`,
        name: cleanName,
        mode: 'simple',
        matchType: ruleDraft.matchType,
        patterns,
        rackArea: cleanArea,
        parseOrder: ruleDraft.parseOrder,
        defaultBox: Number.isFinite(defBox) && defBox > 0 ? defBox : undefined,
        defaultTier: Number.isFinite(defTier) && defTier > 0 ? defTier : undefined,
        enabled: existingRule ? existingRule.enabled : true,
        createdAt: existingRule?.createdAt || new Date().toISOString(),
      };
    }

    const nextRules = editingRuleId
      ? customLocationRules.map((r) => (r.id === editingRuleId ? nextRule : r))
      : [...customLocationRules, nextRule];
    onUpdateSettings({ customLocationRules: nextRules });
    setRuleFormOpen(false);
    setEditingRuleId(null);
    setRuleError('');
  };

  const handleToggleCustomRule = (id: string) => {
    onUpdateSettings({
      customLocationRules: customLocationRules.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r,
      ),
    });
  };

  const handleDeleteCustomRule = (id: string) => {
    onUpdateSettings({
      customLocationRules: customLocationRules.filter((r) => r.id !== id),
    });
    if (editingRuleId === id) {
      setRuleFormOpen(false);
      setEditingRuleId(null);
    }
  };

  const filteredFormatCodes = useMemo(() => {
    const q = formatSearch.trim().toLowerCase();
    if (!q) return invalidParts;
    return invalidParts.filter(({ part, reason }) =>
      `${part.kode} ${part.namaBarang} ${part.lokasi} ${reason}`.toLowerCase().includes(q),
    );
  }, [invalidParts, formatSearch]);

  const filteredFormatLocations = useMemo(() => {
    let base = includeEmptyLocations ? invalidLocationsAll : nonEmptyInvalidLocations;
    if (selectedGroup) {
      const idSet = new Set(selectedGroup.parts.map((p) => p.id));
      base = base.filter((x) => idSet.has(x.part.id));
    } else if (locationKindFilter !== 'all') {
      const idSet = new Set<string>();
      for (const g of smartLocationGroups) {
        if (g.kindLabel === locationKindFilter) {
          for (const p of g.parts) idSet.add(p.id);
        }
      }
      base = base.filter((x) => idSet.has(x.part.id));
    }
    const q = formatSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(({ part, reason, suggested }) =>
      `${part.kode} ${part.namaBarang} ${part.lokasi} ${reason} ${suggested || ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [
    includeEmptyLocations,
    invalidLocationsAll,
    nonEmptyInvalidLocations,
    selectedGroup,
    locationKindFilter,
    smartLocationGroups,
    formatSearch,
  ]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    const fromMs = logDateFrom ? new Date(`${logDateFrom}T00:00:00`).getTime() : null;
    const toMs = logDateTo ? new Date(`${logDateTo}T23:59:59.999`).getTime() : null;
    return activityLogs.filter((entry) => {
      if (logCategory !== 'all' && entry.category !== logCategory) return false;
      if (fromMs !== null || toMs !== null) {
        const ts = new Date(entry.timestamp).getTime();
        if (fromMs !== null && ts < fromMs) return false;
        if (toMs !== null && ts > toMs) return false;
      }
      if (!q) return true;
      return `${entry.action} ${entry.summary} ${entry.details || ''} ${LOG_CATEGORY_LABELS[entry.category]}`
        .toLowerCase()
        .includes(q);
    });
  }, [activityLogs, logSearch, logCategory, logDateFrom, logDateTo]);

  // Reset log pagination to page 1 when filters change
  useEffect(() => {
    setLogPage(1);
  }, [logSearch, logCategory, logDateFrom, logDateTo]);

  // Reset format pagination when switching sub-tab, empty toggle, group, kind filter, or search
  useEffect(() => {
    setFormatPage(1);
  }, [formatSubTab, formatSearch, includeEmptyLocations, selectedGroupId, locationViewMode, locationKindFilter]);

  const logTotal = filteredLogs.length;
  const logPageSizeOptions = useMemo(() => buildPageSizeOptions(logTotal), [logTotal]);
  const effectiveLogPageSize = logPageSize >= logTotal && logTotal > 0 ? logTotal : logPageSize;
  const logTotalPages = Math.max(1, Math.ceil(logTotal / Math.max(1, effectiveLogPageSize)));
  const safeLogPage = Math.min(Math.max(1, logPage), logTotalPages);
  const logStartIdx = (safeLogPage - 1) * effectiveLogPageSize;
  const visibleLogs = useMemo(
    () => filteredLogs.slice(logStartIdx, logStartIdx + effectiveLogPageSize),
    [filteredLogs, logStartIdx, effectiveLogPageSize],
  );

  const exportLogsCsv = () => {
    const header = ['Waktu', 'Kategori', 'Aksi', 'Ringkasan', 'Detail'];
    const rows = filteredLogs.map((l) =>
      [l.timestamp, LOG_CATEGORY_LABELS[l.category], l.action, l.summary, l.details || '']
        .map(sanitizeCsvCell)
        .join(','),
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `log-aktivitas-gudangpart-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 400);
  };

  const exportLogsJson = () => {
    const blob = new Blob([JSON.stringify(filteredLogs, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `log-aktivitas-gudangpart-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 400);
  };

  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#0D9488');
  const [hexDraftByRule, setHexDraftByRule] = useState<Record<string, string>>({});
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeCategory, setNewTypeCategory] = useState<'mechanical' | 'electrical' | 'custom'>('mechanical');
  const [newTypeTemplate, setNewTypeTemplate] = useState<DimTemplate>('lip_seal');
  const [newTypeKeywords, setNewTypeKeywords] = useState('');
  const [newSynLabel, setNewSynLabel] = useState('');
  const [newSynTerms, setNewSynTerms] = useState('');
  const [synTermsDraftById, setSynTermsDraftById] = useState<Record<string, string>>({});
  const [resetConfirm, setResetConfirm] = useState(false);

  // Backup / restore state
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [backupErr, setBackupErr] = useState('');
  const [pendingRestore, setPendingRestore] = useState<{
    label: string;
    bundle: SyncBundle;
  } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Per-part parameter addition drafts
  const [paramDraft, setParamDraft] = useState<
    Record<
      string,
      {
        label: string;
        short: string;
        unit: string;
        role: DimParamDef['role'];
        inputType: DimParamInputType;
        options: string;
        required: boolean;
      }
    >
  >({});

  const searchSynonyms = settings.searchSynonyms || [];

  const updateSynonymGroup = (id: string, patch: Partial<SearchSynonymGroup>) => {
    const nextSynonyms = searchSynonyms.map((g) => (g.id === id ? { ...g, ...patch } : g));
    const nextDimTypes = syncDimensionKeywordsWithSynonyms(
      settings.dimensionTypes,
      nextSynonyms,
      searchSynonyms,
    );
    onUpdateSettings({
      searchSynonyms: nextSynonyms,
      dimensionTypes: nextDimTypes,
    });
  };

  const addSynonymGroup = () => {
    const terms = Array.from(
      new Set(
        newSynTerms
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter((t) => t.length >= 2),
      ),
    );
    if (terms.length < 2) return;
    const next: SearchSynonymGroup = {
      id: `syn_${Date.now()}`,
      label: newSynLabel.trim() || terms[0],
      terms,
      enabled: true,
    };
    const nextSynonyms = [...searchSynonyms, next];
    const nextDimTypes = syncDimensionKeywordsWithSynonyms(
      settings.dimensionTypes,
      nextSynonyms,
      searchSynonyms,
    );
    onUpdateSettings({
      searchSynonyms: nextSynonyms,
      dimensionTypes: nextDimTypes,
    });
    setNewSynLabel('');
    setNewSynTerms('');
  };

  const deleteSynonymGroup = (id: string) => {
    const nextSynonyms = searchSynonyms.filter((g) => g.id !== id);
    const nextDimTypes = syncDimensionKeywordsWithSynonyms(
      settings.dimensionTypes,
      nextSynonyms,
      searchSynonyms,
    );
    onUpdateSettings({
      searchSynonyms: nextSynonyms,
      dimensionTypes: nextDimTypes,
    });
  };

  const updateAutoBackup = (patch: Partial<AutoBackupSettings>) => {
    onUpdateSettings({
      autoBackup: {
        ...settings.autoBackup,
        ...patch,
      },
    });
  };

  const updateColorRule = (key: string, patch: Partial<ColorRule>) => {
    onUpdateSettings({
      colorRules: settings.colorRules.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    });
  };

  const addMatchHexToRule = (ruleKey: string, raw: string) => {
    const clean = normalizeHex6(raw);
    if (!clean) return;
    onUpdateSettings({
      colorRules: settings.colorRules.map((rule) => {
        const filtered = (rule.matchHexes || []).filter((h) => h.toUpperCase() !== clean);
        if (rule.key === ruleKey) {
          return { ...rule, matchHexes: [...filtered, clean] };
        }
        return filtered.length !== (rule.matchHexes || []).length
          ? { ...rule, matchHexes: filtered }
          : rule;
      }),
    });
    setHexDraftByRule((prev) => ({ ...prev, [ruleKey]: '' }));
  };

  const removeMatchHexFromRule = (ruleKey: string, hex6: string) => {
    const clean = hex6.toUpperCase();
    onUpdateSettings({
      colorRules: settings.colorRules.map((rule) =>
        rule.key === ruleKey
          ? { ...rule, matchHexes: (rule.matchHexes || []).filter((h) => h.toUpperCase() !== clean) }
          : rule,
      ),
    });
  };

  const resetColorRulesToDefault = () => {
    onUpdateSettings({
      colorRules: DEFAULT_COLOR_RULES.map((r) => ({ ...r, matchHexes: [...(r.matchHexes || [])] })),
    });
  };

  const addColorRule = () => {
    const name = newColorName.trim();
    if (!name) return;
    const cleanHex = normalizeHex6(newColorHex);
    const key = `custom_${Date.now()}`;
    onUpdateSettings({
      colorRules: [
        ...settings.colorRules,
        {
          key,
          name,
          label: '',
          bgLight: '#FFFFFF',
          textLight: newColorHex,
          bgDark: '#0F172A',
          textDark: newColorHex,
          swatchHex: newColorHex,
          excelBgHex: 'FFFFFF',
          excelTextHex: cleanHex || '0F172A',
          matchHexes: cleanHex ? [cleanHex] : [],
        },
      ],
    });
    setNewColorName('');
  };

  const updateDimType = (typeId: string, updater: (dt: PartDimensionType) => PartDimensionType) => {
    onUpdateSettings({
      dimensionTypes: settings.dimensionTypes.map((dt) => (dt.id === typeId ? updater(dt) : dt)),
    });
  };

  const moveDimensionOrder = (typeId: string, idx: number, dir: -1 | 1) => {
    updateDimType(typeId, (dt) => {
      const nextOrder = [...dt.dimensionOrder];
      const target = idx + dir;
      if (target < 0 || target >= nextOrder.length) return dt;
      [nextOrder[idx], nextOrder[target]] = [nextOrder[target], nextOrder[idx]];
      return { ...dt, dimensionOrder: nextOrder };
    });
  };

  const toggleParamInOrder = (typeId: string, paramKey: string) => {
    updateDimType(typeId, (dt) => {
      const exists = dt.dimensionOrder.includes(paramKey);
      if (exists && dt.dimensionOrder.length <= 2) return dt;
      return {
        ...dt,
        dimensionOrder: exists
          ? dt.dimensionOrder.filter((k) => k !== paramKey)
          : [...dt.dimensionOrder, paramKey],
      };
    });
  };

  const addParamToType = (typeId: string) => {
    const draft = paramDraft[typeId];
    if (!draft || !draft.label.trim()) return;
    const shortLabel = (draft.short.trim() || draft.label.slice(0, 4)).toUpperCase();
    const keyBase = shortLabel.replace(/[^A-Z0-9_]/gi, '') || `P${Date.now()}`;
    const opts =
      draft.inputType === 'select'
        ? draft.options
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    updateDimType(typeId, (dt) => {
      const isElec =
        dt.category === 'electrical' ||
        dt.category === 'other' ||
        dt.template === 'electrical' ||
        dt.template === 'generic';
      const uniqueKey = dt.params.some((p) => p.key === keyBase)
        ? `${keyBase}_${dt.params.length + 1}`
        : keyBase;
      return {
        ...dt,
        params: [
          ...dt.params,
          {
            key: uniqueKey,
            label: draft.label.trim(),
            shortLabel,
            unit: draft.unit.trim(),
            role: isElec ? 'spec' : draft.role,
            inputType: draft.inputType,
            options: opts,
            required: draft.required,
          },
        ],
        sampleValues: isElec ? dt.sampleValues : { ...dt.sampleValues, [uniqueKey]: 10 },
      };
    });
    setParamDraft((prev) => ({
      ...prev,
      [typeId]: {
        label: '',
        short: '',
        unit: '',
        role: 'spec',
        inputType: 'number',
        options: '',
        required: true,
      },
    }));
  };

  const removeParamFromType = (typeId: string, paramKey: string) => {
    updateDimType(typeId, (dt) => {
      if (dt.params.length <= 1) return dt;
      const isElec =
        dt.category === 'electrical' ||
        dt.category === 'other' ||
        dt.template === 'electrical' ||
        dt.template === 'generic';
      const nextParams = dt.params.filter((p) => p.key !== paramKey);
      const nextOrder = dt.dimensionOrder.filter((k) => k !== paramKey);
      const nextAutoKey = dt.autoParamKey === paramKey ? null : dt.autoParamKey;
      return {
        ...dt,
        params: nextParams,
        dimensionOrder: isElec
          ? nextOrder
          : nextOrder.length > 0
            ? nextOrder
            : [nextParams[0].key],
        autoParamKey: nextAutoKey,
        autoCalcMode: nextAutoKey ? dt.autoCalcMode : 'none',
      };
    });
  };

  const addDimensionType = () => {
    const name = newTypeName.trim();
    if (!name) return;
    const id = `dim_${Date.now()}`;
    const kwList = buildKeywordsWithPartName(
      name,
      newTypeKeywords
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    );
    const isNonCad = newTypeCategory === 'electrical' || newTypeCategory === 'custom';
    const newType: PartDimensionType = {
      id,
      name,
      category: newTypeCategory,
      template: newTypeCategory === 'electrical' ? 'electrical' : newTypeCategory === 'custom' ? 'generic' : newTypeTemplate,
      keywords: kwList,
      params: isNonCad
        ? [
            { key: 'SPEC1', label: 'Spesifikasi Utama', shortLabel: 'Utama', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 2.2 kW / 16A / NPN', required: true },
            { key: 'BRAND', label: 'Merk', shortLabel: 'Merk', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Schneider, Omron', required: false },
          ]
        : newTypeTemplate === 'torus'
          ? [
              { key: 'CS', label: 'Tebal (CS)', shortLabel: 'CS', unit: 'mm', role: 'cs', inputType: 'number', required: true },
              { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
              { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
            ]
          : [
              { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
              { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
              { key: 'W', label: 'Tebal / Lebar (T)', shortLabel: 'T', unit: 'mm', role: 'width', inputType: 'number', required: true },
            ],
      dimensionOrder: isNonCad ? [] : newTypeTemplate === 'torus' ? ['CS', 'ID'] : ['ID', 'OD', 'W'],
      autoCalcMode: isNonCad ? 'none' : newTypeTemplate === 'torus' ? 'torus' : 'none',
      autoParamKey: !isNonCad && newTypeTemplate === 'torus' ? 'OD' : null,
      sampleValues: isNonCad ? {} : newTypeTemplate === 'torus' ? { CS: 3, ID: 20, OD: 26 } : { ID: 30, OD: 50, W: 10 },
    };
    onUpdateSettings({ dimensionTypes: [...settings.dimensionTypes, newType] });
    setNewTypeName('');
    setNewTypeKeywords('');
    setExpandedDimId(id);
  };

  const deleteDimensionType = (id: string) => {
    if (settings.dimensionTypes.length <= 1) return;
    onUpdateSettings({
      dimensionTypes: settings.dimensionTypes.filter((d) => d.id !== id),
    });
    if (expandedDimId === id) setExpandedDimId(null);
  };

  const handleRestoreFileChange = async (file: File | null) => {
    if (!file) return;
    setBackupErr('');
    setBackupMsg('');
    try {
      const bundle = await parseBackupFile(file);
      setPendingRestore({ label: file.name, bundle });
    } catch (e) {
      setBackupErr(e instanceof Error ? e.message : 'Gagal membaca file backup.');
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    setBackupBusy(true);
    setBackupErr('');
    try {
      await onRestoreBundle(pendingRestore.bundle);
      setBackupMsg(`Data berhasil dipulihkan dari "${pendingRestore.label}".`);
      setPendingRestore(null);
    } catch (e) {
      setBackupErr(e instanceof Error ? e.message : 'Gagal memulihkan backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col gap-3 overflow-hidden text-xs md:flex-row">
      {/* Category Sidebar (Desktop) / Responsive 2-Col Grid (Mobile — zero horizontal overflow) */}
      <aside className="shrink-0 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900 md:w-56 md:overflow-y-auto md:p-2.5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex h-8 w-full items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{backLabel || 'Kembali'}</span>
          </button>
        )}
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
          <div className="min-w-0">
            <h1 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Setting
            </h1>
            <p className="hidden text-[10px] text-slate-500 dark:text-slate-400 md:block">
              Pengaturan &amp; log aktivitas
            </p>
          </div>
          {/* Info button for CSV font color notification (#2) */}
          <button
            type="button"
            onClick={() => setShowColorNotice(true)}
            title="Informasi pemberitahuan warna font CSV / Excel"
            aria-label="Informasi warna font CSV"
            className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
          >
            <Info className="h-4 w-4" />
            {!hasNonDefaultColors && (
              <span
                aria-hidden="true"
                className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white dark:ring-slate-800"
              />
            )}
          </button>
        </div>
        <nav className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:flex md:flex-col md:gap-1" aria-label="Kategori Setting">
          {SETTING_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            const formatIssuesTotal = invalidParts.length + nonEmptyInvalidLocations.length;
            const changesTotal = locationSpaceUndoHistory.length + partOverrides.length;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex min-w-0 items-center gap-2 rounded-md px-2.5 py-2 text-left transition-colors cursor-pointer md:w-full md:px-3 ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1 font-semibold">
                    <span className="truncate">{t.label}</span>
                    {t.id === 'logs' && activityLogs.length > 0 && (
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {activityLogs.length}
                      </span>
                    )}
                    {t.id === 'refs' && savedRefs.length > 0 && (
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {savedRefs.length}
                      </span>
                    )}
                    {t.id === 'formats' && formatIssuesTotal > 0 && (
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                        }`}
                      >
                        {formatIssuesTotal.toLocaleString('id-ID')}
                      </span>
                    )}
                    {t.id === 'changes' && changesTotal > 0 && (
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300'
                        }`}
                      >
                        {changesTotal.toLocaleString('id-ID')}
                      </span>
                    )}
                  </div>
                  <div
                    className={`hidden truncate text-[10px] md:block ${
                      active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area — fills remaining viewport width cleanly without horizontal overflow */}
      <div
        ref={mainScrollRef}
        onScroll={(e) => onScrollTopChange?.(e.currentTarget.scrollTop)}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-3 md:pb-4"
      >
        <div className="space-y-4">
          {/* TAB 1: TAMPILAN & PWA */}
          {activeTab === 'appearance' && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Tema Tampilan
                </h2>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Pilih tema terang, gelap, atau ikuti otomatis pengaturan sistem perangkat.
                </p>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {(
                    [
                      ['system', 'Ikuti Sistem', Monitor],
                      ['light', 'Terang', Sun],
                      ['dark', 'Gelap', Moon],
                    ] as [ThemeMode, string, React.FC<{ className?: string }>][]
                  ).map(([mode, lbl, Icon]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onUpdateSettings({ themeMode: mode })}
                      className={`flex h-16 flex-col items-center justify-center gap-1.5 rounded-lg border font-medium transition-colors cursor-pointer ${
                        settings.themeMode === mode
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{lbl}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Status Offline & Instalasi Aplikasi
                    </h2>
                    <p className="mt-1 text-slate-500 dark:text-slate-400">
                      Aplikasi tersimpan penuh di perangkat dan berjalan 100% tanpa internet.
                    </p>
                  </div>
                  {!pwaState.isInstalled && pwaState.isInstallable && (
                    <button
                      type="button"
                      onClick={pwaState.install}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-600 px-3 font-medium text-white hover:bg-blue-700 cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      Install
                    </button>
                  )}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Cache Offline (SW)</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {pwaState.swReady ? 'Siap Offline' : 'Aktif setelah build'}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Mode Instalasi</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                      {pwaState.isInstalled ? 'Terinstal (Standalone)' : 'Browser'}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex items-start gap-2 rounded-md bg-slate-50 p-3 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                  <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <div>
                    <strong>PC:</strong> klik ikon install di address bar browser.{' '}
                    <strong>HP:</strong> menu browser → <em>Tambahkan ke layar utama</em>.
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: WARNA FONT */}
          {activeTab === 'colors' && (
            <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Pengaturan Warna Font Status (Sesuai File Sumber)
                  </h2>
                  <p className="mt-1 text-slate-500 dark:text-slate-400">
                    Aplikasi membaca warna <strong>font/teks</strong> asli dari <code className="font-mono">.ods</code>, <code className="font-mono">.xlsx</code>, dan <code className="font-mono">.xls</code> (warna latar/background sel diabaikan). Kode hex dapat disesuaikan per aturan; file <code className="font-mono">.csv</code> tidak menyimpan warna font.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetColorRulesToDefault}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset ke Kalibrasi Bawaan
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 xl:grid-cols-2">
                {settings.colorRules.map((c) => {
                  const previewIsLight = isLightSwatch(c.textLight) || c.key === 'putih';
                  const draftHex = hexDraftByRule[c.key] || '';
                  const hexList = c.matchHexes || [];
                  return (
                    <div
                      key={c.key}
                      className="flex flex-col gap-2 rounded-md border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex h-8 w-10 shrink-0 items-center justify-center rounded border border-slate-300 font-mono text-xs font-bold dark:border-slate-600"
                          style={
                            previewIsLight
                              ? { backgroundColor: '#1E293B', color: '#FFFFFF' }
                              : { backgroundColor: c.bgLight, color: c.textLight }
                          }
                          title="Pratinjau warna teks pada tabel"
                        >
                          Aa
                        </span>
                        <input
                          type="text"
                          value={c.name}
                          onChange={(e) => updateColorRule(c.key, { name: e.target.value })}
                          aria-label={`Nama aturan warna ${c.name}`}
                          placeholder="Nama warna..."
                          className="h-8 w-28 shrink-0 rounded border border-slate-300 bg-white px-2 font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={c.label}
                          onChange={(e) => updateColorRule(c.key, { label: e.target.value })}
                          placeholder="Arti warna (opsional)..."
                          className="h-8 min-w-[120px] flex-1 rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                        <label className="flex items-center gap-1 text-[10px] text-slate-500" title="Warna teks (font)">
                          <span>Teks</span>
                          <input
                            type="color"
                            value={c.textLight}
                            onChange={(e) => {
                              const hex = e.target.value;
                              updateColorRule(c.key, {
                                textLight: hex,
                                swatchHex: hex,
                                excelTextHex: hex.replace('#', '').toUpperCase(),
                              });
                            }}
                            className="h-7 w-7 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-slate-700"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-[10px] text-slate-500" title="Warna latar (opsional)">
                          <span>Latar</span>
                          <input
                            type="color"
                            value={c.bgLight}
                            onChange={(e) => {
                              const hex = e.target.value;
                              updateColorRule(c.key, {
                                bgLight: hex,
                                excelBgHex: hex.replace('#', '').toUpperCase(),
                              });
                            }}
                            className="h-7 w-7 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-slate-700"
                          />
                        </label>
                        {!c.isDefault && editMode && (
                          <IconBtn
                            size="sm"
                            tone="danger"
                            tooltip="Hapus warna kustom"
                            onClick={() =>
                              onUpdateSettings({
                                colorRules: settings.colorRules.filter((x) => x.key !== c.key),
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconBtn>
                        )}
                      </div>

                      {/* Exact Hex Mapping Editor (Zero-Pill UI) */}
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 text-[10px] dark:border-slate-800">
                        <span className="shrink-0 font-semibold text-slate-500 dark:text-slate-400">
                          Hex Cocok:
                        </span>
                        {hexList.length === 0 ? (
                          <span className="text-slate-400">Belum ada</span>
                        ) : (
                          hexList.map((hex) => {
                            const light = isLightSwatch(hex);
                            return (
                              <span
                                key={hex}
                                className="inline-flex items-center gap-1 rounded-sm border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                <span
                                  className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-black/15 ${
                                    light ? 'bg-[#1E293B] p-[1px]' : ''
                                  }`}
                                  style={light ? undefined : { backgroundColor: `#${hex}` }}
                                >
                                  {light && (
                                    <span
                                      className="h-full w-full rounded-[1px]"
                                      style={{ backgroundColor: `#${hex}` }}
                                    />
                                  )}
                                </span>
                                <span>#{hex}</span>
                                <button
                                  type="button"
                                  aria-label={`Hapus hex #${hex} dari ${c.name}`}
                                  onClick={() => removeMatchHexFromRule(c.key, hex)}
                                  className="ml-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </span>
                            );
                          })
                        )}
                        <div className="ml-auto flex items-center gap-1">
                          <input
                            type="text"
                            value={draftHex}
                            onChange={(e) =>
                              setHexDraftByRule((prev) => ({ ...prev, [c.key]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addMatchHexToRule(c.key, draftHex);
                              }
                            }}
                            placeholder="#RRGGBB"
                            maxLength={7}
                            className="h-6 w-20 rounded-sm border border-slate-300 bg-white px-1.5 font-mono text-[10px] uppercase text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => addMatchHexToRule(c.key, draftHex)}
                            disabled={!normalizeHex6(draftHex)}
                            className="inline-flex h-6 items-center gap-0.5 rounded-sm border border-slate-300 bg-white px-1.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <Plus className="h-2.5 w-2.5" />
                            Hex
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <input
                  type="text"
                  value={newColorName}
                  onChange={(e) => setNewColorName(e.target.value)}
                  placeholder="Tambah nama warna baru (mis. Ungu)..."
                  className="h-9 w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1 max-w-xs rounded border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="color"
                  value={newColorHex}
                  onChange={(e) => setNewColorHex(e.target.value)}
                  className="h-9 w-10 cursor-pointer rounded border border-slate-300 dark:border-slate-700"
                  title="Pilih warna font baru"
                />
                <button
                  type="button"
                  onClick={addColorRule}
                  className="inline-flex h-9 items-center gap-1.5 rounded bg-slate-900 px-3.5 font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Warna
                </button>
              </div>
            </section>
          )}

          {/* TAB 3: UKURAN & SEARCH — Default Match Mode + Compact rows with Edit toggle (#23) */}
          {activeTab === 'dimensions' && (
            <div className="space-y-4">
              <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Default Mode Pencarian (Smart Search)
                </h2>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Pilih aturan pencocokan kata default saat menggunakan <em>Smart Search</em>. Perubahan langsung diterapkan ke pencarian stok.
                </p>
                <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {(
                    [
                      ['or', 'OR', 'Cocok salah satu kata'],
                      ['and', 'AND', 'Wajib memuat semua kata'],
                      ['min2', '≥2', 'Minimal 2 kata cocok'],
                      ['min3', '≥3', 'Minimal 3 kata cocok'],
                      ['exact', 'Exact', 'Frasa persis berurutan'],
                    ] as [SmartMatchMode, string, string][]
                  ).map(([mode, label, desc]) => {
                    const active = (settings.defaultMatchMode || 'or') === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onUpdateSettings({ defaultMatchMode: mode })}
                        className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="font-mono text-xs font-bold">{label}</span>
                        <span
                          className={`mt-0.5 text-[10px] leading-snug ${
                            active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Search Synonym / Word Equivalence Settings (#1) */}
              <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Penyamaan Nama / Sinonim Pencarian
                </h2>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Aktifkan grup kata agar mencari <strong>1 kata</strong> (mis. <code className="font-mono">oring</code>) ikut menampilkan kata yang disamakan (mis. <code className="font-mono">o-ring</code>, <code className="font-mono">o ring</code>) baik pada mode <strong>OR</strong> maupun <strong>AND</strong>.
                </p>

                <div className="mt-3 space-y-2.5">
                  {(() => {
                    const SYN_GROUPS: { key: string; label: string }[] = [
                      { key: 'seal_bearing', label: 'Seal & Bearing' },
                      { key: 'mech', label: 'Mekanik & Transmisi' },
                      { key: 'piping', label: 'Piping, Selang & Valve' },
                      { key: 'electric', label: 'Elektrik & Sensor' },
                      { key: 'custom', label: 'Kustom / Lainnya' },
                    ];
                    const classifySyn = (g: SearchSynonymGroup): string => {
                      const hay = `${g.id} ${g.label || ''} ${g.terms.join(' ')}`.toLowerCase();
                      if (/(oring|o-ring|lip seal|oil seal|mech.*seal|bearing|laher|pillow block|snap ring|circlip)/.test(hay)) return 'seal_bearing';
                      if (/(contactor|kontaktor|overload|relay|inverter|vfd|mcb|fuse|sekring|capacitor|kapasitor|trafo|thermo|proximity|encoder|potensio|steker|stop ?kontak|saklar|accu|aki|baterai|battery)/.test(hay)) return 'electric';
                      if (/(flange|flendes|elbow|ferrule|nipple|neple|water ?mur|solenoid|steam ?trap|tusson|klem|clamp|selang|slang|tubing|tube|hose|oli|olie)/.test(hay)) return 'piping';
                      if (/(belt|spring|pegas|carbon brush|brostel|spie|parallel key|baut|bolt|kopling|coupling|mata bor|gerinda|caster|pressure gauge)/.test(hay)) return 'mech';
                      return 'custom';
                    };
                    const qSyn = synSearch.trim().toLowerCase();
                    const filteredSyns = searchSynonyms.filter((grp) => {
                      if (synStatusFilter === 'enabled' && !grp.enabled) return false;
                      if (synStatusFilter === 'disabled' && grp.enabled) return false;
                      const gk = classifySyn(grp);
                      if (synGroupFilter !== 'all' && gk !== synGroupFilter) return false;
                      if (qSyn) {
                        const hay = `${grp.label || ''} ${grp.terms.join(' ')}`.toLowerCase();
                        if (!hay.includes(qSyn)) return false;
                      }
                      return true;
                    });
                    const allCollapsed = SYN_GROUPS.every((g) => !!collapsedSynGroups[g.key]);

                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-950/50">
                          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:flex-1">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              value={synSearch}
                              onChange={(e) => setSynSearch(e.target.value)}
                              placeholder="Cari grup / kata sinonim..."
                              className="h-8 w-full rounded border border-slate-300 bg-white pl-8 pr-7 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                            />
                            {synSearch && (
                              <button
                                type="button"
                                onClick={() => setSynSearch('')}
                                aria-label="Hapus pencarian sinonim"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <select
                            value={synGroupFilter}
                            onChange={(e) => setSynGroupFilter(e.target.value)}
                            className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="all">Semua Grup</option>
                            {SYN_GROUPS.map((g) => (
                              <option key={g.key} value={g.key}>{g.label}</option>
                            ))}
                          </select>
                          <select
                            value={synStatusFilter}
                            onChange={(e) => setSynStatusFilter(e.target.value as 'all' | 'enabled' | 'disabled')}
                            className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="all">Semua Status</option>
                            <option value="enabled">Aktif</option>
                            <option value="disabled">Nonaktif</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const next: Record<string, boolean> = {};
                              SYN_GROUPS.forEach((g) => {
                                next[g.key] = !allCollapsed;
                              });
                              setCollapsedSynGroups(next);
                            }}
                            className="h-8 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                          >
                            {allCollapsed ? 'Buka Semua' : 'Tutup Semua'}
                          </button>
                        </div>

                        {filteredSyns.length === 0 ? (
                          <p className="py-2 text-[11px] italic text-slate-500 dark:text-slate-400">
                            {searchSynonyms.length === 0
                              ? 'Belum ada daftar penyamaan nama. Tambahkan di bawah ini.'
                              : 'Tidak ada sinonim yang cocok dengan filter/pencarian.'}
                          </p>
                        ) : (
                          SYN_GROUPS.map((sg) => {
                            const items = filteredSyns.filter((grp) => classifySyn(grp) === sg.key);
                            if (items.length === 0) return null;
                            const isCol = !qSyn && !!collapsedSynGroups[sg.key];
                            return (
                              <div key={sg.key} className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedSynGroups((prev) => ({ ...prev, [sg.key]: !prev[sg.key] }))
                                  }
                                  className="flex w-full items-center justify-between bg-slate-100/80 px-3 py-1.5 text-left text-[11px] font-semibold text-slate-800 hover:bg-slate-200/70 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    {isCol ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                    {sg.label}
                                  </span>
                                  <span className="font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                    {items.length} grup
                                  </span>
                                </button>
                                {!isCol && (
                                  <div className="space-y-1.5 bg-white p-2 dark:bg-slate-900">
                                    {items.map((grp) => (
                                      <div
                                        key={grp.id}
                                        className={`flex flex-wrap items-center gap-2 rounded-md border p-2 transition-colors ${
                                          grp.enabled
                                            ? 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/60'
                                            : 'border-slate-200/70 bg-slate-100/60 opacity-70 dark:border-slate-800/60 dark:bg-slate-900/40'
                                        }`}
                                      >
                                        <label
                                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5"
                                          title={grp.enabled ? 'Aktif — klik untuk nonaktifkan' : 'Nonaktif — klik untuk aktifkan'}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={grp.enabled}
                                            onChange={(e) => updateSynonymGroup(grp.id, { enabled: e.target.checked })}
                                            className="h-4 w-4 accent-blue-600"
                                          />
                                        </label>
                                        <input
                                          type="text"
                                          value={grp.label || ''}
                                          onChange={(e) => updateSynonymGroup(grp.id, { label: e.target.value })}
                                          placeholder="Label"
                                          className="h-8 w-full sm:w-36 shrink-0 rounded border border-slate-300 bg-white px-2 font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                        />
                                        <input
                                          type="text"
                                          value={synTermsDraftById[grp.id] ?? grp.terms.join(', ')}
                                          onChange={(e) => {
                                            const rawVal = e.target.value;
                                            setSynTermsDraftById((prev) => ({ ...prev, [grp.id]: rawVal }));
                                            const nextTerms = Array.from(
                                              new Set(
                                                rawVal
                                                  .split(',')
                                                  .map((t) => t.trim().toLowerCase())
                                                  .filter((t) => t.length >= 2),
                                              ),
                                            );
                                            updateSynonymGroup(grp.id, { terms: nextTerms });
                                          }}
                                          onBlur={() => {
                                            setSynTermsDraftById((prev) => {
                                              const next = { ...prev };
                                              delete next[grp.id];
                                              return next;
                                            });
                                          }}
                                          placeholder="Pisahkan dengan koma (cth: oring, o-ring, o ring)"
                                          className="h-8 w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:flex-1 rounded border border-slate-300 bg-white px-2.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                        />
                                        <IconBtn
                                          size="sm"
                                          tone="danger"
                                          tooltip="Hapus grup sinonim"
                                          onClick={() => deleteSynonymGroup(grp.id)}
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </IconBtn>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </>
                    );
                  })()}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <input
                    type="text"
                    value={newSynLabel}
                    onChange={(e) => setNewSynLabel(e.target.value)}
                    placeholder="Label grup (opsional)"
                    className="h-9 w-full sm:w-40 rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={newSynTerms}
                    onChange={(e) => setNewSynTerms(e.target.value)}
                    placeholder="Kata persamaan (cth: contactor, kontaktor)"
                    className="h-9 w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1 rounded border border-slate-300 bg-white px-3 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={addSynonymGroup}
                    disabled={
                      newSynTerms
                        .split(',')
                        .map((t) => t.trim())
                        .filter((t) => t.length >= 2).length < 2
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded bg-blue-600 px-3.5 font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Persamaan
                  </button>
                </div>
              </section>

              <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-3">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Susunan Ukuran Part, Elektrik & Parameter Kustom
                </h2>
                <p className="mt-1 text-slate-500 dark:text-slate-400">
                  Klik <strong>Edit</strong> pada komponen mekanis (O-Ring, Seal, Bearing) maupun elektrik (Inverter, MCB, Sensor, dll.) untuk mengatur parameter Angka/Teks/Dropdown, status Wajib/Opsional, alias, dan auto-hitung.
                </p>
              </div>

              <div className="space-y-2.5">
                {(() => {
                  const DIM_GROUPS: { key: 'mechanical' | 'electrical' | 'custom'; label: string }[] = [
                    { key: 'mechanical', label: 'Mekanik (Skematik 2D/3D)' },
                    { key: 'electrical', label: 'Elektrik' },
                    { key: 'custom', label: 'Kustom / Umum' },
                  ];
                  const classifyDim = (dt: PartDimensionType): 'mechanical' | 'electrical' | 'custom' => {
                    if (dt.category === 'electrical' || dt.template === 'electrical') return 'electrical';
                    if (dt.category === 'custom' || dt.category === 'other' || (!dt.category && dt.template === 'generic')) return 'custom';
                    return 'mechanical';
                  };
                  const qDim = dimSearch.trim().toLowerCase();
                  const filteredDims = settings.dimensionTypes.filter((dt) => {
                    const cat = classifyDim(dt);
                    if (dimCatFilter !== 'all' && cat !== dimCatFilter) return false;
                    if (qDim) {
                      const hay = `${dt.name} ${dt.keywords.join(' ')} ${dt.params.map((p) => p.label).join(' ')}`.toLowerCase();
                      if (!hay.includes(qDim)) return false;
                    }
                    return true;
                  });
                  const allDimCollapsed = DIM_GROUPS.every((g) => !!collapsedDimGroups[g.key]);

                  const renderDimCard = (dt: PartDimensionType) => {
                  const isOpen = expandedDimId === dt.id;
                  const catKey = classifyDim(dt);
                  const isElec = catKey !== 'mechanical';
                  const archCount = archiveCountByType.get(dt.id) || 0;
                  const pDraft = paramDraft[dt.id] || {
                    label: '',
                    short: '',
                    unit: isElec ? '' : 'mm',
                    role: (isElec ? 'spec' : 'width') as DimParamDef['role'],
                    inputType: 'number' as DimParamInputType,
                    options: '',
                    required: true,
                  };
                  const autoVal =
                    dt.autoCalcMode === 'torus' && dt.autoParamKey ? dt.autoParamKey : '__none__';

                  return (
                    <div
                      key={dt.id}
                      className="rounded-md border border-slate-200 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                      {/* Compact single-line summary row (#23) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {dt.name}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              catKey === 'electrical'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : catKey === 'custom'
                                  ? 'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                                  : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            }`}
                          >
                            {catKey === 'electrical' ? 'Elektrik' : catKey === 'custom' ? 'Kustom' : 'Mekanik'}
                          </span>
                          {archCount > 0 && (
                            <span
                              title={`Pencarian Cerdas via Arsip aktif (${archCount} referensi tersimpan)`}
                              className="inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                            >
                              <Sparkles className="h-2.5 w-2.5" />
                              Arsip · {archCount}
                            </span>
                          )}
                          {!isElec && dt.dimensionOrder.length > 0 ? (
                            <span className="font-mono text-[11px] text-blue-700 dark:text-blue-300">
                              {dt.dimensionOrder.join(' × ')}
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                              {dt.params.length} parameter
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {dt.keywords.length} alias
                          </span>
                          {!isElec && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              · Otomatis: {autoVal === '__none__' ? 'Tidak ada' : autoVal}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setExpandedDimId(isOpen ? null : dt.id)}
                            className={`inline-flex h-7 items-center gap-1 rounded border px-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              isOpen
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                            }`}
                          >
                            {isOpen ? (
                              <>
                                <ChevronUp className="h-3 w-3" />
                                Tutup
                              </>
                            ) : (
                              <>
                                <Pencil className="h-3 w-3" />
                                Edit
                                <ChevronDown className="h-3 w-3" />
                              </>
                            )}
                          </button>
                          {settings.dimensionTypes.length > 1 && (
                            <IconBtn
                              size="sm"
                              tone="danger"
                              tooltip="Hapus tipe part"
                              onClick={() => deleteDimensionType(dt.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </IconBtn>
                          )}
                        </div>
                      </div>

                      {/* Expanded inline editor */}
                      {isOpen && (
                        <div className="space-y-3 border-t border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                          {!isElec && (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-medium text-slate-500">
                                  Urutan Defined:
                                </span>
                                {dt.dimensionOrder.map((k, idx) => {
                                  const p = dt.params.find((x) => x.key === k);
                                  return (
                                    <div
                                      key={k}
                                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
                                    >
                                      <span className="font-mono text-[11px] font-semibold">
                                        {idx + 1}. {p?.shortLabel || k}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => moveDimensionOrder(dt.id, idx, -1)}
                                        title="Geser ke depan"
                                        className="rounded p-0.5 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700 cursor-pointer"
                                      >
                                        <ArrowUp className="h-3 w-3 -rotate-90" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === dt.dimensionOrder.length - 1}
                                        onClick={() => moveDimensionOrder(dt.id, idx, 1)}
                                        title="Geser ke belakang"
                                        className="rounded p-0.5 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700 cursor-pointer"
                                      >
                                        <ArrowDown className="h-3 w-3 -rotate-90" />
                                      </button>
                                    </div>
                                  );
                                })}
                                <span className="text-slate-300">|</span>
                                {dt.params.map((p) => {
                                  const active = dt.dimensionOrder.includes(p.key);
                                  return (
                                    <label
                                      key={p.key}
                                      className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={active}
                                        onChange={() => toggleParamInOrder(dt.id, p.key)}
                                      />
                                      <span>{p.shortLabel}</span>
                                    </label>
                                  );
                                })}
                              </div>

                              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                                <span>Auto-hitung:</span>
                                <select
                                  value={autoVal}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateDimType(dt.id, (cur) => ({
                                      ...cur,
                                      autoCalcMode: v === '__none__' ? 'none' : 'torus',
                                      autoParamKey: v === '__none__' ? null : v,
                                    }));
                                  }}
                                  className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                                >
                                  <option value="__none__">Tidak ada</option>
                                  {dt.params
                                    .filter((p) => p.role === 'id' || p.role === 'od' || p.role === 'cs')
                                    .map((p) => (
                                      <option key={p.key} value={p.key}>
                                        {p.shortLabel}
                                      </option>
                                    ))}
                                </select>
                              </label>
                            </div>
                          )}

                          {(() => {
                            const nameNorm = dt.name.trim().toLowerCase();
                            const dtSet = new Set(dt.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean));
                            const matchedGroups = searchSynonyms.filter((g) => {
                              if (g.enabled === false) return false;
                              const tokens = extractSynonymGroupTokens(g);
                              return tokens.some(
                                (t) =>
                                  dtSet.has(t) ||
                                  (nameNorm.length >= 2 && (nameNorm === t || nameNorm.includes(t))),
                              );
                            });
                            const resolvedAliases = Array.from(
                              new Set([
                                nameNorm,
                                ...dt.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean),
                                ...matchedGroups.flatMap((g) => extractSynonymGroupTokens(g)),
                              ].filter(Boolean)),
                            );
                            return (
                              <label className="block">
                                <span className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-500">
                                  <span>
                                    Alias / Kata Kunci Deteksi (Read-only — merujuk ke Penyamaan Nama / Sinonim Pencarian)
                                  </span>
                                  {matchedGroups.length > 0 && (
                                    <span className="font-mono text-[10px] text-blue-700 dark:text-blue-300">
                                      Grup: {matchedGroups.map((g) => g.label || g.terms[0]).join(', ')}
                                    </span>
                                  )}
                                </span>
                                <input
                                  type="text"
                                  readOnly
                                  aria-readonly="true"
                                  value={resolvedAliases.join(', ')}
                                  className="h-8 w-full cursor-default rounded border border-slate-200 bg-slate-100 px-2.5 font-mono text-[11px] text-slate-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                                />
                                <span className="mt-1 block text-[10px] text-slate-400 dark:text-slate-500">
                                  Otomatis mengikuti judul & daftar alias pada bagian <strong>Penyamaan Nama / Sinonim Pencarian</strong> di atas.
                                </span>
                              </label>
                            );
                          })()}

                          <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                            <div className="flex flex-wrap gap-1.5">
                              {dt.params.map((p) => (
                                <div
                                  key={p.key}
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                                >
                                  <span className="font-semibold">{p.label}</span>
                                  <span className="font-mono text-slate-400">
                                    ({p.shortLabel}
                                    {p.unit ? `, ${p.unit}` : ''}
                                    {` · ${p.inputType || 'number'}`}
                                    {p.required === false ? ' · opsional' : ''})
                                  </span>
                                  {dt.params.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => removeParamFromType(dt.id, p.key)}
                                      className="ml-0.5 text-red-500 hover:text-red-700 cursor-pointer"
                                      title="Hapus parameter"
                                    >
                                      ×
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                            <div className="space-y-1.5 pt-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <input
                                  value={pDraft.label}
                                  onChange={(e) =>
                                    setParamDraft((prev) => ({
                                      ...prev,
                                      [dt.id]: { ...pDraft, label: e.target.value },
                                    }))
                                  }
                                  placeholder="Label parameter baru"
                                  className="h-7 min-w-[140px] flex-1 rounded border border-slate-300 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                                />
                                <input
                                  value={pDraft.short}
                                  onChange={(e) =>
                                    setParamDraft((prev) => ({
                                      ...prev,
                                      [dt.id]: { ...pDraft, short: e.target.value },
                                    }))
                                  }
                                  placeholder="Kode"
                                  className="h-7 w-16 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                                />
                                <input
                                  value={pDraft.unit}
                                  onChange={(e) =>
                                    setParamDraft((prev) => ({
                                      ...prev,
                                      [dt.id]: { ...pDraft, unit: e.target.value },
                                    }))
                                  }
                                  placeholder="Sat."
                                  className="h-7 w-14 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                                />
                                <select
                                  value={pDraft.inputType}
                                  onChange={(e) =>
                                    setParamDraft((prev) => ({
                                      ...prev,
                                      [dt.id]: {
                                        ...pDraft,
                                        inputType: e.target.value as DimParamInputType,
                                      },
                                    }))
                                  }
                                  className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                                >
                                  <option value="number">Angka</option>
                                  <option value="text">Teks</option>
                                  <option value="select">Dropdown</option>
                                </select>
                                {!isElec && (
                                  <select
                                    value={pDraft.role}
                                    onChange={(e) =>
                                      setParamDraft((prev) => ({
                                        ...prev,
                                        [dt.id]: {
                                          ...pDraft,
                                          role: e.target.value as DimParamDef['role'],
                                        },
                                      }))
                                    }
                                    className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                                  >
                                    <option value="width">Lebar/T</option>
                                    <option value="id">ID</option>
                                    <option value="od">OD</option>
                                    <option value="cs">CS</option>
                                    <option value="spec">Spek</option>
                                  </select>
                                )}
                                <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                                  <input
                                    type="checkbox"
                                    checked={pDraft.required}
                                    onChange={(e) =>
                                      setParamDraft((prev) => ({
                                        ...prev,
                                        [dt.id]: { ...pDraft, required: e.target.checked },
                                      }))
                                    }
                                  />
                                  <span>Wajib</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => addParamToType(dt.id)}
                                  className="inline-flex h-7 items-center gap-1 rounded bg-slate-800 px-2.5 text-[11px] font-medium text-white dark:bg-slate-200 dark:text-slate-900 cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                  Param
                                </button>
                              </div>
                              {pDraft.inputType === 'select' && (
                                <input
                                  value={pDraft.options}
                                  onChange={(e) =>
                                    setParamDraft((prev) => ({
                                      ...prev,
                                      [dt.id]: { ...pDraft, options: e.target.value },
                                    }))
                                  }
                                  placeholder="Opsi dropdown dipisah koma (cth: 1P, 2P, 3P, 4P)"
                                  className="h-7 w-full rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                  };

                  return (
                    <>
                      <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-950/50">
                        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:flex-1">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={dimSearch}
                            onChange={(e) => setDimSearch(e.target.value)}
                            placeholder="Cari tipe part / alias / parameter..."
                            className="h-8 w-full rounded border border-slate-300 bg-white pl-8 pr-7 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                          />
                          {dimSearch && (
                            <button
                              type="button"
                              onClick={() => setDimSearch('')}
                              aria-label="Hapus pencarian tipe dimensi"
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <select
                          value={dimCatFilter}
                          onChange={(e) => setDimCatFilter(e.target.value as 'all' | 'mechanical' | 'electrical' | 'custom')}
                          className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="all">Semua Kategori</option>
                          <option value="mechanical">Mekanik</option>
                          <option value="electrical">Elektrik</option>
                          <option value="custom">Kustom / Umum</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const next: Record<string, boolean> = {};
                            DIM_GROUPS.forEach((g) => {
                              next[g.key] = !allDimCollapsed;
                            });
                            setCollapsedDimGroups(next);
                          }}
                          className="h-8 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                        >
                          {allDimCollapsed ? 'Buka Semua' : 'Tutup Semua'}
                        </button>
                      </div>

                      {filteredDims.length === 0 ? (
                        <p className="py-2 text-[11px] italic text-slate-500 dark:text-slate-400">
                          Tidak ada tipe part yang cocok dengan filter/pencarian.
                        </p>
                      ) : (
                        DIM_GROUPS.map((dg) => {
                          const items = filteredDims.filter((dt) => classifyDim(dt) === dg.key);
                          if (items.length === 0) return null;
                          const isCol = !qDim && !!collapsedDimGroups[dg.key];
                          return (
                            <div key={dg.key} className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedDimGroups((prev) => ({ ...prev, [dg.key]: !prev[dg.key] }))
                                }
                                className="flex w-full items-center justify-between bg-slate-100/80 px-3 py-1.5 text-left text-[11px] font-semibold text-slate-800 hover:bg-slate-200/70 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  {isCol ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                  {dg.label}
                                </span>
                                <span className="font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                  {items.length} tipe
                                </span>
                              </button>
                              {!isCol && (
                                <div className="space-y-2 bg-white p-2 dark:bg-slate-900">
                                  {items.map(renderDimCard)}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <input
                  type="text"
                  value={newTypeName}
                  onChange={(e) => setNewTypeName(e.target.value)}
                  placeholder="Daftarkan tipe part baru (cth: Contactor, Relay, V-Belt)"
                  className="h-9 w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1 rounded border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={newTypeKeywords}
                  onChange={(e) => setNewTypeKeywords(e.target.value)}
                  placeholder="Alias (cth: contactor, kontaktor)"
                  className="h-9 w-full sm:w-44 rounded border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={newTypeCategory}
                  onChange={(e) => {
                    const cat = e.target.value as 'mechanical' | 'electrical' | 'custom';
                    setNewTypeCategory(cat);
                    setNewTypeTemplate(
                      cat === 'electrical' ? 'electrical' : cat === 'custom' ? 'generic' : 'lip_seal',
                    );
                  }}
                  className="h-9 rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="mechanical">Mekanik (2D/3D)</option>
                  <option value="electrical">Elektrik</option>
                  <option value="custom">Kustom / Umum</option>
                </select>
                {newTypeCategory === 'mechanical' && (
                  <select
                    value={newTypeTemplate}
                    onChange={(e) => setNewTypeTemplate(e.target.value as DimTemplate)}
                    className="h-9 rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="lip_seal">Model 3D Lip Seal</option>
                    <option value="oil_seal">Model 3D Oil Seal</option>
                    <option value="rod_seal">Model 3D Rod / Wiper Seal</option>
                    <option value="torus">Model 3D O-Ring</option>
                    <option value="bearing">Model 3D Bearing</option>
                    <option value="bushing">Model 3D Bushing / Tubing</option>
                    <option value="belt">Model 3D Belt</option>
                    <option value="snap_ring">Model 3D Snap Ring</option>
                    <option value="spring">Model 3D Spring</option>
                    <option value="fastener">Model 3D Baut</option>
                    <option value="pin">Model 3D Pin / Spie</option>
                    <option value="disc">Model 3D Disc / Gerinda</option>
                    <option value="custom">Model 3D Cincin Kustom</option>
                  </select>
                )}
                <button
                  type="button"
                  onClick={addDimensionType}
                  className="inline-flex h-9 items-center gap-1.5 rounded bg-blue-600 px-3.5 font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Daftar Tipe
                </button>
              </div>
              </section>
            </div>
          )}

          {/* TAB: ARSIP REFERENSI DIMENSI OFFLINE */}
          {activeTab === 'refs' && (() => {
            const q = refSearch.trim().toLowerCase();
            const countsByType = new Map<string, { id: string; name: string; count: number }>();
            for (const dt of settings.dimensionTypes) {
              countsByType.set(dt.id, { id: dt.id, name: dt.name, count: 0 });
            }
            for (const r of savedRefs) {
              const cur = countsByType.get(r.partTypeId);
              if (cur) {
                cur.count += 1;
              } else {
                countsByType.set(r.partTypeId, {
                  id: r.partTypeId,
                  name: r.partTypeName || r.partTypeId,
                  count: 1,
                });
              }
            }
            const typeOptions = Array.from(countsByType.values());
            const hasSelection = refTypeFilter !== '' || q.length > 0;
            const filteredRefs = !hasSelection
              ? []
              : savedRefs
                  .filter((r) => {
                    if (refTypeFilter && refTypeFilter !== '__all__' && r.partTypeId !== refTypeFilter) {
                      return false;
                    }
                    if (!q) return true;
                    const vals = Object.entries(r.values || {})
                      .map(([k, v]) => `${k} ${v}`)
                      .join(' ');
                    const specs = Object.entries(r.specValues || {})
                      .map(([k, v]) => `${k} ${v}`)
                      .join(' ');
                    const codes = (r.searchCodes || []).join(' ');
                    const displayTypeName = resolveBearingDisplayTypeName(r);
                    return `${r.referenceTitle} ${r.partTypeName} ${displayTypeName} ${r.queryKey} ${r.notes || ''} ${r.source} ${vals} ${specs} ${codes}`
                      .toLowerCase()
                      .includes(q);
                  })
                  .sort((a, b) => {
                    if (refSort === 'title-desc') {
                      return b.referenceTitle.localeCompare(a.referenceTitle, 'id', { numeric: true });
                    }
                    if (refSort === 'id-asc') {
                      const aId = a.values?.ID ?? a.values?.CS ?? Number.MAX_SAFE_INTEGER;
                      const bId = b.values?.ID ?? b.values?.CS ?? Number.MAX_SAFE_INTEGER;
                      if (aId !== bId) return aId - bId;
                      return a.referenceTitle.localeCompare(b.referenceTitle, 'id', { numeric: true });
                    }
                    if (refSort === 'newest') {
                      return (b.savedAt || '').localeCompare(a.savedAt || '');
                    }
                    return a.referenceTitle.localeCompare(b.referenceTitle, 'id', { numeric: true });
                  });
            const parseValuesDraft = (raw: string): Record<string, number> => {
              const out: Record<string, number> = {};
              raw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .forEach((pair) => {
                  const idx = pair.indexOf('=');
                  if (idx <= 0) return;
                  const k = pair.slice(0, idx).trim();
                  const vStr = pair.slice(idx + 1).trim();
                  if (!k || !vStr) return;
                  const num = Number(vStr);
                  if (Number.isFinite(num)) {
                    out[k] = num;
                  }
                });
              return out;
            };
            const parseSpecValuesDraft = (raw: string): Record<string, string> => {
              const out: Record<string, string> = {};
              raw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .forEach((pair) => {
                  const idx = pair.indexOf('=');
                  if (idx <= 0) return;
                  const k = pair.slice(0, idx).trim();
                  const vStr = pair.slice(idx + 1).trim();
                  if (!k || !vStr) return;
                  out[k] = vStr;
                });
              return out;
            };
            const parseSearchCodesDraft = (raw: string): string[] => {
              const seen = new Set<string>();
              const out: string[] = [];
              raw
                .split(',')
                .map((s) => s.trim())
                .filter((s) => s.length >= 2)
                .forEach((code) => {
                  const upper = code.toUpperCase();
                  if (!seen.has(upper)) {
                    seen.add(upper);
                    out.push(code);
                  }
                });
              return out;
            };
            return (
              <div className="space-y-4">
                <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Arsip Referensi Dimensi Tersimpan Offline ({savedRefs.length})
                      </h2>
                      <p className="mt-1 text-slate-500 dark:text-slate-400">
                        Kelola referensi ukuran &amp; spesifikasi yang disimpan offline dari menu Dimensi maupun input manual. Data ini tetap tersedia tanpa koneksi internet.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {onLoadAllStandardCatalogs && (() => {
                        const existingIds = new Set(savedRefs.map((r) => r.id));
                        const missingAll = ALL_STANDARD_REFS.filter((r) => !existingIds.has(r.id)).length;
                        return (
                          <button
                            type="button"
                            disabled={missingAll === 0}
                            onClick={() => onLoadAllStandardCatalogs()}
                            className="inline-flex h-8 items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 cursor-pointer disabled:cursor-default"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {missingAll > 0
                              ? `Muat Semua Katalog Standar (+${missingAll})`
                              : `Semua Katalog Lengkap (${ALL_STANDARD_REFS.length})`}
                          </button>
                        );
                      })()}
                      {onLoadBearingCatalog && (() => {
                        const existingIds = new Set(savedRefs.map((r) => r.id));
                        const missingCount = STANDARD_BEARING_REFS.filter((r) => !existingIds.has(r.id)).length;
                        return (
                          <button
                            type="button"
                            disabled={missingCount === 0}
                            onClick={() => onLoadBearingCatalog()}
                            className="inline-flex h-8 items-center gap-1.5 rounded border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 cursor-pointer disabled:cursor-default"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {missingCount > 0
                              ? `Muat Bearing ISO (+${missingCount})`
                              : `Bearing ISO (${STANDARD_BEARING_REFS.length})`}
                          </button>
                        );
                      })()}
                      {savedRefs.length > 0 && (
                        <>
                          {confirmClearRefs ? (
                            <>
                              <span className="text-[11px] text-red-600 dark:text-red-400">
                                Hapus semua {savedRefs.length} arsip?
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onClearRefs();
                                  setConfirmClearRefs(false);
                                }}
                                className="h-8 rounded bg-red-600 px-2.5 text-[11px] font-medium text-white hover:bg-red-700 cursor-pointer"
                              >
                                Ya, Hapus Semua
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmClearRefs(false)}
                                className="h-8 rounded border border-slate-300 px-2.5 text-[11px] text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmClearRefs(true)}
                              className="inline-flex h-8 items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 text-[11px] font-medium text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Bersihkan Semua
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowRefsInfo(true)}
                        title="Lihat jumlah arsip per tipe part & rincian katalog standar"
                        aria-label="Informasi jumlah arsip per part"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Info className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Manual Add Form */}
                  <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                    <div className="mb-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Tambah Referensi Dimensi Manual
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                      <select
                        value={newRefDraft.partTypeId || settings.dimensionTypes[0]?.id || ''}
                        onChange={(e) => setNewRefDraft((prev) => ({ ...prev, partTypeId: e.target.value }))}
                        className="h-8 rounded border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        {settings.dimensionTypes.map((dt) => (
                          <option key={dt.id} value={dt.id}>
                            {dt.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newRefDraft.queryKey}
                        onChange={(e) => setNewRefDraft((prev) => ({ ...prev, queryKey: e.target.value }))}
                        placeholder="Ukuran / Kunci (cth: 40x50x35)"
                        className="h-8 rounded border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={newRefDraft.referenceTitle}
                        onChange={(e) => setNewRefDraft((prev) => ({ ...prev, referenceTitle: e.target.value }))}
                        placeholder="Judul referensi (wajib)"
                        className="h-8 rounded border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="url"
                        value={newRefDraft.referenceUrl}
                        onChange={(e) => {
                          setNewRefUrlErr('');
                          setNewRefDraft((prev) => ({ ...prev, referenceUrl: e.target.value }));
                        }}
                        placeholder="URL sumber (opsional)"
                        className="h-8 rounded border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        disabled={!newRefDraft.referenceTitle.trim() || !newRefDraft.queryKey.trim()}
                        onClick={async () => {
                          const rawUrl = newRefDraft.referenceUrl.trim();
                          if (!isValidOptionalHttpUrl(rawUrl)) {
                            setNewRefUrlErr('Tautan sumber harus diawali http:// atau https://');
                            return;
                          }
                          setNewRefUrlErr('');
                          const targetType =
                            settings.dimensionTypes.find((d) => d.id === newRefDraft.partTypeId) ||
                            settings.dimensionTypes[0];
                          if (!targetType) return;
                          const now = new Date().toISOString();
                          const parsedVals = parseValuesDraft(newRefDraft.valuesText);
                          const parsedSpecs = parseSpecValuesDraft(newRefDraft.specValuesText);
                          const parsedCodes = parseSearchCodesDraft(newRefDraft.searchCodesText);
                          await onSaveRef({
                            id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            partTypeId: targetType.id,
                            partTypeName: targetType.name,
                            queryKey: newRefDraft.queryKey.trim(),
                            orderSnapshot: [...targetType.dimensionOrder],
                            values: parsedVals,
                            ...(Object.keys(parsedSpecs).length > 0 ? { specValues: parsedSpecs } : {}),
                            ...(parsedCodes.length > 0 ? { searchCodes: parsedCodes } : {}),
                            source: 'manual',
                            referenceTitle: newRefDraft.referenceTitle.trim(),
                            referenceUrl: getSafeHttpUrl(newRefDraft.referenceUrl),
                            notes: newRefDraft.notes.trim(),
                            savedAt: now,
                          });
                          setNewRefDraft((prev) => ({
                            ...prev,
                            queryKey: '',
                            referenceTitle: '',
                            referenceUrl: '',
                            notes: '',
                            valuesText: '',
                            specValuesText: '',
                            searchCodesText: '',
                          }));
                        }}
                        className="inline-flex h-8 items-center justify-center gap-1.5 rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Simpan Manual
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="text"
                        value={newRefDraft.searchCodesText}
                        onChange={(e) => setNewRefDraft((prev) => ({ ...prev, searchCodesText: e.target.value }))}
                        placeholder="Kode seri pencarian (koma: 6003, LC1D18M7)"
                        title="Kode seri model untuk Pencarian Cerdas via Arsip"
                        className="h-8 rounded border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={newRefDraft.valuesText}
                        onChange={(e) => setNewRefDraft((prev) => ({ ...prev, valuesText: e.target.value }))}
                        placeholder="Nilai angka (cth: ID=17, OD=35, W=10 atau KW=2.2)"
                        className="h-8 rounded border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={newRefDraft.specValuesText}
                        onChange={(e) => setNewRefDraft((prev) => ({ ...prev, specValuesText: e.target.value }))}
                        placeholder="Spesifikasi teks (cth: POLE=3P, BRAND=Siemens)"
                        className="h-8 rounded border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <input
                      type="text"
                      value={newRefDraft.notes}
                      onChange={(e) => setNewRefDraft((prev) => ({ ...prev, notes: e.target.value }))}
                      placeholder="Catatan singkat / spesifikasi tambahan (opsional)"
                      className="mt-2 h-8 w-full rounded border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    {newRefUrlErr && (
                      <p className="mt-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                        {newRefUrlErr}
                      </p>
                    )}
                  </div>

                  {/* Filter by Tipe Part + Sort + Search bar */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <select
                      value={refTypeFilter}
                      onChange={(e) => setRefTypeFilter(e.target.value)}
                      aria-label="Filter arsip berdasarkan tipe part"
                      className="h-8 w-full sm:w-auto sm:min-w-[210px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">-- Pilih Tipe Part untuk Ditampilkan --</option>
                      {typeOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.name} ({opt.count})
                        </option>
                      ))}
                      <option value="__all__">Tampilkan Semua ({savedRefs.length})</option>
                    </select>

                    <select
                      value={refSort}
                      onChange={(e) =>
                        setRefSort(e.target.value as 'title-asc' | 'title-desc' | 'id-asc' | 'newest')
                      }
                      aria-label="Urutkan arsip dimensi"
                      className="h-8 w-full sm:w-auto rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="title-asc">Urut: Judul A–Z</option>
                      <option value="title-desc">Urut: Judul Z–A</option>
                      <option value="id-asc">Urut: Ukuran ID Kecil–Besar</option>
                      <option value="newest">Urut: Terbaru Disimpan</option>
                    </select>

                    <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        value={refSearch}
                        onChange={(e) => setRefSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && refSearch) {
                            e.stopPropagation();
                            setRefSearch('');
                          }
                        }}
                        placeholder="Cari arsip berdasarkan judul, kode, ukuran, atau catatan..."
                        className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-8 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      {refSearch && (
                        <button
                          type="button"
                          onClick={() => setRefSearch('')}
                          className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          aria-label="Hapus pencarian arsip"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* List */}
                  <div className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                    {!hasSelection ? (
                      <div className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                        <p>
                          Pilih <strong>Tipe Part</strong> pada dropdown di atas, ketik kata kunci pencarian, atau klik tombol{' '}
                          <button
                            type="button"
                            onClick={() => setShowRefsInfo(true)}
                            className="font-semibold text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400 cursor-pointer"
                          >
                            Info (i)
                          </button>{' '}
                          di pojok kanan atas untuk melihat jumlah arsip per tipe part.
                        </p>
                      </div>
                    ) : filteredRefs.length === 0 ? (
                      <div className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                        {savedRefs.length === 0
                          ? 'Belum ada referensi dimensi yang tersimpan offline. Cari referensi online di menu Dimensi saat terhubung internet atau tambahkan manual di atas.'
                          : 'Tidak ada arsip referensi yang cocok dengan filter/pencarian.'}
                      </div>
                    ) : (
                      filteredRefs.map((ref) => {
                        const isEditing = editingRefId === ref.id;
                        const valuesEntries = Object.entries(ref.values || {});
                        const specValuesEntries = Object.entries(ref.specValues || {});
                        return (
                          <div key={ref.id} className="p-3">
                            {isEditing ? (
                              <div className="space-y-2">
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  <input
                                    type="text"
                                    value={editRefDraft.referenceTitle}
                                    onChange={(e) =>
                                      setEditRefDraft((prev) => ({ ...prev, referenceTitle: e.target.value }))
                                    }
                                    placeholder="Judul referensi"
                                    className="h-8 rounded border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                                  />
                                  <input
                                    type="url"
                                    value={editRefDraft.referenceUrl}
                                    onChange={(e) =>
                                      setEditRefDraft((prev) => ({ ...prev, referenceUrl: e.target.value }))
                                    }
                                    placeholder="URL sumber (opsional)"
                                    className="h-8 rounded border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                                  />
                                </div>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  <input
                                    type="text"
                                    value={editRefDraft.searchCodesText}
                                    onChange={(e) =>
                                      setEditRefDraft((prev) => ({ ...prev, searchCodesText: e.target.value }))
                                    }
                                    placeholder="Kode seri pencarian (koma: 6003, LC1D18)"
                                    className="h-8 w-full rounded border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                                  />
                                  <input
                                    type="text"
                                    value={editRefDraft.valuesText}
                                    onChange={(e) =>
                                      setEditRefDraft((prev) => ({ ...prev, valuesText: e.target.value }))
                                    }
                                    placeholder="Nilai angka (cth: ID=40, OD=50, W=35)"
                                    className="h-8 w-full rounded border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                                  />
                                  <input
                                    type="text"
                                    value={editRefDraft.specValuesText}
                                    onChange={(e) =>
                                      setEditRefDraft((prev) => ({ ...prev, specValuesText: e.target.value }))
                                    }
                                    placeholder="Spesifikasi teks (cth: POLE=3P, BRAND=SMC)"
                                    className="h-8 w-full rounded border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                                  />
                                </div>
                                <textarea
                                  rows={2}
                                  value={editRefDraft.notes}
                                  onChange={(e) =>
                                    setEditRefDraft((prev) => ({ ...prev, notes: e.target.value }))
                                  }
                                  placeholder="Catatan / ringkasan spesifikasi"
                                  className="w-full rounded border border-slate-300 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                                />
                                {editRefUrlErr && (
                                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                                    {editRefUrlErr}
                                  </p>
                                )}
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditRefUrlErr('');
                                      setEditingRefId(null);
                                    }}
                                    className="h-7 rounded border border-slate-300 px-2.5 text-[11px] text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!editRefDraft.referenceTitle.trim()}
                                    onClick={async () => {
                                      const rawUrl = editRefDraft.referenceUrl.trim();
                                      if (!isValidOptionalHttpUrl(rawUrl)) {
                                        setEditRefUrlErr('Tautan sumber harus diawali http:// atau https://');
                                        return;
                                      }
                                      setEditRefUrlErr('');
                                      const nextSpecs = parseSpecValuesDraft(editRefDraft.specValuesText);
                                      const nextCodes = parseSearchCodesDraft(editRefDraft.searchCodesText);
                                      await onSaveRef({
                                        ...ref,
                                        referenceTitle: editRefDraft.referenceTitle.trim(),
                                        referenceUrl: getSafeHttpUrl(rawUrl),
                                        notes: editRefDraft.notes.trim(),
                                        values: parseValuesDraft(editRefDraft.valuesText),
                                        specValues: Object.keys(nextSpecs).length > 0 ? nextSpecs : undefined,
                                        searchCodes: nextCodes.length > 0 ? nextCodes : undefined,
                                      });
                                      setEditingRefId(null);
                                    }}
                                    className="h-7 rounded bg-blue-600 px-3 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
                                  >
                                    Simpan Perubahan
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                                      {ref.referenceTitle}
                                    </span>
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                      {resolveBearingDisplayTypeName(ref)}
                                    </span>
                                    <span className="font-mono text-[10px] text-blue-700 tabular-nums dark:text-blue-300">
                                      {ref.queryKey}
                                    </span>
                                    <span className="text-[10px] uppercase text-slate-400">
                                      {ref.source}
                                    </span>
                                  </div>
                                  {(valuesEntries.length > 0 || specValuesEntries.length > 0) && (
                                    <div className="mt-1 font-mono text-[10px] text-slate-600 tabular-nums dark:text-slate-300">
                                      {[
                                        ...valuesEntries.map(([k, v]) => `${k}: ${v}`),
                                        ...specValuesEntries.map(([k, v]) => `${k}: ${v}`),
                                      ].join(' · ')}
                                    </div>
                                  )}
                                  {ref.searchCodes && ref.searchCodes.length > 0 && (
                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                      <span className="text-[10px] text-slate-400">Kode cari:</span>
                                      {ref.searchCodes.slice(0, 6).map((c) => (
                                        <span
                                          key={c}
                                          className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                                        >
                                          {c}
                                        </span>
                                      ))}
                                      {ref.searchCodes.length > 6 && (
                                        <span className="text-[10px] text-slate-400">
                                          +{ref.searchCodes.length - 6}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {ref.notes && (
                                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                                      {ref.notes}
                                    </p>
                                  )}
                                  <div className="mt-1 text-[10px] text-slate-400 font-mono tabular-nums">
                                    Disimpan: {formatTimestampId(ref.savedAt)}
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  {(() => {
                                    const safeHref = getSafeHttpUrl(ref.referenceUrl);
                                    if (!safeHref) return null;
                                    return (
                                      <a
                                        href={safeHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title="Buka URL sumber"
                                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </a>
                                    );
                                  })()}
                                  <button
                                    type="button"
                                    title="Edit referensi"
                                    onClick={() => {
                                      setEditingRefId(ref.id);
                                      setEditRefDraft({
                                        referenceTitle: ref.referenceTitle,
                                        referenceUrl: ref.referenceUrl || '',
                                        notes: ref.notes || '',
                                        valuesText: Object.entries(ref.values || {})
                                          .map(([k, v]) => `${k}=${v}`)
                                          .join(', '),
                                        specValuesText: Object.entries(ref.specValues || {})
                                          .map(([k, v]) => `${k}=${v}`)
                                          .join(', '),
                                        searchCodesText: (ref.searchCodes || []).join(', '),
                                      });
                                    }}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Hapus referensi"
                                    onClick={() => onDeleteRef(ref.id)}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </section>
              </div>
            );
          })()}

          {/* TAB 4: BACKUP & RESTORE (#5) */}
          {activeTab === 'backup' && (
            <div className="space-y-4">
              {(backupMsg || backupErr) && (
                <div
                  className={`rounded-md border px-3.5 py-2.5 ${
                    backupErr
                      ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                  }`}
                >
                  {backupErr || backupMsg}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {/* Manual Backup & Restore */}
                <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Backup & Restore Manual
                  </h2>
                  <p className="mt-1 text-slate-500 dark:text-slate-400">
                    Menyimpan seluruh data stok, daftar mesin, catatan, hashtag, arsip dimensi, penyesuaian kode manual, serta pengaturan aplikasi ke satu file <code className="font-mono">.gudangpart.json</code>.
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={async () => {
                        setBackupBusy(true);
                        setBackupErr('');
                        try {
                          await onDownloadManualBackup();
                          setBackupMsg('File backup berhasil diunduh & disimpan ke riwayat snapshot.');
                        } catch (e) {
                          setBackupErr(e instanceof Error ? e.message : 'Gagal membuat backup.');
                        } finally {
                          setBackupBusy(false);
                        }
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 font-medium text-white hover:bg-blue-700 cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      Unduh File Backup
                    </button>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={async () => {
                        setBackupBusy(true);
                        setBackupErr('');
                        try {
                          await onCreateSnapshotNow();
                          setBackupMsg('Snapshot backup lokal berhasil dibuat.');
                        } catch (e) {
                          setBackupErr(e instanceof Error ? e.message : 'Gagal menyimpan snapshot.');
                        } finally {
                          setBackupBusy(false);
                        }
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Archive className="h-4 w-4" />
                      Simpan Snapshot Lokal
                    </button>
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".json,.gudangpart.json"
                      className="hidden"
                      onChange={(e) => handleRestoreFileChange(e.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={() => restoreInputRef.current?.click()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-600 px-3.5 font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/40 cursor-pointer"
                    >
                      <Upload className="h-4 w-4" />
                      Restore dari File
                    </button>
                  </div>

                  {pendingRestore && (
                    <div className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
                      <p className="font-semibold text-amber-950 dark:text-amber-200">
                        Konfirmasi Restore: {pendingRestore.label}
                      </p>
                      <p className="mt-1 text-[11px] text-amber-900/90 dark:text-amber-300">
                        Berisi <strong>{pendingRestore.bundle.parts.length.toLocaleString('id-ID')}</strong> part &amp;{' '}
                        <strong>{pendingRestore.bundle.machines.length}</strong> mesin. Data saat ini akan diganti dengan isi backup ini.
                      </p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingRestore(null)}
                          className="rounded border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={backupBusy}
                          onClick={confirmRestore}
                          className="rounded bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700 cursor-pointer"
                        >
                          Ya, Pulihkan Data
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Automatic Backup Configuration */}
                <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Parameter Backup Otomatis
                      </h2>
                      <p className="mt-1 text-slate-500 dark:text-slate-400">
                        Backup terakhir:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {settings.autoBackup.lastBackupAt
                            ? formatTimestampId(settings.autoBackup.lastBackupAt)
                            : 'Belum pernah'}
                        </strong>
                      </p>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                      <input
                        type="checkbox"
                        checked={settings.autoBackup.enabled}
                        onChange={(e) => updateAutoBackup({ enabled: e.target.checked })}
                        className="h-4 w-4 accent-blue-600"
                      />
                      <span>Aktif</span>
                    </label>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                        Interval Backup
                      </span>
                      <select
                        value={settings.autoBackup.intervalHours}
                        onChange={(e) =>
                          updateAutoBackup({ intervalHours: Number(e.target.value) })
                        }
                        className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value={1}>Setiap 1 jam</option>
                        <option value={6}>Setiap 6 jam</option>
                        <option value={24}>Setiap 24 jam (harian)</option>
                        <option value={168}>Setiap 7 hari (mingguan)</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                        Maks. Snapshot Lokal Tersimpan
                      </span>
                      <select
                        value={settings.autoBackup.maxSnapshots}
                        onChange={(e) =>
                          updateAutoBackup({ maxSnapshots: Number(e.target.value) })
                        }
                        className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value={3}>3 snapshot terbaru</option>
                        <option value={5}>5 snapshot terbaru</option>
                        <option value={10}>10 snapshot terbaru</option>
                      </select>
                    </label>
                  </div>

                  <div className="mt-3 space-y-2">
                    <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={settings.autoBackup.backupOnImport}
                        onChange={(e) => updateAutoBackup({ backupOnImport: e.target.checked })}
                      />
                      <span>Buat backup otomatis setiap kali sebelum menerapkan impor data baru</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={settings.autoBackup.autoDownloadFile}
                        onChange={(e) => updateAutoBackup({ autoDownloadFile: e.target.checked })}
                      />
                      <span>Unduh otomatis file backup ke komputer/HP saat jadwal tercapai</span>
                    </label>
                  </div>
                </section>
              </div>

              {/* Saved Snapshots List */}
              <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Riwayat Snapshot Lokal ({backups.length})
                </h3>
                {backups.length === 0 ? (
                  <p className="mt-3 py-4 text-center italic text-slate-500 dark:text-slate-400">
                    Belum ada snapshot backup tersimpan di perangkat ini.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-200/80 dark:divide-slate-800">
                    {backups.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {snap.label}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {formatTimestampId(snap.createdAt)} · {snap.partsCount.toLocaleString('id-ID')} part ·{' '}
                            {snap.machinesCount} mesin · {formatBytesId(snap.sizeBytes)}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onDownloadSnapshot(snap)}
                            className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            Unduh
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingRestore({ label: snap.label, bundle: snap.bundle })
                            }
                            className="inline-flex h-7 items-center gap-1 rounded border border-emerald-600 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 cursor-pointer"
                          >
                            Restore
                          </button>
                          <IconBtn
                            size="sm"
                            tone="danger"
                            tooltip="Hapus snapshot"
                            onClick={() => onDeleteSnapshot(snap.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconBtn>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 5: LOG AKTIVITAS (#12) */}
          {activeTab === 'logs' && (
            <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Log Aktivitas Aplikasi ({filteredLogs.length}/{activityLogs.length})
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Mencatat perubahan data, pencarian, impor/ekspor, backup, sinkronisasi, peta, setting, dan navigasi.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={filteredLogs.length === 0}
                    onClick={exportLogsCsv}
                    className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    disabled={filteredLogs.length === 0}
                    onClick={exportLogsJson}
                    className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    JSON
                  </button>
                  {!confirmClearLogs ? (
                    <button
                      type="button"
                      disabled={activityLogs.length === 0}
                      onClick={() => setConfirmClearLogs(true)}
                      className="inline-flex h-8 items-center gap-1 rounded border border-red-300 bg-white px-2.5 text-[11px] font-medium text-red-700 hover:bg-red-50 disabled:opacity-40 dark:border-red-800 dark:bg-slate-950 dark:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Bersihkan
                    </button>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmClearLogs(false)}
                        className="h-8 rounded border border-slate-300 px-2 text-[11px] dark:border-slate-700 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setConfirmClearLogs(false);
                          await onClearActivityLogs();
                        }}
                        className="h-8 rounded bg-red-600 px-2.5 text-[11px] font-medium text-white hover:bg-red-700 cursor-pointer"
                      >
                        Ya, Hapus
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Cari aksi, kode, atau ringkasan log..."
                    className="h-8 w-full rounded border border-slate-300 bg-white pl-8 pr-7 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  {logSearch && (
                    <button
                      type="button"
                      onClick={() => setLogSearch('')}
                      aria-label="Hapus filter log"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <select
                  value={logCategory}
                  onChange={(e) => setLogCategory(e.target.value as 'all' | ActivityLogCategory)}
                  aria-label="Filter kategori log"
                  className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="all">Semua Kategori</option>
                  {(Object.keys(LOG_CATEGORY_LABELS) as ActivityLogCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {LOG_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1 text-[10px] text-slate-500">
                  <span>Dari</span>
                  <input
                    type="date"
                    value={logDateFrom}
                    onChange={(e) => setLogDateFrom(e.target.value)}
                    className="h-8 rounded border border-slate-300 bg-white px-1.5 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </label>
                <label className="flex items-center gap-1 text-[10px] text-slate-500">
                  <span>Sampai</span>
                  <input
                    type="date"
                    value={logDateTo}
                    onChange={(e) => setLogDateTo(e.target.value)}
                    className="h-8 rounded border border-slate-300 bg-white px-1.5 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </label>
                {(logSearch || logCategory !== 'all' || logDateFrom || logDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogSearch('');
                      setLogCategory('all');
                      setLogDateFrom('');
                      setLogDateTo('');
                    }}
                    className="h-8 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>

              {filteredLogs.length === 0 ? (
                <p className="py-8 text-center italic text-slate-500 dark:text-slate-400">
                  Belum ada catatan aktivitas yang cocok.
                </p>
              ) : (
                <>
                  <div ref={logScrollRef} className="max-h-[420px] overflow-auto rounded-md border border-slate-200 dark:border-slate-800">
                    <table className="w-full min-w-[540px] table-fixed border-collapse text-left text-[11px]">
                      <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <tr>
                          <th className="w-[18%] px-2.5 py-2 font-semibold">Waktu</th>
                          <th className="w-[15%] px-2 py-2 font-semibold">Kategori</th>
                          <th className="w-[18%] px-2 py-2 font-semibold">Aksi</th>
                          <th className="w-[49%] px-2 py-2 font-semibold">Ringkasan / Detail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                        {visibleLogs.map((entry) => (
                          <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="truncate px-2.5 py-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              {formatTimestampId(entry.timestamp)}
                            </td>
                            <td className="px-2 py-1.5">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${LOG_CATEGORY_STYLES[entry.category]}`}
                              >
                                {LOG_CATEGORY_LABELS[entry.category]}
                              </span>
                            </td>
                            <td className="truncate px-2 py-1.5 font-medium text-slate-800 dark:text-slate-200" title={entry.action}>
                              {entry.action}
                            </td>
                            <td className="px-2 py-1.5 text-slate-700 dark:text-slate-300">
                              <div className="truncate" title={entry.summary}>
                                {entry.summary}
                              </div>
                              {entry.details && (
                                <div className="truncate font-mono text-[10px] text-slate-400" title={entry.details}>
                                  {entry.details}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination bar matching Stock menu */}
                  <div className="flex flex-nowrap items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 sm:gap-2 sm:px-3 sm:py-1.5">
                    <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2">
                      <span className="hidden sm:inline">Baris:</span>
                      <select
                        value={effectiveLogPageSize}
                        onChange={(e) => {
                          setLogPageSize(Number(e.target.value));
                          setLogPage(1);
                        }}
                        aria-label="Jumlah baris log per halaman"
                        title="Jumlah baris log per halaman"
                        className="h-7 max-w-[92px] rounded border border-slate-300 bg-white px-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:max-w-none sm:px-2 sm:text-xs"
                      >
                        {logPageSizeOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === logTotal && logTotal > 25
                              ? `Semua (${opt.toLocaleString('id-ID')})`
                              : opt.toLocaleString('id-ID')}
                          </option>
                        ))}
                      </select>
                      <span className="hidden whitespace-nowrap font-mono tabular-nums sm:inline">
                        {logTotal === 0
                          ? '0'
                          : `${logStartIdx + 1}–${Math.min(logStartIdx + effectiveLogPageSize, logTotal)}`}{' '}
                        / {logTotal.toLocaleString('id-ID')}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                      <IconBtn
                        size="sm"
                        tooltip="Halaman pertama"
                        disabled={safeLogPage <= 1}
                        onClick={() => setLogPage(1)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronsLeft className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn
                        size="sm"
                        tooltip="Sebelumnya"
                        disabled={safeLogPage <= 1}
                        onClick={() => setLogPage(safeLogPage - 1)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </IconBtn>
                      <div className="flex items-center gap-1 px-0.5 font-mono text-[11px] tabular-nums sm:px-1 sm:text-xs">
                        <input
                          type="number"
                          min={1}
                          max={logTotalPages}
                          value={safeLogPage}
                          onChange={(e) => {
                            const n = Number.parseInt(e.target.value, 10);
                            if (Number.isFinite(n)) setLogPage(Math.min(Math.max(1, n), logTotalPages));
                          }}
                          aria-label="Nomor halaman log"
                          className="h-7 w-11 rounded border border-slate-300 bg-white px-1 text-center text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-14 sm:px-1.5 sm:text-xs"
                        />
                        <span className="whitespace-nowrap">/ {logTotalPages.toLocaleString('id-ID')}</span>
                      </div>
                      <IconBtn
                        size="sm"
                        tooltip="Berikutnya"
                        disabled={safeLogPage >= logTotalPages}
                        onClick={() => setLogPage(safeLogPage + 1)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn
                        size="sm"
                        tooltip="Halaman terakhir"
                        disabled={safeLogPage >= logTotalPages}
                        onClick={() => setLogPage(logTotalPages)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronsRight className="h-4 w-4" />
                      </IconBtn>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* TAB: FORMAT KODE & LOKASI TIDAK SESUAI FORMAT */}
          {activeTab === 'formats' && (() => {
            const activeList = formatSubTab === 'code' ? filteredFormatCodes : filteredFormatLocations;
            const totalItems = activeList.length;
            const fmtSizeOpts = buildPageSizeOptions(totalItems);
            const effSize = formatPageSize >= totalItems && totalItems > 0 ? totalItems : formatPageSize;
            const fmtTotalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, effSize)));
            const safeFmtPage = Math.min(Math.max(1, formatPage), fmtTotalPages);
            const fmtStartIdx = (safeFmtPage - 1) * effSize;

            const customRuleFormNode = ruleFormOpen ? (
              <form
                onSubmit={handleSaveCustomRule}
                className="rounded-md border border-blue-200 bg-white p-3 text-xs shadow-2xs dark:border-blue-900 dark:bg-slate-900"
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {editingRuleId ? 'Edit Format Lokasi Kustom' : 'Daftarkan Format Lokasi Baru'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRuleFormOpen(false);
                      setEditingRuleId(null);
                      setRuleError('');
                    }}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Tutup form format lokasi"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {ruleError && (
                  <div className="mb-2.5 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                    {ruleError}
                  </div>
                )}

                {/* Mode switcher */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                  <div className="inline-flex flex-wrap rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setRuleDraft((prev) => ({ ...prev, mode: 'template' }))}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        ruleDraft.mode === 'template'
                          ? 'bg-white text-blue-700 shadow-2xs dark:bg-slate-950 dark:text-blue-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      Penyusun Format Bebas
                    </button>
                    <button
                      type="button"
                      onClick={() => setRuleDraft((prev) => ({ ...prev, mode: 'simple' }))}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                        ruleDraft.mode === 'simple'
                          ? 'bg-white text-blue-700 shadow-2xs dark:bg-slate-950 dark:text-blue-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      Pola Sederhana
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {ruleDraft.mode === 'template'
                      ? 'Susun bebas: Teks + Urutan Angka / Pilihan Kustom'
                      : 'Cocokkan kata kunci atau awalan secara otomatis'}
                  </span>
                </div>

                {/* Common header fields */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <label className="block sm:col-span-5">
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      Nama Format / Kelompok
                    </span>
                    <input
                      type="text"
                      value={ruleDraft.name}
                      onChange={(e) => setRuleDraft((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder={
                        ruleDraft.mode === 'template' ? 'cth: Rak Dalam Saft' : 'cth: Almari Coklat'
                      }
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                  <label className="block sm:col-span-3">
                    <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      Kode Rak/Area di Peta
                    </span>
                    <input
                      type="text"
                      value={ruleDraft.rackArea}
                      onChange={(e) =>
                        setRuleDraft((prev) => ({
                          ...prev,
                          rackArea: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                        }))
                      }
                      placeholder="cth: RAKSAFT"
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                    <label className="block">
                      <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Tingkat Default
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={ruleDraft.defaultTier}
                        onChange={(e) =>
                          setRuleDraft((prev) => ({ ...prev, defaultTier: e.target.value }))
                        }
                        placeholder="Ops."
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Box Default
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={ruleDraft.defaultBox}
                        onChange={(e) =>
                          setRuleDraft((prev) => ({ ...prev, defaultBox: e.target.value }))
                        }
                        placeholder="Ops."
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </label>
                  </div>
                </div>

                {ruleDraft.mode === 'template' ? (
                  <div className="mt-3 space-y-2.5">
                    {/* Quick presets */}
                    <div className="flex flex-wrap items-center gap-1.5 rounded border border-dashed border-slate-300 bg-slate-50/80 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950/40">
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        Isi Cepat:
                      </span>
                      <button
                        type="button"
                        onClick={() => applyTemplatePreset('saft-no')}
                        className="rounded border border-blue-200 bg-white px-2 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300 cursor-pointer"
                      >
                        Rak Dalam Saft + No.
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTemplatePreset('almari-choice')}
                        className="rounded border border-purple-200 bg-white px-2 py-0.5 text-[10px] font-medium text-purple-700 hover:bg-purple-50 dark:border-purple-800 dark:bg-slate-900 dark:text-purple-300 cursor-pointer"
                      >
                        Almari Kaca + Kanan/Kiri + Atas/Bawah
                      </button>
                    </div>

                    {/* Ordered segment builder */}
                    <div className="space-y-1.5">
                      {ruleDraft.segments.map((seg, idx) => {
                        const kindTone =
                          seg.kind === 'text'
                            ? 'border-blue-200 bg-blue-50/50 dark:border-blue-900/70 dark:bg-blue-950/20'
                            : seg.kind === 'number'
                              ? 'border-amber-200 bg-amber-50/50 dark:border-amber-900/70 dark:bg-amber-950/20'
                              : 'border-purple-200 bg-purple-50/50 dark:border-purple-900/70 dark:bg-purple-950/20';
                        const badgeTone =
                          seg.kind === 'text'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/70 dark:text-blue-200'
                            : seg.kind === 'number'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200'
                              : 'bg-purple-100 text-purple-800 dark:bg-purple-900/70 dark:text-purple-200';
                        return (
                          <div key={seg.id}>
                            {idx > 0 && (
                              <div className="my-0.5 flex items-center justify-center">
                                <span className="rounded bg-slate-200 px-1.5 py-0 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  +
                                </span>
                              </div>
                            )}
                            <div className={`rounded-md border p-2 ${kindTone}`}>
                              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${badgeTone}`}>
                                    #{idx + 1}
                                  </span>
                                  <select
                                    value={seg.kind}
                                    onChange={(e) => {
                                      const nextKind = e.target.value as CustomLocationSegmentKind;
                                      updateDraftSegment(seg.id, {
                                        kind: nextKind,
                                        role: nextKind === 'number' ? 'tier' : 'none',
                                      });
                                    }}
                                    className="h-6 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                    aria-label={`Jenis bagian ${idx + 1}`}
                                  >
                                    <option value="text">Teks Tetap</option>
                                    <option value="number">Urutan Angka</option>
                                    <option value="choice">Pilihan Kustom</option>
                                  </select>
                                  <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 dark:text-slate-300 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={seg.optional}
                                      onChange={(e) =>
                                        updateDraftSegment(seg.id, { optional: e.target.checked })
                                      }
                                      className="h-3 w-3 rounded border-slate-300"
                                    />
                                    <span>Opsional</span>
                                  </label>
                                </div>
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => moveDraftSegment(idx, -1)}
                                    disabled={idx === 0}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                                    title="Geser ke atas"
                                  >
                                    <ArrowUp className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveDraftSegment(idx, 1)}
                                    disabled={idx === ruleDraft.segments.length - 1}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                                    title="Geser ke bawah"
                                  >
                                    <ArrowDown className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeDraftSegment(seg.id)}
                                    disabled={ruleDraft.segments.length <= 1}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-red-200 bg-white text-red-600 hover:bg-red-50 disabled:opacity-35 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 cursor-pointer"
                                    title="Hapus bagian"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>

                              {seg.kind === 'text' ? (
                                <label className="block">
                                  <span className="mb-0.5 block text-[10px] text-slate-600 dark:text-slate-400">
                                    Teks yang dikenali (tidak peka huruf besar/kecil; titik akhir fleksibel)
                                  </span>
                                  <input
                                    type="text"
                                    value={seg.value}
                                    onChange={(e) =>
                                      updateDraftSegment(seg.id, { value: e.target.value })
                                    }
                                    placeholder={idx === 0 ? 'cth: Rak Dalam Saft' : 'cth: No.'}
                                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                  />
                                </label>
                              ) : seg.kind === 'number' ? (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                                  <label className="block sm:col-span-3">
                                    <span className="mb-0.5 block text-[10px] text-slate-600 dark:text-slate-400">
                                      Mulai dari
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      value={seg.startFrom}
                                      onChange={(e) =>
                                        updateDraftSegment(seg.id, { startFrom: e.target.value })
                                      }
                                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                    />
                                  </label>
                                  <label className="block sm:col-span-3">
                                    <span className="mb-0.5 block text-[10px] text-slate-600 dark:text-slate-400">
                                      Maks (ops)
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      value={seg.maxValue}
                                      onChange={(e) =>
                                        updateDraftSegment(seg.id, { maxValue: e.target.value })
                                      }
                                      placeholder="Bebas"
                                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                    />
                                  </label>
                                  <label className="block sm:col-span-6">
                                    <span className="mb-0.5 block text-[10px] text-slate-600 dark:text-slate-400">
                                      Fungsi di Peta Gudang
                                    </span>
                                    <select
                                      value={seg.role}
                                      onChange={(e) =>
                                        updateDraftSegment(seg.id, {
                                          role: e.target.value as CustomLocationSegmentRole,
                                        })
                                      }
                                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                    >
                                      <option value="tier">Sebagai Tingkat / Saft</option>
                                      <option value="box">Sebagai Box / Kotak / No</option>
                                      <option value="none">Hanya Label (tanpa koordinat)</option>
                                    </select>
                                  </label>
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                                  <label className="block sm:col-span-7">
                                    <span className="mb-0.5 block text-[10px] text-slate-600 dark:text-slate-400">
                                      Daftar pilihan (pisahkan dengan koma)
                                    </span>
                                    <input
                                      type="text"
                                      value={seg.optionsText}
                                      onChange={(e) =>
                                        updateDraftSegment(seg.id, { optionsText: e.target.value })
                                      }
                                      placeholder="cth: Kanan, Kiri atau Atas, Bawah"
                                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                    />
                                  </label>
                                  <label className="block sm:col-span-5">
                                    <span className="mb-0.5 block text-[10px] text-slate-600 dark:text-slate-400">
                                      Fungsi di Peta Gudang
                                    </span>
                                    <select
                                      value={seg.role}
                                      onChange={(e) =>
                                        updateDraftSegment(seg.id, {
                                          role: e.target.value as CustomLocationSegmentRole,
                                        })
                                      }
                                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                                    >
                                      <option value="none">Hanya Label</option>
                                      <option value="tier">Sebagai Tingkat (urutan 1, 2…)</option>
                                      <option value="box">Sebagai Box / Sisi (urutan 1, 2…)</option>
                                      <option value="stack">Posisi Tumpuk (Atas / Bawah)</option>
                                    </select>
                                  </label>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Add segment buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => addDraftSegment('text')}
                        className="inline-flex h-7 items-center gap-1 rounded border border-blue-300 bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Teks
                      </button>
                      <button
                        type="button"
                        onClick={() => addDraftSegment('number')}
                        className="inline-flex h-7 items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Urutan Angka
                      </button>
                      <button
                        type="button"
                        onClick={() => addDraftSegment('choice')}
                        className="inline-flex h-7 items-center gap-1 rounded border border-purple-300 bg-purple-50 px-2.5 text-[11px] font-semibold text-purple-800 hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Pilihan Kustom
                      </button>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Boleh hanya Tingkat, hanya Box, keduanya, atau label saja.
                      </span>
                    </div>

                    {/* Live syntax & sample preview */}
                    {(ruleDraftPreview.syntax || ruleDraftPreview.sampleExamples.length > 0) && (
                      <div className="rounded-md border border-slate-200 bg-slate-50 p-2 text-[11px] dark:border-slate-800 dark:bg-slate-950/60">
                        {ruleDraftPreview.syntax && (
                          <div className="mb-1 break-words">
                            <span className="font-semibold text-slate-600 dark:text-slate-400">
                              Susunan:{' '}
                            </span>
                            <code className="font-mono text-[10px] text-slate-900 dark:text-slate-100">
                              {ruleDraftPreview.syntax}
                            </code>
                          </div>
                        )}
                        {ruleDraftPreview.sampleExamples.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              Contoh valid:
                            </span>
                            {ruleDraftPreview.sampleExamples.map((ex) => (
                              <span
                                key={ex}
                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                {ex}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <label className="block sm:col-span-4">
                      <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Jenis Pencocokan
                      </span>
                      <select
                        value={ruleDraft.matchType}
                        onChange={(e) =>
                          setRuleDraft((prev) => ({
                            ...prev,
                            matchType: e.target.value as 'contains' | 'prefix',
                          }))
                        }
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="contains">Mengandung Teks (Frasa)</option>
                        <option value="prefix">Diawali Kode / Awalan</option>
                      </select>
                    </label>
                    <label className="block sm:col-span-8">
                      <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Pola Teks (pisahkan koma jika lebih dari 1)
                      </span>
                      <input
                        type="text"
                        value={ruleDraft.patternsText}
                        onChange={(e) =>
                          setRuleDraft((prev) => ({ ...prev, patternsText: e.target.value }))
                        }
                        placeholder={
                          ruleDraft.matchType === 'prefix' ? 'cth: AL' : 'cth: almari coklat, lemari coklat'
                        }
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </label>
                    <label className="block sm:col-span-12">
                      <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Urutan Angka (jika ada 2 angka)
                      </span>
                      <select
                        value={ruleDraft.parseOrder}
                        onChange={(e) =>
                          setRuleDraft((prev) => ({
                            ...prev,
                            parseOrder: e.target.value as 'auto' | 'tier-box' | 'box-tier',
                          }))
                        }
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="auto">Otomatis (Tingkat.Kotak / Tanda Strip)</option>
                        <option value="tier-box">Tingkat lalu Kotak (cth: C.3 = T.3 K.3)</option>
                        <option value="box-tier">Kotak lalu Tingkat (cth: 1 - 5 = K.1 T.5)</option>
                      </select>
                    </label>
                  </div>
                )}

                <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-600 dark:text-slate-300">
                      Pratinjau kecocokan di stok:{' '}
                      <strong className="font-mono text-blue-700 dark:text-blue-400">
                        {ruleDraftPreview.count.toLocaleString('id-ID')} item
                      </strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRuleFormOpen(false);
                          setEditingRuleId(null);
                          setRuleError('');
                        }}
                        className="h-7 rounded border border-slate-300 px-3 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="h-7 rounded bg-blue-600 px-3 text-[11px] font-semibold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        {editingRuleId ? 'Simpan Perubahan' : 'Daftarkan Format'}
                      </button>
                    </div>
                  </div>
                  {ruleDraftPreview.samples.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Terdeteksi di stok:
                      </span>
                      {ruleDraftPreview.samples.map((loc) => (
                        <span
                          key={loc}
                          className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                          {loc}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </form>
            ) : null;

            const builtinFormatSpecs = [
              {
                id: 'rack-box',
                title: 'Rak Bernomor & Kotak',
                syntax: 'KELOMPOK.RAK - TINGKAT.BOX',
                badge: 'Standar Utama',
                count: builtinFormatStats.rackBox,
                summary: 'Digunakan untuk rak terkelompok (A–Z atau Romawi) dengan nomor rak, tingkat, dan nomor kotak.',
                tokens: [
                  { seg: 'A', role: 'Kelompok Rak (huruf / Romawi)' },
                  { seg: '.', role: 'Pemisah titik (tanpa spasi)' },
                  { seg: '1', role: 'Nomor Rak' },
                  { seg: ' - ', role: 'Pemisah strip dengan spasi' },
                  { seg: '3', role: 'Tingkat / Shelf' },
                  { seg: '.', role: 'Pemisah titik' },
                  { seg: '4', role: 'Nomor Box / Kotak' },
                ],
                mapRule: 'Membentuk area "A.1" di Peta Gudang. Jika box > 5 per tingkat, otomatis menyusun 2 kolom mengular (1–5 lalu 6–10).',
                validExamples: ['A.1 - 3.4', 'C.2 - 1.5', 'E.1 - 2.8'],
                invalidExamples: ['A1 - 3.4 (kurang titik)', 'A.1 - 3 . 4 (spasi berlebih)', 'RAK A.1 - 3.4'],
              },
              {
                id: 'full-tier',
                title: 'Tingkat Penuh (Barang Besar Tanpa Box)',
                syntax: 'KELOMPOK.RAK - TINGKAT',
                badge: 'Tanpa Box',
                count: builtinFormatStats.fullTier,
                summary: 'Menandai barang berukuran besar yang menempati seluruh lebar tingkat tanpa nomor kotak.',
                tokens: [
                  { seg: 'A', role: 'Kelompok Rak' },
                  { seg: '.', role: 'Pemisah titik' },
                  { seg: '1', role: 'Nomor Rak' },
                  { seg: ' - ', role: 'Pemisah strip' },
                  { seg: '5', role: 'Nomor Tingkat Penuh' },
                ],
                mapRule: 'Di Informasi Rak Peta Gudang, tampil sebagai kontainer memanjang yang menyelimuti seluruh tingkat terkait.',
                validExamples: ['A.1 - 5', 'B.2 - 1', 'D.3 - 4'],
                invalidExamples: ['A.1 (belum ada tingkat)', 'A1 - 5'],
              },
              {
                id: 'area-romawi',
                title: 'Area / Romawi Tanpa Nomor Rak',
                syntax: 'AREA - TINGKAT.BOX',
                badge: 'Romawi / Area',
                count: builtinFormatStats.areaBox,
                summary: 'Untuk rak dengan kode area tunggal (misalnya Romawi VIII, IX, VI) yang langsung diikuti tingkat (huruf/angka) dan kotak.',
                tokens: [
                  { seg: 'VIII', role: 'Kode Area (Romawi / Huruf)' },
                  { seg: ' - ', role: 'Pemisah strip' },
                  { seg: 'B', role: 'Tingkat (A–Z atau Angka)' },
                  { seg: '.', role: 'Pemisah titik' },
                  { seg: '1', role: 'Nomor Box / Kotak' },
                ],
                mapRule: 'Membentuk area langsung bernama kode tersebut (mis. "VIII", "IX") dengan tingkat huruf/angka berurutan.',
                validExamples: ['VIII - B.1', 'IX - 2.2', 'VI - D.4'],
                invalidExamples: ['RAK VIII - C.2', 'VIII - B (kurang nomor box)', 'VIII B.1'],
              },
              {
                id: 'stacked-pos',
                title: 'Kotak Bertumpuk Atas / Bawah',
                syntax: '<FORMAT STANDAR> Atas | Bawah',
                badge: 'Posisi Tumpuk',
                count: builtinFormatStats.stackedPos,
                summary: 'Akhiran opsional untuk membedakan 2 kotak yang ditumpuk dalam 1 sel tingkat yang sama.',
                tokens: [
                  { seg: 'E.1 - 3.1', role: 'Format Rak/Area Standar' },
                  { seg: ' ', role: 'Spasi pemisah' },
                  { seg: 'Atas / Bawah', role: 'Label posisi tumpuk' },
                ],
                mapRule: 'Di Peta Gudang ditampilkan dalam 1 kotak sel dengan pembagian baris/indikator Atas dan Bawah.',
                validExamples: ['E.1 - 3.1 Bawah', 'E.1 - 3.1 Atas', 'IV - D.1 Bawah'],
                invalidExamples: ['E.1-3.1-Bawah'],
              },
            ];

            return (
              <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                {/* Clean Header + Top-right Info button */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Pemeriksaan Format Kode &amp; Lokasi Sparepart
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Tinjau kode &amp; lokasi yang belum standar, sesuaikan cepat per grup, atau lihat detail format terdaftar.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFormatScanTick((t) => t + 1);
                        onRefreshFormats?.(
                          `Format diperiksa ulang: ${invalidParts.length} kode, ${nonEmptyInvalidLocations.length} lokasi belum standar, ${allSpaceFixes.length} perbedaan spasi/titik.`,
                        );
                      }}
                      title="Periksa ulang semua format kode, lokasi rak, dan aturan kustom"
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Cek Ulang Format</span>
                    </button>
                    {formatSubTab === 'location' && fixableLocations.length > 0 && onBatchApplySuggestedLocations && (
                      <button
                        type="button"
                        disabled={batchFixingLocations}
                        onClick={async () => {
                          setBatchFixingLocations(true);
                          try {
                            await onBatchApplySuggestedLocations(fixableLocations);
                          } finally {
                            setBatchFixingLocations(false);
                          }
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {batchFixingLocations
                          ? 'Menerapkan...'
                          : `Terapkan Semua Saran Pasti (${fixableLocations.length.toLocaleString('id-ID')})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowFormatInfo(true)}
                      title="Panduan Standar Format Kode & Lokasi Rak"
                      aria-label="Informasi standar format kode dan lokasi"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Info className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Sub-tabs + Search row */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFormatSubTab('code')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer ${
                        formatSubTab === 'code'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <span>Kode Sparepart</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          formatSubTab === 'code'
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                        }`}
                      >
                        {invalidParts.length.toLocaleString('id-ID')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormatSubTab('location')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer ${
                        formatSubTab === 'location'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>Lokasi Rak</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          formatSubTab === 'location'
                            ? 'bg-white/20 text-white'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300'
                        }`}
                      >
                        {nonEmptyInvalidLocations.length.toLocaleString('id-ID')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormatSubTab('registered')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer ${
                        formatSubTab === 'registered'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      <span>Format Terdaftar</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                          formatSubTab === 'registered'
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {4 + customLocationRules.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormatSubTab('insights')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 sm:px-3 text-xs font-medium transition-colors cursor-pointer ${
                        formatSubTab === 'insights'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Analisis Data</span>
                    </button>
                  </div>

                  {(formatSubTab === 'code' || formatSubTab === 'location') && (
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      {formatSubTab === 'location' && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={includeEmptyLocations}
                            onChange={(e) => setIncludeEmptyLocations(e.target.checked)}
                          />
                          <span>Sertakan lokasi kosong ({emptyLocationCount.toLocaleString('id-ID')})</span>
                        </label>
                      )}
                      <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={formatSearch}
                          onChange={(e) => setFormatSearch(e.target.value)}
                          placeholder="Cari kode, nama barang, lokasi, alasan..."
                          className="h-8 w-full rounded border border-slate-300 bg-white pl-8 pr-7 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        {formatSearch && (
                          <button
                            type="button"
                            onClick={() => setFormatSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                            aria-label="Hapus pencarian format"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact Registered-Formats Bar + Inline Form (when opened from Lokasi Rak) + Smart Grouping Filters */}
                {formatSubTab === 'location' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          Format Lokasi Terdaftar:
                        </span>
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] border border-slate-200 dark:border-slate-700 dark:bg-slate-900">
                          4 Bawaan
                        </span>
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] border border-slate-200 dark:border-slate-700 dark:bg-slate-900">
                          {customLocationRules.length} Kustom ({customLocationRules.filter((r) => r.enabled).length} aktif)
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFormatSubTab('registered')}
                          className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Lihat Detail &amp; Kelola →
                        </button>
                        <button
                          type="button"
                          onClick={openNewRuleForm}
                          className="inline-flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-700 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Daftarkan Format Baru
                        </button>
                      </div>
                    </div>

                    {customRuleFormNode}

                    {/* Toolbar: Smart Grouping vs Semua Item + Group Kind Filter + Batch Spasi/Titik */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-950">
                          <button
                            type="button"
                            onClick={() => {
                              setLocationViewMode('grouped');
                              setSelectedGroupId(null);
                            }}
                            className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-[11px] font-medium cursor-pointer ${
                              locationViewMode === 'grouped'
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                            }`}
                          >
                            <Layers className="h-3.5 w-3.5" />
                            <span>Smart Grouping ({filteredSmartGroups.length})</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setLocationViewMode('list')}
                            className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-[11px] font-medium cursor-pointer ${
                              locationViewMode === 'list'
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                            }`}
                          >
                            <span>Semua Item ({filteredFormatLocations.length.toLocaleString('id-ID')})</span>
                          </button>
                        </div>

                        {/* Group Category Filter */}
                        {locationKindOptions.length > 0 && (
                          <div className="flex items-center gap-1">
                            <select
                              value={locationKindFilter}
                              onChange={(e) => {
                                setLocationKindFilter(e.target.value);
                                setSelectedGroupId(null);
                              }}
                              aria-label="Filter jenis pengelompokan lokasi"
                              className="h-8 max-w-full rounded-md border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              <option value="all">
                                Semua Pengelompokan ({smartLocationGroups.length} grup)
                              </option>
                              {locationKindOptions.map((opt) => (
                                <option key={opt.kindLabel} value={opt.kindLabel}>
                                  {opt.kindLabel} ({opt.groupCount} grup · {opt.partCount.toLocaleString('id-ID')} item)
                                </option>
                              ))}
                            </select>
                            {locationKindFilter !== 'all' && (
                              <button
                                type="button"
                                onClick={() => setLocationKindFilter('all')}
                                title="Reset filter pengelompokan"
                                className="inline-flex h-8 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {allSpaceFixes.length > 0 && onBatchNormalizeLocationSpaces && (
                          <button
                            type="button"
                            disabled={fixingSpaceKey !== null}
                            onClick={async () => {
                              setFixingSpaceKey('__all__');
                              try {
                                await onBatchNormalizeLocationSpaces(
                                  allSpaceFixes,
                                  'Semua perbedaan spasi & titik lokasi',
                                );
                              } finally {
                                setFixingSpaceKey(null);
                              }
                            }}
                            title="Sesuaikan otomatis semua lokasi yang hanya berbeda spasi atau tanda titik (tanpa membuat format kustom baru). Perubahan dicatat & dapat dikembalikan."
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-teal-600 bg-teal-600 px-2.5 text-[11px] font-semibold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            {fixingSpaceKey === '__all__'
                              ? 'Menyesuaikan...'
                              : `Sesuaikan Spasi & Titik Semua (${allSpaceFixes.length.toLocaleString('id-ID')})`}
                          </button>
                        )}

                        {selectedGroup && locationViewMode === 'list' && (
                          <div className="flex items-center gap-2 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
                            <span>
                              Grup: <strong>{selectedGroup.label}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedGroupId(null)}
                              className="font-semibold underline underline-offset-2 hover:text-blue-950 dark:hover:text-white cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Compact link to dedicated Catatan Penyesuaian tab + quick Undo last batch */}
                    {(locationSpaceUndoHistory.length > 0 || partOverrides.length > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-teal-200 bg-teal-50/70 px-3 py-2 text-[11px] dark:border-teal-900/70 dark:bg-teal-950/30">
                        <div className="flex flex-wrap items-center gap-2 text-teal-900 dark:text-teal-200">
                          <History className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Tersimpan{' '}
                            <strong className="font-mono">
                              {(locationSpaceUndoHistory.length + partOverrides.length).toLocaleString('id-ID')}
                            </strong>{' '}
                            catatan penyesuaian ({locationSpaceUndoHistory.length} batch cepat, {partOverrides.length} manual).
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {locationSpaceUndoHistory.length > 0 && onRevertLocationSpaceBatch && (
                            <button
                              type="button"
                              onClick={() => onRevertLocationSpaceBatch(locationSpaceUndoHistory[0].id)}
                              className="inline-flex h-7 items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 cursor-pointer"
                            >
                              <Undo2 className="h-3 w-3" />
                              Undo Batch Terakhir
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setActiveTab('changes')}
                            className="inline-flex h-7 items-center gap-1 rounded border border-teal-600 bg-white px-2.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-200 dark:hover:bg-teal-950 cursor-pointer"
                          >
                            Buka Catatan Penyesuaian →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Table / Registered Formats / Smart Grouping / Read-only Insights content */}
                {formatSubTab === 'registered' ? (
                  <div className="space-y-4">
                    {/* Built-in Standard Location Formats */}
                    <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Format Lokasi Standar Bawaan ({builtinFormatSpecs.length} pola)
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Klik <strong>Detail Penyusunan</strong> pada tiap format untuk melihat struktur segmen, aturan Peta Gudang, dan contoh penulisan.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {builtinFormatSpecs.map((spec) => {
                          const isExp = expandedBuiltinFormatId === spec.id;
                          return (
                            <div
                              key={spec.id}
                              className="rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                                      {spec.title}
                                    </span>
                                    <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                                      {spec.badge}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setViewingLocSearch('');
                                        setViewingLocMode('unique');
                                        setViewingFormatLocs({
                                          kind: 'builtin',
                                          id: spec.id,
                                          title: spec.title,
                                          subtitle: spec.syntax,
                                        });
                                      }}
                                      title="Lihat daftar lokasi yang menggunakan format ini"
                                      className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-700 underline-offset-2 hover:bg-blue-100 hover:underline dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 cursor-pointer"
                                    >
                                      {spec.count.toLocaleString('id-ID')} item cocok
                                    </button>
                                  </div>
                                  <div className="mt-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    {spec.syntax}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setViewingLocSearch('');
                                      setViewingLocMode('unique');
                                      setViewingFormatLocs({
                                        kind: 'builtin',
                                        id: spec.id,
                                        title: spec.title,
                                        subtitle: spec.syntax,
                                      });
                                    }}
                                    className="inline-flex h-7 items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 cursor-pointer"
                                  >
                                    <MapPin className="h-3 w-3" />
                                    <span>Lihat Lokasi</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedBuiltinFormatId((cur) => (cur === spec.id ? null : spec.id))
                                    }
                                    className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                                  >
                                    <span>Detail Penyusunan</span>
                                    {isExp ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                  </button>
                                </div>
                              </div>

                              {isExp && (
                                <div className="space-y-2.5 border-t border-slate-200 bg-slate-50/70 px-3 py-3 text-[11px] dark:border-slate-800 dark:bg-slate-950/50">
                                  <p className="text-slate-600 dark:text-slate-300">{spec.summary}</p>
                                  <div>
                                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                      Susunan Segmen Pola
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {spec.tokens.map((tk, idx) => (
                                        <div
                                          key={`${spec.id}-tok-${idx}`}
                                          className="flex flex-col rounded border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                                        >
                                          <code className="font-mono text-xs font-bold text-blue-700 dark:text-blue-300">
                                            {tk.seg === ' ' ? '␣ (spasi)' : tk.seg}
                                          </code>
                                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                            {tk.role}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                  <div className="rounded border border-indigo-200 bg-indigo-50/60 px-2.5 py-1.5 text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
                                    <strong>Pemetaan Peta Gudang:</strong> {spec.mapRule}
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <div className="rounded border border-emerald-200 bg-emerald-50/50 p-2 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                                      <div className="mb-1 font-semibold text-emerald-800 dark:text-emerald-300">
                                        Contoh Valid
                                      </div>
                                      <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                                        {spec.validExamples.map((ex) => (
                                          <span
                                            key={ex}
                                            className="rounded bg-white px-1.5 py-0.5 text-emerald-700 border border-emerald-200 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                                          >
                                            {ex}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                    <div className="rounded border border-amber-200 bg-amber-50/50 p-2 dark:border-amber-900/60 dark:bg-amber-950/30">
                                      <div className="mb-1 font-semibold text-amber-800 dark:text-amber-300">
                                        Perlu Penyesuaian
                                      </div>
                                      <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                                        {spec.invalidExamples.map((ex) => (
                                          <span
                                            key={ex}
                                            className="rounded bg-white px-1.5 py-0.5 text-amber-700 border border-amber-200 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300"
                                          >
                                            {ex}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Custom Location Rules Section */}
                    <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Format Lokasi Kustom Terdaftar ({customLocationRules.length})
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Format kustom aktif otomatis dianggap valid &amp; dipetakan ke Kode Rak/Area Peta sesuai detail penyusunannya.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={openNewRuleForm}
                          className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-600 px-3 text-[11px] font-semibold text-white hover:bg-blue-700 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Daftarkan Format Baru
                        </button>
                      </div>

                      {ruleFormOpen && <div className="mb-3">{customRuleFormNode}</div>}

                      {customLocationRules.length === 0 ? (
                        <div className="rounded-md border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                          Belum ada format lokasi kustom terdaftar. Tambahkan lewat tombol{' '}
                          <strong>Daftarkan Format Baru</strong> atau dari menu <strong>Lokasi Rak → Smart Grouping</strong>.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {customLocationRules.map((rule) => {
                            const hitCount = ruleMatchCounts.get(rule.id) || 0;
                            const isExp = !!expandedCustomRuleIds[rule.id];
                            const orderLabel =
                              rule.parseOrder === 'tier-box'
                                ? 'Tingkat lalu Kotak (cth: C.3 → Tingkat C, Kotak 3)'
                                : rule.parseOrder === 'box-tier'
                                  ? 'Kotak lalu Tingkat (cth: 1 - 5 → Kotak 1, Tingkat 5)'
                                  : 'Otomatis (Tingkat.Kotak atau tanda strip)';
                            const isTemplateRule = rule.mode === 'template' && (rule.segments?.length || 0) > 0;
                            const firstPattern = rule.patterns[0] || rule.name;
                            const templateSamples = isTemplateRule
                              ? buildTemplateSamples(rule.segments || [])
                              : [];
                            const sampleLoc = isTemplateRule
                              ? templateSamples[0] || rule.name
                              : rule.matchType === 'prefix'
                                ? `${firstPattern} - 1.2`
                                : `${firstPattern} 1.2`;
                            const summaryLine = isTemplateRule
                              ? formatTemplateSyntax(rule.segments || [])
                              : rule.patterns.join(', ');
                            return (
                              <div
                                key={rule.id}
                                className={`rounded-md border transition-colors ${
                                  rule.enabled
                                    ? 'border-emerald-200 bg-white dark:border-emerald-900/60 dark:bg-slate-900'
                                    : 'border-slate-200 bg-slate-100/80 opacity-75 dark:border-slate-800 dark:bg-slate-900/50'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-[11px]">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                                        {rule.name}
                                      </span>
                                      <span
                                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                          isTemplateRule
                                            ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300'
                                            : 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
                                        }`}
                                      >
                                        {isTemplateRule ? 'Susunan Bebas' : 'Pola Sederhana'}
                                      </span>
                                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                                        Peta: {rule.rackArea}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setViewingLocSearch('');
                                          setViewingLocMode('unique');
                                          setViewingFormatLocs({
                                            kind: 'custom',
                                            id: rule.id,
                                            title: rule.name,
                                            subtitle: `Area Peta: ${rule.rackArea} · ${summaryLine}`,
                                          });
                                        }}
                                        title="Lihat daftar lokasi yang cocok dengan format kustom ini"
                                        className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-700 underline-offset-2 hover:bg-blue-100 hover:underline dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 cursor-pointer"
                                      >
                                        {hitCount.toLocaleString('id-ID')} item cocok
                                      </button>
                                    </div>
                                    <div className="mt-0.5 break-words text-[10px] text-slate-500 dark:text-slate-400">
                                      {isTemplateRule
                                        ? 'Susunan: '
                                        : rule.matchType === 'prefix'
                                          ? 'Diawali: '
                                          : 'Mengandung: '}
                                      <span className="font-mono text-slate-700 dark:text-slate-300">
                                        {summaryLine}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setViewingLocSearch('');
                                        setViewingLocMode('unique');
                                        setViewingFormatLocs({
                                          kind: 'custom',
                                          id: rule.id,
                                          title: rule.name,
                                          subtitle: `Area Peta: ${rule.rackArea} · ${summaryLine}`,
                                        });
                                      }}
                                      className="inline-flex h-7 items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 text-[10px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 cursor-pointer"
                                    >
                                      <MapPin className="h-3 w-3" />
                                      <span>Lihat Lokasi</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedCustomRuleIds((prev) => ({
                                          ...prev,
                                          [rule.id]: !prev[rule.id],
                                        }))
                                      }
                                      className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                                    >
                                      <span>Detail Penyusunan</span>
                                      {isExp ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleCustomRule(rule.id)}
                                      className={`h-7 rounded border px-2 text-[10px] font-semibold cursor-pointer ${
                                        rule.enabled
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                          : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                      }`}
                                    >
                                      {rule.enabled ? 'Aktif' : 'Nonaktif'}
                                    </button>
                                    <IconBtn
                                      size="sm"
                                      tooltip="Edit format lokasi"
                                      onClick={() => openEditRuleForm(rule)}
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </IconBtn>
                                    <IconBtn
                                      size="sm"
                                      tone="danger"
                                      tooltip="Hapus format lokasi"
                                      onClick={() => handleDeleteCustomRule(rule.id)}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </IconBtn>
                                  </div>
                                </div>

                                {isExp && isTemplateRule && (
                                  <div className="space-y-2 border-t border-slate-200 bg-slate-50/70 px-3 py-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/50">
                                    <div>
                                      <span className="text-[10px] font-semibold uppercase text-slate-500">
                                        Urutan Komponen Format
                                      </span>
                                      <div className="mt-1 flex flex-wrap items-center gap-1">
                                        {(rule.segments || []).map((seg, sIdx) => {
                                          const chipCls =
                                            seg.kind === 'text'
                                              ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
                                              : seg.kind === 'number'
                                                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                                                : 'border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-900 dark:bg-purple-950/60 dark:text-purple-200';
                                          const roleTag =
                                            seg.role === 'tier'
                                              ? 'Tingkat'
                                              : seg.role === 'box'
                                                ? 'Box'
                                                : seg.role === 'stack'
                                                  ? 'Atas/Bawah'
                                                  : '';
                                          return (
                                            <React.Fragment key={seg.id || sIdx}>
                                              {sIdx > 0 && (
                                                <span className="font-mono text-[10px] font-bold text-slate-400">
                                                  +
                                                </span>
                                              )}
                                              <span className={`inline-flex flex-wrap items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${chipCls}`}>
                                                <span className="font-semibold">
                                                  {seg.kind === 'text'
                                                    ? `"${seg.value || ''}"`
                                                    : seg.kind === 'number'
                                                      ? `Angka ${seg.startFrom ?? 1}${seg.maxValue !== undefined ? `–${seg.maxValue}` : '+'}`
                                                      : `Pilihan: ${(seg.options || []).join(' / ')}`}
                                                </span>
                                                {roleTag && (
                                                  <span className="rounded bg-white/80 px-1 font-mono text-[9px] font-bold text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                                                    {roleTag}
                                                  </span>
                                                )}
                                                {seg.optional && (
                                                  <span className="italic opacity-75">(ops)</span>
                                                )}
                                              </span>
                                            </React.Fragment>
                                          );
                                        })}
                                      </div>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                      <div>
                                        <span className="text-[10px] font-semibold uppercase text-slate-500">
                                          Target Area di Peta Gudang
                                        </span>
                                        <div className="mt-0.5 font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                                          {rule.rackArea} · Tingkat Default: {rule.defaultTier ?? '-'} · Box Default: {rule.defaultBox ?? '-'}
                                        </div>
                                      </div>
                                      <div>
                                        <span className="text-[10px] font-semibold uppercase text-slate-500">
                                          Contoh Lokasi Valid
                                        </span>
                                        <div className="mt-0.5 flex flex-wrap gap-1">
                                          {(templateSamples.length > 0 ? templateSamples : [sampleLoc]).map((ex) => (
                                            <code
                                              key={ex}
                                              className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                            >
                                              {ex}
                                            </code>
                                          ))}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {isExp && !isTemplateRule && (
                                  <div className="grid grid-cols-1 gap-2 border-t border-slate-200 bg-slate-50/70 px-3 py-2.5 text-[11px] sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/50">
                                    <div>
                                      <span className="text-[10px] font-semibold uppercase text-slate-500">
                                        Aturan Pencocokan
                                      </span>
                                      <div className="mt-0.5 text-slate-800 dark:text-slate-200">
                                        {rule.matchType === 'prefix' ? 'Diawali awalan/kode:' : 'Mengandung kata/frasa:'}{' '}
                                        <span className="font-mono font-semibold">{rule.patterns.join(' | ')}</span>
                                      </div>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-semibold uppercase text-slate-500">
                                        Target Area di Peta Gudang
                                      </span>
                                      <div className="mt-0.5 font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                                        {rule.rackArea}
                                      </div>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-semibold uppercase text-slate-500">
                                        Urutan Baca Angka Tingkat &amp; Kotak
                                      </span>
                                      <div className="mt-0.5 text-slate-800 dark:text-slate-200">{orderLabel}</div>
                                    </div>
                                    <div>
                                      <span className="text-[10px] font-semibold uppercase text-slate-500">
                                        Koordinat Default &amp; Contoh
                                      </span>
                                      <div className="mt-0.5 text-slate-800 dark:text-slate-200">
                                        Tingkat: <strong className="font-mono">{rule.defaultTier ?? '-'}</strong> · Kotak:{' '}
                                        <strong className="font-mono">{rule.defaultBox ?? '-'}</strong> · Cth:{' '}
                                        <code className="rounded bg-white px-1 py-0.5 font-mono text-[10px] border border-slate-200 dark:border-slate-700 dark:bg-slate-900">
                                          {sampleLoc}
                                        </code>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ) : formatSubTab === 'insights' ? (() => {
                  const catCounts = new Map<string, { label: string; color: string; count: number; samples: string[] }>();
                  const brandCounts = new Map<string, number>();
                  const matCounts = new Map<string, number>();
                  let withPn = 0;
                  for (const p of allParts) {
                    const cat = classifyPartCategory(p);
                    const cur = catCounts.get(cat.id) || { label: cat.label, color: cat.color, count: 0, samples: [] };
                    cur.count += 1;
                    if (cur.samples.length < 3 && p.namaBarang) cur.samples.push(p.namaBarang);
                    catCounts.set(cat.id, cur);

                    const meta = extractPartMetadata(p.namaBarang || '');
                    meta.brands.forEach((b) => brandCounts.set(b, (brandCounts.get(b) || 0) + 1));
                    meta.materials.forEach((m) => matCounts.set(m, (matCounts.get(m) || 0) + 1));
                    if (meta.partNumbers.length > 0) withPn += 1;
                  }
                  const catRows = Array.from(catCounts.values()).sort((a, b) => b.count - a.count);
                  const topBrands = Array.from(brandCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 30);
                  const topMats = Array.from(matCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 30);
                  const similarClusters = insightMode === 'similar' ? findSimilarNameGroups(allParts, 50) : [];
                  const storeFindings = insightMode === 'store' ? findStoreNotesInNames(allParts, 80) : [];

                  return (
                    <div className="space-y-3">
                      <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                        <strong>Mode Baca-Saja (Aman untuk Impor Bulanan):</strong> Seluruh kategori, ekstraksi merk/material/PN, deteksi nama mirip, dan audit catatan belanja dihitung otomatis tanpa mengubah <code>kode</code>, <code>kode mesin</code>, <code>nama barang</code>, <code>catatan</code>, <code>saldo</code>, maupun <code>lokasi</code> asli.
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {([
                          ['categories', 'Kategori Otomatis'],
                          ['meta', `Merk, Material & PN (${withPn.toLocaleString('id-ID')})`],
                          ['similar', 'Nama Mirip / Duplikat'],
                          ['store', 'Catatan Belanja di Nama'],
                        ] as const).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setInsightMode(key)}
                            className={`h-7 rounded border px-2.5 text-[11px] font-medium cursor-pointer ${
                              insightMode === key
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {insightMode === 'categories' && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {catRows.map((c) => (
                            <div key={c.label} className="rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${c.color}`}>
                                  {c.label}
                                </span>
                                <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {c.count.toLocaleString('id-ID')}
                                </span>
                              </div>
                              <div className="mt-1.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                                {c.samples.join(' · ') || '-'}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {insightMode === 'meta' && (
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                          <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
                            <div className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                              Merk Terdeteksi Otomatis ({topBrands.length})
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {topBrands.map(([brand, cnt]) => (
                                <span key={brand} className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                  {brand} <strong>({cnt})</strong>
                                </span>
                              ))}
                              {topBrands.length === 0 && <span className="text-xs text-slate-400">Belum ada merk terdeteksi.</span>}
                            </div>
                          </div>
                          <div className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
                            <div className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                              Material Terdeteksi Otomatis ({topMats.length})
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {topMats.map(([mat, cnt]) => (
                                <span key={mat} className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                  {mat} <strong>({cnt})</strong>
                                </span>
                              ))}
                              {topMats.length === 0 && <span className="text-xs text-slate-400">Belum ada material terdeteksi.</span>}
                            </div>
                          </div>
                        </div>
                      )}

                      {insightMode === 'similar' && (
                        <div className="max-h-[420px] space-y-2 overflow-auto pr-1">
                          {similarClusters.length === 0 ? (
                            <p className="py-6 text-center text-xs text-slate-500">Tidak ditemukan cluster nama mirip/duplikat.</p>
                          ) : (
                            similarClusters.map((cl) => (
                              <div key={cl.key} className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                                <div className="mb-1 flex items-center justify-between gap-2">
                                  <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                                    Kunci normalisasi: {cl.key}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500">
                                    {cl.variants.length} variasi · {cl.totalParts} item
                                  </span>
                                </div>
                                <div className="space-y-0.5">
                                  {cl.variants.map((v) => (
                                    <div key={v.nama} className="flex items-center justify-between gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                                      <span className="truncate">{v.nama}</span>
                                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                                        {v.count}× · {v.kodes.map(extractDisplayPartCode).join(', ')}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      {insightMode === 'store' && (
                        <div className="max-h-[420px] overflow-auto rounded-md border border-slate-200 dark:border-slate-800">
                          {storeFindings.length === 0 ? (
                            <p className="py-6 text-center text-xs text-slate-500">Tidak ditemukan catatan toko/belanja di nama barang.</p>
                          ) : (
                            <table className="w-full border-collapse text-left text-[11px]">
                              <thead className="sticky top-0 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                <tr>
                                  <th className="px-2 py-1.5 font-semibold">Kode</th>
                                  <th className="px-2 py-1.5 font-semibold">Nama Asli (Dipertahankan)</th>
                                  <th className="px-2 py-1.5 font-semibold">Deteksi</th>
                                  <th className="px-2 py-1.5 font-semibold">Saran Bersih di File Sumber</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {storeFindings.map((f) => (
                                  <tr key={`${f.kode}-${f.matchedTag}`}>
                                    <td className="whitespace-nowrap px-2 py-1.5 font-mono">{extractDisplayPartCode(f.kode)}</td>
                                    <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">{f.namaBarang}</td>
                                    <td className="whitespace-nowrap px-2 py-1.5 font-mono text-amber-700 dark:text-amber-300">{f.matchedTag}</td>
                                    <td className="px-2 py-1.5 text-emerald-700 dark:text-emerald-300">{f.suggestedClean}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })() : formatSubTab === 'location' && locationViewMode === 'grouped' ? (
                  filteredSmartGroups.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      {nonEmptyInvalidLocations.length === 0
                        ? 'Semua lokasi non-kosong sudah dikenali standar atau aturan kustom.'
                        : 'Tidak ada grup lokasi yang cocok dengan kata kunci pencarian.'}
                    </p>
                  ) : (
                    <div
                      ref={formatGroupedScrollRef}
                      className="grid max-h-[520px] grid-cols-1 gap-2 overflow-y-auto overflow-x-hidden pr-0.5 md:grid-cols-2"
                    >
                      {filteredSmartGroups.map((group) => {
                        const isExp = !!expandedGroupIds[group.id];
                        const shownVariants = isExp ? group.variants : group.variants.slice(0, 4);
                        return (
                          <div
                            key={group.id}
                            className="flex flex-col justify-between gap-2 rounded-md border border-slate-200 bg-white p-3 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-950/60"
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                                      {group.label}
                                    </span>
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                      {group.kindLabel}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                    <strong className="font-mono text-amber-700 dark:text-amber-300">
                                      {group.totalParts.toLocaleString('id-ID')}
                                    </strong>{' '}
                                    item · {group.variants.length} variasi penulisan
                                  </div>
                                </div>
                                <span className="shrink-0 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
                                  Peta: {group.suggestedRule.rackArea}
                                </span>
                              </div>

                              <div className="mt-2 flex flex-wrap gap-1">
                                {shownVariants.map((v) => (
                                  <span
                                    key={v.text}
                                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                                  >
                                    {v.text}{' '}
                                    <span className="text-slate-400">({v.count})</span>
                                  </span>
                                ))}
                                {group.variants.length > 4 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedGroupIds((prev) => ({
                                        ...prev,
                                        [group.id]: !prev[group.id],
                                      }))
                                    }
                                    className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400 cursor-pointer"
                                  >
                                    {isExp ? 'Ringkas' : `+${group.variants.length - 4} lainnya`}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800/80">
                              {(() => {
                                const groupSpaceFixes = groupSpaceFixesMap.get(group.id) || [];
                                const groupTypoFixes = groupTypoFixesMap.get(group.id) || [];
                                if (!onBatchNormalizeLocationSpaces) return null;

                                const hasNonSpaceTypo =
                                  group.kindLabel === 'Typo Format Standar' &&
                                  groupTypoFixes.length > groupSpaceFixes.length;

                                if (hasNonSpaceTypo) {
                                  return (
                                    <button
                                      type="button"
                                      disabled={fixingSpaceKey !== null}
                                      onClick={async () => {
                                        setFixingSpaceKey(group.id);
                                        try {
                                          await onBatchNormalizeLocationSpaces(
                                            groupTypoFixes,
                                            `Typo format standar: ${group.label}`,
                                          );
                                        } finally {
                                          setFixingSpaceKey(null);
                                        }
                                      }}
                                      title="Terapkan langsung saran format standar untuk grup ini (hapus awalan kata berlebih/spasi/titik, tercatat & dapat di-undo)"
                                      className="inline-flex h-7 items-center gap-1 rounded border border-emerald-600 bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      {fixingSpaceKey === group.id
                                        ? 'Menyesuaikan...'
                                        : `Sesuaikan Cepat (${groupTypoFixes.length})`}
                                    </button>
                                  );
                                }

                                if (groupSpaceFixes.length === 0) return null;
                                return (
                                  <button
                                    type="button"
                                    disabled={fixingSpaceKey !== null}
                                    onClick={async () => {
                                      setFixingSpaceKey(group.id);
                                      try {
                                        await onBatchNormalizeLocationSpaces(
                                          groupSpaceFixes,
                                          `Spasi & titik lokasi: ${group.label}`,
                                        );
                                      } finally {
                                        setFixingSpaceKey(null);
                                      }
                                    }}
                                    title="Sesuaikan otomatis variasi penulisan yang hanya berbeda spasi atau titik di grup ini (perubahan dicatat & dapat di-undo)"
                                    className="inline-flex h-7 items-center gap-1 rounded border border-teal-600 bg-teal-600 px-2 text-[11px] font-semibold text-white hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                                  >
                                    <Sparkles className="h-3 w-3" />
                                    {fixingSpaceKey === group.id
                                      ? 'Menyesuaikan...'
                                      : `Sesuaikan Spasi & Titik (${groupSpaceFixes.length})`}
                                  </button>
                                );
                              })()}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedGroupId(group.id);
                                  setLocationViewMode('list');
                                }}
                                className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Lihat Item ({group.totalParts})
                              </button>
                              <button
                                type="button"
                                onClick={() => openRegisterFromGroup(group)}
                                className="inline-flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-700 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                Daftarkan Format Ini
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : totalItems === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {formatSubTab === 'code'
                      ? 'Semua kode sparepart sesuai format standar.'
                      : 'Tidak ada lokasi tidak sesuai format untuk filter ini.'}
                  </p>
                ) : formatSubTab === 'code' ? (
                  <div
                    ref={formatTableScrollRef}
                    className="max-h-[420px] overflow-auto rounded-md border border-slate-200 dark:border-slate-800"
                  >
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <tr className="border-b border-slate-200 dark:border-slate-700">
                          <th className="px-2.5 py-2 font-semibold">Kode Asli</th>
                          <th className="px-2.5 py-2 font-semibold">Alasan Ketidaksesuaian</th>
                          <th className="px-2.5 py-2 font-semibold">Nama Barang</th>
                          <th className="px-2.5 py-2 font-semibold">Lokasi</th>
                          <th className="px-2.5 py-2 text-right font-semibold">Saldo</th>
                          <th className="w-28 px-2 py-2 text-center font-semibold">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                        {filteredFormatCodes.slice(fmtStartIdx, fmtStartIdx + effSize).map(({ part, reason }) => (
                          <tr key={part.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-2.5 py-2 font-mono font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap">
                              {part.kode || '(kosong)'}
                            </td>
                            <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">{reason}</td>
                            <td className="px-2.5 py-2 text-slate-800 dark:text-slate-200">{part.namaBarang || '-'}</td>
                            <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                              {part.lokasi ? (
                                <button
                                  type="button"
                                  onClick={() => onCheckLocation?.(part)}
                                  className="text-blue-700 underline-offset-2 hover:underline dark:text-blue-300 cursor-pointer"
                                >
                                  {part.lokasi}
                                </button>
                              ) : (
                                '-'
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                              {formatSaldoId(part.saldo, part.saldoRaw)}
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              {onAdjustInvalidPart && (
                                <button
                                  type="button"
                                  onClick={() => onAdjustInvalidPart(part)}
                                  title="Sesuaikan kode/nama/deskripsi agar masuk ke daftar stok valid (diingat saat impor ulang)"
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-600 bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                                >
                                  <Wrench className="h-3 w-3" />
                                  Sesuaikan
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div
                    ref={formatTableScrollRef}
                    className="max-h-[420px] overflow-auto rounded-md border border-slate-200 dark:border-slate-800"
                  >
                    <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        <tr className="border-b border-slate-200 dark:border-slate-700">
                          <th className="px-2.5 py-2 font-semibold">Kode</th>
                          <th className="px-2.5 py-2 font-semibold">Nama Barang</th>
                          <th className="px-2.5 py-2 font-semibold">Lokasi Tercatat</th>
                          <th className="px-2.5 py-2 font-semibold">Alasan &amp; Saran Penyesuaian</th>
                          <th className="w-40 px-2 py-2 text-center font-semibold">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                        {filteredFormatLocations
                          .slice(fmtStartIdx, fmtStartIdx + effSize)
                          .map(({ part, reason, suggested }) => (
                            <tr key={part.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="px-2.5 py-2 font-mono font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                <span title={part.kode}>{extractDisplayPartCode(part.kode)}</span>
                                <span className="ml-1 text-[10px] font-normal text-slate-400">
                                  ({part.machineCode})
                                </span>
                              </td>
                              <td className="max-w-[200px] truncate px-2.5 py-2 text-slate-800 dark:text-slate-200" title={part.namaBarang}>
                                {part.namaBarang || '-'}
                              </td>
                              <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                                {part.lokasi ? (
                                  <button
                                    type="button"
                                    onClick={() => onCheckLocation?.(part)}
                                    title="Lihat perkiraan lokasi di Peta Gudang"
                                    className="font-semibold text-amber-800 underline-offset-2 hover:underline dark:text-amber-300 cursor-pointer"
                                  >
                                    {part.lokasi}
                                  </button>
                                ) : (
                                  <span className="italic text-slate-400">(kosong)</span>
                                )}
                              </td>
                              <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">
                                <div>{reason}</div>
                                {suggested && (
                                  <div className="mt-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                    Saran: {suggested}
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                <div className="flex items-center justify-center gap-1">
                                  {suggested && onApplySuggestedLocation && (
                                    <button
                                      type="button"
                                      onClick={() => onApplySuggestedLocation(part, suggested)}
                                      title={`Terapkan langsung "${suggested}" (diingat saat impor ulang)`}
                                      className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-600 bg-emerald-600 px-2 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      Terapkan
                                    </button>
                                  )}
                                  {onAdjustLocationPart && (
                                    <button
                                      type="button"
                                      onClick={() => onAdjustLocationPart(part)}
                                      title="Edit lokasi secara manual (diingat saat impor ulang)"
                                      className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-600 bg-blue-600 px-2 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                                    >
                                      <Wrench className="h-3 w-3" />
                                      Sesuaikan
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Pagination bar matching Stock menu */}
                {(formatSubTab === 'code' || (formatSubTab === 'location' && locationViewMode === 'list')) && totalItems > 0 && (
                  <div className="flex flex-nowrap items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 sm:gap-2 sm:px-3 sm:py-1.5">
                    <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2">
                      <span className="hidden sm:inline">Baris:</span>
                      <select
                        value={effSize}
                        onChange={(e) => {
                          setFormatPageSize(Number(e.target.value));
                          setFormatPage(1);
                        }}
                        aria-label="Jumlah baris format per halaman"
                        title="Jumlah baris format per halaman"
                        className="h-7 max-w-[92px] rounded border border-slate-300 bg-white px-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:max-w-none sm:px-2 sm:text-xs"
                      >
                        {fmtSizeOpts.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === totalItems && totalItems > 25
                              ? `Semua (${opt.toLocaleString('id-ID')})`
                              : opt.toLocaleString('id-ID')}
                          </option>
                        ))}
                      </select>
                      <span className="hidden whitespace-nowrap font-mono tabular-nums sm:inline">
                        {`${fmtStartIdx + 1}–${Math.min(fmtStartIdx + effSize, totalItems)}`} /{' '}
                        {totalItems.toLocaleString('id-ID')}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                      <IconBtn
                        size="sm"
                        tooltip="Halaman pertama"
                        disabled={safeFmtPage <= 1}
                        onClick={() => setFormatPage(1)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronsLeft className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn
                        size="sm"
                        tooltip="Sebelumnya"
                        disabled={safeFmtPage <= 1}
                        onClick={() => setFormatPage(safeFmtPage - 1)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </IconBtn>
                      <div className="flex items-center gap-1 px-0.5 font-mono text-[11px] tabular-nums sm:px-1 sm:text-xs">
                        <input
                          type="number"
                          min={1}
                          max={fmtTotalPages}
                          value={safeFmtPage}
                          onChange={(e) => {
                            const n = Number.parseInt(e.target.value, 10);
                            if (Number.isFinite(n)) setFormatPage(Math.min(Math.max(1, n), fmtTotalPages));
                          }}
                          aria-label="Nomor halaman format"
                          className="h-7 w-11 rounded border border-slate-300 bg-white px-1 text-center text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-14 sm:px-1.5 sm:text-xs"
                        />
                        <span className="whitespace-nowrap">/ {fmtTotalPages.toLocaleString('id-ID')}</span>
                      </div>
                      <IconBtn
                        size="sm"
                        tooltip="Berikutnya"
                        disabled={safeFmtPage >= fmtTotalPages}
                        onClick={() => setFormatPage(safeFmtPage + 1)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </IconBtn>
                      <IconBtn
                        size="sm"
                        tooltip="Halaman terakhir"
                        disabled={safeFmtPage >= fmtTotalPages}
                        onClick={() => setFormatPage(fmtTotalPages)}
                        className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                      >
                        <ChevronsRight className="h-4 w-4" />
                      </IconBtn>
                    </div>
                  </div>
                )}
              </section>
            );
          })()}

          {/* TAB: CATATAN PENYESUAIAN & RIWAYAT UBAH */}
          {activeTab === 'changes' && (() => {
            const qChg = changesSearch.trim().toLowerCase();
            const showSpaceBatches = changesFilter === 'all' || changesFilter === 'space_dot';
            const showManualOverrides = changesFilter === 'all' || changesFilter === 'manual';

            const filteredBatches = showSpaceBatches
              ? locationSpaceUndoHistory.filter((b) => {
                  if (!qChg) return true;
                  return (
                    b.label.toLowerCase().includes(qChg) ||
                    b.items.some((u) =>
                      `${u.kode} ${u.prevLokasi} ${u.nextLokasi}`.toLowerCase().includes(qChg),
                    )
                  );
                })
              : [];

            const filteredOverrides = showManualOverrides
              ? partOverrides.filter((ov) => {
                  if (!qChg) return true;
                  return `${ov.originalKode} ${ov.adjustedKode} ${ov.prevLokasi || ''} ${ov.adjustedLokasi || ''} ${ov.adjustedNamaBarang || ''} ${ov.reason || ''}`
                    .toLowerCase()
                    .includes(qChg);
                })
              : [];

            type ChangeLogEntry =
              | { kind: 'batch'; sortTs: string; batch: LocationSpaceUndoBatch }
              | { kind: 'override'; sortTs: string; ov: PartOverride };

            const changeEntries: ChangeLogEntry[] = [
              ...filteredBatches.map(
                (batch): ChangeLogEntry => ({
                  kind: 'batch',
                  sortTs: batch.timestamp || '',
                  batch,
                }),
              ),
              ...filteredOverrides.map(
                (ov): ChangeLogEntry => ({
                  kind: 'override',
                  sortTs: ov.updatedAt || '',
                  ov,
                }),
              ),
            ].sort((a, b) => b.sortTs.localeCompare(a.sortTs));

            const chgTotal = changeEntries.length;
            const chgSizeOpts = buildPageSizeOptions(chgTotal);
            const effChgSize = changesPageSize >= chgTotal && chgTotal > 0 ? chgTotal : changesPageSize;
            const chgTotalPages = Math.max(1, Math.ceil(chgTotal / Math.max(1, effChgSize)));
            const safeChgPage = Math.min(Math.max(1, changesPage), chgTotalPages);
            const chgStartIdx = (safeChgPage - 1) * effChgSize;
            const visibleChangeEntries = changeEntries.slice(chgStartIdx, chgStartIdx + effChgSize);

            return (
              <div className="space-y-4">
                <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Catatan Penyesuaian Format &amp; Data
                      </h2>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                        Semua penyesuaian cepat per grup maupun perubahan kode &amp; lokasi manual dicatat di sini. Jika dikembalikan ke format semula, rekomendasinya otomatis muncul kembali di Format Kode &amp; Lokasi.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('formats')}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-600 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200 cursor-pointer"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Buka Format Kode &amp; Lokasi
                    </button>
                  </div>

                  {/* Search & filter controls */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                    <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={changesSearch}
                        onChange={(e) => setChangesSearch(e.target.value)}
                        placeholder="Cari kode barang, lokasi lama/baru, atau grup..."
                        className="h-8 w-full rounded border border-slate-300 bg-white pl-8 pr-7 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      {changesSearch && (
                        <button
                          type="button"
                          onClick={() => setChangesSearch('')}
                          aria-label="Hapus pencarian penyesuaian"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {([
                        ['all', `Semua (${locationSpaceUndoHistory.length + partOverrides.length})`],
                        ['space_dot', `Batch Cepat (${locationSpaceUndoHistory.length})`],
                        ['manual', `Manual Kode/Lokasi (${partOverrides.length})`],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setChangesFilter(key)}
                          className={`h-8 rounded border px-2.5 text-[11px] font-medium cursor-pointer ${
                            changesFilter === key
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {chgTotal === 0 ? (
                  <section className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs italic text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    Belum ada catatan penyesuaian untuk filter saat ini.
                  </section>
                ) : (
                  <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        Menampilkan <strong className="font-mono text-slate-800 dark:text-slate-200">{chgTotal.toLocaleString('id-ID')}</strong> catatan (terbaru lebih dulu)
                      </span>
                      <span>Dapat dikembalikan per batch atau per item</span>
                    </div>

                    {/* Inner scrollable paginated list (scroll resets only inside this container) */}
                    <div
                      ref={changesScrollRef}
                      className="max-h-[540px] space-y-2.5 overflow-y-auto overflow-x-hidden pr-0.5"
                    >
                      {visibleChangeEntries.map((entry) => {
                        if (entry.kind === 'batch') {
                          const batch = entry.batch;
                          const isExp = !!expandedBatchIds[batch.id];
                          const visibleItems = isExp ? batch.items : batch.items.slice(0, 6);
                          return (
                            <div
                              key={`batch-${batch.id}`}
                              className="rounded-md border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900/60 dark:bg-teal-950/20"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="rounded bg-teal-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                      Batch Cepat
                                    </span>
                                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                                      {batch.label}
                                    </span>
                                    <span className="rounded bg-teal-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                                      {batch.items.length.toLocaleString('id-ID')} item
                                    </span>
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                      {formatTimestampId(batch.timestamp)}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                  {onRevertLocationSpaceBatch && (
                                    <button
                                      type="button"
                                      onClick={() => onRevertLocationSpaceBatch(batch.id)}
                                      className="inline-flex h-7 items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900 cursor-pointer"
                                    >
                                      <Undo2 className="h-3 w-3" />
                                      Kembalikan Semua
                                    </button>
                                  )}
                                  {onDismissLocationSpaceUndo && (
                                    <button
                                      type="button"
                                      onClick={() => onDismissLocationSpaceUndo(batch.id)}
                                      title="Hapus catatan batch ini tanpa mengubah data stok"
                                      className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 cursor-pointer"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="mt-2.5 space-y-1.5">
                                {visibleItems.map((u) => (
                                  <div
                                    key={`${batch.id}-${u.partId}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-900"
                                  >
                                    <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono">
                                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                                        {extractDisplayPartCode(u.kode)}
                                      </span>
                                      <span className="text-amber-700 line-through dark:text-amber-400">
                                        {u.prevLokasi}
                                      </span>
                                      <span className="text-slate-400">→</span>
                                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                        {u.nextLokasi}
                                      </span>
                                    </div>
                                    {onRevertLocationSpaceItem && (
                                      <button
                                        type="button"
                                        onClick={() => onRevertLocationSpaceItem(batch.id, u.partId)}
                                        className="inline-flex h-6 items-center gap-1 rounded border border-amber-300 bg-amber-50/80 px-2 text-[10px] font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 cursor-pointer"
                                      >
                                        <Undo2 className="h-3 w-3" />
                                        Kembalikan
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>

                              {batch.items.length > 6 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedBatchIds((prev) => ({ ...prev, [batch.id]: !prev[batch.id] }))
                                  }
                                  className="mt-2 inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-blue-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 cursor-pointer"
                                >
                                  {isExp
                                    ? 'Ringkas daftar item'
                                    : `Tampilkan semua ${batch.items.length.toLocaleString('id-ID')} item`}
                                </button>
                              )}
                            </div>
                          );
                        }

                        const ov = entry.ov;
                        return (
                          <div
                            key={`ov-${ov.originalKode}`}
                            className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                                  Override Manual
                                </span>
                                {ov.originalKode !== ov.adjustedKode ? (
                                  <span className="font-mono">
                                    <span className="text-amber-800 line-through dark:text-amber-300">
                                      {ov.originalKode}
                                    </span>
                                    <span className="mx-1.5 text-slate-400">→</span>
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                      {ov.adjustedKode}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                                    {extractDisplayPartCode(ov.originalKode)}
                                  </span>
                                )}
                                {ov.adjustedLokasi && (
                                  <span className="font-mono text-[11px] text-blue-700 dark:text-blue-300">
                                    {ov.prevLokasi ? (
                                      <>
                                        Lokasi:{' '}
                                        <span className="line-through opacity-70">{ov.prevLokasi}</span> →{' '}
                                        <strong>{ov.adjustedLokasi}</strong>
                                      </>
                                    ) : (
                                      `Lokasi → ${ov.adjustedLokasi}`
                                    )}
                                  </span>
                                )}
                              </div>
                              {(ov.adjustedNamaBarang || ov.reason || ov.updatedAt) && (
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {ov.adjustedNamaBarang && (
                                    <span className="text-slate-700 dark:text-slate-300">
                                      {ov.adjustedNamaBarang}
                                    </span>
                                  )}
                                  {ov.reason && <span>· {ov.reason}</span>}
                                  {ov.updatedAt && (
                                    <span className="font-mono text-[10px]">
                                      · {formatTimestampId(ov.updatedAt)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              {onRevertPartOverride && (
                                <button
                                  type="button"
                                  onClick={() => onRevertPartOverride(ov.originalKode)}
                                  title="Kembalikan kode/lokasi item ini ke kondisi sebelum disesuaikan dan hapus override"
                                  className="inline-flex h-7 items-center gap-1 rounded border border-amber-400 bg-amber-50 px-2 text-[11px] font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 cursor-pointer"
                                >
                                  <Undo2 className="h-3 w-3" />
                                  Kembalikan ke Asli
                                </button>
                              )}
                              <IconBtn
                                size="sm"
                                tone="danger"
                                tooltip="Hapus catatan override saja (data stok tetap seperti sekarang)"
                                onClick={() => onDeleteOverride(ov.originalKode)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </IconBtn>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Pagination bar matching Stock / Format / Logs */}
                    <div className="flex flex-nowrap items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 sm:gap-2 sm:px-3 sm:py-1.5">
                      <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2">
                        <span className="hidden sm:inline">Baris:</span>
                        <select
                          value={effChgSize}
                          onChange={(e) => {
                            setChangesPageSize(Number(e.target.value));
                            setChangesPage(1);
                          }}
                          aria-label="Jumlah baris catatan penyesuaian per halaman"
                          title="Jumlah baris catatan penyesuaian per halaman"
                          className="h-7 max-w-[92px] rounded border border-slate-300 bg-white px-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:max-w-none sm:px-2 sm:text-xs"
                        >
                          {chgSizeOpts.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt === chgTotal && chgTotal > 25
                                ? `Semua (${opt.toLocaleString('id-ID')})`
                                : opt.toLocaleString('id-ID')}
                            </option>
                          ))}
                        </select>
                        <span className="hidden whitespace-nowrap font-mono tabular-nums sm:inline">
                          {`${chgStartIdx + 1}–${Math.min(chgStartIdx + effChgSize, chgTotal)}`} /{' '}
                          {chgTotal.toLocaleString('id-ID')}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                        <IconBtn
                          size="sm"
                          tooltip="Halaman pertama"
                          disabled={safeChgPage <= 1}
                          onClick={() => setChangesPage(1)}
                          className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                        >
                          <ChevronsLeft className="h-4 w-4" />
                        </IconBtn>
                        <IconBtn
                          size="sm"
                          tooltip="Sebelumnya"
                          disabled={safeChgPage <= 1}
                          onClick={() => setChangesPage(safeChgPage - 1)}
                          className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </IconBtn>
                        <div className="flex items-center gap-1 px-0.5 font-mono text-[11px] tabular-nums sm:px-1 sm:text-xs">
                          <input
                            type="number"
                            min={1}
                            max={chgTotalPages}
                            value={safeChgPage}
                            onChange={(e) => {
                              const n = Number.parseInt(e.target.value, 10);
                              if (Number.isFinite(n)) setChangesPage(Math.min(Math.max(1, n), chgTotalPages));
                            }}
                            aria-label="Nomor halaman catatan penyesuaian"
                            className="h-7 w-11 rounded border border-slate-300 bg-white px-1 text-center text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-14 sm:px-1.5 sm:text-xs"
                          />
                          <span className="whitespace-nowrap">/ {chgTotalPages.toLocaleString('id-ID')}</span>
                        </div>
                        <IconBtn
                          size="sm"
                          tooltip="Berikutnya"
                          disabled={safeChgPage >= chgTotalPages}
                          onClick={() => setChangesPage(safeChgPage + 1)}
                          className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </IconBtn>
                        <IconBtn
                          size="sm"
                          tooltip="Halaman terakhir"
                          disabled={safeChgPage >= chgTotalPages}
                          onClick={() => setChangesPage(chgTotalPages)}
                          className="max-sm:h-7 max-sm:w-7 max-sm:min-h-[28px] max-sm:min-w-[28px]"
                        >
                          <ChevronsRight className="h-4 w-4" />
                        </IconBtn>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            );
          })()}

          {/* TAB 6: DATA & SISTEM */}
          {activeTab === 'system' && (
            <div className="space-y-4">
              <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ringkasan Database Lokal
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Total Sparepart</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                      {totalParts.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Kode Mesin</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                      {totalMachines.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Arsip Dimensi Offline</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                      {totalRefs}
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">Penyesuaian Manual</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                      {partOverrides.length}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                  Update terakhir: <strong>{formatTimestampId(meta.lastBulkUpdateAt)}</strong> · Sumber:{' '}
                  <strong className="font-mono">{meta.lastSourceFile}</strong>
                </p>
              </section>

              {(partOverrides.length > 0 || locationSpaceUndoHistory.length > 0) && (
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Catatan Penyesuaian Kode &amp; Lokasi ({partOverrides.length + locationSpaceUndoHistory.length})
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Kelola daftar override manual maupun riwayat normalisasi spasi &amp; titik beserta fitur Undo di halaman khusus Catatan Penyesuaian.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('changes')}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-600 bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    <History className="h-3.5 w-3.5" />
                    Buka Catatan Penyesuaian
                  </button>
                </section>
              )}

              <section className="rounded-lg border border-red-200 bg-red-50/40 p-5 dark:border-red-900/60 dark:bg-red-950/20">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-red-800 dark:text-red-300">
                      Muat Ulang Data Awal CSV
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                      Mengembalikan isi tabel stok &amp; mesin ke file CSV bawaan awal.
                    </p>
                  </div>
                  {!resetConfirm ? (
                    <button
                      type="button"
                      onClick={() => setResetConfirm(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded border border-red-300 bg-white px-3.5 font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset ke CSV Awal
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setResetConfirm(false)}
                        className="rounded border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setResetConfirm(false);
                          await onResetFromSeed();
                        }}
                        className="rounded bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 cursor-pointer"
                      >
                        Ya, Muat Ulang
                      </button>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Info Notification Modal for CSV Font Color Limitation (#2) */}
      {showColorNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pemberitahuan Warna Font Sumber"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  <Info className="h-4 w-4" />
                </span>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pemberitahuan Warna Font Sumber
                </h3>
              </div>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowColorNotice(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <strong>Warna CSV terbatas:</strong> file <code className="font-mono">.csv</code> tidak menyimpan informasi warna teks/font Excel.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Untuk menampilkan warna font asli seperti hijau, kuning, oranye, biru, atau merah sesuai file sumber, impor file <code className="font-mono">.xlsx</code>, <code className="font-mono">.xls</code>, atau <code className="font-mono">.ods</code> melalui tombol Impor/Ekspor di bilah atas.
            </p>
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Status data saat ini:{' '}
                <strong className={hasNonDefaultColors ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}>
                  {hasNonDefaultColors ? 'Warna font kustom terdeteksi' : 'Hanya warna default (CSV)'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setShowColorNotice(false)}
                className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Info Modal: Jumlah Arsip Dimensi per Part (#6) */}
      {showRefsInfo && (() => {
        const refCountsMap = new Map<string, { id: string; name: string; count: number }>();
        for (const dt of settings.dimensionTypes) {
          refCountsMap.set(dt.id, { id: dt.id, name: dt.name, count: 0 });
        }
        for (const r of savedRefs) {
          const cur = refCountsMap.get(r.partTypeId);
          if (cur) cur.count += 1;
          else refCountsMap.set(r.partTypeId, { id: r.partTypeId, name: r.partTypeName || r.partTypeId, count: 1 });
        }
        const rows = Array.from(refCountsMap.values());
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Informasi Jumlah Arsip Dimensi"
            className="flex fixed inset-0 z-50 items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          >
            <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    <Info className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Informasi Jumlah Arsip Dimensi
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Total tersimpan: <strong className="font-mono">{savedRefs.length.toLocaleString('id-ID')}</strong> arsip
                    </p>
                  </div>
                </div>
                <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowRefsInfo(false)}>
                  <X className="h-4 w-4" />
                </IconBtn>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Arsip Tersimpan per Tipe Part (klik untuk memfilter)
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {rows.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          setRefTypeFilter(o.id);
                          setShowRefsInfo(false);
                        }}
                        className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-[11px] hover:border-blue-400 hover:bg-blue-50/70 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-blue-700 dark:hover:bg-blue-950/40 cursor-pointer"
                      >
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">{o.name}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            o.count > 0
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                              : 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {o.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Rincian Katalog Standar Bawaan ({ALL_STANDARD_REFS.length} referensi)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STANDARD_CATALOG_SUMMARY.map((c) => (
                      <span
                        key={c.key}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                      >
                        {c.label}: <strong className="font-mono">{c.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-200 px-5 py-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRefsInfo(false)}
                  className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Info Modal: Standar Format Kode & Lokasi Rak (#5) */}
      {showFormatInfo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Panduan Standar Kode dan Lokasi Rak"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  <Info className="h-4 w-4" />
                </span>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Panduan Standar Kode &amp; Lokasi Rak
                </h3>
              </div>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowFormatInfo(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>

            <div className="mt-3.5 space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                  Standar Lokasi Rak
                </div>
                <p>
                  Gunakan <code className="font-mono font-semibold">KELOMPOK.RAK - TINGKAT.BOX</code> (cth:{' '}
                  <code className="font-mono">A.1 - 3.4</code> = Kelompok A, Rak 1, Tingkat 3, Box 4),{' '}
                  <code className="font-mono">A.1 - 5</code> (tingkat penuh tanpa box),{' '}
                  <code className="font-mono">E.1 - 3.1 Bawah</code> (2 kotak ditumpuk dalam 1 tingkat), format Romawi{' '}
                  <code className="font-mono">VIII - B.1</code>, atau <strong>daftarkan format lokasi kustom</strong> (mis.{' '}
                  <code className="font-mono">Almari Coklat</code>, <code className="font-mono">Almari Kaca</code>,{' '}
                  <code className="font-mono">AL</code>).
                </p>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <div className="mb-1 font-semibold text-slate-900 dark:text-slate-100">
                  Standar Kode Sparepart
                </div>
                <p>
                  Pola numerik <code className="font-mono font-semibold">100 -100101</code> (3 digit - 6 digit) atau subkode huruf{' '}
                  <code className="font-mono font-semibold">E-401.001</code>. Kode tidak sesuai format dipisahkan dari tabel utama agar tidak mengganggu pengelompokan dan dapat disesuaikan manual.
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setFormatSubTab('registered');
                  setShowFormatInfo(false);
                }}
                className="inline-flex h-8 items-center gap-1 rounded border border-blue-200 bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 cursor-pointer"
              >
                Lihat Format Terdaftar &amp; Detail
              </button>
              <button
                type="button"
                onClick={() => setShowFormatInfo(false)}
                className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popup Modal: Daftar Lokasi Terdaftar pada Format Lokasi Rak */}
      {viewingFormatLocs && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Daftar Lokasi Terdaftar"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingFormatLocs(null);
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                    <MapPin className="h-3.5 w-3.5" />
                  </span>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {viewingFormatLocs.title}
                  </h3>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {viewingFormatMatches.uniqueLocs.length.toLocaleString('id-ID')} lokasi ·{' '}
                    {viewingFormatMatches.parts.length.toLocaleString('id-ID')} item
                  </span>
                </div>
                <p className="mt-1 break-words font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {viewingFormatLocs.subtitle}
                </p>
              </div>
              <IconBtn
                size="sm"
                tooltip="Tutup"
                onClick={() => setViewingFormatLocs(null)}
              >
                <X className="h-4 w-4" />
              </IconBtn>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={viewingLocSearch}
                  onChange={(e) => setViewingLocSearch(e.target.value)}
                  placeholder="Cari lokasi, kode, atau nama barang..."
                  className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                {viewingLocSearch && (
                  <button
                    type="button"
                    onClick={() => setViewingLocSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setViewingLocMode('unique')}
                  className={`h-7 rounded px-2.5 text-[11px] font-medium cursor-pointer ${
                    viewingLocMode === 'unique'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Lokasi Unik ({viewingFormatMatches.uniqueLocs.length.toLocaleString('id-ID')})
                </button>
                <button
                  type="button"
                  onClick={() => setViewingLocMode('parts')}
                  className={`h-7 rounded px-2.5 text-[11px] font-medium cursor-pointer ${
                    viewingLocMode === 'parts'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  Daftar Part ({viewingFormatMatches.parts.length.toLocaleString('id-ID')})
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {viewingFormatMatches.parts.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  {viewingLocSearch
                    ? 'Tidak ada lokasi atau sparepart yang cocok dengan pencarian.'
                    : 'Belum ada data lokasi di stok yang sesuai dengan format ini.'}
                </div>
              ) : viewingLocMode === 'unique' ? (
                <div className="space-y-1.5">
                  {viewingFormatMatches.uniqueLocs.slice(0, 300).map((entry) => (
                    <div
                      key={entry.lokasi}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="break-words font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {entry.lokasi}
                        </div>
                        {entry.sampleNames.length > 0 && (
                          <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {entry.sampleNames.join(' · ')}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {entry.count.toLocaleString('id-ID')} part
                      </span>
                    </div>
                  ))}
                  {viewingFormatMatches.uniqueLocs.length > 300 && (
                    <p className="pt-1 text-center text-[10px] text-slate-500 dark:text-slate-400">
                      Menampilkan 300 dari {viewingFormatMatches.uniqueLocs.length.toLocaleString('id-ID')} lokasi unik. Gunakan kolom pencarian untuk mempersempit hasil.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {viewingFormatMatches.parts.slice(0, 300).map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                            {extractDisplayPartCode(p.kode)}
                          </span>
                          <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {p.namaBarang}
                          </span>
                        </div>
                        <div className="mt-0.5 break-words font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {p.lokasi}
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Saldo: {formatSaldoId(p.saldo)}
                      </span>
                    </div>
                  ))}
                  {viewingFormatMatches.parts.length > 300 && (
                    <p className="pt-1 text-center text-[10px] text-slate-500 dark:text-slate-400">
                      Menampilkan 300 dari {viewingFormatMatches.parts.length.toLocaleString('id-ID')} item. Gunakan kolom pencarian untuk mempersempit hasil.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end border-t border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewingFormatLocs(null)}
                className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
