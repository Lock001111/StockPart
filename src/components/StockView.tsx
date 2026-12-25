import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  Filter,
  Hash,
  History,
  MessageSquarePlus,
  PackageCheck,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildPageSizeOptions,
  EMPTY_COLUMN_FILTERS,
  formatSaldoId,
  formatTimestampId,
  getAdaptiveRuleTextColor,
  isLightSwatch,
} from '../constants/defaults';
import { extractDisplayPartCode, extractSubPrefix } from '../lib/codeParser';
import { extractDimensionTuples, formatDimensionLabels } from '../lib/searchEngine';
import type {
  ColorRule,
  Machine,
  PartDimensionType,
  SearchOptions,
  SmartMatchMode,
  SortDir,
  SortField,
  SparePart,
} from '../types';
import { IconBtn } from './IconBtn';

export interface InvalidPartItem {
  part: SparePart;
  reason: string;
}

interface StockViewProps {
  filteredParts: SparePart[];
  totalPartsCount: number;
  invalidParts: InvalidPartItem[];
  machines: Machine[];
  machineMap: Map<string, Machine>;
  colorRules: ColorRule[];
  dimensionTypes: PartDimensionType[];
  searchOptions: SearchOptions;
  onChangeSearchOptions: (patch: Partial<SearchOptions>) => void;
  sortField: SortField;
  sortDir: SortDir;
  onToggleSort: (field: SortField) => void;
  pageSize: number;
  onChangePageSize: (size: number) => void;
  page: number;
  onChangePage: (page: number) => void;
  editMode: boolean;
  isDark: boolean;
  lastBulkUpdateAt: string;
  showColumnFilters: boolean;
  onToggleColumnFilters: () => void;
  pinSearchToolbar: boolean;
  onTogglePinSearch: () => void;
  initialScrollTop?: number;
  onScrollTopChange?: (top: number) => void;
  onCheckLocation: (part: SparePart) => void;
  onAddPart: () => void;
  onEditPart: (part: SparePart) => void;
  onAdjustInvalidPart: (part: SparePart) => void;
  onDeletePart: (part: SparePart) => void;
  onQuickAddNote: (part: SparePart, noteText: string) => void;
  onQuickDeleteNote: (part: SparePart, noteId: string) => void;
  onFilterByMachine: (machineCode: string) => void;
  onBack?: () => void;
  backLabel?: string;
  importLogsCount?: number;
  onOpenImportLog?: () => void;
  onOverlayChange?: (id: string, closer: (() => void) | null) => void;
}

const MATCH_MODE_BUTTONS: { key: SmartMatchMode; short: string; tooltip: string }[] = [
  { key: 'and', short: 'AND', tooltip: 'Smart Search: harus memuat SEMUA kata (AND)' },
  { key: 'or', short: 'OR', tooltip: 'Smart Search: memuat SALAH SATU kata (OR)' },
  { key: 'min2', short: '≥2', tooltip: 'Smart Search: memuat minimal 2 kata' },
  { key: 'min3', short: '≥3', tooltip: 'Smart Search: memuat minimal 3 kata' },
  { key: 'exact', short: 'Exact', tooltip: 'Smart Search: pencocokan persis (Exact Match)' },
];

