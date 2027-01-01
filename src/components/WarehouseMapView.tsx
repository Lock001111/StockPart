import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  Cpu,
  Grid3x3,
  LayoutGrid,
  MapPin,
  Maximize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  deriveAreaMapAxes,
  extractDisplayPartCode,
  formatCustomRuleLocationText,
  getCustomRuleForArea,
  parseRackLocation,
  type AreaMapAxes,
} from '../lib/codeParser';
import type {
  CustomLocationRule,
  SparePart,
  WarehouseLayout,
  WarehouseZone,
  ZoneKind,
} from '../types';
import { IconBtn, TooltipWrap } from './IconBtn';

interface WarehouseMapViewProps {
  layout: WarehouseLayout;
  editMode: boolean;
  allParts?: SparePart[];
  customLocationRules?: CustomLocationRule[];
  targetPart?: SparePart | null;
  targetMachineCode?: string | null;
  onClearTarget?: () => void;
  onBack?: () => void;
  backLabel?: string;
  onSelectRackCell?: (locationQuery: string) => void;
  onRefreshData?: () => Promise<void> | void;
  onUpdateLayout?: (layout: WarehouseLayout, summary?: string) => void;
  onOverlayChange?: (id: string, closer: (() => void) | null) => void;
  persistedSelectedZoneId?: string | null;
  onSelectedZoneIdChange?: (id: string | null) => void;
  persistedTestLoc?: string;
  onTestLocChange?: (val: string) => void;
  initialListScrollTop?: number;
  onListScrollTopChange?: (top: number) => void;
  initialInfoScrollTop?: number;
  onInfoScrollTopChange?: (top: number) => void;
  initialCanvasScroll?: { left: number; top: number };
  onCanvasScrollChange?: (pos: { left: number; top: number }) => void;
  isModal?: boolean;
}

const ZONE_KIND_LABELS: Record<Exclude<ZoneKind, 'empty'>, string> = {
  room: 'Ruangan',
  door: 'Pintu',
  aisle: 'Lorong',
  rack: 'Lemari / Rak',
};

const ROMAN_ORDER = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
];

const ROMAN_SET = new Set(ROMAN_ORDER);

const MAX_GRID_COLS = 150;
const MAX_GRID_ROWS = 120;
const MAX_RACK_LANE = 5;
const MAX_RACK_BOXES = 50;
const MAX_RACK_TIERS = 100;
const MAP_UNDO_STORAGE_KEY = 'gudangpart_map_undo_snapshot';
const MAP_MANUAL_STORAGE_KEY = 'gudangpart_map_manual_modified';
const MAP_SHOW_COUNTS_KEY = 'gudangpart_map_show_counts';
const MAP_AUTO_REFRESH_KEY = 'gudangpart_map_auto_refresh';
const MAP_AUTO_REFRESH_INTERVAL_MS = 30000;
const LEGACY_A1_NOTE = 'Kelompok A rak 1 (cth: A.1 - 3.4 atau A.1 - 5 penuh)';

/** Compute grid footprint (w, h) using snake layout with max 5 cells per lane. */
function getRackGridFootprint(boxes: number, isVertical: boolean): { w: number; h: number } {
  const safe = Math.max(1, Math.min(MAX_RACK_BOXES, boxes));
  const laneLen = Math.min(MAX_RACK_LANE, safe);
  const lanes = Math.ceil(safe / MAX_RACK_LANE);
  return isVertical ? { w: lanes, h: laneLen } : { w: laneLen, h: lanes };
}

/** Generate CSS Grid coordinates (1-based) in boustrophedon/snake order (box 6 sits beside box 5). */
function buildSnakeCells(
  boxes: number,
  isVertical: boolean,
  boxOrder: 'normal' | 'reverse' = 'normal',
): Array<{ boxNum: number; col: number; row: number }> {
  const safe = Math.max(1, Math.min(MAX_RACK_BOXES, boxes));
  const laneLen = Math.min(MAX_RACK_LANE, safe);
  const cells: Array<{ boxNum: number; col: number; row: number }> = [];
  for (let i = 0; i < safe; i++) {
    const boxNum = boxOrder === 'reverse' ? safe - i : i + 1;
    const lane = Math.floor(i / MAX_RACK_LANE);
    const pos = i % MAX_RACK_LANE;
    const snaked = lane % 2 === 0 ? pos : laneLen - 1 - pos;
    if (isVertical) {
      cells.push({ boxNum, col: lane + 1, row: snaked + 1 });
    } else {
      cells.push({ boxNum, col: snaked + 1, row: lane + 1 });
    }
  }
  return cells;
}

/** True for letter-group racks (e.g. A.1, B.2, C.5, E.1, or single non-Roman letters A, B, C, D, E...) */
function isLetterRackArea(area: string): boolean {
  const upper = area.trim().toUpperCase();
  const mDot = upper.match(/^([A-Z]+)\.(\d+)$/);
  if (mDot) {
    return mDot[1].length === 1;
  }
  return /^[A-Z]$/.test(upper) && !ROMAN_SET.has(upper);
}

/** Group key for letter-group racks (e.g. "A.1" -> "A", "B.4" -> "B", "D" -> "D") */
function getRackGroupKey(area: string): string {
  const upper = area.trim().toUpperCase();
  const mDot = upper.match(/^([A-Z]+)\.(\d+)$/);
  if (mDot) return mDot[1];
  return upper;
}