export const StockView: React.FC<StockViewProps> = ({
  filteredParts,
  totalPartsCount,
  invalidParts,
  machineMap,
  colorRules,
  dimensionTypes,
  searchOptions,
  onChangeSearchOptions,
  sortField,
  sortDir,
  onToggleSort,
  pageSize,
  onChangePageSize,
  page,
  onChangePage,
  editMode,
  isDark,
  lastBulkUpdateAt,
  showColumnFilters,
  onToggleColumnFilters,
  pinSearchToolbar,
  onTogglePinSearch,
  initialScrollTop = 0,
  onScrollTopChange,
  onCheckLocation,
  onAddPart,
  onEditPart,
  onAdjustInvalidPart,
  onDeletePart,
  onQuickAddNote,
  onQuickDeleteNote,
  onFilterByMachine,
  onBack,
  backLabel,
  importLogsCount = 0,
  onOpenImportLog,
  onOverlayChange,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [showInvalidModal, setShowInvalidModal] = useState(false);
  // Collapsible machine groups (#1)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  // Double-ESC search clear timer (#14)
  const lastEscRef = useRef<number>(0);

  // Floating sticky machine group state (#4)
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const theadRef = useRef<HTMLTableSectionElement | null>(null);
  const groupRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const [theadHeight, setTheadHeight] = useState(72);
  const [activeGroupCode, setActiveGroupCode] = useState<string | null>(null);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (showInvalidModal) {
      onOverlayChange('stock-invalid-modal', () => setShowInvalidModal(false));
    } else {
      onOverlayChange('stock-invalid-modal', null);
    }
    return () => onOverlayChange('stock-invalid-modal', null);
  }, [showInvalidModal, onOverlayChange]);

  const toggleGroupCollapse = useCallback((code: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }, []);

  const colorMap = useMemo(() => new Map(colorRules.map((c) => [c.key, c])), [colorRules]);

  // Enable machine grouping whenever sorted by machineCode or kode
  const groupingEnabled = sortField === 'machineCode' || sortField === 'kode';

  // Group counts across all filtered rows (so group header shows total matching parts per machine)
  const filteredCountByMachine = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of filteredParts) {
      m.set(p.machineCode, (m.get(p.machineCode) || 0) + 1);
    }
    return m;
  }, [filteredParts]);

  // Build collapse-aware visual entries BEFORE pagination so collapsing a machine pulls the next groups up (#1)
  type VisualEntry =
    | { kind: 'collapsed-group'; machineCode: string; groupCount: number; samplePart: SparePart }
    | { kind: 'part'; part: SparePart; isFirstInGroup: boolean; groupCount: number };

  const visualEntries = useMemo<VisualEntry[]>(() => {
    const list: VisualEntry[] = [];
    if (!groupingEnabled) {
      for (const part of filteredParts) {
        list.push({ kind: 'part', part, isFirstInGroup: false, groupCount: 0 });
      }
      return list;
    }
    let prevMachine: string | null = null;
    for (const part of filteredParts) {
      const isNewGroup = part.machineCode !== prevMachine;
      const isCollapsed = collapsedGroups.has(part.machineCode);
      if (isCollapsed) {
        if (isNewGroup) {
          list.push({
            kind: 'collapsed-group',
            machineCode: part.machineCode,
            groupCount: filteredCountByMachine.get(part.machineCode) || 1,
            samplePart: part,
          });
        }
      } else {
        list.push({
          kind: 'part',
          part,
          isFirstInGroup: isNewGroup,
          groupCount: filteredCountByMachine.get(part.machineCode) || 1,
        });
      }
      prevMachine = part.machineCode;
    }
    return list;
  }, [filteredParts, groupingEnabled, collapsedGroups, filteredCountByMachine]);

  const totalFiltered = filteredParts.length;
  const totalVisual = visualEntries.length;
  const pageSizeOptions = useMemo(() => buildPageSizeOptions(totalVisual), [totalVisual]);
  const effectivePageSize = pageSize >= totalVisual && totalVisual > 0 ? totalVisual : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalVisual / Math.max(1, effectivePageSize)));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * effectivePageSize;
  const visibleEntries = useMemo(
    () => visualEntries.slice(startIdx, startIdx + effectivePageSize),
    [visualEntries, startIdx, effectivePageSize],
  );

  // Clamp current page when collapsing shrinks totalPages
  useEffect(() => {
    if (page > totalPages) onChangePage(totalPages);
  }, [page, totalPages, onChangePage]);

  // Restore scroll position once when returning via Back button (#6)
  const didRestoreScrollRef = useRef(false);
  useEffect(() => {
    if (didRestoreScrollRef.current) return;
    if (initialScrollTop > 0 && scrollWrapRef.current) {
      const id = window.requestAnimationFrame(() => {
        if (scrollWrapRef.current) {
          scrollWrapRef.current.scrollTop = initialScrollTop;
        }
      });
      didRestoreScrollRef.current = true;
      return () => window.cancelAnimationFrame(id);
    }
    didRestoreScrollRef.current = true;
  }, [initialScrollTop]);

  // Detect matching Dimension Type for subtle Defined Search annotation
  const detectDimType = useCallback(
    (name: string): PartDimensionType | undefined => {
      const lower = name.toLowerCase();
      return (
        dimensionTypes.find((dt) => dt.keywords.some((kw) => kw && lower.includes(kw.toLowerCase()))) ||
        undefined
      );
    },
    [dimensionTypes],
  );

  // Measure thead height so the floating machine-group banner stays locked right underneath it
  useEffect(() => {
    const updateHeight = () => {
      if (theadRef.current) {
        setTheadHeight(theadRef.current.getBoundingClientRect().height);
      }
    };
    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [showColumnFilters, visibleEntries.length]);

  // Reset active floating group when visibleEntries changes
  const firstVisibleMachine = visibleEntries[0]
    ? visibleEntries[0].kind === 'collapsed-group'
      ? visibleEntries[0].machineCode
      : visibleEntries[0].part.machineCode
    : null;
  useEffect(() => {
    setActiveGroupCode(groupingEnabled ? firstVisibleMachine : null);
    groupRefs.current.clear();
  }, [groupingEnabled, firstVisibleMachine, safePage, effectivePageSize, sortField, sortDir]);

  // Track which machine group header is currently pinned at the top while scrolling + save scroll position (#6)
  const handleTableScroll = useCallback(() => {
    if (!scrollWrapRef.current) return;
    onScrollTopChange?.(scrollWrapRef.current.scrollTop);
    if (!groupingEnabled) return;
    const containerTop = scrollWrapRef.current.getBoundingClientRect().top + theadHeight + 6;
    let currentCode: string | null = firstVisibleMachine;
    let bestTop = -Infinity;

    groupRefs.current.forEach((el, key) => {
      const rectTop = el.getBoundingClientRect().top;
      if (rectTop <= containerTop && rectTop >= bestTop) {
        bestTop = rectTop;
        currentCode = el.dataset.machineCode || key;
      }
    });
    setActiveGroupCode(currentCode);
  }, [groupingEnabled, theadHeight, firstVisibleMachine, onScrollTopChange]);

  const hasAnyFilter =
    searchOptions.query.trim() !== '' ||
    !!searchOptions.inStockOnly ||
    Object.values(searchOptions.columnFilters).some((v) => v.trim() !== '');

  const setColFilter = (key: keyof SearchOptions['columnFilters'], value: string) => {
    onChangeSearchOptions({
      columnFilters: { ...searchOptions.columnFilters, [key]: value },
    });
  };

  const resetFilters = () => {
    onChangeSearchOptions({
      query: '',
      inStockOnly: false,
      columnFilters: { ...EMPTY_COLUMN_FILTERS },
    });
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-blue-600 dark:text-blue-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-blue-600 dark:text-blue-400" />
    );
  };

  const handleNoteSubmit = (part: SparePart) => {
    const txt = (noteDraft[part.id] || '').trim();
    if (!txt) return;
    onQuickAddNote(part, txt);
    setNoteDraft((prev) => ({ ...prev, [part.id]: '' }));
  };

  // Compute row inline colors cleanly (source-matched font color on clean neutral background unless custom bg set)
  const getRowStyle = (cr: ColorRule | undefined, rowIdx: number): React.CSSProperties => {
    if (!cr) return {};
    const rawBg = isDark ? cr.bgDark : cr.bgLight;
    const isNeutralBg =
      !rawBg ||
      rawBg.toUpperCase() === '#FFFFFF' ||
      rawBg.toUpperCase() === '#0F172A';
    return {
      color: getAdaptiveRuleTextColor(cr, isDark),
      backgroundColor: isNeutralBg
        ? isDark
          ? rowIdx % 2 === 1
            ? 'rgba(30,41,59,0.35)'
            : 'transparent'
          : rowIdx % 2 === 1
            ? '#F8FAFC'
            : '#FFFFFF'
        : rawBg,
    };
  };

  const activeGroupMachine = activeGroupCode ? machineMap.get(activeGroupCode) : undefined;
  const activeGroupCount = activeGroupCode ? filteredCountByMachine.get(activeGroupCode) || 0 : 0;

  const toolbarNode = (
      <div className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel || 'Kembali'}
            </button>
          )}
          {/* Global search input */}
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchOptions.query}
              onChange={(e) => onChangeSearchOptions({ query: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchOptions.query) {
                  e.stopPropagation();
                  const now = Date.now();
                  if (now - lastEscRef.current < 800) {
                    onChangeSearchOptions({ query: '' });
                    lastEscRef.current = 0;
                  } else {
                    lastEscRef.current = now;
                  }
                }
              }}
              placeholder={
                searchOptions.engineMode === 'defined'
                  ? 'Defined Search — urutan ukuran ketat (cth: lip seal 40 x 50 x 25) · ESC 2× hapus'
                  : 'Smart Search — cth: oring, seal lip 40 x 50 x 25, #pompa · ESC 2× hapus'
              }
              aria-label="Cari sparepart"
              className="h-8 w-full rounded-md border border-slate-300 bg-slate-50 pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:bg-slate-950"
            />
            {searchOptions.query && (
              <button
                type="button"
                onClick={() => onChangeSearchOptions({ query: '' })}
                title="Hapus kata kunci (atau tekan ESC 2×)"
                aria-label="Hapus kata kunci"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Search mode switcher: Smart vs Defined + Toggle Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Mode mesin pencari"
              className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => onChangeSearchOptions({ engineMode: 'smart' })}
                title="Smart Search: fleksibel, urutan kata bebas, alias kata kunci aktif (diatur di Setting)"
                className={`whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  searchOptions.engineMode === 'smart'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Smart Search
              </button>
              <button
                type="button"
                onClick={() => onChangeSearchOptions({ engineMode: 'defined' })}
                title="Defined Search: urutan ukuran ketat sesuai pengaturan part di menu Setting (40×50×25 ≠ 50×40×25)"
                className={`whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  searchOptions.engineMode === 'defined'
                    ? 'bg-blue-600 text-white shadow-sm dark:bg-blue-500'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Defined Search
              </button>
            </div>

            {/* Smart Search match options: always visible, disabled when Defined Search is active */}
            <div
              role="group"
              aria-label="Opsi pencocokan Smart Search"
              className="flex items-center gap-1"
            >
              {MATCH_MODE_BUTTONS.map((btn) => {
                const smartEnabled = searchOptions.engineMode === 'smart';
                const isActive = searchOptions.matchMode === btn.key;
                return (
                  <button
                    key={btn.key}
                    type="button"
                    disabled={!smartEnabled}
                    title={
                      smartEnabled
                        ? btn.tooltip
                        : `${btn.tooltip} (nonaktif saat Defined Search)`
                    }
                    aria-label={btn.tooltip}
                    aria-pressed={smartEnabled && isActive}
                    onClick={() => onChangeSearchOptions({ matchMode: btn.key })}
                    className={`inline-flex h-8 min-w-[32px] items-center justify-center rounded-md border px-1.5 text-[11px] font-semibold transition-colors ${
                      !smartEnabled
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-600'
                        : isActive
                          ? 'cursor-pointer border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : 'cursor-pointer border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {btn.short}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onChangeSearchOptions({ inStockOnly: !searchOptions.inStockOnly })}
              aria-pressed={!!searchOptions.inStockOnly}
              title={
                searchOptions.inStockOnly
                  ? 'Filter saldo aktif: hanya menampilkan part dengan saldo > 0 (klik untuk tampilkan semua)'
                  : 'Tampilkan hanya sparepart yang memiliki saldo (> 0)'
              }
              className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                searchOptions.inStockOnly
                  ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 dark:border-emerald-500 dark:bg-emerald-500'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <PackageCheck className="h-3.5 w-3.5" />
              <span>Ada Saldo</span>
            </button>

            <div className="flex items-center gap-0.5">
              <IconBtn
                size="sm"
                tooltipPlacement="bottom"
                tooltip={
                  searchOptions.includeHashtags
                    ? 'Pencarian hashtag: AKTIF (klik untuk matikan)'
                    : 'Pencarian hashtag: NONAKTIF (klik untuk aktifkan)'
                }
                active={searchOptions.includeHashtags}
                onClick={() => onChangeSearchOptions({ includeHashtags: !searchOptions.includeHashtags })}
              >
                <Hash className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                size="sm"
                tooltipPlacement="bottom"
                tooltip={
                  searchOptions.includeNotes
                    ? 'Pencarian catatan: AKTIF (klik untuk matikan)'
                    : 'Pencarian catatan: NONAKTIF (klik untuk aktifkan)'
                }
                active={searchOptions.includeNotes}
                onClick={() => onChangeSearchOptions({ includeNotes: !searchOptions.includeNotes })}
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                size="sm"
                tooltipPlacement="bottom"
                tooltip={showColumnFilters ? 'Sembunyikan filter per kolom' : 'Tampilkan filter per kolom'}
                active={showColumnFilters}
                onClick={onToggleColumnFilters}
                className="hidden md:inline-flex"
              >
                <Filter className="h-3.5 w-3.5" />
              </IconBtn>
              {/* Pin / Unpin search toolbar (#3) */}
              <IconBtn
                size="sm"
                tooltipPlacement="bottom"
                tooltip={
                  pinSearchToolbar
                    ? 'Toolbar pencarian ter-pin (klik agar ikut ter-scroll)'
                    : 'Toolbar pencarian tidak ter-pin (klik untuk pin di atas)'
                }
                active={pinSearchToolbar}
                onClick={onTogglePinSearch}
              >
                {pinSearchToolbar ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </IconBtn>
              {onOpenImportLog && (
                <button
                  type="button"
                  onClick={onOpenImportLog}
                  title="Buka log perbandingan perubahan data setiap impor file"
                  aria-label="Log perubahan impor"
                  className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <History className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Log Impor</span>
                  {importLogsCount > 0 && (
                    <span className="font-mono tabular-nums text-[10px] text-blue-700 dark:text-blue-300">
                      {importLogsCount}
                    </span>
                  )}
                </button>
              )}
              {invalidParts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowInvalidModal(true)}
                  title={`Lihat ${invalidParts.length} kode sparepart yang tidak sesuai format`}
                  aria-label={`Lihat ${invalidParts.length} kode tidak sesuai format`}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950 cursor-pointer"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span className="font-mono tabular-nums">{invalidParts.length}</span>
                </button>
              )}
              {hasAnyFilter && (
                <IconBtn
                  size="sm"
                  tooltipPlacement="bottom-end"
                  tooltip="Reset semua pencarian & filter"
                  tone="danger"
                  onClick={resetFilters}
                >
                  <X className="h-3.5 w-3.5" />
                </IconBtn>
              )}
              {editMode && (
                <IconBtn
                  size="sm"
                  tooltipPlacement="bottom-end"
                  tooltip="Tambah sparepart baru"
                  tone="primary"
                  onClick={onAddPart}
                >
                  <Plus className="h-3.5 w-3.5" />
                </IconBtn>
              )}
            </div>
          </div>
        </div>

        {/* Quiet unboxed metadata line (CSV color notice moved to Setting info button, Req #2) */}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {totalFiltered.toLocaleString('id-ID')}
            </span>
            <span>dari {totalPartsCount.toLocaleString('id-ID')} kode valid</span>
            {collapsedGroups.size > 0 && groupingEnabled && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setCollapsedGroups(new Set())}
                  className="text-blue-700 hover:underline dark:text-blue-300 cursor-pointer"
                  title="Buka kembali semua grup mesin yang diciutkan"
                >
                  {collapsedGroups.size} grup diciutkan (buka semua)
                </button>
              </>
            )}
            {searchOptions.columnFilters.machineCode && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setColFilter('machineCode', '')}
                  className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-300 cursor-pointer"
                  title="Klik untuk menghapus filter mesin"
                >
                  Mesin {searchOptions.columnFilters.machineCode}
                  <X className="h-3 w-3" />
                </button>
              </>
            )}
            {searchOptions.columnFilters.lokasi && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setColFilter('lokasi', '')}
                  className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-300 cursor-pointer"
                  title="Klik untuk menghapus filter lokasi rak"
                >
                  Rak {searchOptions.columnFilters.lokasi}
                  <X className="h-3 w-3" />
                </button>
              </>
            )}
            {searchOptions.inStockOnly && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onChangeSearchOptions({ inStockOnly: false })}
                  className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-300 cursor-pointer"
                  title="Klik untuk menampilkan semua saldo termasuk 0"
                >
                  Saldo &gt; 0
                  <X className="h-3 w-3" />
                </button>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Update: {formatTimestampId(lastBulkUpdateAt)}</span>
            {searchOptions.engineMode === 'defined' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-700 dark:text-blue-300">Defined Search aktif</span>
              </>
            )}
          </div>

          {/* Color legend inline quick-filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {colorRules
              .filter((c) => c.label.trim() !== '' || c.key === searchOptions.columnFilters.colorKey)
              .map((cr) => {
                const isSelected = searchOptions.columnFilters.colorKey === cr.key;
                return (
                  <button
                    key={cr.key}
                    type="button"
                    onClick={() => setColFilter('colorKey', isSelected ? '' : cr.key)}
                    title={`Filter warna font ${cr.name}${cr.label ? `: ${cr.label}` : ''}`}
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                    style={
                      isSelected
                        ? undefined
                        : { color: getAdaptiveRuleTextColor(cr, isDark) }
                    }
                  >
                    <span
                      className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-black/15 ${
                        isLightSwatch(cr.swatchHex) ? 'bg-[#1E293B] p-[1px]' : ''
                      }`}
                      style={isLightSwatch(cr.swatchHex) ? undefined : { backgroundColor: cr.swatchHex }}
                    >
                      {isLightSwatch(cr.swatchHex) && (
                        <span
                          className="h-full w-full rounded-[1px]"
                          style={{ backgroundColor: cr.swatchHex }}
                        />
                      )}
                    </span>
                    <span>{cr.label || cr.name}</span>
                  </button>
                );
              })}
          </div>
        </div>
      </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      {/* Pinned Search Toolbar (#3) */}
      {pinSearchToolbar && toolbarNode}

      {/* DESKTOP TABLE VIEW (zero horizontal scroll at 1366x768, #11) */}
      <div className="relative hidden min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:flex">
        {/* Floating sticky machine group banner (only shown when toolbar is pinned) */}
        {pinSearchToolbar && groupingEnabled && activeGroupCode && visibleEntries.length > 0 && (
          <div
            style={{ top: theadHeight }}
            onClick={() => toggleGroupCollapse(activeGroupCode)}
            title="Klik area kosong untuk ciutkan/buka grup, klik kode/nama untuk filter"
            className="absolute left-0 right-2 z-[15] flex cursor-pointer items-center justify-between border-b border-slate-200 bg-slate-100/95 px-3 py-1 text-[11px] backdrop-blur-xs select-none dark:border-slate-700 dark:bg-slate-800/95"
          >
            <div className="flex min-w-0 items-center gap-2">
              {collapsedGroups.has(activeGroupCode) ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFilterByMachine(activeGroupCode);
                }}
                title={`Filter stok mesin ${activeGroupCode}`}
                className="flex min-w-0 items-center gap-2 text-left hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
              >
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {activeGroupCode}
                </span>
                <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                  {activeGroupMachine?.name || `Mesin ${activeGroupCode}`}
                </span>
              </button>
              {activeGroupMachine?.location && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  · {activeGroupMachine.location}
                </span>
              )}
            </div>
            <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {collapsedGroups.has(activeGroupCode) ? '(diciutkan) · ' : ''}
              {activeGroupCount.toLocaleString('id-ID')} item
            </span>
          </div>
        )}

        <div
          ref={scrollWrapRef}
          onScroll={handleTableScroll}
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
        >
          {/* Unpinned Search Toolbar scrolls naturally with table (#3) */}
          {!pinSearchToolbar && <div className="p-2 pb-1">{toolbarNode}</div>}

          <table className="w-full table-fixed border-collapse text-left text-[11px]">
            <thead
              ref={theadRef}
              className="sticky top-0 z-20 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <tr className="border-b border-slate-200 dark:border-slate-700">
                <th className="w-[3%] px-1 py-2 text-center font-semibold"> </th>
                {(
                  [
                    ['machineCode', 'Mesin', 'w-[6%]'],
                    ['kode', 'Kode', 'w-[8%]'],
                    ['machineLocation', 'Gedung', 'w-[9%]'],
                    ['namaBarang', 'Nama Barang & Catatan', 'w-[34%]'],
                    ['satuan', 'Sat', 'w-[5%] text-center'],
                    ['saldo', 'Saldo', 'w-[7%] text-right'],
                    ['lokasi', 'Lokasi Rak', 'w-[12%]'],
                    ['colorKey', 'Status', 'w-[9%]'],
                  ] as [SortField, string, string][]
                ).map(([field, label, cls]) => (
                  <th key={field} className={`px-2 py-2 font-semibold whitespace-nowrap ${cls}`}>
                    <button
                      type="button"
                      onClick={() => onToggleSort(field)}
                      className={`inline-flex items-center gap-0.5 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer ${
                        field === 'saldo' ? 'ml-auto flex-row-reverse' : ''
                      }`}
                    >
                      <span>{label}</span>
                      {renderSortIcon(field)}
                    </button>
                  </th>
                ))}
                <th className="w-[7%] px-1.5 py-2 text-center font-semibold whitespace-nowrap">Aksi</th>
              </tr>

              {showColumnFilters && (
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/95">
                  <th className="px-1 py-1" />
                  <th className="px-1 py-1">
                    <input
                      value={searchOptions.columnFilters.machineCode}
                      onChange={(e) => setColFilter('machineCode', e.target.value)}
                      placeholder="100/E"
                      className="h-6 w-full rounded border border-slate-300 bg-white px-1.5 text-[11px] font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </th>
                  <th className="px-1 py-1">
                    <input
                      value={searchOptions.columnFilters.kode}
                      onChange={(e) => setColFilter('kode', e.target.value)}
                      placeholder="6 digit"
                      className="h-6 w-full rounded border border-slate-300 bg-white px-1.5 text-[11px] font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </th>
                  <th className="px-1 py-1">
                    <input
                      value={searchOptions.columnFilters.machineLocation}
                      onChange={(e) => setColFilter('machineLocation', e.target.value)}
                      placeholder="Gedung"
                      className="h-6 w-full rounded border border-slate-300 bg-white px-1.5 text-[11px] font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </th>
                  <th className="px-1 py-1">
                    <div className="flex gap-1">
                      <input
                        value={searchOptions.columnFilters.namaBarang}
                        onChange={(e) => setColFilter('namaBarang', e.target.value)}
                        placeholder="Nama barang..."
                        className="h-6 min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                      <input
                        value={searchOptions.columnFilters.hashtag}
                        onChange={(e) => setColFilter('hashtag', e.target.value)}
                        placeholder="#tag"
                        className="h-6 w-16 shrink-0 rounded border border-slate-300 bg-white px-1.5 text-[11px] font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  </th>
                  <th className="px-1 py-1" />
                  <th className="px-1 py-1" />
                  <th className="px-1 py-1">
                    <input
                      value={searchOptions.columnFilters.lokasi}
                      onChange={(e) => setColFilter('lokasi', e.target.value)}
                      placeholder="A.1-5"
                      className="h-6 w-full rounded border border-slate-300 bg-white px-1.5 text-[11px] font-normal text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </th>
                  <th className="px-1 py-1" />
                  <th className="px-1 py-1" />
                </tr>
              )}
            </thead>

            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                    Tidak ada sparepart yang cocok dengan kriteria pencarian.
                    {hasAnyFilter && (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                        >
                          Reset Pencarian
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                visibleEntries.map((entry, idx) => {
                  if (entry.kind === 'collapsed-group') {
                    const machine = machineMap.get(entry.machineCode);
                    const groupKey = `col_${entry.machineCode}_${idx}`;
                    return (
                      <tr
                        key={groupKey}
                        ref={(el) => {
                          if (el) groupRefs.current.set(groupKey, el);
                          else groupRefs.current.delete(groupKey);
                        }}
                        data-machine-code={entry.machineCode}
                        onClick={() => toggleGroupCollapse(entry.machineCode)}
                        title="Klik area kosong untuk membuka grup · klik kode/nama untuk filter"
                        className="cursor-pointer border-t border-slate-300 bg-slate-100/90 text-slate-800 select-none hover:bg-slate-200/70 dark:border-slate-700 dark:bg-slate-800/85 dark:text-slate-100 dark:hover:bg-slate-800"
                      >
                        <td colSpan={10} className="px-3 py-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onFilterByMachine(entry.machineCode);
                                }}
                                title={`Filter stok untuk mesin ${entry.machineCode}`}
                                className="flex min-w-0 items-center gap-2 text-left hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                              >
                                <span className="font-mono font-bold">{entry.machineCode}</span>
                                <span className="truncate font-medium">
                                  {machine?.name || `Mesin ${entry.machineCode}`}
                                </span>
                                {machine?.location && (
                                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                    · {machine.location}
                                  </span>
                                )}
                              </button>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              (diciutkan) · {entry.groupCount.toLocaleString('id-ID')} item
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  const part = entry.part;
                  const machine = machineMap.get(part.machineCode);
                  const cr = colorMap.get(part.colorKey);
                  const isExpanded = expandedId === part.id;
                  const showGroupHeader = groupingEnabled && entry.isFirstInGroup;
                  const groupKey = `${part.machineCode}_${idx}`;
                  const displayKode = extractDisplayPartCode(part.kode);
                  const subPrefix = extractSubPrefix(part.kode);
                  const rowStyle = getRowStyle(cr, idx);
                  const allTags = Array.from(new Set([...part.hashtags, ...(machine?.hashtags || [])]));
                  const tuples =
                    searchOptions.engineMode === 'defined' && part.namaBarang
                      ? extractDimensionTuples(part.namaBarang)
                      : [];
                  const rowDimType = tuples.length > 0 ? detectDimType(part.namaBarang) : undefined;

                  return (
                    <React.Fragment key={part.id}>
                      {showGroupHeader && (
                        <tr
                          ref={(el) => {
                            if (el) groupRefs.current.set(groupKey, el);
                            else groupRefs.current.delete(groupKey);
                          }}
                          data-machine-code={part.machineCode}
                          onClick={() => toggleGroupCollapse(part.machineCode)}
                          title="Klik area kosong untuk ciutkan/buka grup · klik kode/nama untuk filter"
                          className="cursor-pointer border-t border-slate-300 bg-slate-100 text-slate-800 select-none hover:bg-slate-200/70 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-800"
                        >
                          <td colSpan={10} className="px-3 py-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onFilterByMachine(part.machineCode);
                                  }}
                                  title={`Filter stok untuk mesin ${part.machineCode}`}
                                  className="flex min-w-0 items-center gap-2 text-left hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                                >
                                  <span className="font-mono font-bold">{part.machineCode}</span>
                                  <span className="truncate font-medium">
                                    {machine?.name || `Mesin ${part.machineCode}`}
                                  </span>
                                  {machine?.location && (
                                    <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                      · {machine.location}
                                    </span>
                                  )}
                                </button>
                              </div>
                              <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {entry.groupCount.toLocaleString('id-ID')} item
                              </span>
                            </div>
                          </td>
                        </tr>
                      )}

                      <tr
                        style={rowStyle}
                        className="transition-colors hover:bg-blue-50/50 dark:hover:bg-slate-800/60"
                      >
                        <td className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : part.id)}
                            title={isExpanded ? 'Tutup rincian' : 'Lihat catatan & rincian'}
                            aria-label={isExpanded ? 'Tutup rincian' : 'Lihat catatan & rincian'}
                            className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                          >
                            {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          </button>
                        </td>
                        <td className="truncate px-2 py-1.5 font-mono">
                          <button
                            type="button"
                            onClick={() => onFilterByMachine(part.machineCode)}
                            title={`Filter stok mesin ${part.machineCode}`}
                            className="font-semibold underline-offset-2 hover:underline cursor-pointer"
                          >
                            {part.machineCode}
                          </button>
                        </td>
                        <td
                          className="truncate px-2 py-1.5 font-mono font-semibold tabular-nums"
                          title={`Kode penuh: ${part.kode}${subPrefix ? ` (Subkode ${part.machineCode} / ${subPrefix})` : ''}`}
                        >
                          {displayKode}
                        </td>
                        <td className="truncate px-2 py-1.5 opacity-90" title={machine?.location || '-'}>
                          {machine?.location || <span className="opacity-40">-</span>}
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate font-medium leading-snug" title={part.namaBarang}>
                              {part.namaBarang || (
                                <span className="italic opacity-55">(Nama belum diisi)</span>
                              )}
                            </span>
                            {(tuples.length > 0 || allTags.length > 0 || part.notes.length > 0) && (
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] opacity-80">
                                {tuples.length > 0 && rowDimType && (
                                  <span className="font-mono text-blue-700 dark:text-blue-300">
                                    {formatDimensionLabels(tuples[0], rowDimType)}
                                  </span>
                                )}
                                {allTags.map((tag) => (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() => setColFilter('hashtag', tag)}
                                    title={`Filter #${tag}`}
                                    className="hover:underline cursor-pointer"
                                  >
                                    #{tag}
                                  </button>
                                ))}
                                {part.notes.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedId(isExpanded ? null : part.id)}
                                    className="hover:underline cursor-pointer"
                                  >
                                    {part.notes.length} catatan
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="truncate px-1 py-1.5 text-center opacity-90">{part.satuan || '-'}</td>
                        <td className="truncate px-2 py-1.5 text-right font-mono font-semibold tabular-nums">
                          {formatSaldoId(part.saldo, part.saldoRaw)}
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex min-w-0 flex-col items-start">
                            {part.lokasi ? (
                              <button
                                type="button"
                                onClick={() => onCheckLocation(part)}
                                title={`Buka peta gudang untuk lokasi ${part.lokasi}`}
                                className="max-w-full truncate font-mono underline-offset-2 hover:underline cursor-pointer text-left"
                              >
                                {part.lokasi}
                              </button>
                            ) : (
                              <span className="font-mono opacity-40">-</span>
                            )}
                            {part.relocationNote && (
                              <span className="max-w-full truncate text-[10px] font-medium opacity-80" title={part.relocationNote}>
                                {part.relocationNote}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="truncate px-2 py-1.5 text-[10px] font-medium" title={cr ? cr.label || cr.name : part.colorKey}>
                          {cr ? cr.label || cr.name : part.colorKey}
                        </td>
                        <td className="px-1 py-1">
                          <div className="flex items-center justify-center gap-0.5">
                            <IconBtn
                              size="sm"
                              tooltip={part.notes.length > 0 ? 'Lihat / Tambah Catatan' : 'Tambah Catatan (+)'}
                              onClick={() => setExpandedId(isExpanded ? null : part.id)}
                            >
                              <MessageSquarePlus className="h-3.5 w-3.5" />
                            </IconBtn>
                            {editMode && (
                              <>
                                <IconBtn size="sm" tooltip="Edit sparepart" onClick={() => onEditPart(part)}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </IconBtn>
                                <IconBtn
                                  size="sm"
                                  tone="danger"
                                  tooltip="Hapus sparepart"
                                  onClick={() => onDeletePart(part)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </IconBtn>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Notes & Details Panel */}
                      {isExpanded && (
                        <tr className="bg-slate-50/90 dark:bg-slate-950/70">
                          <td colSpan={10} className="px-6 py-2.5">
                            <div className="grid gap-3 md:grid-cols-3">
                              <div className="md:col-span-2">
                                <div className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                  Catatan Fungsi &amp; Pemakaian ({part.notes.length})
                                </div>
                                {part.notes.length === 0 ? (
                                  <p className="text-xs italic text-slate-500 dark:text-slate-400">
                                    Belum ada catatan untuk sparepart ini.
                                  </p>
                                ) : (
                                  <ul className="space-y-1">
                                    {part.notes.map((n) => (
                                      <li
                                        key={n.id}
                                        className="flex items-start justify-between gap-2 border-b border-slate-200 pb-1 text-xs text-slate-700 last:border-b-0 dark:border-slate-800 dark:text-slate-300"
                                      >
                                        <div>
                                          <p>{n.text}</p>
                                          <span className="text-[10px] text-slate-400">
                                            {formatTimestampId(n.createdAt)}
                                          </span>
                                        </div>
                                        {editMode && (
                                          <IconBtn
                                            size="sm"
                                            tone="danger"
                                            tooltip="Hapus catatan"
                                            onClick={() => onQuickDeleteNote(part, n.id)}
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </IconBtn>
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {editMode && (
                                  <div className="mt-2 flex gap-2">
                                    <input
                                      type="text"
                                      value={noteDraft[part.id] || ''}
                                      onChange={(e) =>
                                        setNoteDraft((prev) => ({ ...prev, [part.id]: e.target.value }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleNoteSubmit(part);
                                      }}
                                      placeholder="Tambah catatan fungsi / dipakai di mesin mana..."
                                      className="h-7 flex-1 rounded border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                                    />
                                    <IconBtn
                                      size="sm"
                                      tone="primary"
                                      tooltip="Tambah catatan (+)"
                                      onClick={() => handleNoteSubmit(part)}
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                    </IconBtn>
                                  </div>
                                )}
                              </div>

                              <div className="text-xs text-slate-600 dark:text-slate-400">
                                <div className="mb-1 font-semibold text-slate-700 dark:text-slate-200">
                                  Informasi Lengkap
                                </div>
                                <p>
                                  Kode Penuh:{' '}
                                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                                    {part.kode}
                                  </span>
                                </p>
                                <p>
                                  Mesin:{' '}
                                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                                    {part.machineCode}
                                  </span>
                                  {machine?.isLetterPrefixed ? ' (Subkode Huruf)' : ''}
                                </p>
                                <p>Nama Mesin: {machine?.name || '-'}</p>
                                <p>Gedung: {machine?.location || 'Belum diisi'}</p>
                                <p>Diperbarui: {formatTimestampId(part.updatedAt)}</p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MOBILE CARD VIEW */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-16 md:hidden">
        {!pinSearchToolbar && <div className="mb-2">{toolbarNode}</div>}
        {visibleEntries.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Tidak ada sparepart yang cocok.
          </div>
        ) : (
          visibleEntries.map((entry, idx) => {
            if (entry.kind === 'collapsed-group') {
              const machine = machineMap.get(entry.machineCode);
              return (
                <div
                  key={`mcol_${entry.machineCode}_${idx}`}
                  onClick={() => toggleGroupCollapse(entry.machineCode)}
                  className="sticky top-0 z-10 flex cursor-pointer items-center justify-between rounded bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 select-none dark:bg-slate-800 dark:text-slate-100"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFilterByMachine(entry.machineCode);
                      }}
                      className="truncate text-left hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                    >
                      <span className="font-mono">{entry.machineCode}</span> · {machine?.name || `Mesin ${entry.machineCode}`}
                    </button>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    (diciutkan) · {entry.groupCount} item
                  </span>
                </div>
              );
            }
            const part = entry.part;
            const machine = machineMap.get(part.machineCode);
            const cr = colorMap.get(part.colorKey);
            const isExpanded = expandedId === part.id;
            const showGroupHeader = groupingEnabled && entry.isFirstInGroup;
            const cardStyle = getRowStyle(cr, 0);
            const displayKode = extractDisplayPartCode(part.kode);

            return (
              <React.Fragment key={part.id}>
                {showGroupHeader && (
                  <div
                    onClick={() => toggleGroupCollapse(part.machineCode)}
                    className="sticky top-0 z-10 flex cursor-pointer items-center justify-between rounded bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 select-none dark:bg-slate-800 dark:text-slate-100"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFilterByMachine(part.machineCode);
                        }}
                        className="truncate text-left hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                      >
                        <span className="font-mono">{part.machineCode}</span> · {machine?.name || `Mesin ${part.machineCode}`}
                      </button>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400">
                      {entry.groupCount} item
                    </span>
                  </div>
                )}

                <div
                  style={cardStyle}
                  className="rounded-lg border border-slate-200/80 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : part.id)}
                    className="flex w-full items-start justify-between gap-3 p-3.5 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-mono text-xs font-semibold tabular-nums">
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            onFilterByMachine(part.machineCode);
                          }}
                          className="underline-offset-2 hover:underline"
                        >
                          {part.machineCode}
                        </span>
                        <span aria-hidden="true" className="opacity-40">·</span>
                        <span>{displayKode}</span>
                      </div>
                      <div className="mt-1 truncate text-sm font-medium">
                        {part.namaBarang || <span className="italic opacity-60">(Nama belum diisi)</span>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] opacity-85">
                        {part.lokasi ? (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              onCheckLocation(part);
                            }}
                            className="font-mono underline underline-offset-2"
                          >
                            {part.lokasi}
                          </span>
                        ) : (
                          <span className="font-mono opacity-60">Tanpa lokasi</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{cr ? cr.label || cr.name : part.colorKey}</span>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-base font-bold tabular-nums">
                        {formatSaldoId(part.saldo, part.saldoRaw)}
                      </div>
                      <div className="text-[10px] opacity-75">{part.satuan || '-'}</div>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-black/10 px-3.5 py-3 text-xs dark:border-white/10">
                      <div className="grid grid-cols-2 gap-2 opacity-90">
                        <div>Kode Penuh: <strong className="font-mono">{part.kode}</strong></div>
                        <div>Gedung: <strong>{machine?.location || '-'}</strong></div>
                        {part.relocationNote && (
                          <div className="col-span-2">Relokasi: <strong>{part.relocationNote}</strong></div>
                        )}
                      </div>

                      {part.hashtags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                          {part.hashtags.map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setColFilter('hashtag', t)}
                              className="underline cursor-pointer"
                            >
                              #{t}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="mt-2.5">
                        <div className="font-semibold">Catatan ({part.notes.length})</div>
                        {part.notes.length === 0 ? (
                          <p className="mt-0.5 italic opacity-65">Belum ada catatan.</p>
                        ) : (
                          <ul className="mt-1 space-y-1">
                            {part.notes.map((n) => (
                              <li key={n.id} className="flex items-start justify-between gap-2">
                                <span>• {n.text}</span>
                                {editMode && (
                                  <button
                                    type="button"
                                    onClick={() => onQuickDeleteNote(part, n.id)}
                                    className="text-red-600 dark:text-red-400"
                                    aria-label="Hapus catatan"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {editMode && (
                          <div className="mt-2 flex gap-1.5">
                            <input
                              type="text"
                              value={noteDraft[part.id] || ''}
                              onChange={(e) => setNoteDraft((p) => ({ ...p, [part.id]: e.target.value }))}
                              placeholder="Tambah catatan..."
                              className="h-10 flex-1 rounded border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            />
                            <IconBtn tone="primary" tooltip="Tambah catatan" onClick={() => handleNoteSubmit(part)}>
                              <Plus className="h-4 w-4" />
                            </IconBtn>
                          </div>
                        )}
                      </div>

                      {editMode && (
                        <div className="mt-3 flex items-center justify-end gap-2">
                          <IconBtn tooltip="Edit" onClick={() => onEditPart(part)}>
                            <Pencil className="h-4 w-4" />
                          </IconBtn>
                          <IconBtn tone="danger" tooltip="Hapus" onClick={() => onDeletePart(part)}>
                            <Trash2 className="h-4 w-4" />
                          </IconBtn>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Dynamic Pagination Bar (adjusts automatically when groups collapse, #1) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <div className="flex items-center gap-2">
          <span>Baris:</span>
          <select
            value={effectivePageSize}
            onChange={(e) => {
              onChangePageSize(Number(e.target.value));
              onChangePage(1);
            }}
            aria-label="Jumlah baris per halaman"
            className="h-7 rounded border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt === totalVisual && totalVisual > 25 ? `Semua (${opt.toLocaleString('id-ID')})` : opt.toLocaleString('id-ID')}
              </option>
            ))}
          </select>
          <span className="hidden font-mono tabular-nums sm:inline">
            {totalVisual === 0 ? '0' : `${startIdx + 1}–${Math.min(startIdx + effectivePageSize, totalVisual)}`} / {totalVisual.toLocaleString('id-ID')}
            {collapsedGroups.size > 0 && groupingEnabled ? ` (${totalFiltered.toLocaleString('id-ID')} part)` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <IconBtn size="sm" tooltip="Halaman pertama" disabled={safePage <= 1} onClick={() => onChangePage(1)}>
            <ChevronsLeft className="h-4 w-4" />
          </IconBtn>
          <IconBtn size="sm" tooltip="Sebelumnya" disabled={safePage <= 1} onClick={() => onChangePage(safePage - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </IconBtn>
          <div className="flex items-center gap-1 px-1 font-mono tabular-nums">
            <input
              type="number"
              min={1}
              max={totalPages}
              value={safePage}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(n)) onChangePage(Math.min(Math.max(1, n), totalPages));
              }}
              aria-label="Nomor halaman"
              className="h-7 w-14 rounded border border-slate-300 bg-white px-1.5 text-center text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <span>/ {totalPages.toLocaleString('id-ID')}</span>
          </div>
          <IconBtn
            size="sm"
            tooltip="Berikutnya"
            disabled={safePage >= totalPages}
            onClick={() => onChangePage(safePage + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </IconBtn>
          <IconBtn
            size="sm"
            tooltip="Halaman terakhir"
            disabled={safePage >= totalPages}
            onClick={() => onChangePage(totalPages)}
          >
            <ChevronsRight className="h-4 w-4" />
          </IconBtn>
        </div>
      </div>

      {/* Invalid-Format Codes Modal (Req #3) */}
      {showInvalidModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Kode Sparepart Tidak Sesuai Format ({invalidParts.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Dikeluarkan dari daftar stok utama agar tidak mengganggu pengelompokan. Pola valid: <code className="font-mono">100 -100101</code> atau <code className="font-mono">E-401.001</code>.
                  </p>
                </div>
              </div>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowInvalidModal(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-4">
              {invalidParts.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">Semua kode sparepart sesuai format.</p>
              ) : (
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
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
                    {invalidParts.map(({ part, reason }) => (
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
                              onClick={() => {
                                setShowInvalidModal(false);
                                onCheckLocation(part);
                              }}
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
                          <button
                            type="button"
                            onClick={() => {
                              setShowInvalidModal(false);
                              onAdjustInvalidPart(part);
                            }}
                            title="Sesuaikan kode/nama/deskripsi agar masuk ke daftar stok valid (diingat saat impor ulang)"
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-600 bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                          >
                            <Wrench className="h-3 w-3" />
                            Sesuaikan
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