function readStoredUndoSnapshot(): WarehouseLayout | null {
  try {
    const raw = window.localStorage.getItem(MAP_UNDO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WarehouseLayout;
    if (
      parsed &&
      typeof parsed.cols === 'number' &&
      typeof parsed.rows === 'number' &&
      Array.isArray(parsed.zones)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredUndoSnapshot(snapshot: WarehouseLayout | null) {
  try {
    if (!snapshot) {
      window.localStorage.removeItem(MAP_UNDO_STORAGE_KEY);
    } else {
      window.localStorage.setItem(MAP_UNDO_STORAGE_KEY, JSON.stringify(snapshot));
    }
  } catch {
    // ignore storage quota errors
  }
}

function readStoredManualFlag(): boolean {
  try {
    return window.localStorage.getItem(MAP_MANUAL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveStoredManualFlag(val: boolean) {
  try {
    window.localStorage.setItem(MAP_MANUAL_STORAGE_KEY, val ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function computeAutoGridBounds(
  zones: WarehouseZone[],
  minCols = 12,
  minRows = 8,
): { cols: number; rows: number } {
  let maxRight = minCols;
  let maxBottom = minRows;
  for (const z of zones) {
    maxRight = Math.max(maxRight, z.x + z.w);
    maxBottom = Math.max(maxBottom, z.y + z.h);
  }
  return {
    cols: Math.min(MAX_GRID_COLS, Math.max(minCols, maxRight)),
    rows: Math.min(MAX_GRID_ROWS, Math.max(minRows, maxBottom)),
  };
}

function compareRackAreas(a: string, b: string): number {
  const ai = ROMAN_ORDER.indexOf(a);
  const bi = ROMAN_ORDER.indexOf(b);
  if (ai !== -1 && bi !== -1) return ai - bi;
  if (ai !== -1) return 1;
  if (bi !== -1) return -1;
  const ma = a.match(/^([A-Z]+)\.(\d+)$/);
  const mb = b.match(/^([A-Z]+)\.(\d+)$/);
  if (ma && mb) {
    const grpCmp = ma[1].localeCompare(mb[1], 'id');
    if (grpCmp !== 0) return grpCmp;
    return Number.parseInt(ma[2], 10) - Number.parseInt(mb[2], 10);
  }
  return a.localeCompare(b, 'id', { numeric: true });
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

interface DragState {
  zoneId: string;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  curX: number;
  curY: number;
  w: number;
  h: number;
  kind: Exclude<ZoneKind, 'empty'>;
  moved: boolean;
  conflictLabel: string | null;
}

export const WarehouseMapView: React.FC<WarehouseMapViewProps> = ({
  layout,
  editMode,
  allParts = [],
  customLocationRules = [],
  targetPart = null,
  targetMachineCode = null,
  onClearTarget,
  onBack,
  backLabel,
  onSelectRackCell,
  onRefreshData,
  onUpdateLayout,
  onOverlayChange,
  persistedSelectedZoneId,
  onSelectedZoneIdChange,
  persistedTestLoc,
  onTestLocChange,
  initialListScrollTop = 0,
  onListScrollTopChange,
  initialInfoScrollTop = 0,
  onInfoScrollTopChange,
  initialCanvasScroll,
  onCanvasScrollChange,
  isModal = false,
}) => {
  const [localSelectedZoneId, setLocalSelectedZoneId] = useState<string | null>(null);
  const [localTestLocInput, setLocalTestLocInput] = useState('');
  const selectedZoneId =
    persistedSelectedZoneId !== undefined ? persistedSelectedZoneId : localSelectedZoneId;
  const setSelectedZoneId = useCallback(
    (val: string | null) => {
      if (onSelectedZoneIdChange) onSelectedZoneIdChange(val);
      else setLocalSelectedZoneId(val);
    },
    [onSelectedZoneIdChange],
  );
  const testLocInput =
    persistedTestLoc !== undefined ? persistedTestLoc : localTestLocInput;
  const setTestLocInput = useCallback(
    (val: string) => {
      if (onTestLocChange) onTestLocChange(val);
      else setLocalTestLocInput(val);
    },
    [onTestLocChange],
  );
  const [showCellCounts, setShowCellCounts] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(MAP_SHOW_COUNTS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleShowCellCounts = (checked: boolean) => {
    setShowCellCounts(checked);
    try {
      window.localStorage.setItem(MAP_SHOW_COUNTS_KEY, checked ? '1' : '0');
    } catch {
      // ignore
    }
  };
  const [autoRefresh, setAutoRefresh] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(MAP_AUTO_REFRESH_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const toggleAutoRefresh = () => {
    setAutoRefresh((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(MAP_AUTO_REFRESH_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(() => new Date());
  const refreshInFlightRef = useRef(false);

  const handleRefreshMap = useCallback(
    async (silent = false) => {
      if (refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      if (!silent) setIsRefreshing(true);
      try {
        if (onRefreshData) {
          await onRefreshData();
        }
        setLastRefreshedAt(new Date());
      } finally {
        refreshInFlightRef.current = false;
        if (!silent) {
          window.setTimeout(() => setIsRefreshing(false), 320);
        }
      }
    },
    [onRefreshData],
  );

  // Reflect incoming prop updates immediately when autoRefresh is enabled
  useEffect(() => {
    if (!autoRefresh) return;
    setLastRefreshedAt(new Date());
  }, [autoRefresh, allParts, customLocationRules, layout]);

  // Auto-refresh on tab focus, visibility, cross-tab storage change, and gentle periodic interval
  useEffect(() => {
    if (!autoRefresh) return;
    const onFocus = () => {
      void handleRefreshMap(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void handleRefreshMap(true);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'gp_settings_v1') {
        void handleRefreshMap(true);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void handleRefreshMap(true);
      }
    }, MAP_AUTO_REFRESH_INTERVAL_MS);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
      window.clearInterval(timer);
    };
  }, [autoRefresh, handleRefreshMap]);

  const [showAddZone, setShowAddZone] = useState(false);
  const [zoneError, setZoneError] = useState('');
  const [pendingPlaceArea, setPendingPlaceArea] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [listDropPreview, setListDropPreview] = useState<{
    area: string;
    x: number;
    y: number;
    w: number;
    h: number;
    conflict: string | null;
  } | null>(null);

  // Side panel collapse toggles (#9)
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  // Generator confirmation modal, manual edit tracking & 1-step Undo from last saved map
  const [showGenerateConfirm, setShowGenerateConfirm] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<WarehouseLayout | null>(() =>
    readStoredUndoSnapshot(),
  );
  const [hasManualEdits, setHasManualEdits] = useState<boolean>(() => readStoredManualFlag());

  // Zoom & Fit-to-Space state (#9)
  const baseCellSize = isModal ? 26 : 30;
  const [zoom, setZoom] = useState(1);
  const [fitPending, setFitPending] = useState(true);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const infoScrollRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const lastEscRef = useRef<number>(0);
  const didRestoreMapScrollRef = useRef(false);

  useEffect(() => {
    if (didRestoreMapScrollRef.current) return;
    didRestoreMapScrollRef.current = true;
    const id = window.requestAnimationFrame(() => {
      if (listScrollRef.current && initialListScrollTop > 0) {
        listScrollRef.current.scrollTop = initialListScrollTop;
      }
      if (infoScrollRef.current && initialInfoScrollTop > 0) {
        infoScrollRef.current.scrollTop = initialInfoScrollTop;
      }
      if (canvasScrollRef.current && initialCanvasScroll) {
        if (initialCanvasScroll.left > 0) {
          canvasScrollRef.current.scrollLeft = initialCanvasScroll.left;
        }
        if (initialCanvasScroll.top > 0) {
          canvasScrollRef.current.scrollTop = initialCanvasScroll.top;
        }
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [initialListScrollTop, initialInfoScrollTop, initialCanvasScroll]);

  // Auto-adjusted grid dimensions so the main canvas always contains every zone
  const { cols: effectiveCols, rows: effectiveRows } = useMemo(
    () =>
      computeAutoGridBounds(
        layout.zones,
        Math.max(12, layout.cols),
        Math.max(8, layout.rows),
      ),
    [layout.cols, layout.rows, layout.zones],
  );

  // Helper that records the current saved layout for 1-step Undo before applying any change
  const commitLayout = useCallback(
    (next: WarehouseLayout, summary?: string, options?: { markManual?: boolean }) => {
      if (!onUpdateLayout) return;
      const snapshot: WarehouseLayout = {
        cols: layout.cols,
        rows: layout.rows,
        zones: layout.zones.map((z) => ({ ...z })),
      };
      setUndoSnapshot(snapshot);
      saveStoredUndoSnapshot(snapshot);
      const nextManual = options?.markManual ?? true;
      setHasManualEdits(nextManual);
      saveStoredManualFlag(nextManual);
      onUpdateLayout(next, summary);
    },
    [layout, onUpdateLayout],
  );

  // Add/Edit zone draft
  const [zKind, setZKind] = useState<Exclude<ZoneKind, 'empty'>>('rack');
  const [zLabel, setZLabel] = useState('');
  const [zArea, setZArea] = useState('');
  const [zX, setZX] = useState(0);
  const [zY, setZY] = useState(0);
  const [zW, setZW] = useState(5);
  const [zH, setZH] = useState(1);
  const [zBoxes, setZBoxes] = useState(5);
  const [zTiers, setZTiers] = useState(5);
  const [zBoxOrder, setZBoxOrder] = useState<'normal' | 'reverse'>('normal');
  const [zNote, setZNote] = useState('');

  const cellSize = baseCellSize * zoom;

  useEffect(() => {
    if (targetPart) {
      setTestLocInput('');
    }
  }, [targetPart]);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (showAddZone) {
      onOverlayChange('map-zone-modal', () => setShowAddZone(false));
    } else {
      onOverlayChange('map-zone-modal', null);
    }
    return () => onOverlayChange('map-zone-modal', null);
  }, [showAddZone, onOverlayChange]);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (showGenerateConfirm) {
      onOverlayChange('map-generate-confirm', () => setShowGenerateConfirm(false));
    } else {
      onOverlayChange('map-generate-confirm', null);
    }
    return () => onOverlayChange('map-generate-confirm', null);
  }, [showGenerateConfirm, onOverlayChange]);

  const computeFitZoom = useCallback(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const availW = Math.max(180, el.clientWidth - 28);
    const availH = Math.max(140, el.clientHeight - 52);
    const rawW = effectiveCols * baseCellSize;
    const rawH = effectiveRows * baseCellSize;
    const ratio = Math.min(availW / rawW, availH / rawH);
    const clamped = Math.max(0.2, Math.min(2.2, Number(ratio.toFixed(2))));
    setZoom(clamped);
  }, [effectiveCols, effectiveRows, baseCellSize]);

  const handleUndoLastSave = useCallback(() => {
    if (!undoSnapshot || !onUpdateLayout) return;
    setZoneError('');
    const toRestore = undoSnapshot;
    setUndoSnapshot(null);
    saveStoredUndoSnapshot(null);
    onUpdateLayout(toRestore, 'Undo 1×: mengembalikan simpanan peta terakhir');
    window.setTimeout(computeFitZoom, 60);
  }, [undoSnapshot, onUpdateLayout, computeFitZoom]);

  // Fit automatically on first mount and whenever side panels toggle if user didn't lock zoom
  useEffect(() => {
    if (!fitPending) return;
    const id = window.requestAnimationFrame(() => {
      computeFitZoom();
      setFitPending(false);
    });
    return () => window.cancelAnimationFrame(id);
  }, [fitPending, computeFitZoom]);

  // Refit subtly on window resize if viewport changes
  useEffect(() => {
    const handleResize = () => {
      if (canvasWrapRef.current) computeFitZoom();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [computeFitZoom]);

  const handleToggleLeftPanel = () => {
    setLeftCollapsed((v) => !v);
    window.setTimeout(computeFitZoom, 60);
  };

  const handleToggleRightPanel = () => {
    setRightCollapsed((v) => !v);
    window.setTimeout(computeFitZoom, 60);
  };

  // Parse every part's lokasi ONCE (reused across axes, stats, cell counts, and machine highlight)
  const parsedParts = useMemo(() => {
    const out: Array<{
      lokasi: string;
      relocationNote: string;
      cleanLoc: string;
      machineCode: string;
      areaKey: string;
      parsed: ReturnType<typeof parseRackLocation>;
    }> = [];
    for (let i = 0; i < allParts.length; i++) {
      const p = allParts[i];
      if (!p.lokasi) continue;
      const relNote = p.relocationNote || '';
      const parsed = parseRackLocation(p.lokasi, relNote, customLocationRules);
      if (!parsed.area) continue;
      out.push({
        lokasi: p.lokasi,
        relocationNote: relNote,
        cleanLoc: p.lokasi.replace(/\s+/g, ' ').trim(),
        machineCode: p.machineCode,
        areaKey: parsed.area.toUpperCase(),
        parsed,
      });
    }
    return out;
  }, [allParts, customLocationRules]);

  // Group pre-parsed parts by rackArea so text-based fallback axes can be derived per area
  const areaAxesMap = useMemo(() => {
    const grouped = new Map<
      string,
      Array<{ lokasi: string; relocationNote: string; parsed: ReturnType<typeof parseRackLocation> }>
    >();
    for (let i = 0; i < parsedParts.length; i++) {
      const item = parsedParts[i];
      let arr = grouped.get(item.areaKey);
      if (!arr) {
        arr = [];
        grouped.set(item.areaKey, arr);
      }
      arr.push(item);
    }
    const map = new Map<string, AreaMapAxes>();
    for (const [areaKey, items] of grouped.entries()) {
      map.set(areaKey, deriveAreaMapAxes(areaKey, items, customLocationRules));
    }
    // Also register custom rule areas that might currently have 0 parts
    for (const rule of customLocationRules) {
      if (!rule.enabled) continue;
      const key = rule.rackArea.trim().toUpperCase();
      if (key && !map.has(key)) {
        map.set(key, deriveAreaMapAxes(key, [], customLocationRules));
      }
    }
    return map;
  }, [parsedParts, customLocationRules]);

  // Single-pass computation of rack stats, per-cell counts, stacked Atas/Bawah, full-tier counts, and sample exact lokasi strings
  const {
    rackStatsMap,
    cellCountMap,
    cellStackMap,
    fullTierCountMap,
    cellSampleLocMap,
    fullTierSampleLocMap,
  } = useMemo(() => {
    const stats = new Map<
      string,
      {
        count: number;
        maxBox: number;
        maxTier: number;
        usesLetterTiers: boolean;
        usesHyphenFirst: boolean;
        usesGroupDot: boolean;
      }
    >();
    const counts = new Map<string, number>();
    const stacks = new Map<
      string,
      { total: number; topCount: number; bawahCount: number; hasStacked: boolean }
    >();
    const fullTiers = new Map<string, number>();
    const cellSamples = new Map<string, string>();
    const fullTierSamples = new Map<string, string>();

    for (let i = 0; i < parsedParts.length; i++) {
      const item = parsedParts[i];
      const { areaKey, parsed, cleanLoc } = item;
      const axes = areaAxesMap.get(areaKey);
      const resolved = axes ? axes.resolveCoord(item.lokasi, item.relocationNote) : parsed;

      let prev = stats.get(areaKey);
      if (!prev) {
        prev = {
          count: 0,
          maxBox: axes ? axes.boxLabels.length : 0,
          maxTier: axes ? axes.tierLabels.length : 0,
          usesLetterTiers: false,
          usesHyphenFirst: false,
          usesGroupDot: false,
        };
        stats.set(areaKey, prev);
      }
      prev.count += 1;
      if (resolved.box !== null && resolved.box > prev.maxBox) {
        prev.maxBox = resolved.box;
      }
      if (resolved.tier !== null && resolved.tier > prev.maxTier) {
        prev.maxTier = resolved.tier;
      }
      if (
        !axes?.hasTextTier &&
        resolved.tierLabel &&
        /^[A-Z]$/i.test(resolved.tierLabel)
      ) {
        prev.usesLetterTiers = true;
      }
      if (parsed.rackNumber !== null && parsed.rackNumber !== undefined) {
        prev.usesGroupDot = true;
      } else if (/^[A-Z0-9]+\s*-/i.test(parsed.raw)) {
        prev.usesHyphenFirst = true;
      }

      if (resolved.tier === null) continue;
      if (resolved.box === null) {
        const ftKey = `${areaKey}|${resolved.tier}`;
        fullTiers.set(ftKey, (fullTiers.get(ftKey) || 0) + 1);
        if (!fullTierSamples.has(ftKey) && cleanLoc) {
          fullTierSamples.set(ftKey, cleanLoc);
        }
      } else {
        const key = `${areaKey}|${resolved.tier}|${resolved.box}`;
        counts.set(key, (counts.get(key) || 0) + 1);
        if (!cellSamples.has(key) && cleanLoc) {
          cellSamples.set(key, cleanLoc);
        }
        let sPrev = stacks.get(key);
        if (!sPrev) {
          sPrev = {
            total: 0,
            topCount: 0,
            bawahCount: 0,
            hasStacked: false,
          };
          stacks.set(key, sPrev);
        }
        sPrev.total += 1;
        if (resolved.stackPos === 'bawah') {
          sPrev.bawahCount += 1;
          sPrev.hasStacked = true;
        } else {
          sPrev.topCount += 1;
          if (resolved.stackPos === 'atas') sPrev.hasStacked = true;
        }
      }
    }

    return {
      rackStatsMap: stats,
      cellCountMap: counts,
      cellStackMap: stacks,
      fullTierCountMap: fullTiers,
      cellSampleLocMap: cellSamples,
      fullTierSampleLocMap: fullTierSamples,
    };
  }, [parsedParts, areaAxesMap]);

  const getRecommendedRackDims = useCallback(
    (areaRaw: string) => {
      const key = areaRaw.trim().toUpperCase();
      const st = rackStatsMap.get(key);
      const boxes = Math.max(1, Math.min(MAX_RACK_BOXES, st?.maxBox || 5));
      const tiers = Math.max(1, Math.min(MAX_RACK_TIERS, st?.maxTier || 5));
      const isVertical = isLetterRackArea(key);
      const fp = getRackGridFootprint(boxes, isVertical);
      return {
        hasStockData: !!st,
        count: st?.count || 0,
        boxes,
        tiers,
        w: fp.w,
        h: fp.h,
        isVertical,
        usesLetterTiers: st?.usesLetterTiers || false,
      };
    },
    [rackStatsMap],
  );

  // Derive all existing rack locations from stock data for quick click/drag-to-place list
  const stockLocationAreas = useMemo(() => {
    const allAreas = new Set<string>(rackStatsMap.keys());
    for (const z of layout.zones) {
      if (z.kind === 'rack' && z.rackArea) {
        allAreas.add(z.rackArea.toUpperCase());
      }
    }
    return Array.from(allAreas)
      .map((area) => {
        const st = rackStatsMap.get(area);
        const zone = layout.zones.find(
          (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === area,
        );
        const recBoxes = Math.max(1, Math.min(MAX_RACK_BOXES, st?.maxBox || zone?.boxes || 5));
        const recTiers = Math.max(1, Math.min(MAX_RACK_TIERS, st?.maxTier || zone?.tiers || 5));
        return {
          area,
          count: st?.count || 0,
          zone,
          recBoxes,
          recTiers,
          usesLetterTiers: st?.usesLetterTiers || false,
        };
      })
      .sort((a, b) => compareRackAreas(a.area, b.area));
  }, [rackStatsMap, layout.zones]);

  // Derive all rack areas holding parts for targetMachineCode
  const machineRackAreas = useMemo(() => {
    const map = new Map<string, number>();
    if (!targetMachineCode) return map;
    for (let i = 0; i < parsedParts.length; i++) {
      const item = parsedParts[i];
      if (item.machineCode !== targetMachineCode) continue;
      map.set(item.areaKey, (map.get(item.areaKey) || 0) + 1);
    }
    return map;
  }, [parsedParts, targetMachineCode]);

  const machinePartsTotal = useMemo(() => {
    if (!targetMachineCode) return 0;
    return allParts.filter((p) => p.machineCode === targetMachineCode).length;
  }, [allParts, targetMachineCode]);

  const parsedTarget = useMemo(() => {
    const rawStr = testLocInput.trim() || targetPart?.lokasi || '';
    const relNote = testLocInput.trim() ? '' : targetPart?.relocationNote || '';
    if (!rawStr) return null;
    const base = parseRackLocation(rawStr, relNote, customLocationRules);
    if (!base.area) return base;
    const axes = areaAxesMap.get(base.area.toUpperCase());
    if (!axes) return base;
    const resolved = axes.resolveCoord(rawStr, relNote);
    return {
      ...base,
      tier: resolved.tier ?? base.tier,
      box: resolved.box ?? base.box,
      tierLabel: resolved.tierLabel ?? base.tierLabel,
      stackPos: resolved.stackPos ?? base.stackPos,
    };
  }, [targetPart, testLocInput, customLocationRules, areaAxesMap]);

  const activeZone = useMemo(() => {
    if (parsedTarget?.area) {
      const hit = layout.zones.find(
        (z) =>
          z.kind === 'rack' &&
          (z.rackArea || '').toUpperCase() === parsedTarget.area!.toUpperCase(),
      );
      if (hit) return hit;
    }
    if (selectedZoneId) {
      const sel = layout.zones.find((z) => z.id === selectedZoneId);
      if (sel) return sel;
    }
    if (targetMachineCode && machineRackAreas.size > 0) {
      const firstArea = Array.from(machineRackAreas.keys())[0];
      const hit = layout.zones.find(
        (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === firstArea,
      );
      if (hit) return hit;
    }
    return null;
  }, [layout.zones, parsedTarget, selectedZoneId, targetMachineCode, machineRackAreas]);

  const hasHighlight = !!parsedTarget?.area || (!!targetMachineCode && machineRackAreas.size > 0);

  const openEditZone = useCallback((z: WarehouseZone) => {
    setZoneError('');
    setSelectedZoneId(z.id);
    setZKind(z.kind);
    setZLabel(z.label);
    setZArea(z.rackArea || '');
    setZX(z.x);
    setZY(z.y);
    setZW(z.w);
    setZH(z.h);
    setZBoxes(z.boxes ?? 5);
    setZTiers(z.tiers ?? 5);
    setZBoxOrder(z.boxOrder || 'normal');
    setZNote(z.note || '');
    setShowAddZone(true);
  }, []);

  const openNewZoneAt = (x = 0, y = 0, presetArea = '') => {
    setZoneError('');
    setSelectedZoneId(null);
    setZKind('rack');
    const cleanArea = presetArea.trim().toUpperCase();
    const rec = cleanArea ? getRecommendedRackDims(cleanArea) : null;
    setZLabel(cleanArea ? `Lemari ${cleanArea}` : '');
    setZArea(cleanArea);
    setZX(x);
    setZY(y);
    setZW(rec ? rec.w : 5);
    setZH(rec ? rec.h : 1);
    setZBoxes(rec ? rec.boxes : 5);
    setZTiers(rec ? rec.tiers : 5);
    setZBoxOrder('normal');
    setZNote('');
    setShowAddZone(true);
  };

  // Validate rack-on-rack overlap only; racks ARE allowed on top of rooms/aisles/doors (#7)
  const findOverlappingRack = useCallback(
    (
      rect: { x: number; y: number; w: number; h: number },
      ignoreId?: string | null,
    ): WarehouseZone | undefined => {
      return layout.zones.find(
        (z) => z.kind === 'rack' && z.id !== ignoreId && rectsOverlap(rect, z),
      );
    },
    [layout.zones],
  );

  // Place/move rack area at grid coordinate (allows stacking on rooms/aisles/doors, blocks rack-on-rack)
  const placeRackAtGrid = useCallback(
    (areaRaw: string, gx: number, gy: number) => {
      if (!editMode || !onUpdateLayout) return;
      setZoneError('');
      const areaKey = areaRaw.toUpperCase();
      const existing = layout.zones.find(
        (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === areaKey,
      );
      const rec = getRecommendedRackDims(areaKey);
      const w = existing ? existing.w : rec.w;
      const h = existing ? existing.h : rec.h;
      const neededCols = Math.max(effectiveCols, Math.min(MAX_GRID_COLS, gx + w));
      const neededRows = Math.max(effectiveRows, Math.min(MAX_GRID_ROWS, gy + h));
      const clampedX = Math.max(0, Math.min(gx, neededCols - w));
      const clampedY = Math.max(0, Math.min(gy, neededRows - h));

      const conflict = findOverlappingRack(
        { x: clampedX, y: clampedY, w, h },
        existing?.id ?? null,
      );
      if (conflict) {
        setZoneError(
          `Rak tidak boleh bertumpukan dengan rak lain (${conflict.label}). Pilih kotak kosong atau di atas ruangan tanpa rak.`,
        );
        return;
      }

      if (existing) {
        commitLayout(
          {
            ...layout,
            cols: neededCols,
            rows: neededRows,
            zones: layout.zones.map((z) =>
              z.id === existing.id ? { ...z, x: clampedX, y: clampedY } : z,
            ),
          },
          `Memindahkan ${existing.label} ke (${clampedX}, ${clampedY})`,
        );
        setSelectedZoneId(existing.id);
      } else {
        const newZone: WarehouseZone = {
          id: `rack-${areaKey}-${Date.now()}`,
          kind: 'rack',
          label: `Rak ${areaKey}`,
          rackArea: areaKey,
          x: clampedX,
          y: clampedY,
          w,
          h,
          boxes: rec.boxes,
          tiers: rec.tiers,
          boxOrder: 'normal',
        };
        commitLayout(
          { ...layout, cols: neededCols, rows: neededRows, zones: [...layout.zones, newZone] },
          `Menempatkan Rak ${areaKey} (${rec.boxes}K×${rec.tiers}T) di (${clampedX}, ${clampedY})`,
        );
        setSelectedZoneId(newZone.id);
      }
      setPendingPlaceArea(null);
    },
    [
      editMode,
      onUpdateLayout,
      layout,
      effectiveCols,
      effectiveRows,
      findOverlappingRack,
      getRecommendedRackDims,
      commitLayout,
    ],
  );

  // Flip box numbering order (1→N vs N→1) directly on any rack
  const handleFlipZoneBoxOrder = useCallback(
    (z: WarehouseZone) => {
      if (!editMode || !onUpdateLayout || z.kind !== 'rack') return;
      const nextOrder: 'normal' | 'reverse' = z.boxOrder === 'reverse' ? 'normal' : 'reverse';
      commitLayout(
        {
          ...layout,
          zones: layout.zones.map((item) =>
            item.id === z.id ? { ...item, boxOrder: nextOrder } : item,
          ),
        },
        `Membalik urutan kotak ${z.label} (${nextOrder === 'reverse' ? 'N→1' : '1→N'})`,
      );
    },
    [editMode, onUpdateLayout, layout, commitLayout],
  );

  // Rotate rack 90 deg (swap w <-> h) without rack overlap
  const handleRotateZoneOrientation = useCallback(
    (z: WarehouseZone) => {
      if (!editMode || !onUpdateLayout || z.kind !== 'rack') return;
      setZoneError('');
      const nextW = z.h;
      const nextH = z.w;
      const neededCols = Math.max(effectiveCols, Math.min(MAX_GRID_COLS, z.x + nextW + 1));
      const neededRows = Math.max(effectiveRows, Math.min(MAX_GRID_ROWS, z.y + nextH + 1));
      const clampedX = Math.max(0, Math.min(z.x, neededCols - nextW));
      const clampedY = Math.max(0, Math.min(z.y, neededRows - nextH));
      const conflict = findOverlappingRack({ x: clampedX, y: clampedY, w: nextW, h: nextH }, z.id);
      if (conflict) {
        setZoneError(
          `Tidak dapat memutar 90° karena bertumpukan dengan ${conflict.label}. Geser ke area lebih luas terlebih dahulu.`,
        );
        return;
      }
      commitLayout(
        {
          ...layout,
          cols: neededCols,
          rows: neededRows,
          zones: layout.zones.map((item) =>
            item.id === z.id
              ? { ...item, x: clampedX, y: clampedY, w: nextW, h: nextH }
              : item,
          ),
        },
        `Memutar orientasi ${z.label} menjadi ${nextW}×${nextH}`,
      );
    },
    [editMode, onUpdateLayout, layout, effectiveCols, effectiveRows, findOverlappingRack, commitLayout],
  );

  // Helper: place grouped letter racks (vertical, paired adjacent with 1-col gap every 2 racks,
  // 2-col gap between groups) and other racks (horizontal, 2-col gap) without overlapping obstacles.
  const placeRacksWithDefaultRules = useCallback(
    (
      areasToPlace: string[],
      existingByArea: Map<string, WarehouseZone>,
      obstacleRects: { x: number; y: number; w: number; h: number }[],
      startY: number,
      wrapWidth: number,
      stamp: number,
    ): WarehouseZone[] => {
      const sorted = [...areasToPlace].sort(compareRackAreas);
      const letterGroupsMap = new Map<string, string[]>();
      const otherAreas: string[] = [];

      for (const area of sorted) {
        if (isLetterRackArea(area)) {
          const grp = getRackGroupKey(area);
          const list = letterGroupsMap.get(grp) || [];
          list.push(area);
          letterGroupsMap.set(grp, list);
        } else {
          otherAreas.push(area);
        }
      }

      const letterGroups = Array.from(letterGroupsMap.entries()).sort((a, b) =>
        a[0].localeCompare(b[0], 'id'),
      );

      const placed: WarehouseZone[] = [];
      const collidesAny = (cand: { x: number; y: number; w: number; h: number }) =>
        obstacleRects.some((o) => rectsOverlap(cand, o)) ||
        placed.some((p) => rectsOverlap(cand, p));

      const makeRackZone = (
        area: string,
        x: number,
        y: number,
        w: number,
        h: number,
        boxes: number,
        tiers: number,
      ): WarehouseZone => {
        const existing = existingByArea.get(area);
        return {
          id: existing?.id || `rack-${area}-${stamp}-${placed.length}`,
          kind: 'rack',
          label: existing?.label || `Rak ${area}`,
          rackArea: area,
          x,
          y,
          w,
          h,
          boxes,
          tiers,
          boxOrder: existing?.boxOrder || 'normal',
          note: existing?.note,
          color: existing?.color,
        };
      };

      const startX = 1;
      let curY = startY;

      // 1. Place letter groups vertically, paired adjacent (0 gap), 1 empty col every 2 racks, 2 empty cols between groups
      if (letterGroups.length > 0) {
        let groupX = startX;
        let bandMaxH = 0;

        for (const [, groupAreas] of letterGroups) {
          groupAreas.sort(compareRackAreas);
          const items = groupAreas.map((area) => {
            const existing = existingByArea.get(area);
            const st = rackStatsMap.get(area);
            const boxes = Math.max(1, Math.min(MAX_RACK_BOXES, st?.maxBox || existing?.boxes || 5));
            const tiers = Math.max(1, Math.min(MAX_RACK_TIERS, st?.maxTier || existing?.tiers || 5));
            const fp = getRackGridFootprint(boxes, true);
            return { area, boxes, tiers, w: fp.w, h: fp.h };
          });

          // Compute gaps treating any wide rack (w >= 2, i.e. >5 boxes) as already paired on its own
          const gapBefore: number[] = [];
          let pairSlots = 0;
          for (let idx = 0; idx < items.length; idx++) {
            const it = items[idx];
            if (idx === 0) {
              gapBefore.push(0);
              pairSlots = it.w >= 2 ? 0 : 1;
            } else if (it.w >= 2) {
              gapBefore.push(1); // wide rack stands as its own pair
              pairSlots = 0;
            } else if (pairSlots === 0) {
              gapBefore.push(1); // previous was already a complete pair
              pairSlots = 1;
            } else {
              gapBefore.push(0); // pair with previous single rack
              pairSlots = 0;
            }
          }

          const groupWidth = items.reduce((sum, it, idx) => sum + gapBefore[idx] + it.w, 0);
          const groupMaxH = Math.max(...items.map((it) => it.h));

          if (groupX > startX && groupX + groupWidth > wrapWidth) {
            groupX = startX;
            curY += bandMaxH + 2; // 2 empty rows between bands
            bandMaxH = 0;
          }

          // Try shifting down slightly if group footprint hits a fixed obstacle (like a custom door)
          let targetY = curY;
          let targetX = groupX;
          let foundSlot = false;
          let safety = 0;
          while (!foundSlot && safety < 150) {
            safety++;
            let hit = false;
            let offsetX = 0;
            for (let idx = 0; idx < items.length; idx++) {
              const it = items[idx];
              offsetX += gapBefore[idx];
              if (collidesAny({ x: targetX + offsetX, y: targetY, w: it.w, h: it.h })) {
                hit = true;
                break;
              }
              offsetX += it.w;
            }
            if (!hit) {
              foundSlot = true;
            } else if (targetX + groupWidth + 1 <= wrapWidth) {
              targetX += 1;
            } else {
              targetX = startX;
              targetY += 1;
            }
          }

          let offsetX = 0;
          for (let idx = 0; idx < items.length; idx++) {
            const it = items[idx];
            offsetX += gapBefore[idx];
            placed.push(
              makeRackZone(it.area, targetX + offsetX, targetY, it.w, it.h, it.boxes, it.tiers),
            );
            offsetX += it.w;
          }

          bandMaxH = Math.max(bandMaxH, targetY - curY + groupMaxH);
          groupX = targetX + groupWidth + 2; // 2 empty cols between rack groups
        }

        curY += bandMaxH + 2; // 2 empty rows gap before horizontal racks
      }

      // 2. Place other racks (Roman numerals, custom labels) horizontally with 2-col & 2-row gaps
      if (otherAreas.length > 0) {
        let curX = startX;
        let rowMaxH = 1;
        for (const area of otherAreas) {
          const existing = existingByArea.get(area);
          const st = rackStatsMap.get(area);
          const boxes = Math.max(1, Math.min(MAX_RACK_BOXES, st?.maxBox || existing?.boxes || 5));
          const tiers = Math.max(1, Math.min(MAX_RACK_TIERS, st?.maxTier || existing?.tiers || 5));
          const fp = getRackGridFootprint(boxes, false);
          const w = fp.w;
          const h = fp.h;

          let placedThis = false;
          let safety = 0;
          while (!placedThis && safety < 250) {
            safety++;
            if (curX > startX && curX + w > wrapWidth) {
              curX = startX;
              curY += rowMaxH + 2; // 2 empty rows between horizontal rows
              rowMaxH = 1;
            }
            const cand = { x: curX, y: curY, w, h };
            if (!collidesAny(cand)) {
              placed.push(makeRackZone(area, curX, curY, w, h, boxes, tiers));
              rowMaxH = Math.max(rowMaxH, h);
              curX += w + 2; // 2 empty cols gap between racks
              placedThis = true;
            } else {
              curX += 1;
            }
          }
        }
      }

      return placed;
    },
    [rackStatsMap],
  );

  // Count racks & missing stock areas for Generator Peta confirmation modal
  const existingRackCount = useMemo(
    () => layout.zones.filter((z) => z.kind === 'rack').length,
    [layout.zones],
  );

  const missingStockAreas = useMemo(() => {
    const present = new Set(
      layout.zones
        .filter((z) => z.kind === 'rack' && z.rackArea)
        .map((z) => z.rackArea!.toUpperCase()),
    );
    return Array.from(rackStatsMap.keys())
      .filter((area) => !present.has(area))
      .sort(compareRackAreas);
  }, [layout.zones, rackStatsMap]);

  // Mode 1: Full regenerate using default vertical-paired letter racks + horizontal other racks
  const runFullRegenerate = useCallback(() => {
    if (!editMode || !onUpdateLayout) return;
    setZoneError('');
    setShowGenerateConfirm(false);

    const existingRacksByArea = new Map<string, WarehouseZone>();
    for (const z of layout.zones) {
      if (z.kind === 'rack' && z.rackArea) {
        existingRacksByArea.set(z.rackArea.toUpperCase(), z);
      }
    }

    const allAreas = Array.from(
      new Set<string>([...rackStatsMap.keys(), ...existingRacksByArea.keys()]),
    ).sort(compareRackAreas);

    if (allAreas.length === 0) {
      setZoneError('Belum ada data lokasi rak di stok untuk digenerate.');
      return;
    }

    const defaultZoneIds = new Set(['zone-guard', 'zone-door', 'zone-aisle-main']);
    const customNonRacks = layout.zones.filter(
      (z) => z.kind !== 'rack' && !defaultZoneIds.has(z.id),
    );
    const defaultNonRacks = layout.zones.filter(
      (z) => z.kind !== 'rack' && defaultZoneIds.has(z.id),
    );
    const doorObstacles = customNonRacks.filter((z) => z.kind === 'door');

    const wrapWidth = 44;
    const placedRacks = placeRacksWithDefaultRules(
      allAreas,
      existingRacksByArea,
      doorObstacles,
      1,
      wrapWidth,
      Date.now(),
    );

    const maxRackRight = Math.max(24, ...placedRacks.map((r) => r.x + r.w));
    const maxRackBottom = Math.max(8, ...placedRacks.map((r) => r.y + r.h));

    // Reposition standard aisle / guard room / door cleanly below the generated racks
    const repositionedDefaults: WarehouseZone[] = [];
    const hasAisle = defaultNonRacks.find((z) => z.id === 'zone-aisle-main');
    const hasGuard = defaultNonRacks.find((z) => z.id === 'zone-guard');
    const hasDoor = defaultNonRacks.find((z) => z.id === 'zone-door');
    const aisleY = maxRackBottom + 1;
    const guardY = aisleY + 2;

    if (hasAisle) {
      repositionedDefaults.push({
        ...hasAisle,
        x: 0,
        y: aisleY,
        w: Math.max(24, maxRackRight + 1),
        h: 1,
      });
    }
    if (hasGuard) {
      repositionedDefaults.push({
        ...hasGuard,
        x: 0,
        y: hasAisle ? guardY : maxRackBottom + 1,
      });
    }
    if (hasDoor) {
      const doorBaseY = hasAisle ? guardY : maxRackBottom + 1;
      repositionedDefaults.push({
        ...hasDoor,
        x: hasGuard ? hasGuard.w : 0,
        y: doorBaseY + 2,
      });
    }

    const finalZones = [...repositionedDefaults, ...customNonRacks, ...placedRacks];
    const bounds = computeAutoGridBounds(finalZones, 24, 12);
    const finalCols = Math.min(MAX_GRID_COLS, bounds.cols + 1);
    const finalRows = Math.min(MAX_GRID_ROWS, bounds.rows);

    // Stretch main aisle to match finalCols cleanly
    const adjustedZones = finalZones.map((z) =>
      z.id === 'zone-aisle-main' ? { ...z, w: finalCols } : z,
    );

    commitLayout(
      {
        cols: finalCols,
        rows: finalRows,
        zones: adjustedZones,
      },
      `Generator Peta Otomatis: ${placedRacks.length} rak disusun ulang (${finalCols}×${finalRows})`,
      { markManual: false },
    );
    window.setTimeout(computeFitZoom, 60);
  }, [editMode, onUpdateLayout, layout.zones, rackStatsMap, placeRacksWithDefaultRules, commitLayout, computeFitZoom]);

  // Mode 2: Keep current map untouched and only place missing racks + auto-expand canvas if needed
  const runAddMissingOnly = useCallback(() => {
    if (!editMode || !onUpdateLayout) return;
    setZoneError('');
    setShowGenerateConfirm(false);

    const existingZones = layout.zones;
    const existingRacksByArea = new Map<string, WarehouseZone>();
    for (const z of existingZones) {
      if (z.kind === 'rack' && z.rackArea) {
        existingRacksByArea.set(z.rackArea.toUpperCase(), z);
      }
    }

    const missing = Array.from(rackStatsMap.keys())
      .filter((area) => !existingRacksByArea.has(area))
      .sort(compareRackAreas);

    if (missing.length === 0) {
      const bounds = computeAutoGridBounds(existingZones, layout.cols, layout.rows);
      if (bounds.cols === layout.cols && bounds.rows === layout.rows) {
        setZoneError('Semua rak dari data stok sudah ada di peta dan ukuran grid sudah mencukupi.');
        return;
      }
      commitLayout(
        { cols: bounds.cols, rows: bounds.rows, zones: existingZones },
        `Menyesuaikan ukuran grid peta otomatis ke ${bounds.cols}×${bounds.rows}`,
        { markManual: hasManualEdits },
      );
      window.setTimeout(computeFitZoom, 60);
      return;
    }

    const obstacleRects = existingZones
      .filter((z) => z.kind === 'rack' || z.kind === 'door')
      .map((z) => ({ x: z.x, y: z.y, w: z.w, h: z.h }));
    const existingMaxBottom =
      existingZones.length > 0 ? Math.max(...existingZones.map((z) => z.y + z.h)) : 0;
    const startY = existingMaxBottom > 0 ? existingMaxBottom + 2 : 1;
    const wrapWidth = Math.max(44, effectiveCols);

    const addedRacks = placeRacksWithDefaultRules(
      missing,
      new Map(),
      obstacleRects,
      startY,
      wrapWidth,
      Date.now(),
    );

    const combinedZones = [...existingZones, ...addedRacks];
    const bounds = computeAutoGridBounds(combinedZones, layout.cols, layout.rows);
    const finalCols = Math.min(MAX_GRID_COLS, Math.max(layout.cols, bounds.cols + 1));
    const finalRows = Math.min(MAX_GRID_ROWS, Math.max(layout.rows, bounds.rows + 1));

    commitLayout(
      {
        cols: finalCols,
        rows: finalRows,
        zones: combinedZones,
      },
      `Menambahkan ${addedRacks.length} rak baru tanpa mengubah susunan lama (${finalCols}×${finalRows})`,
      { markManual: hasManualEdits },
    );
    window.setTimeout(computeFitZoom, 60);
  }, [
    editMode,
    onUpdateLayout,
    layout,
    rackStatsMap,
    effectiveCols,
    placeRacksWithDefaultRules,
    commitLayout,
    hasManualEdits,
    computeFitZoom,
  ]);

  // Clicking "Generator Peta": ask confirmation whenever map already has racks / manual edits
  const handleAutoGenerateMap = useCallback(() => {
    if (!editMode || !onUpdateLayout) return;
    setZoneError('');
    if (existingRackCount > 0 || hasManualEdits) {
      setShowGenerateConfirm(true);
      return;
    }
    runFullRegenerate();
  }, [editMode, onUpdateLayout, existingRackCount, hasManualEdits, runFullRegenerate]);

  // Pointer-based drag-and-drop for existing zones on the grid (#7)
  const startZoneDrag = (e: React.PointerEvent<HTMLButtonElement>, z: WarehouseZone) => {
    if (!editMode || !onUpdateLayout || pendingPlaceArea) return;
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setZoneError('');
    setDragState({
      zoneId: z.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: z.x,
      origY: z.y,
      curX: z.x,
      curY: z.y,
      w: z.w,
      h: z.h,
      kind: z.kind,
      moved: false,
      conflictLabel: null,
    });
  };

  useEffect(() => {
    if (!dragState) return;

    const handleMove = (e: PointerEvent) => {
      const dx = e.clientX - dragState.startClientX;
      const dy = e.clientY - dragState.startClientY;
      const moved = dragState.moved || Math.hypot(dx, dy) > 5;
      if (!moved) return;

      const deltaCols = Math.round(dx / cellSize);
      const deltaRows = Math.round(dy / cellSize);
      const nextX = Math.max(0, Math.min(dragState.origX + deltaCols, effectiveCols - dragState.w));
      const nextY = Math.max(0, Math.min(dragState.origY + deltaRows, effectiveRows - dragState.h));

      let conflictLabel: string | null = null;
      if (dragState.kind === 'rack') {
        const conflict = findOverlappingRack(
          { x: nextX, y: nextY, w: dragState.w, h: dragState.h },
          dragState.zoneId,
        );
        conflictLabel = conflict?.label || null;
      }

      setDragState((prev) =>
        prev ? { ...prev, curX: nextX, curY: nextY, moved: true, conflictLabel } : null,
      );
    };

    const handleUp = () => {
      const ds = dragState;
      setDragState(null);
      const targetZone = layout.zones.find((z) => z.id === ds.zoneId);
      if (!targetZone) return;

      if (!ds.moved) {
        // Was a simple click -> open editor
        openEditZone(targetZone);
        return;
      }

      if (ds.curX === ds.origX && ds.curY === ds.origY) return;

      if (ds.conflictLabel) {
        setZoneError(
          `Tidak dapat menumpuk rak ${targetZone.label} di atas ${ds.conflictLabel}. Rak boleh diletakkan di atas ruangan tanpa rak.`,
        );
        return;
      }

      commitLayout(
        {
          ...layout,
          zones: layout.zones.map((z) =>
            z.id === ds.zoneId ? { ...z, x: ds.curX, y: ds.curY } : z,
          ),
        },
        `Menggeser ${targetZone.label} ke (${ds.curX}, ${ds.curY})`,
      );
      setSelectedZoneId(targetZone.id);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [
    dragState,
    cellSize,
    layout,
    effectiveCols,
    effectiveRows,
    findOverlappingRack,
    commitLayout,
    openEditZone,
  ]);

  // HTML5 drag-and-drop from left rack list onto grid (#7)
  const handleGridDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!editMode || !onUpdateLayout) return;
    const area = e.dataTransfer.types.includes('application/x-gp-rack-area')
      ? e.dataTransfer.getData('application/x-gp-rack-area')
      : '';
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    const gx = Math.floor((e.clientX - rect.left) / cellSize);
    const gy = Math.floor((e.clientY - rect.top) / cellSize);
    const activeArea = area || listDropPreview?.area || '';
    if (!activeArea) return;
    const existing = layout.zones.find(
      (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === activeArea.toUpperCase(),
    );
    const rec = getRecommendedRackDims(activeArea);
    const w = existing ? existing.w : rec.w;
    const h = existing ? existing.h : rec.h;
    const cx = Math.max(0, Math.min(gx, effectiveCols - w));
    const cy = Math.max(0, Math.min(gy, effectiveRows - h));
    const conflict = findOverlappingRack({ x: cx, y: cy, w, h }, existing?.id ?? null);
    setListDropPreview({ area: activeArea, x: cx, y: cy, w, h, conflict: conflict?.label || null });
  };

  const handleGridDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const area = e.dataTransfer.getData('application/x-gp-rack-area') || listDropPreview?.area || '';
    setListDropPreview(null);
    if (!area || !gridRef.current) return;
    const rect = gridRef.current.getBoundingClientRect();
    const gx = Math.floor((e.clientX - rect.left) / cellSize);
    const gy = Math.floor((e.clientY - rect.top) / cellSize);
    placeRackAtGrid(area, gx, gy);
  };

  const handleGridCellClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editMode || !onUpdateLayout) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const gx = Math.floor((e.clientX - rect.left) / cellSize);
    const gy = Math.floor((e.clientY - rect.top) / cellSize);

    if (pendingPlaceArea) {
      placeRackAtGrid(pendingPlaceArea, gx, gy);
      return;
    }

    if (e.target !== e.currentTarget) return;
    openNewZoneAt(gx, gy);
  };

  const saveZone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateLayout) return;
    setZoneError('');
    let clampedW = Math.max(1, Math.min(zW, Math.max(layout.cols, zW, 1)));
    let clampedH = Math.max(1, Math.min(zH, Math.max(layout.rows, zH, 1)));
    let finalBoxes = Math.max(1, Math.min(MAX_RACK_BOXES, zBoxes));
    if (zKind === 'rack') {
      const isVert = clampedH > clampedW;
      const fp = getRackGridFootprint(finalBoxes, isVert);
      clampedW = fp.w;
      clampedH = fp.h;
    }
    const neededCols = Math.min(MAX_GRID_COLS, Math.max(effectiveCols, zX + clampedW));
    const neededRows = Math.min(MAX_GRID_ROWS, Math.max(effectiveRows, zY + clampedH));
    const clampedX = Math.max(0, Math.min(zX, neededCols - clampedW));
    const clampedY = Math.max(0, Math.min(zY, neededRows - clampedH));

    if (zKind === 'rack') {
      const conflict = findOverlappingRack(
        { x: clampedX, y: clampedY, w: clampedW, h: clampedH },
        selectedZoneId,
      );
      if (conflict) {
        setZoneError(
          `Posisi bertumpukan dengan rak lain (${conflict.label}). Rak boleh diletakkan di dalam ruangan, tetapi tidak boleh bertumpukan antar rak.`,
        );
        return;
      }
    }

    const newZone: WarehouseZone = {
      id: selectedZoneId || `z_${Date.now()}`,
      kind: zKind,
      label:
        zLabel.trim() ||
        (zKind === 'rack' ? `Rak ${zArea.toUpperCase() || '?'}` : ZONE_KIND_LABELS[zKind]),
      rackArea: zKind === 'rack' ? zArea.trim().toUpperCase() : undefined,
      x: clampedX,
      y: clampedY,
      w: clampedW,
      h: clampedH,
      boxes: zKind === 'rack' ? finalBoxes : undefined,
      tiers: zKind === 'rack' ? Math.max(1, Math.min(MAX_RACK_TIERS, zTiers)) : undefined,
      boxOrder: zKind === 'rack' ? zBoxOrder : undefined,
      note: zNote.trim() || undefined,
    };

    const nextZones = selectedZoneId
      ? layout.zones.map((z) => (z.id === selectedZoneId ? newZone : z))
      : [...layout.zones, newZone];

    commitLayout(
      { ...layout, cols: neededCols, rows: neededRows, zones: nextZones },
      selectedZoneId ? `Mengedit zona ${newZone.label}` : `Menambah zona ${newZone.label}`,
    );
    setShowAddZone(false);
    setSelectedZoneId(newZone.id);
  };

  const deleteZone = (id: string) => {
    if (!onUpdateLayout) return;
    const victim = layout.zones.find((z) => z.id === id);
    commitLayout(
      { ...layout, zones: layout.zones.filter((z) => z.id !== id) },
      `Menghapus zona ${victim?.label || id}`,
    );
    if (selectedZoneId === id) setSelectedZoneId(null);
    setShowAddZone(false);
  };

  // Rooms render beneath aisles/doors, racks always sit on top
  const orderedZones = useMemo(() => {
    const rank: Record<Exclude<ZoneKind, 'empty'>, number> = {
      room: 0,
      aisle: 1,
      door: 2,
      rack: 3,
    };
    return [...layout.zones].sort((a, b) => rank[a.kind] - rank[b.kind]);
  }, [layout.zones]);

  const updateGridSize = (cols: number, rows: number) => {
    if (!onUpdateLayout) return;
    const bounds = computeAutoGridBounds(layout.zones, 12, 8);
    const nextCols = Math.max(bounds.cols, Math.min(MAX_GRID_COLS, cols));
    const nextRows = Math.max(bounds.rows, Math.min(MAX_GRID_ROWS, rows));
    commitLayout(
      {
        ...layout,
        cols: nextCols,
        rows: nextRows,
      },
      `Mengubah ukuran grid ke ${nextCols}×${nextRows}`,
    );
    window.setTimeout(computeFitZoom, 40);
  };

  return (
    <div className={`flex flex-col gap-2 ${isModal ? '' : 'h-full min-h-0'}`}>
      {/* Top Controls Bar: Row 1 (Title, Search, Zoom, Refresh) + Row 2 (Edit Parameters & Tools) */}
      <div className="relative z-30 flex shrink-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {backLabel || 'Kembali'}
              </button>
            )}
            <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Grid3x3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Peta Grid Gudang</span>
            </div>
            {pendingPlaceArea && editMode && (
              <span className="inline-flex items-center gap-1.5 rounded bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-900 dark:bg-blue-950/70 dark:text-blue-200">
                Klik grid/ruangan untuk <strong>Rak {pendingPlaceArea}</strong>
                <button
                  type="button"
                  onClick={() => {
                    setPendingPlaceArea(null);
                    setZoneError('');
                  }}
                  className="rounded hover:bg-blue-200/70 dark:hover:bg-blue-900 cursor-pointer"
                  aria-label="Batalkan penempatan"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </div>

          <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-1.5 sm:w-auto">
            <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
              <input
                type="text"
                value={testLocInput}
                onChange={(e) => setTestLocInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && testLocInput) {
                    e.stopPropagation();
                    const now = Date.now();
                    if (now - lastEscRef.current < 800) {
                      setTestLocInput('');
                      lastEscRef.current = 0;
                    } else {
                      lastEscRef.current = now;
                    }
                  }
                }}
                placeholder="Cari (A.1 - 3.4)"
                className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:w-40 sm:flex-none"
              />
              {(testLocInput || targetPart || targetMachineCode) && (
                <IconBtn
                  size="sm"
                  tooltip="Bersihkan sorotan lokasi"
                  tooltipPlacement="bottom"
                  onClick={() => {
                    setTestLocInput('');
                    onClearTarget?.();
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </IconBtn>
              )}
            </div>

            {/* Zoom In / Out / Fit to Space controls */}
            <div className="flex h-8 items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-0.5 dark:border-slate-700 dark:bg-slate-800">
              <IconBtn
                size="sm"
                tooltip="Perkecil peta (Zoom Out)"
                tooltipPlacement="bottom"
                onClick={() => setZoom((z) => Math.max(0.2, Number((z - 0.15).toFixed(2))))}
                className="!h-7 !w-7 !min-h-[28px] !min-w-[28px]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </IconBtn>
              <span className="w-10 text-center font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <IconBtn
                size="sm"
                tooltip="Perbesar peta (Zoom In)"
                tooltipPlacement="bottom"
                onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
                className="!h-7 !w-7 !min-h-[28px] !min-w-[28px]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </IconBtn>
              <IconBtn
                size="sm"
                tooltip="Sesuaikan ukuran peta dengan ruang tersedia (Fit to Space)"
                tooltipPlacement="bottom"
                onClick={computeFitZoom}
                className="!h-7 !w-7 !min-h-[28px] !min-w-[28px]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </IconBtn>
            </div>

            {/* Manual & Auto Refresh controls */}
            <div className="flex h-8 items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-0.5 dark:border-slate-700 dark:bg-slate-800">
              <IconBtn
                size="sm"
                tooltip={`Refresh peta sekarang (terakhir: ${lastRefreshedAt.toLocaleTimeString('id-ID', { hour12: false })})`}
                tooltipPlacement="bottom"
                onClick={() => {
                  void handleRefreshMap(false);
                }}
                disabled={isRefreshing}
                className="!h-7 !w-7 !min-h-[28px] !min-w-[28px]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-blue-600 dark:text-blue-400' : ''}`} />
              </IconBtn>
              <TooltipWrap
                placement="bottom-end"
                tooltip={
                  autoRefresh
                    ? 'Auto refresh aktif — otomatis memperbarui peta saat data berubah. Klik untuk nonaktifkan.'
                    : 'Auto refresh nonaktif — klik untuk mengaktifkan pembaruan otomatis.'
                }
              >
                <button
                  type="button"
                  onClick={toggleAutoRefresh}
                  className={`inline-flex h-6 items-center gap-1 rounded px-2 text-[10px] font-semibold transition-colors cursor-pointer ${
                    autoRefresh
                      ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/70'
                      : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      autoRefresh ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'
                    }`}
                  />
                  <span>Auto</span>
                </button>
              </TooltipWrap>
            </div>
          </div>
        </div>

        {/* Edit Mode Controls Row */}
        {editMode && onUpdateLayout && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <div className="flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 dark:border-slate-700 dark:bg-slate-800/80">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Ukuran Grid:
                </span>
                <TooltipWrap
                  placement="bottom-start"
                  tooltip="Jumlah kolom grid (otomatis melebar untuk memuat semua rak)"
                >
                  <input
                    type="number"
                    min={12}
                    max={MAX_GRID_COLS}
                    aria-label="Jumlah kolom grid"
                    value={effectiveCols}
                    onChange={(e) => updateGridSize(Number(e.target.value), effectiveRows)}
                    className="h-6 w-12 rounded border border-slate-300 bg-white px-1 text-center font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </TooltipWrap>
                <span className="text-[11px] text-slate-400">×</span>
                <TooltipWrap
                  placement="bottom"
                  tooltip="Jumlah baris grid (otomatis melebar untuk memuat semua rak)"
                >
                  <input
                    type="number"
                    min={8}
                    max={MAX_GRID_ROWS}
                    aria-label="Jumlah baris grid"
                    value={effectiveRows}
                    onChange={(e) => updateGridSize(effectiveCols, Number(e.target.value))}
                    className="h-6 w-12 rounded border border-slate-300 bg-white px-1 text-center font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </TooltipWrap>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <TooltipWrap
                placement="bottom"
                tooltip={
                  undoSnapshot
                    ? 'Undo 1×: kembalikan simpanan peta terakhir'
                    : 'Belum ada perubahan peta untuk di-undo'
                }
              >
                <button
                  type="button"
                  onClick={handleUndoLastSave}
                  disabled={!undoSnapshot}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-semibold transition-colors ${
                    undoSnapshot
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900 cursor-pointer'
                      : 'border-slate-200 bg-slate-50 text-slate-400 opacity-60 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900 dark:text-slate-600'
                  }`}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Undo</span>
                </button>
              </TooltipWrap>

              <TooltipWrap
                placement="bottom"
                tooltip="Generate & sesuaikan ukuran semua rak otomatis berdasarkan kotak & tingkat terbesar di data stok (rak huruf vertikal berpasangan, lainnya horizontal)"
              >
                <button
                  type="button"
                  onClick={handleAutoGenerateMap}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900 cursor-pointer"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Generator Peta</span>
                </button>
              </TooltipWrap>

              <TooltipWrap
                placement="bottom-end"
                tooltip="Tambah area / lemari / pintu / ruangan baru ke peta"
              >
                <button
                  type="button"
                  onClick={() => openNewZoneAt(0, 0)}
                  className="inline-flex h-8 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Area</span>
                </button>
              </TooltipWrap>
            </div>
          </div>
        )}
      </div>

      {/* Inline rack overlap error alert */}
      {zoneError && !showAddZone && (
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
          <span>{zoneError}</span>
          <button
            type="button"
            onClick={() => setZoneError('')}
            aria-label="Tutup pesan error zona"
            className="text-red-600 hover:text-red-900 dark:text-red-300 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Special Target Location Banner */}
      {targetPart && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>
              Lokasi <strong className="font-mono">{targetPart.lokasi || 'Tanpa lokasi'}</strong> ·{' '}
              <strong className="font-mono" title={targetPart.kode}>{extractDisplayPartCode(targetPart.kode)}</strong> — {targetPart.namaBarang || 'Tanpa nama'}
            </span>
            {parsedTarget?.area && (
              <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                (Rak {parsedTarget.area}
                {parsedTarget.tier ? ` · Tingkat ${parsedTarget.tierLabel || parsedTarget.tier}` : ''}
                {parsedTarget.box
                  ? ` · Box ${parsedTarget.box}`
                  : parsedTarget.tier
                    ? ' penuh tanpa box'
                    : ''}
                {parsedTarget.stackPos === 'bawah'
                  ? ' · Tumpukan Bawah'
                  : parsedTarget.stackPos === 'atas'
                    ? ' · Tumpukan Atas'
                    : ''}
                )
              </span>
            )}
          </div>
          {parsedTarget?.relocationNote && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950/80 dark:text-amber-300">
              {parsedTarget.relocationNote}
            </span>
          )}
        </div>
      )}

      {/* Machine Rack Distribution Banner */}
      {targetMachineCode && !targetPart && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100">
          <div className="flex flex-wrap items-center gap-2">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>
              Sebaran rak <strong>Mesin {targetMachineCode}</strong> ({machinePartsTotal.toLocaleString('id-ID')} item):
            </span>
            {machineRackAreas.size === 0 ? (
              <span className="italic opacity-75">Belum ada part dengan lokasi tercatat.</span>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                {Array.from(machineRackAreas.entries())
                  .sort((a, b) => compareRackAreas(a[0], b[0]))
                  .map(([area, count]) => (
                    <button
                      key={area}
                      type="button"
                      onClick={() => {
                        const hit = layout.zones.find(
                          (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === area,
                        );
                        if (hit) setSelectedZoneId(hit.id);
                      }}
                      className="rounded border border-indigo-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-200 cursor-pointer"
                    >
                      {area} ({count})
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Flex Row: Collapsible Left Rack List | Flexible Map Canvas | Collapsible Right Inspector (#9) */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 lg:flex-row">
        {/* LEFT PANEL: Daftar Lokasi Rak (collapsible sideways) */}
        {!isModal && (
          leftCollapsed ? (
            <TooltipWrap
              placement="right"
              tooltip={`Buka Daftar Lokasi Rak (${stockLocationAreas.length})`}
              className="shrink-0"
            >
              <button
                type="button"
                onClick={handleToggleLeftPanel}
                className="flex h-full w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer lg:w-9 lg:flex-col lg:py-3"
              >
                <PanelLeftOpen className="h-4 w-4 shrink-0" />
                <span className="text-[10px] font-semibold lg:[writing-mode:vertical-rl] lg:rotate-180">
                  Lokasi Rak ({stockLocationAreas.length})
                </span>
              </button>
            </TooltipWrap>
          ) : (
            <div className="relative z-20 flex max-h-44 shrink-0 flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 lg:max-h-none lg:w-52">
              <div className="flex items-start justify-between gap-1 border-b border-slate-100 pb-1.5 dark:border-slate-800">
                <div className="min-w-0">
                  <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Daftar Lokasi Rak ({stockLocationAreas.length})
                  </h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {editMode
                      ? 'Seret ke peta atau klik lalu klik grid.'
                      : 'Klik untuk menyorot posisi di peta.'}
                  </p>
                </div>
                <IconBtn
                  size="sm"
                  tooltip="Ciutkan daftar rak"
                  tooltipPlacement="bottom-end"
                  onClick={handleToggleLeftPanel}
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </IconBtn>
              </div>
              <div
                ref={listScrollRef}
                onScroll={(e) => onListScrollTopChange?.(e.currentTarget.scrollTop)}
                className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5"
              >
                {stockLocationAreas.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-slate-400">Belum ada data lokasi.</p>
                ) : (
                  stockLocationAreas.map(({ area, count, zone, recBoxes, recTiers }) => {
                    const isPending = pendingPlaceArea === area;
                    const isTargetedArea = parsedTarget?.area?.toUpperCase() === area;
                    const isZoneSelected = !!zone && selectedZoneId === zone.id;
                    const isHighlighted = isTargetedArea || isZoneSelected;
                    return (
                      <button
                        key={area}
                        type="button"
                        draggable={editMode && !!onUpdateLayout}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-gp-rack-area', area);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => setListDropPreview(null)}
                        onClick={() => {
                          if (editMode && onUpdateLayout) {
                            if (isPending) {
                              setPendingPlaceArea(null);
                              setSelectedZoneId(null);
                              if (isTargetedArea) {
                                setTestLocInput('');
                                onClearTarget?.();
                              }
                            } else {
                              setPendingPlaceArea(area);
                              setSelectedZoneId(zone ? zone.id : null);
                            }
                          } else {
                            if (isHighlighted) {
                              setTestLocInput('');
                              setSelectedZoneId(null);
                              onClearTarget?.();
                            } else {
                              if (targetPart || targetMachineCode) onClearTarget?.();
                              setTestLocInput(area);
                              setSelectedZoneId(zone ? zone.id : null);
                            }
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-1.5 rounded border px-2 py-1 text-left text-[11px] transition-colors cursor-pointer ${
                          isPending
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : isHighlighted
                              ? 'border-blue-400 bg-blue-50 text-blue-900 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                              : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="font-mono font-bold">{area}</span>
                          <span
                            className={`truncate text-[10px] ${
                              isPending ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {count.toLocaleString('id-ID')}
                          </span>
                        </div>
                        {zone ? (
                          <div className="flex shrink-0 items-center gap-1">
                            {zone.boxOrder === 'reverse' && (
                              <span
                                className={`font-mono text-[8px] font-semibold ${
                                  isPending ? 'text-blue-100' : 'text-slate-400'
                                }`}
                                title="Urutan terbalik (N→1)"
                              >
                                N→1
                              </span>
                            )}
                            <CheckCircle2
                              className={`h-3 w-3 shrink-0 ${
                                isPending ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                              aria-label="Sudah di peta"
                            />
                          </div>
                        ) : (
                          <span
                            className={`shrink-0 font-mono text-[9px] font-medium ${
                              isPending ? 'text-white' : 'text-amber-700 dark:text-amber-400'
                            }`}
                            title={`Rekomendasi ukuran dari data stok: ${recBoxes} kotak × ${recTiers} tingkat`}
                          >
                            +{recBoxes}×{recTiers}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )
        )}

        {/* CENTER PANEL: Interactive Drag-and-Drop Grid Canvas */}
        <div
          ref={canvasWrapRef}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <div
            ref={canvasScrollRef}
            onScroll={(e) =>
              onCanvasScrollChange?.({
                left: e.currentTarget.scrollLeft,
                top: e.currentTarget.scrollTop,
              })
            }
            className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-2"
          >
            <div
              ref={gridRef}
              className={`relative shrink-0 border bg-slate-50 select-none dark:bg-slate-950 ${
                pendingPlaceArea
                  ? 'cursor-crosshair border-blue-500 ring-2 ring-blue-500/25'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
              style={{
                width: effectiveCols * cellSize,
                height: effectiveRows * cellSize,
                backgroundImage:
                  'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
                backgroundSize: `${cellSize}px ${cellSize}px`,
              }}
              onClick={handleGridCellClick}
              onDragOver={handleGridDragOver}
              onDragLeave={() => setListDropPreview(null)}
              onDrop={handleGridDrop}
            >
              {orderedZones.map((z) => {
                const areaUpper = (z.rackArea || '').toUpperCase();
                const isMatchedPartRack =
                  !!parsedTarget?.area &&
                  z.kind === 'rack' &&
                  areaUpper === parsedTarget.area.toUpperCase();
                const targetBoxNum = isMatchedPartRack ? parsedTarget?.box ?? null : null;
                const machineCountHere =
                  z.kind === 'rack' && targetMachineCode && !parsedTarget?.area
                    ? machineRackAreas.get(areaUpper) || 0
                    : 0;
                const isMatchedRack = isMatchedPartRack || machineCountHere > 0;
                const isWholeRackLit =
                  machineCountHere > 0 || (isMatchedPartRack && targetBoxNum === null);
                const isSelected = z.id === selectedZoneId;
                const isDragging = dragState?.zoneId === z.id && dragState.moved;

                const drawX = isDragging ? dragState!.curX : z.x;
                const drawY = isDragging ? dragState!.curY : z.y;

                const zIndexClass = isDragging
                  ? 'z-40'
                  : isMatchedRack
                    ? 'z-30'
                    : z.kind === 'rack'
                      ? 'z-20'
                      : z.kind === 'door'
                        ? 'z-10'
                        : z.kind === 'aisle'
                          ? 'z-[5]'
                          : 'z-0';

                let bgClass = '';
                if (isDragging && dragState?.conflictLabel) {
                  bgClass =
                    'bg-red-500/80 text-white border-red-700 ring-2 ring-red-400';
                } else if (isDragging) {
                  bgClass =
                    'bg-blue-600/85 text-white border-blue-800 ring-2 ring-blue-300 shadow-lg';
                } else if (hasHighlight && !isMatchedRack && z.kind === 'rack') {
                  bgClass =
                    'bg-slate-200/80 text-slate-400 border-slate-300 dark:bg-slate-800/70 dark:text-slate-500 dark:border-slate-700';
                } else if (isWholeRackLit) {
                  bgClass =
                    'bg-blue-600 text-white border-blue-800 ring-4 ring-blue-500/35 dark:bg-blue-500 dark:border-blue-300';
                } else if (isMatchedPartRack && targetBoxNum !== null) {
                  // Rack matches & a specific box is highlighted inside it: highlight outline subtly so the exact box slot stands out vividly
                  bgClass =
                    'bg-blue-50 text-blue-950 border-blue-600 ring-2 ring-blue-500/45 dark:bg-slate-900 dark:text-blue-100 dark:border-blue-400';
                } else if (z.kind === 'room') {
                  bgClass =
                    'bg-slate-200/80 text-slate-800 border-slate-400 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-600';
                } else if (z.kind === 'door') {
                  bgClass =
                    'bg-amber-200/90 text-amber-950 border-amber-500 dark:bg-amber-900/70 dark:text-amber-100 dark:border-amber-600';
                } else if (z.kind === 'aisle') {
                  bgClass =
                    'bg-slate-100/70 text-slate-400 border-dashed border-slate-300 dark:bg-slate-900/50 dark:text-slate-600 dark:border-slate-700';
                } else {
                  bgClass =
                    'bg-emerald-100 text-emerald-950 border-emerald-500 hover:bg-emerald-200 dark:bg-emerald-950/90 dark:text-emerald-200 dark:border-emerald-600 dark:hover:bg-emerald-900';
                }

                const rackBoxCount = z.kind === 'rack' ? Math.max(1, z.boxes ?? z.w * z.h) : 0;
                const isVerticalRack = z.kind === 'rack' ? z.h > z.w : false;
                const snakeFp =
                  z.kind === 'rack'
                    ? getRackGridFootprint(rackBoxCount, isVerticalRack)
                    : { w: z.w, h: z.h };
                const snakeCells =
                  z.kind === 'rack'
                    ? buildSnakeCells(rackBoxCount, isVerticalRack, z.boxOrder || 'normal')
                    : [];
                const showFloatingLabel = z.kind === 'rack' && rackBoxCount > 0 && !machineCountHere;
                const labelText = z.rackArea || z.label;
                const labelHeight = Math.max(10, Math.round(cellSize * 0.44));
                const labelFont = Math.max(7, Math.min(10, Math.round(cellSize * 0.3)));
                const placeLabelLeft = !isVerticalRack && drawX > 0;

                return (
                  <div
                    key={z.id}
                    style={{
                      left: drawX * cellSize,
                      top: drawY * cellSize,
                      width: z.w * cellSize,
                      height: z.h * cellSize,
                    }}
                    className={`pointer-events-none absolute overflow-visible ${zIndexClass}`}
                  >
                    {/* Floating half-height rack label outside the box grid (does not consume a grid cell) */}
                    {showFloatingLabel && (
                      <span
                        className={`pointer-events-none absolute z-10 whitespace-nowrap rounded-xs px-1 font-mono font-bold leading-none shadow-2xs ${
                          isWholeRackLit
                            ? 'bg-blue-700 text-white'
                            : isMatchedPartRack
                              ? 'bg-blue-600 text-white'
                              : 'border border-emerald-500/70 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200'
                        }`}
                        style={
                          placeLabelLeft
                            ? {
                                right: '100%',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                marginRight: '2px',
                                height: `${labelHeight}px`,
                                lineHeight: `${labelHeight}px`,
                                fontSize: `${labelFont}px`,
                              }
                            : {
                                bottom: '100%',
                                left: 0,
                                marginBottom: '1px',
                                height: `${labelHeight}px`,
                                lineHeight: `${labelHeight}px`,
                                fontSize: `${labelFont}px`,
                              }
                        }
                      >
                        {labelText}
                      </span>
                    )}

                    <button
                      type="button"
                      onPointerDown={(ev) => startZoneDrag(ev, z)}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        if (editMode && onUpdateLayout && pendingPlaceArea) {
                          if (z.kind === 'rack') {
                            setZoneError(
                              `Rak tidak boleh bertumpukan dengan rak lain (${z.label}). Pilih kotak kosong atau area ruangan tanpa rak.`,
                            );
                            return;
                          }
                          const parentRect = gridRef.current!.getBoundingClientRect();
                          const gx = Math.floor((ev.clientX - parentRect.left) / cellSize);
                          const gy = Math.floor((ev.clientY - parentRect.top) / cellSize);
                          placeRackAtGrid(pendingPlaceArea, gx, gy);
                          return;
                        }
                        if (!editMode || !onUpdateLayout) setSelectedZoneId(z.id);
                      }}
                      title={`${z.label}${z.rackArea ? ` (Area ${z.rackArea})` : ''}${z.kind === 'rack' && z.boxes ? ` · ${z.boxes}K×${z.tiers || 1}T` : ''}${z.boxOrder === 'reverse' ? ' · Urutan N→1' : ''}${machineCountHere > 0 ? ` · ${machineCountHere} part mesin ${targetMachineCode}` : ''}${editMode ? ' · Seret untuk memindah / Klik untuk edit' : ''}`}
                      className={`pointer-events-auto flex h-full w-full touch-none overflow-hidden rounded-sm border text-center leading-tight ${
                        showFloatingLabel ? 'p-0' : 'flex-col items-center justify-center px-0.5'
                      } ${
                        isDragging
                          ? 'cursor-grabbing opacity-90'
                          : editMode
                            ? 'cursor-grab transition-colors duration-100'
                            : 'cursor-pointer transition-all duration-150'
                      } ${bgClass} ${
                        isSelected && !isMatchedRack && !isDragging ? 'ring-2 ring-blue-500' : ''
                      }`}
                    >
                      {showFloatingLabel ? (
                        <div
                          className="grid h-full w-full"
                          style={{
                            gridTemplateColumns: `repeat(${snakeFp.w}, minmax(0, 1fr))`,
                            gridTemplateRows: `repeat(${snakeFp.h}, minmax(0, 1fr))`,
                          }}
                        >
                          {snakeCells.map(({ boxNum, col, row }) => {
                            const isBoxHit = isMatchedPartRack && targetBoxNum === boxNum;
                            return (
                              <div
                                key={boxNum}
                                style={{ gridColumn: col, gridRow: row }}
                                className={`flex min-h-0 min-w-0 items-center justify-center border-[0.5px] font-mono font-bold transition-colors ${
                                  isBoxHit
                                    ? 'border-white bg-blue-600 text-white ring-2 ring-inset ring-white shadow-inner dark:bg-blue-500'
                                    : isMatchedPartRack
                                      ? 'border-blue-300/60 bg-blue-50/80 text-blue-800/75 dark:border-blue-800/60 dark:bg-slate-800/80 dark:text-blue-200/70'
                                      : isWholeRackLit
                                        ? 'border-blue-400/50 bg-blue-600 text-white'
                                        : 'border-emerald-500/35 dark:border-emerald-700/60'
                                }`}
                              >
                                <span style={{ fontSize: `${Math.max(7, Math.min(11, 9.5 * zoom))}px` }}>
                                  {boxNum}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <>
                          <span
                            className="w-full truncate font-semibold"
                            style={{ fontSize: `${Math.max(8, Math.min(11, 10 * zoom))}px` }}
                          >
                            {z.label}
                          </span>
                          {machineCountHere > 0 ? (
                            <span
                              className="font-mono font-bold"
                              style={{ fontSize: `${Math.max(7, Math.min(10, 9 * zoom))}px` }}
                            >
                              {machineCountHere} item
                            </span>
                          ) : (
                            z.kind === 'rack' &&
                            z.boxes &&
                            z.tiers &&
                            z.h >= 1 && (
                              <span
                                className="opacity-75"
                                style={{ fontSize: `${Math.max(7, Math.min(10, 8.5 * zoom))}px` }}
                              >
                                {z.boxes}K×{z.tiers}T
                              </span>
                            )
                          )}
                        </>
                      )}
                    </button>
                  </div>
                );
              })}

              {/* Drag preview from left rack list */}
              {listDropPreview && (
                <div
                  style={{
                    left: listDropPreview.x * cellSize,
                    top: listDropPreview.y * cellSize,
                    width: listDropPreview.w * cellSize,
                    height: listDropPreview.h * cellSize,
                  }}
                  className={`pointer-events-none absolute z-40 flex items-center justify-center rounded-sm border-2 border-dashed text-[10px] font-bold ${
                    listDropPreview.conflict
                      ? 'border-red-600 bg-red-500/40 text-red-950'
                      : 'border-blue-600 bg-blue-500/35 text-blue-950'
                  }`}
                >
                  Rak {listDropPreview.area}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-1 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs border border-blue-800 bg-blue-600" />
                Aktif
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs border border-emerald-500 bg-emerald-100 dark:bg-emerald-950" />
                Rak
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs border border-slate-400 bg-slate-200 dark:bg-slate-800" />
                Ruangan
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs border border-amber-500 bg-amber-200 dark:bg-amber-900" />
                Pintu
              </span>
            </div>
            {editMode && <span>Seret zona untuk pindah · Klik kotak kosong untuk tambah zona</span>}
          </div>
        </div>

        {/* RIGHT PANEL: Informasi Rak / Box × Tier Cross-section (collapsible sideways, #9) */}
        {rightCollapsed ? (
          <TooltipWrap
            placement="left"
            tooltip="Buka Informasi Rak"
            className="shrink-0"
          >
            <button
              type="button"
              onClick={handleToggleRightPanel}
              className="flex h-full w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer lg:w-9 lg:flex-col lg:py-3"
            >
              <PanelRightOpen className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-semibold lg:[writing-mode:vertical-rl]">
                Info Rak
              </span>
            </button>
          </TooltipWrap>
        ) : (
          <div className="relative z-20 flex max-h-64 shrink-0 flex-col rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 lg:max-h-none lg:w-[344px] xl:w-[376px]">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
              <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Informasi Rak
              </h3>
              <IconBtn
                size="sm"
                tooltip="Ciutkan panel informasi rak"
                tooltipPlacement="bottom-end"
                onClick={handleToggleRightPanel}
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </IconBtn>
            </div>
            <div
              ref={infoScrollRef}
              onScroll={(e) => onInfoScrollTopChange?.(e.currentTarget.scrollTop)}
              className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pt-2 pr-0.5"
            >

            {!activeZone ? (
              <div className="flex flex-1 flex-col items-center justify-center py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                <MapPin className="mb-2 h-5 w-5 opacity-40" />
                <p className="font-medium text-slate-700 dark:text-slate-200">
                  {hasHighlight
                    ? `Area rak "${parsedTarget?.area}" belum digambar.`
                    : 'Pilih lemari/zona pada grid'}
                </p>
                <p className="mt-1 text-[11px]">
                  {hasHighlight
                    ? 'Aktifkan Mode Edit lalu seret/letakkan dari daftar kiri.'
                    : 'Detail kotak × tingkat tampil di sini.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {activeZone.label}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {ZONE_KIND_LABELS[activeZone.kind]}
                      {activeZone.rackArea ? ` · Area ${activeZone.rackArea}` : ''}
                      {` · ${activeZone.w}×${activeZone.h}`}
                      {activeZone.kind === 'rack'
                        ? activeZone.boxOrder === 'reverse'
                          ? ' · Kotak N→1'
                          : ' · Kotak 1→N'
                        : ''}
                    </p>
                  </div>
                  {editMode && onUpdateLayout && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      {activeZone.kind === 'rack' && (
                        <>
                          <IconBtn
                            size="sm"
                            tooltip={`Balik urutan kotak (${activeZone.boxOrder === 'reverse' ? 'N→1 ke 1→N' : '1→N ke N→1'})`}
                            tooltipPlacement="bottom-end"
                            onClick={() => handleFlipZoneBoxOrder(activeZone)}
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                          </IconBtn>
                          <IconBtn
                            size="sm"
                            tooltip="Putar posisi rak 90° (Horizontal ↔ Vertikal)"
                            tooltipPlacement="bottom-end"
                            onClick={() => handleRotateZoneOrientation(activeZone)}
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </IconBtn>
                        </>
                      )}
                      <IconBtn
                        size="sm"
                        tooltip="Edit zona ini"
                        tooltipPlacement="bottom-end"
                        onClick={() => openEditZone(activeZone)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </IconBtn>
                    </div>
                  )}
                </div>

                {activeZone.note && activeZone.note.trim() !== LEGACY_A1_NOTE && (
                  <p className="rounded bg-slate-50 p-2 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                    {activeZone.note}
                  </p>
                )}

                {activeZone.kind === 'rack' && activeZone.boxes && activeZone.tiers && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400">
                      <span className="font-medium">
                        Tingkat × Box ({activeZone.boxOrder === 'reverse' ? 'N→1' : '1→N'})
                      </span>
                      {parsedTarget &&
                        parsedTarget.area?.toUpperCase() === (activeZone.rackArea || '').toUpperCase() && (
                          <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">
                            {parsedTarget.tier ? `T${parsedTarget.tierLabel || parsedTarget.tier}` : ''}
                            {parsedTarget.box
                              ? `.B${parsedTarget.box}`
                              : parsedTarget.tier
                                ? ' (Penuh)'
                                : ''}
                            {parsedTarget.stackPos === 'bawah'
                              ? ' · Bawah'
                              : parsedTarget.stackPos === 'atas'
                                ? ' · Atas'
                                : ''}
                          </span>
                        )}
                    </div>
                    {(() => {
                      const activeAreaUpper = (activeZone.rackArea || '').toUpperCase();
                      const activeAxes = areaAxesMap.get(activeAreaUpper);
                      if (
                        !activeAxes?.usesFallbackAxes &&
                        parsedTarget &&
                        parsedTarget.area?.toUpperCase() === activeAreaUpper &&
                        ((parsedTarget.box && parsedTarget.box > activeZone.boxes!) ||
                          (parsedTarget.tier && parsedTarget.tier > activeZone.tiers!))
                      ) {
                        return (
                          <p className="mb-1.5 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                            Lokasi ({parsedTarget.tier ? `T${parsedTarget.tier}` : ''}
                            {parsedTarget.box ? ` Box ${parsedTarget.box}` : ''}) melebihi dimensi rak ({activeZone.boxes}B×{activeZone.tiers}T). Gunakan Generator Peta atau Edit untuk menyesuaikan.
                          </p>
                        );
                      }
                      return null;
                    })()}
                    {(() => {
                      const areaUpper = (activeZone.rackArea || '').toUpperCase();
                      const areaStats = activeZone.rackArea
                        ? rackStatsMap.get(areaUpper)
                        : undefined;
                      const customAreaRule = getCustomRuleForArea(areaUpper, customLocationRules);
                      const isCustomTemplate = customAreaRule?.mode === 'template';
                      const areaAxes = areaAxesMap.get(areaUpper);
                      const tierChoiceOpts = areaAxes?.tierLabels || [];
                      const boxChoiceOpts = areaAxes?.boxLabels || [];
                      const hasTextTierAxis = tierChoiceOpts.length > 0 && (areaAxes?.hasTextTier || tierChoiceOpts.some((l) => !/^\d+$/.test(l)));
                      const hasTextBoxAxis = boxChoiceOpts.length > 0;
                      const useLetters = !!areaStats?.usesLetterTiers && !hasTextTierAxis;
                      const isTargetArea =
                        parsedTarget?.area?.toUpperCase() === areaUpper;
                      const scanMaxBoxes = Math.max(
                        activeZone.boxes || 1,
                        boxChoiceOpts.length || 0,
                        areaStats?.maxBox || 1,
                      );
                      const scanMaxTiers = Math.max(
                        activeZone.tiers || 1,
                        tierChoiceOpts.length || 0,
                        areaStats?.maxTier || 1,
                      );
                      let rackHasFullTier = false;
                      let rackHasAnyBoxItem = false;
                      let rackHasStacked = false;
                      for (let t = 1; t <= scanMaxTiers; t++) {
                        if ((fullTierCountMap.get(`${areaUpper}|${t}`) || 0) > 0) {
                          rackHasFullTier = true;
                        }
                        if (isTargetArea && parsedTarget?.tier === t && parsedTarget?.box === null) {
                          rackHasFullTier = true;
                        }
                        for (let b = 1; b <= scanMaxBoxes; b++) {
                          const st = cellStackMap.get(`${areaUpper}|${t}|${b}`);
                          if (st && st.total > 0) rackHasAnyBoxItem = true;
                          if (st?.hasStacked) {
                            rackHasStacked = true;
                          }
                        }
                      }
                      const isTargetWithBox = isTargetArea && parsedTarget?.box !== null;
                      // Single-number location mode: no matrix needed when all occupied slots only use 1 numbering (tier/nomor) without box
                      const isSingleAxisNumberOnly =
                        rackHasFullTier && !rackHasAnyBoxItem && !isTargetWithBox;
                      const totalBoxes = areaAxes?.usesFallbackAxes
                        ? scanMaxBoxes
                        : activeZone.boxes!;
                      const totalTiers =
                        areaAxes?.usesFallbackAxes || isSingleAxisNumberOnly
                          ? scanMaxTiers
                          : activeZone.tiers!;
                      const orderedBoxes = Array.from({ length: totalBoxes }, (_, bIdx) =>
                        activeZone.boxOrder === 'reverse' ? totalBoxes - bIdx : bIdx + 1,
                      );
                      const isSingleVirtualTierRow =
                        tierChoiceOpts.length === 1 && tierChoiceOpts[0] === '1' && !areaAxes?.hasTextTier;

                      if (isSingleAxisNumberOnly) {
                        const orderedTiers = Array.from({ length: totalTiers }, (_, idx) =>
                          activeZone.boxOrder === 'reverse' ? totalTiers - idx : idx + 1,
                        );
                        return (
                          <div className="space-y-1.5">
                            <label className="flex cursor-pointer select-none items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
                              <input
                                type="checkbox"
                                checked={showCellCounts}
                                onChange={(e) => toggleShowCellCounts(e.target.checked)}
                                className="h-3 w-3 accent-blue-600"
                              />
                              <span>Tampilkan jumlah part di nomor</span>
                            </label>

                            <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
                              {orderedTiers.map((tierNum) => {
                                const tierChoiceLabel =
                                  tierChoiceOpts.length > 0 && tierNum >= 1 && tierNum <= tierChoiceOpts.length
                                    ? tierChoiceOpts[tierNum - 1]
                                    : null;
                                const tierDisp = tierChoiceLabel
                                  ? tierChoiceLabel
                                  : useLetters
                                    ? String.fromCharCode(64 + tierNum)
                                    : `${tierNum}`;
                                const count = fullTierCountMap.get(`${areaUpper}|${tierNum}`) || 0;
                                const isTargetSlot =
                                  isTargetArea && parsedTarget?.tier === tierNum;
                                const sampleLoc = fullTierSampleLocMap.get(`${areaUpper}|${tierNum}`);
                                const customLoc =
                                  (areaAxes?.usesFallbackAxes ? sampleLoc : undefined) ||
                                  sampleLoc ||
                                  (customAreaRule
                                    ? formatCustomRuleLocationText(customAreaRule, tierNum, null)
                                    : null);
                                const filterLoc = customLoc || `${activeZone.rackArea} - ${tierDisp}`;
                                const clickQuery =
                                  customAreaRule && !isCustomTemplate && !sampleLoc
                                    ? filterLoc
                                    : `"${filterLoc}"`;

                                return (
                                  <button
                                    key={tierNum}
                                    type="button"
                                    onClick={() => onSelectRackCell?.(clickQuery)}
                                    title={`Nomor ${tierDisp} (${filterLoc} · ${count} item) — Klik filter di Stok`}
                                    className={`flex min-h-9 min-w-0 flex-col items-center justify-center rounded border px-1.5 py-1 font-mono text-[10px] leading-tight font-semibold transition-colors ${
                                      onSelectRackCell ? 'cursor-pointer' : 'cursor-default'
                                    } ${
                                      isTargetSlot
                                        ? 'border-blue-700 bg-blue-600 text-white shadow-sm hover:bg-blue-700'
                                        : count > 0
                                          ? 'border-emerald-300 bg-emerald-50/90 text-emerald-900 hover:border-blue-400 hover:bg-blue-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                          : 'border-slate-200 bg-white text-slate-500 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    <span className="max-w-full truncate">{tierDisp}</span>
                                    {showCellCounts && count > 0 && (
                                      <span
                                        className={`text-[8px] font-normal leading-none ${
                                          isTargetSlot ? 'text-blue-100' : 'opacity-75'
                                        }`}
                                      >
                                        ({count})
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      const displayCols = Math.min(MAX_RACK_LANE, totalBoxes);
                      const laneCount = Math.ceil(totalBoxes / MAX_RACK_LANE);
                      // Build snake rows (max 5 boxes per row, matching main map)
                      const boxRows: number[][] = [];
                      for (let lane = 0; lane < laneCount; lane++) {
                        const start = lane * MAX_RACK_LANE + 1;
                        const end = Math.min(totalBoxes, start + MAX_RACK_LANE - 1);
                        const slice: number[] = [];
                        for (let b = start; b <= end; b++) slice.push(b);
                        if (lane % 2 === 1) slice.reverse();
                        if (activeZone.boxOrder === 'reverse') slice.reverse();
                        boxRows.push(slice);
                      }

                      return (
                        <div className="space-y-1.5">
                          <label className="flex cursor-pointer select-none items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={showCellCounts}
                              onChange={(e) => toggleShowCellCounts(e.target.checked)}
                              className="h-3 w-3 accent-blue-600"
                            />
                            <span>Tampilkan jumlah part di kotak</span>
                          </label>

                          <div className="space-y-1">
                            {Array.from({ length: totalTiers }, (_, tIdx) => {
                              const tierNum = totalTiers - tIdx;
                              const tierChoiceLabel =
                                tierChoiceOpts.length > 0 && tierNum >= 1 && tierNum <= tierChoiceOpts.length
                                  ? tierChoiceOpts[tierNum - 1]
                                  : null;
                              const tierDisp = tierChoiceLabel
                                ? tierChoiceLabel
                                : useLetters
                                  ? String.fromCharCode(64 + tierNum)
                                  : `${tierNum}`;
                              const rowBadge = tierChoiceLabel
                                ? tierChoiceLabel.slice(0, 6)
                                : useLetters
                                  ? tierDisp
                                  : `T${tierNum}`;
                              const fullTierCount =
                                fullTierCountMap.get(`${areaUpper}|${tierNum}`) || 0;
                              const isTargetFullTier =
                                isTargetArea &&
                                parsedTarget?.tier === tierNum &&
                                parsedTarget?.box === null;
                              const fullTierSampleLoc = fullTierSampleLocMap.get(
                                `${areaUpper}|${tierNum}`,
                              );
                              const customTierLoc =
                                (areaAxes?.usesFallbackAxes ? fullTierSampleLoc : undefined) ||
                                (customAreaRule
                                  ? formatCustomRuleLocationText(customAreaRule, tierNum, null)
                                  : null);
                              const tierFilterLoc = customTierLoc || `${activeZone.rackArea} - ${tierDisp}`;
                              const exactTierQuery =
                                customAreaRule && !isCustomTemplate
                                  ? tierFilterLoc
                                  : `"${tierFilterLoc}"`;
                              const showFullTierSlot = fullTierCount > 0 || isTargetFullTier;

                              return (
                                <div
                                  key={tierNum}
                                  className={`flex items-stretch gap-1 rounded-md p-0.5 transition-colors ${
                                    showFullTierSlot
                                      ? isTargetFullTier
                                        ? 'border border-blue-500 bg-blue-50/90 dark:border-blue-600 dark:bg-blue-950/40'
                                        : 'border border-amber-400/90 bg-amber-50/90 dark:border-amber-700/80 dark:bg-amber-950/35'
                                      : 'border border-transparent'
                                  }`}
                                >
                                  <span
                                    className={`flex shrink-0 items-center justify-end truncate text-right font-mono text-[9px] font-semibold text-slate-400 ${
                                      hasTextTierAxis ? 'w-12' : 'w-6'
                                    }`}
                                    title={
                                      tierChoiceLabel
                                        ? `Tingkat ${tierChoiceLabel} (${tierNum})`
                                        : useLetters
                                          ? `Tingkat ${tierDisp} (${tierNum})`
                                          : `Tingkat ${tierNum}`
                                    }
                                  >
                                    {rowBadge}
                                  </span>

                                  {/* Main uniform box grid (max 5 boxes per row, wraps snake into 2+ rows when >5) */}
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    {boxRows.map((rowBoxes, rIdx) => (
                                      <div
                                        key={rIdx}
                                        className="grid min-w-0 gap-0.5"
                                        style={{
                                          gridTemplateColumns: `repeat(${displayCols}, minmax(0, 1fr))`,
                                        }}
                                      >
                                        {rowBoxes.map((boxNum) => {
                                          const isExactCell =
                                            isTargetArea &&
                                            parsedTarget?.box === boxNum &&
                                            (parsedTarget?.tier === tierNum ||
                                              parsedTarget?.tier === null);
                                          const isSameBoxCol =
                                            isTargetArea &&
                                            parsedTarget?.box === boxNum &&
                                            parsedTarget?.tier !== null &&
                                            parsedTarget?.tier !== tierNum;
                                          const stackKey = `${areaUpper}|${tierNum}|${boxNum}`;
                                          const stack = cellStackMap.get(stackKey);
                                          const cellCount = stack?.total || 0;
                                          const boxChoiceLabel =
                                            boxChoiceOpts.length > 0 && boxNum >= 1 && boxNum <= boxChoiceOpts.length
                                              ? boxChoiceOpts[boxNum - 1]
                                              : null;
                                          const cellSampleLoc = cellSampleLocMap.get(stackKey);
                                          const customCellLoc =
                                            (areaAxes?.usesFallbackAxes ? cellSampleLoc : undefined) ||
                                            (customAreaRule
                                              ? formatCustomRuleLocationText(customAreaRule, tierNum, boxNum)
                                              : null) ||
                                            cellSampleLoc ||
                                            null;
                                          const filterLoc =
                                            customCellLoc || `${activeZone.rackArea} - ${tierDisp}.${boxNum}`;
                                          // For stacked boxes (Atas/Bawah) or legacy simple custom rules, omit quotes so Stock matches flexibly;
                                          // for template rules and standard racks, use quotes for exact cell match (template tolerates dot/case).
                                          const clickFilterQuery =
                                            stack?.hasStacked || (customAreaRule && !isCustomTemplate && !cellSampleLoc)
                                              ? filterLoc
                                              : `"${filterLoc}"`;
                                          const cellText =
                                            isSingleVirtualTierRow && boxChoiceLabel
                                              ? boxChoiceLabel.slice(0, 7)
                                              : tierChoiceLabel || boxChoiceLabel
                                                ? `${tierChoiceLabel ? tierChoiceLabel.slice(0, 5) : tierDisp}${hasTextBoxAxis && boxChoiceLabel ? `·${boxChoiceLabel.slice(0, 5)}` : `.${boxChoiceLabel ? boxChoiceLabel.slice(0, 5) : boxNum}`}`
                                                : `${tierDisp}.${boxNum}`;

                                          if (stack?.hasStacked) {
                                            const topHit =
                                              isExactCell && parsedTarget?.stackPos !== 'bawah';
                                            const bottomHit =
                                              isExactCell && parsedTarget?.stackPos === 'bawah';
                                            return (
                                              <button
                                                key={boxNum}
                                                type="button"
                                                onClick={() => onSelectRackCell?.(clickFilterQuery)}
                                                title={`Tingkat ${tierDisp} · Box ${boxChoiceLabel || boxNum} (${filterLoc} · 2 kotak ditumpuk) — Atas: ${stack.topCount}, Bawah: ${stack.bawahCount} — Klik tampilkan semua tumpukan di Stok`}
                                                className={`flex h-9 min-w-0 flex-col overflow-hidden rounded border font-mono text-[8px] leading-none font-medium transition-colors ${
                                                  onSelectRackCell ? 'cursor-pointer' : 'cursor-default'
                                                } ${
                                                  isExactCell
                                                    ? 'border-blue-700 shadow-sm'
                                                    : isSameBoxCol
                                                      ? 'border-blue-400'
                                                      : 'border-teal-400 dark:border-teal-700'
                                                }`}
                                              >
                                                <div
                                                  className={`flex w-full flex-1 items-center justify-center truncate border-b px-0.5 ${
                                                    topHit
                                                      ? 'border-blue-500 bg-blue-600 text-white'
                                                      : isSameBoxCol
                                                        ? 'border-blue-300 bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
                                                        : stack.topCount > 0
                                                          ? 'border-teal-300 bg-emerald-50/90 text-emerald-900 dark:border-teal-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                                          : 'border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-800'
                                                  }`}
                                                >
                                                  <span className="truncate">
                                                    {cellText}
                                                    {showCellCounts && stack.topCount > 0 ? `(${stack.topCount})` : ''}
                                                  </span>
                                                </div>
                                                <div
                                                  className={`flex w-full flex-1 items-center justify-center truncate px-0.5 ${
                                                    bottomHit
                                                      ? 'bg-blue-600 text-white'
                                                      : isSameBoxCol
                                                        ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                                                        : 'bg-teal-50 text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                                                  }`}
                                                >
                                                  <span className="truncate">
                                                    B{showCellCounts ? `(${stack.bawahCount})` : ''}
                                                  </span>
                                                </div>
                                              </button>
                                            );
                                          }

                                          return (
                                            <button
                                              key={boxNum}
                                              type="button"
                                              onClick={() => onSelectRackCell?.(clickFilterQuery)}
                                              title={`Tingkat ${tierDisp} · Box ${boxChoiceLabel || boxNum} (${filterLoc} · ${cellCount} item) — Klik filter di Stok`}
                                              className={`flex h-9 min-w-0 flex-col items-center justify-center rounded border px-0.5 font-mono text-[9px] leading-tight font-medium transition-colors ${
                                                onSelectRackCell ? 'cursor-pointer' : 'cursor-default'
                                              } ${
                                                isExactCell
                                                  ? 'border-blue-700 bg-blue-600 text-white shadow-sm hover:bg-blue-700'
                                                  : isSameBoxCol
                                                    ? 'border-blue-400 bg-blue-100 text-blue-900 hover:bg-blue-200 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                                                    : cellCount > 0
                                                      ? 'border-emerald-300 bg-emerald-50/90 text-emerald-900 hover:border-blue-400 hover:bg-blue-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                                      : 'border-slate-200 bg-white text-slate-500 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                              }`}
                                            >
                                              <span className="truncate">{cellText}</span>
                                              {showCellCounts && cellCount > 0 && (
                                                <span
                                                  className={`text-[8px] leading-none ${
                                                    isExactCell ? 'text-blue-100' : 'opacity-75'
                                                  }`}
                                                >
                                                  ({cellCount})
                                                </span>
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    ))}
                                  </div>

                                  {/* Extended clickable amber zone (~1.5 box widths) integrated into full-tier wrapper */}
                                  {rackHasFullTier && (
                                    <div className="flex w-[58px] shrink-0">
                                      {showFullTierSlot ? (
                                        <button
                                          type="button"
                                          onClick={() => onSelectRackCell?.(exactTierQuery)}
                                          title={`Tingkat ${tierDisp} tanpa box (${tierFilterLoc} · ${fullTierCount} item) — Klik filter di Stok`}
                                          className={`flex min-h-9 w-full flex-col items-center justify-center rounded px-1 font-mono text-[8px] leading-tight font-semibold transition-colors ${
                                            onSelectRackCell ? 'cursor-pointer' : 'cursor-default'
                                          } ${
                                            isTargetFullTier
                                              ? 'bg-blue-600 text-white hover:bg-blue-700'
                                              : 'bg-amber-200/80 text-amber-950 hover:bg-amber-300 dark:bg-amber-800/50 dark:text-amber-100 dark:hover:bg-amber-700/60'
                                          }`}
                                        >
                                          <span className="truncate">Penuh</span>
                                          {showCellCounts && fullTierCount > 0 && (
                                            <span className={isTargetFullTier ? 'text-blue-100' : 'opacity-80'}>
                                              ({fullTierCount})
                                            </span>
                                          )}
                                        </button>
                                      ) : (
                                        <div className="min-h-9 w-full" />
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Column Box footer aligned with grid */}
                          <div className="flex items-center gap-1 px-0.5 pt-0.5">
                            <span
                              className={`shrink-0 text-right font-mono text-[8px] text-slate-400 ${
                                hasTextTierAxis ? 'w-12' : 'w-6'
                              }`}
                            >
                              B
                            </span>
                            <div
                              className="grid min-w-0 flex-1 gap-0.5"
                              style={{
                                gridTemplateColumns: `repeat(${displayCols}, minmax(0, 1fr))`,
                              }}
                            >
                              {Array.from({ length: displayCols }, (_, i) => {
                                const bNum = orderedBoxes[i];
                                const bLabel =
                                  boxChoiceOpts.length > 0 && bNum >= 1 && bNum <= boxChoiceOpts.length
                                    ? boxChoiceOpts[bNum - 1].slice(0, 6)
                                    : null;
                                return (
                                  <span
                                    key={i}
                                    className="truncate text-center font-mono text-[8px] font-semibold text-slate-400"
                                    title={bLabel ? `Box ${boxChoiceOpts[bNum - 1]}` : undefined}
                                  >
                                    {laneCount > 1 ? `K${i + 1}` : bLabel || `.${bNum}`}
                                  </span>
                                );
                              })}
                            </div>
                            {rackHasFullTier && (
                              <span className="w-[58px] shrink-0 text-center font-mono text-[7px] font-semibold text-amber-700 dark:text-amber-400">
                                Tanpa Box
                              </span>
                            )}
                          </div>
                          {(rackHasFullTier || rackHasStacked) && (
                            <div className="space-y-0.5 rounded border border-slate-200/80 bg-slate-50 px-2 py-1 text-[9px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
                              {rackHasFullTier && (
                                <div className="flex items-center gap-1.5">
                                  <span className="inline-block h-2.5 w-3.5 shrink-0 rounded-xs border border-amber-400 bg-amber-100 dark:bg-amber-900/50" />
                                  <span>Bingkai kuning = part besar tanpa box (1 tingkat penuh)</span>
                                </div>
                              )}
                              {rackHasStacked && (
                                <div className="flex items-center gap-1.5">
                                  <span className="inline-flex h-3 w-3 shrink-0 flex-col overflow-hidden rounded-xs border border-teal-500">
                                    <span className="flex-1 border-b border-teal-400 bg-emerald-100 dark:bg-emerald-900/50" />
                                    <span className="flex-1 bg-teal-100 dark:bg-teal-900/50" />
                                  </span>
                                  <span>Kotak terbelah (Atas / B) = 2 kotak ditumpuk dalam 1 tingkat</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {onSelectRackCell && (
                      <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                        Klik kotak untuk memfilter Stok. {showCellCounts ? 'Angka dalam kurung = jumlah part.' : 'Centang opsi di atas untuk melihat jumlah part.'}
                      </p>
                    )}
                    {parsedTarget?.suffix && (
                      <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-300">
                        Info tambahan: <strong>{parsedTarget.suffix}</strong>
                        {parsedTarget.stackPos === 'bawah'
                          ? ' (kotak tumpukan bawah dalam 1 tingkat)'
                          : parsedTarget.stackPos === 'atas'
                            ? ' (kotak tumpukan atas dalam 1 tingkat)'
                            : ''}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Zone Form Modal */}
      {showAddZone && editMode && onUpdateLayout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedZoneId ? 'Edit Zona Gudang' : 'Tambah Zona Gudang'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {selectedZoneId ? 'Edit Zona Gudang' : 'Tambah Zona Gudang'}
              </h3>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowAddZone(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>
            <form onSubmit={saveZone} className="space-y-2.5 p-4 text-xs">
              {zoneError && (
                <div className="rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-[11px] text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                  {zoneError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-0.5 block font-medium text-slate-700 dark:text-slate-300">Jenis Zona</span>
                  <select
                    value={zKind}
                    onChange={(e) => setZKind(e.target.value as Exclude<ZoneKind, 'empty'>)}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="rack">Lemari / Rak</option>
                    <option value="room">Ruangan</option>
                    <option value="door">Pintu</option>
                    <option value="aisle">Lorong</option>
                  </select>
                </label>
                {zKind === 'rack' && (
                  <label className="block">
                    <span className="mb-0.5 block font-medium text-slate-700 dark:text-slate-300">Kode Area</span>
                    <input
                      value={zArea}
                      onChange={(e) => {
                        const val = e.target.value;
                        setZArea(val);
                        if (!selectedZoneId) {
                          const key = val.trim().toUpperCase();
                          const st = rackStatsMap.get(key);
                          if (st) {
                            const rec = getRecommendedRackDims(key);
                            setZBoxes(rec.boxes);
                            setZTiers(rec.tiers);
                            setZW(rec.w);
                            setZH(rec.h);
                            if (!zLabel.trim() || /^(?:Lemari|Rak)\s+/i.test(zLabel)) {
                              setZLabel(`Rak ${key}`);
                            }
                          }
                        }
                      }}
                      placeholder="cth: A / III / VIII"
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                )}
              </div>

              {zKind === 'rack' && !selectedZoneId && stockLocationAreas.some((a) => !a.zone) && (
                <div className="rounded border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                  <div className="mb-1 text-[10px] font-medium text-slate-600 dark:text-slate-400">
                    Rak aktif belum ada di peta (klik untuk isi rekomendasi ukuran):
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {stockLocationAreas
                      .filter((a) => !a.zone)
                      .map((a) => (
                        <button
                          key={a.area}
                          type="button"
                          onClick={() => {
                            const vert = isLetterRackArea(a.area);
                            setZArea(a.area);
                            setZLabel(`Rak ${a.area}`);
                            setZBoxes(a.recBoxes);
                            setZTiers(a.recTiers);
                            setZW(vert ? 1 : a.recBoxes);
                            setZH(vert ? a.recBoxes : 1);
                          }}
                          className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 cursor-pointer"
                        >
                          {a.area} ({a.recBoxes}K×{a.recTiers}T)
                        </button>
                      ))}
                  </div>
                </div>
              )}

              {zKind === 'rack' && zArea.trim() && rackStatsMap.has(zArea.trim().toUpperCase()) && (() => {
                const rec = getRecommendedRackDims(zArea);
                return (
                  <div className="flex items-center justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <span>
                      Rekomendasi stok ({rec.count} item): <strong>{rec.boxes} Kotak × {rec.tiers} Tingkat</strong> ({rec.w}×{rec.h})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setZBoxes(rec.boxes);
                        setZTiers(rec.tiers);
                        if (selectedZoneId) {
                          if (zH > zW) {
                            setZW(1);
                            setZH(rec.boxes);
                          } else {
                            setZW(rec.boxes);
                            setZH(1);
                          }
                        } else {
                          setZW(rec.w);
                          setZH(rec.h);
                        }
                      }}
                      className="shrink-0 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      Gunakan Rekomendasi
                    </button>
                  </div>
                );
              })()}

              <label className="block">
                <span className="mb-0.5 block font-medium text-slate-700 dark:text-slate-300">Label / Nama</span>
                <input
                  value={zLabel}
                  onChange={(e) => setZLabel(e.target.value)}
                  placeholder="cth: Ruang Penjaga / Lemari A"
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-4 gap-2">
                <label className="block">
                  <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Kolom X</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(effectiveCols - 1, zX)}
                    value={zX}
                    onChange={(e) => setZX(Number(e.target.value))}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Baris Y</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(effectiveRows - 1, zY)}
                    value={zY}
                    onChange={(e) => setZY(Number(e.target.value))}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Lebar</span>
                  <input
                    type="number"
                    min={1}
                    max={MAX_GRID_COLS}
                    value={zW}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(MAX_GRID_COLS, Number(e.target.value) || 1));
                      setZW(val);
                      if (zKind === 'rack' && val >= zH) {
                        setZBoxes(Math.min(MAX_RACK_BOXES, val));
                      }
                    }}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Tinggi</span>
                  <input
                    type="number"
                    min={1}
                    max={MAX_GRID_ROWS}
                    value={zH}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(MAX_GRID_ROWS, Number(e.target.value) || 1));
                      setZH(val);
                      if (zKind === 'rack' && val > zW) {
                        setZBoxes(Math.min(MAX_RACK_BOXES, val));
                      }
                    }}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              {zKind === 'rack' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Jml Kotak (1–{MAX_RACK_BOXES})</span>
                      <input
                        type="number"
                        min={1}
                        max={MAX_RACK_BOXES}
                        value={zBoxes}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(MAX_RACK_BOXES, Number(e.target.value) || 1));
                          setZBoxes(val);
                          const fp = getRackGridFootprint(val, zH > zW);
                          setZW(fp.w);
                          setZH(fp.h);
                        }}
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Jml Tingkat (1–{MAX_RACK_TIERS})</span>
                      <input
                        type="number"
                        min={1}
                        max={MAX_RACK_TIERS}
                        value={zTiers}
                        onChange={(e) => setZTiers(Number(e.target.value))}
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Maks 5 kotak per lajur; rak &gt;5 kotak otomatis mengular (box 6 di sebelah box 5).
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setZBoxOrder((prev) => (prev === 'reverse' ? 'normal' : 'reverse'))}
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      Urutan: {zBoxOrder === 'reverse' ? 'N → 1 (Kanan/Bawah)' : '1 → N (Kiri/Atas)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setZW(zH);
                        setZH(zW);
                      }}
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Putar 90° ({zW}×{zH} → {zH}×{zW})
                    </button>
                  </div>
                </div>
              )}

              <label className="block">
                <span className="mb-0.5 block font-medium text-slate-700 dark:text-slate-300">Keterangan</span>
                <input
                  value={zNote}
                  onChange={(e) => setZNote(e.target.value)}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 dark:border-slate-800">
                {selectedZoneId ? (
                  <button
                    type="button"
                    onClick={() => deleteZone(selectedZoneId)}
                    className="inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddZone(false)}
                    className="rounded border border-slate-300 px-3 py-1.5 text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    Simpan
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Generator Peta Confirmation Modal */}
      {showGenerateConfirm && editMode && onUpdateLayout && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Generator Peta"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Konfirmasi Generator Peta
                </h3>
              </div>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowGenerateConfirm(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>
            <div className="space-y-3 p-4 text-xs text-slate-700 dark:text-slate-300">
              {hasManualEdits ? (
                <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                  Peta saat ini telah <strong>diubah / disusun secara manual</strong>. Memilih{' '}
                  <strong>Generate Ulang Semua</strong> akan menyusun ulang posisi seluruh rak
                  sesuai aturan default (simpanan terakhir tetap bisa di-Undo 1×).
                </div>
              ) : (
                <p>
                  Peta saat ini sudah memuat <strong>{existingRackCount}</strong> rak. Pilih metode
                  pembaruan yang diinginkan:
                </p>
              )}

              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-950">
                <div className="flex justify-between gap-2">
                  <span>Rak sudah ada di peta:</span>
                  <strong className="font-mono">{existingRackCount}</strong>
                </div>
                <div className="mt-1 flex justify-between gap-2">
                  <span>Rak dari stok belum di peta:</span>
                  <strong
                    className={`font-mono ${
                      missingStockAreas.length > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {missingStockAreas.length}
                  </strong>
                </div>
                <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                  Aturan default: rak huruf (A, B, C, dst) disusun <strong>vertikal berpasangan</strong>{' '}
                  (lompat 1 kotak tiap 2 rak), rak lainnya <strong>horizontal</strong>, jarak antar
                  kelompok 2 kotak, dan ukuran grid otomatis menyesuaikan semua rak.
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={runAddMissingOnly}
                  className="flex w-full items-center justify-between rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-left transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:hover:bg-blue-900/70 cursor-pointer"
                >
                  <div>
                    <div className="font-semibold text-blue-950 dark:text-blue-100">
                      Pertahankan Peta &amp; Tambah Rak Baru
                    </div>
                    <div className="text-[10px] text-blue-800 dark:text-blue-300">
                      {missingStockAreas.length > 0
                        ? `Simpan susunan sekarang dan tambahkan ${missingStockAreas.length} rak yang belum ada`
                        : 'Simpan susunan sekarang & sesuaikan ukuran grid bila kurang besar'}
                    </div>
                  </div>
                  <Plus className="h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" />
                </button>

                <button
                  type="button"
                  onClick={runFullRegenerate}
                  className="flex w-full items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-left transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 cursor-pointer"
                >
                  <div>
                    <div className="font-semibold text-emerald-950 dark:text-emerald-100">
                      Generate Ulang Semua
                    </div>
                    <div className="text-[10px] text-emerald-800 dark:text-emerald-300">
                      Susun ulang seluruh rak sesuai pengelompokan &amp; jarak default
                    </div>
                  </div>
                  <LayoutGrid className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                </button>
              </div>

              <div className="flex justify-end border-t border-slate-200 pt-2.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowGenerateConfirm(false)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
