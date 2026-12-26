import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { parseRackLocation } from '../lib/codeParser';
import type {
  CustomLocationRule,
  SparePart,
  WarehouseLayout,
  WarehouseZone,
  ZoneKind,
} from '../types';
import { IconBtn } from './IconBtn';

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
  onUpdateLayout?: (layout: WarehouseLayout, summary?: string) => void;
  onOverlayChange?: (id: string, closer: (() => void) | null) => void;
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

function compareRackAreas(a: string, b: string): number {
  const ai = ROMAN_ORDER.indexOf(a);
  const bi = ROMAN_ORDER.indexOf(b);
  if (ai !== -1 && bi !== -1) return ai - bi;
  if (ai !== -1) return 1;
  if (bi !== -1) return -1;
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
  onUpdateLayout,
  onOverlayChange,
  isModal = false,
}) => {
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [testLocInput, setTestLocInput] = useState('');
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

  // Zoom & Fit-to-Space state (#9)
  const baseCellSize = isModal ? 26 : 30;
  const [zoom, setZoom] = useState(1);
  const [fitPending, setFitPending] = useState(true);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const lastEscRef = useRef<number>(0);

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

  const computeFitZoom = useCallback(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const availW = Math.max(180, el.clientWidth - 28);
    const availH = Math.max(140, el.clientHeight - 52);
    const rawW = layout.cols * baseCellSize;
    const rawH = layout.rows * baseCellSize;
    const ratio = Math.min(availW / rawW, availH / rawH);
    const clamped = Math.max(0.45, Math.min(2.2, Number(ratio.toFixed(2))));
    setZoom(clamped);
  }, [layout.cols, layout.rows, baseCellSize]);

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

  // Derive rich stock stats per rack area (count, maxBox, maxTier, usesLetterTiers, usesHyphenFirst)
  const rackStatsMap = useMemo(() => {
    const stats = new Map<
      string,
      {
        count: number;
        maxBox: number;
        maxTier: number;
        usesLetterTiers: boolean;
        usesHyphenFirst: boolean;
      }
    >();
    for (const p of allParts) {
      if (!p.lokasi) continue;
      const parsed = parseRackLocation(p.lokasi, p.relocationNote || '', customLocationRules);
      if (!parsed.area) continue;
      const key = parsed.area.toUpperCase();
      const prev = stats.get(key) || {
        count: 0,
        maxBox: 0,
        maxTier: 0,
        usesLetterTiers: false,
        usesHyphenFirst: false,
      };
      prev.count += 1;
      if (parsed.box !== null && parsed.box > prev.maxBox) {
        prev.maxBox = parsed.box;
      }
      if (parsed.tier !== null && parsed.tier > prev.maxTier) {
        prev.maxTier = parsed.tier;
      }
      if (parsed.tierLabel && /^[A-Z]$/i.test(parsed.tierLabel)) {
        prev.usesLetterTiers = true;
      }
      if (/^[A-Z0-9]+\s*-/i.test(parsed.raw)) {
        prev.usesHyphenFirst = true;
      }
      stats.set(key, prev);
    }
    return stats;
  }, [allParts, customLocationRules]);

  const getRecommendedRackDims = useCallback(
    (areaRaw: string) => {
      const key = areaRaw.trim().toUpperCase();
      const st = rackStatsMap.get(key);
      const boxes = Math.max(1, Math.min(20, st?.maxBox || 5));
      const tiers = Math.max(1, Math.min(15, st?.maxTier || 5));
      return {
        hasStockData: !!st,
        count: st?.count || 0,
        boxes,
        tiers,
        w: boxes,
        h: 1,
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
        const recBoxes = Math.max(1, Math.min(20, st?.maxBox || zone?.boxes || 5));
        const recTiers = Math.max(1, Math.min(15, st?.maxTier || zone?.tiers || 5));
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

  // Precompute item counts per rack cell (AREA.BOX-TIER) so users see stock directly inside the cabinet cross-section (#8)
  const cellCountMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of allParts) {
      if (!p.lokasi) continue;
      const parsed = parseRackLocation(p.lokasi, p.relocationNote || '', customLocationRules);
      if (parsed.area && parsed.box !== null && parsed.tier !== null) {
        const key = `${parsed.area.toUpperCase()}.${parsed.box}-${parsed.tier}`;
        m.set(key, (m.get(key) || 0) + 1);
      }
    }
    return m;
  }, [allParts, customLocationRules]);

  // Derive all rack areas holding parts for targetMachineCode
  const machineRackAreas = useMemo(() => {
    const map = new Map<string, number>();
    if (!targetMachineCode) return map;
    for (const p of allParts) {
      if (p.machineCode !== targetMachineCode || !p.lokasi) continue;
      const parsed = parseRackLocation(p.lokasi, p.relocationNote || '', customLocationRules);
      if (parsed.area) {
        const key = parsed.area.toUpperCase();
        map.set(key, (map.get(key) || 0) + 1);
      }
    }
    return map;
  }, [allParts, targetMachineCode, customLocationRules]);

  const machinePartsTotal = useMemo(() => {
    if (!targetMachineCode) return 0;
    return allParts.filter((p) => p.machineCode === targetMachineCode).length;
  }, [allParts, targetMachineCode]);

  const parsedTarget = useMemo(() => {
    if (testLocInput.trim()) {
      return parseRackLocation(testLocInput.trim(), '', customLocationRules);
    }
    if (targetPart) {
      return parseRackLocation(targetPart.lokasi, targetPart.relocationNote || '', customLocationRules);
    }
    return null;
  }, [targetPart, testLocInput, customLocationRules]);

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
      const neededCols = Math.max(layout.cols, Math.min(60, gx + w));
      const neededRows = Math.max(layout.rows, Math.min(40, gy + h));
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
        onUpdateLayout(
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
          label: `Lemari ${areaKey}`,
          rackArea: areaKey,
          x: clampedX,
          y: clampedY,
          w,
          h,
          boxes: rec.boxes,
          tiers: rec.tiers,
          boxOrder: 'normal',
        };
        onUpdateLayout(
          { ...layout, cols: neededCols, rows: neededRows, zones: [...layout.zones, newZone] },
          `Menempatkan Lemari ${areaKey} (${rec.boxes}K×${rec.tiers}T) di (${clampedX}, ${clampedY})`,
        );
        setSelectedZoneId(newZone.id);
      }
      setPendingPlaceArea(null);
    },
    [editMode, onUpdateLayout, layout, findOverlappingRack, getRecommendedRackDims],
  );

  // Flip box numbering order (1→N vs N→1) directly on any rack
  const handleFlipZoneBoxOrder = useCallback(
    (z: WarehouseZone) => {
      if (!editMode || !onUpdateLayout || z.kind !== 'rack') return;
      const nextOrder: 'normal' | 'reverse' = z.boxOrder === 'reverse' ? 'normal' : 'reverse';
      onUpdateLayout(
        {
          ...layout,
          zones: layout.zones.map((item) =>
            item.id === z.id ? { ...item, boxOrder: nextOrder } : item,
          ),
        },
        `Membalik urutan kotak ${z.label} (${nextOrder === 'reverse' ? 'N→1' : '1→N'})`,
      );
    },
    [editMode, onUpdateLayout, layout],
  );

  // Rotate rack 90 deg (swap w <-> h) without rack overlap
  const handleRotateZoneOrientation = useCallback(
    (z: WarehouseZone) => {
      if (!editMode || !onUpdateLayout || z.kind !== 'rack') return;
      setZoneError('');
      const nextW = z.h;
      const nextH = z.w;
      const neededCols = Math.max(layout.cols, Math.min(60, z.x + nextW));
      const neededRows = Math.max(layout.rows, Math.min(40, z.y + nextH));
      const clampedX = Math.max(0, Math.min(z.x, neededCols - nextW));
      const clampedY = Math.max(0, Math.min(z.y, neededRows - nextH));
      const conflict = findOverlappingRack({ x: clampedX, y: clampedY, w: nextW, h: nextH }, z.id);
      if (conflict) {
        setZoneError(
          `Tidak dapat memutar 90° karena bertumpukan dengan ${conflict.label}. Geser ke area lebih luas terlebih dahulu.`,
        );
        return;
      }
      onUpdateLayout(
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
    [editMode, onUpdateLayout, layout, findOverlappingRack],
  );

  // Generator Peta Otomatis: sizes each rack from largest active box/tier in stock data and arranges cleanly without overlaps
  const handleAutoGenerateMap = useCallback(() => {
    if (!editMode || !onUpdateLayout) return;
    setZoneError('');

    const nonRackZones = layout.zones.filter((z) => z.kind !== 'rack');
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

    const items = allAreas.map((area) => {
      const existing = existingRacksByArea.get(area);
      const st = rackStatsMap.get(area);
      const boxes = Math.max(1, Math.min(20, st?.maxBox || existing?.boxes || 5));
      const tiers = Math.max(1, Math.min(15, st?.maxTier || existing?.tiers || 5));
      const keepVertical = !!existing && existing.h > existing.w;
      const w = keepVertical ? 1 : boxes;
      const h = keepVertical ? boxes : 1;
      return {
        area,
        existing,
        boxes,
        tiers,
        w,
        h,
      };
    });

    const maxRackW = Math.max(...items.map((it) => it.w));
    const targetCols = Math.min(60, Math.max(layout.cols, maxRackW + 4, 24));
    const doorZones = nonRackZones.filter((z) => z.kind === 'door');

    const placedRacks: WarehouseZone[] = [];
    let curX = 1;
    let curY = 2;
    let rowMaxH = 1;

    for (const it of items) {
      let placed = false;
      let safety = 0;
      while (!placed && safety < 200) {
        safety++;
        if (curX + it.w > targetCols - 1) {
          curX = 1;
          curY += rowMaxH + 1;
          rowMaxH = 1;
        }
        const cand = { x: curX, y: curY, w: it.w, h: it.h };
        const collidesDoor = doorZones.some((d) => rectsOverlap(cand, d));
        const collidesRack = placedRacks.some((r) => rectsOverlap(cand, r));
        if (!collidesDoor && !collidesRack) {
          placedRacks.push({
            id: it.existing?.id || `rack-${it.area}-${Date.now()}-${placedRacks.length}`,
            kind: 'rack',
            label: it.existing?.label || `Lemari ${it.area}`,
            rackArea: it.area,
            x: curX,
            y: curY,
            w: it.w,
            h: it.h,
            boxes: it.boxes,
            tiers: it.tiers,
            boxOrder: it.existing?.boxOrder || 'normal',
            note: it.existing?.note,
            color: it.existing?.color,
          });
          rowMaxH = Math.max(rowMaxH, it.h);
          curX += it.w + 1;
          placed = true;
        } else {
          curX += 1;
        }
      }
    }

    const neededRows = Math.min(
      40,
      Math.max(
        layout.rows,
        ...placedRacks.map((r) => r.y + r.h + 1),
        ...nonRackZones.map((z) => z.y + z.h),
      ),
    );

    onUpdateLayout(
      {
        cols: targetCols,
        rows: neededRows,
        zones: [...nonRackZones, ...placedRacks],
      },
      `Generator Peta Otomatis: ${placedRacks.length} rak disesuaikan dimensi stok aktif`,
    );
    window.setTimeout(computeFitZoom, 60);
  }, [editMode, onUpdateLayout, layout, rackStatsMap, computeFitZoom]);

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
      const nextX = Math.max(0, Math.min(dragState.origX + deltaCols, layout.cols - dragState.w));
      const nextY = Math.max(0, Math.min(dragState.origY + deltaRows, layout.rows - dragState.h));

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

      onUpdateLayout?.(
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
  }, [dragState, cellSize, layout, findOverlappingRack, onUpdateLayout, openEditZone]);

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
    const cx = Math.max(0, Math.min(gx, layout.cols - w));
    const cy = Math.max(0, Math.min(gy, layout.rows - h));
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
    let finalBoxes = Math.max(1, Math.min(20, zBoxes));
    if (zKind === 'rack') {
      if (clampedH > clampedW) {
        clampedH = finalBoxes;
        clampedW = 1;
      } else {
        clampedW = finalBoxes;
        clampedH = 1;
      }
    }
    const neededCols = Math.min(60, Math.max(layout.cols, zX + clampedW));
    const neededRows = Math.min(40, Math.max(layout.rows, zY + clampedH));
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
        (zKind === 'rack' ? `Lemari ${zArea.toUpperCase() || '?'}` : ZONE_KIND_LABELS[zKind]),
      rackArea: zKind === 'rack' ? zArea.trim().toUpperCase() : undefined,
      x: clampedX,
      y: clampedY,
      w: clampedW,
      h: clampedH,
      boxes: zKind === 'rack' ? finalBoxes : undefined,
      tiers: zKind === 'rack' ? Math.max(1, Math.min(15, zTiers)) : undefined,
      boxOrder: zKind === 'rack' ? zBoxOrder : undefined,
      note: zNote.trim() || undefined,
    };

    const nextZones = selectedZoneId
      ? layout.zones.map((z) => (z.id === selectedZoneId ? newZone : z))
      : [...layout.zones, newZone];

    onUpdateLayout(
      { ...layout, cols: neededCols, rows: neededRows, zones: nextZones },
      selectedZoneId ? `Mengedit zona ${newZone.label}` : `Menambah zona ${newZone.label}`,
    );
    setShowAddZone(false);
    setSelectedZoneId(newZone.id);
  };

  const deleteZone = (id: string) => {
    if (!onUpdateLayout) return;
    const victim = layout.zones.find((z) => z.id === id);
    onUpdateLayout(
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
    onUpdateLayout(
      {
        ...layout,
        cols: Math.max(12, Math.min(60, cols)),
        rows: Math.max(8, Math.min(40, rows)),
      },
      `Mengubah ukuran grid ke ${cols}×${rows}`,
    );
    window.setTimeout(computeFitZoom, 40);
  };

  return (
    <div className={`flex flex-col gap-2 ${isModal ? '' : 'h-full min-h-0 overflow-hidden'}`}>
      {/* Top Controls Bar with Back Button + Zoom & Fit Controls (#9) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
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
          {editMode && (
            <span className="hidden text-[11px] text-emerald-700 dark:text-emerald-400 xl:inline">
              · Seret rak/zona untuk memindah (bisa di atas ruangan)
            </span>
          )}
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

        <div className="flex flex-wrap items-center gap-1.5">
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
            placeholder="Cari lokasi (A.1-5)"
            className="h-8 w-36 rounded-md border border-slate-300 bg-slate-50 px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {(testLocInput || targetPart || targetMachineCode) && (
            <IconBtn
              size="sm"
              tooltip="Bersihkan sorotan lokasi"
              onClick={() => {
                setTestLocInput('');
                onClearTarget?.();
              }}
            >
              <X className="h-3.5 w-3.5" />
            </IconBtn>
          )}

          {/* Zoom In / Out / Fit to Space controls (#9) */}
          <div className="flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <IconBtn
              size="sm"
              tooltip="Perkecil peta (Zoom Out)"
              onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </IconBtn>
            <span className="w-10 text-center font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <IconBtn
              size="sm"
              tooltip="Perbesar peta (Zoom In)"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </IconBtn>
            <IconBtn
              size="sm"
              tooltip="Sesuaikan ukuran peta dengan ruang tersedia (Fit to Space)"
              onClick={computeFitZoom}
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </IconBtn>
          </div>

          {editMode && onUpdateLayout && (
            <>
              <button
                type="button"
                onClick={handleAutoGenerateMap}
                title="Generate & sesuaikan ukuran semua rak otomatis berdasarkan kotak & tingkat terbesar di data stok (masih dapat diedit manual)"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900 cursor-pointer"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Generator Peta</span>
              </button>
              <div className="hidden items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 sm:flex">
                <input
                  type="number"
                  min={12}
                  max={60}
                  value={layout.cols}
                  onChange={(e) => updateGridSize(Number(e.target.value), layout.rows)}
                  className="h-7 w-11 rounded border border-slate-300 bg-white px-1 text-center font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  title="Jumlah kolom grid"
                />
                <span>×</span>
                <input
                  type="number"
                  min={8}
                  max={40}
                  value={layout.rows}
                  onChange={(e) => updateGridSize(layout.cols, Number(e.target.value))}
                  className="h-7 w-11 rounded border border-slate-300 bg-white px-1 text-center font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  title="Jumlah baris grid"
                />
              </div>
              <IconBtn
                size="sm"
                tone="primary"
                tooltip="Tambah area / lemari / pintu / ruangan"
                onClick={() => openNewZoneAt(0, 0)}
              >
                <Plus className="h-4 w-4" />
              </IconBtn>
            </>
          )}
        </div>
      </div>

      {/* Inline rack overlap error alert */}
      {zoneError && !showAddZone && (
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
          <span>{zoneError}</span>
          <button
            type="button"
            onClick={() => setZoneError('')}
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
              <strong className="font-mono">{targetPart.kode}</strong> — {targetPart.namaBarang || 'Tanpa nama'}
            </span>
            {parsedTarget?.area && (
              <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                (Area {parsedTarget.area}
                {parsedTarget.box ? ` · K${parsedTarget.box}` : ''}
                {parsedTarget.tier ? ` · T${parsedTarget.tier}` : ''})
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
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden lg:flex-row">
        {/* LEFT PANEL: Daftar Lokasi Rak (collapsible sideways) */}
        {!isModal && (
          leftCollapsed ? (
            <button
              type="button"
              onClick={handleToggleLeftPanel}
              title={`Buka Daftar Lokasi Rak (${stockLocationAreas.length})`}
              className="flex shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer lg:w-9 lg:flex-col lg:py-3"
            >
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-semibold lg:[writing-mode:vertical-rl] lg:rotate-180">
                Lokasi Rak ({stockLocationAreas.length})
              </span>
            </button>
          ) : (
            <div className="flex max-h-44 shrink-0 flex-col gap-1.5 overflow-hidden rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 lg:max-h-none lg:w-52">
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
                <IconBtn size="sm" tooltip="Ciutkan daftar rak" onClick={handleToggleLeftPanel}>
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </IconBtn>
              </div>
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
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
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-2">
            <div
              ref={gridRef}
              className={`relative shrink-0 border bg-slate-50 select-none dark:bg-slate-950 ${
                pendingPlaceArea
                  ? 'cursor-crosshair border-blue-500 ring-2 ring-blue-500/25'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
              style={{
                width: layout.cols * cellSize,
                height: layout.rows * cellSize,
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

                const rackBoxCount = z.kind === 'rack' ? Math.max(1, z.boxes ?? Math.max(z.w, z.h)) : 0;
                const isVerticalRack = z.h > z.w;
                const orderedBoxNums =
                  z.kind === 'rack'
                    ? Array.from({ length: rackBoxCount }, (_, idx) =>
                        z.boxOrder === 'reverse' ? rackBoxCount - idx : idx + 1,
                      )
                    : [];

                return (
                  <button
                    key={z.id}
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
                    style={{
                      left: drawX * cellSize,
                      top: drawY * cellSize,
                      width: z.w * cellSize,
                      height: z.h * cellSize,
                    }}
                    className={`absolute flex touch-none flex-col overflow-hidden rounded-sm border text-center leading-tight ${
                      z.kind === 'rack' && orderedBoxNums.length > 0 && !machineCountHere
                        ? 'items-stretch justify-between p-0'
                        : 'items-center justify-center px-0.5'
                    } ${
                      isDragging ? 'cursor-grabbing opacity-90' : editMode ? 'cursor-grab transition-colors duration-100' : 'cursor-pointer transition-all duration-150'
                    } ${zIndexClass} ${bgClass} ${
                      isSelected && !isMatchedRack && !isDragging ? 'ring-2 ring-blue-500' : ''
                    }`}
                  >
                    {z.kind === 'rack' && orderedBoxNums.length > 0 && !machineCountHere ? (
                      <>
                        <div
                          className={`flex shrink-0 items-center justify-between gap-0.5 px-1 font-semibold leading-none ${
                            isWholeRackLit
                              ? 'bg-blue-700/90 text-white'
                              : isMatchedPartRack
                                ? 'bg-blue-600/15 text-blue-950 dark:bg-blue-500/20 dark:text-blue-100'
                                : 'bg-black/[0.06] dark:bg-white/[0.06]'
                          }`}
                          style={{
                            height: `${Math.max(9, Math.min(13, 11 * zoom))}px`,
                            fontSize: `${Math.max(7, Math.min(10, 8.5 * zoom))}px`,
                          }}
                        >
                          <span className="truncate">{z.rackArea || z.label}</span>
                          {z.tiers && (
                            <span className="shrink-0 font-mono opacity-75">
                              {z.tiers}T
                            </span>
                          )}
                        </div>
                        <div
                          className={`flex min-h-0 flex-1 ${
                            isVerticalRack ? 'flex-col divide-y' : 'flex-row divide-x'
                          } ${
                            isWholeRackLit
                              ? 'divide-blue-400/50'
                              : 'divide-emerald-500/35 dark:divide-emerald-700/60'
                          }`}
                        >
                          {orderedBoxNums.map((boxNum) => {
                            const isBoxHit = isMatchedPartRack && targetBoxNum === boxNum;
                            return (
                              <div
                                key={boxNum}
                                className={`flex min-h-0 min-w-0 flex-1 items-center justify-center font-mono font-bold transition-colors ${
                                  isBoxHit
                                    ? 'bg-blue-600 text-white ring-2 ring-inset ring-white shadow-inner dark:bg-blue-500'
                                    : isMatchedPartRack
                                      ? 'bg-blue-50/80 text-blue-800/75 dark:bg-slate-800/80 dark:text-blue-200/70'
                                      : isWholeRackLit
                                        ? 'bg-blue-600 text-white'
                                        : ''
                                }`}
                                style={{
                                  fontSize: `${Math.max(7, Math.min(11, 9 * zoom))}px`,
                                }}
                              >
                                {boxNum}
                              </div>
                            );
                          })}
                        </div>
                      </>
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
          <button
            type="button"
            onClick={handleToggleRightPanel}
            title="Buka Informasi Rak"
            className="flex shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer lg:w-9 lg:flex-col lg:py-3"
          >
            <PanelRightOpen className="h-4 w-4 shrink-0" />
            <span className="text-[10px] font-semibold lg:[writing-mode:vertical-rl]">
              Info Rak
            </span>
          </button>
        ) : (
          <div className="flex max-h-56 shrink-0 flex-col gap-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:max-h-none lg:w-64">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
              <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Informasi Rak
              </h3>
              <IconBtn size="sm" tooltip="Ciutkan panel informasi rak" onClick={handleToggleRightPanel}>
                <PanelRightClose className="h-3.5 w-3.5" />
              </IconBtn>
            </div>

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
                            onClick={() => handleFlipZoneBoxOrder(activeZone)}
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                          </IconBtn>
                          <IconBtn
                            size="sm"
                            tooltip="Putar posisi rak 90° (Horizontal ↔ Vertikal)"
                            onClick={() => handleRotateZoneOrientation(activeZone)}
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </IconBtn>
                        </>
                      )}
                      <IconBtn size="sm" tooltip="Edit zona ini" onClick={() => openEditZone(activeZone)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </IconBtn>
                    </div>
                  )}
                </div>

                {activeZone.note && (
                  <p className="rounded bg-slate-50 p-2 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                    {activeZone.note}
                  </p>
                )}

                {activeZone.kind === 'rack' && activeZone.boxes && activeZone.tiers && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400">
                      <span className="font-medium">
                        Kotak × Tingkat ({activeZone.boxOrder === 'reverse' ? 'N→1' : '1→N'})
                      </span>
                      {parsedTarget &&
                        parsedTarget.area?.toUpperCase() === (activeZone.rackArea || '').toUpperCase() && (
                          <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">
                            {parsedTarget.box ? `K${parsedTarget.box}` : ''}
                            {parsedTarget.tier
                              ? `-T${parsedTarget.tierLabel || parsedTarget.tier}`
                              : ''}
                          </span>
                        )}
                    </div>
                    {parsedTarget &&
                      parsedTarget.area?.toUpperCase() === (activeZone.rackArea || '').toUpperCase() &&
                      ((parsedTarget.box && parsedTarget.box > activeZone.boxes) ||
                        (parsedTarget.tier && parsedTarget.tier > activeZone.tiers)) && (
                        <p className="mb-1.5 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                          Lokasi ({parsedTarget.box ? `K${parsedTarget.box}` : ''}
                          {parsedTarget.tier ? ` T${parsedTarget.tier}` : ''}) melebihi dimensi rak ({activeZone.boxes}K×{activeZone.tiers}T). Gunakan Generator Peta atau Edit untuk menyesuaikan.
                        </p>
                      )}
                    {(() => {
                      const areaStats = activeZone.rackArea
                        ? rackStatsMap.get(activeZone.rackArea.toUpperCase())
                        : undefined;
                      const useLetters = !!areaStats?.usesLetterTiers;
                      const usesHyphenFirst = !!areaStats?.usesHyphenFirst;
                      const totalBoxes = activeZone.boxes!;
                      const totalTiers = activeZone.tiers!;
                      const orderedBoxes = Array.from({ length: totalBoxes }, (_, bIdx) =>
                        activeZone.boxOrder === 'reverse' ? totalBoxes - bIdx : bIdx + 1,
                      );
                      return (
                        <div className="space-y-1 overflow-x-auto">
                          {Array.from({ length: totalTiers }, (_, tIdx) => {
                            const tierNum = totalTiers - tIdx;
                            const tierDisp = useLetters
                              ? String.fromCharCode(64 + tierNum)
                              : `${tierNum}`;
                            const rowBadge = useLetters ? tierDisp : `T${tierNum}`;
                            return (
                              <div key={tierNum} className="flex items-center gap-1">
                                <span
                                  className="w-5 shrink-0 text-right font-mono text-[9px] font-semibold text-slate-400"
                                  title={useLetters ? `Tingkat ${tierDisp} (${tierNum})` : `Tingkat ${tierNum}`}
                                >
                                  {rowBadge}
                                </span>
                                <div
                                  className="grid flex-1 gap-1"
                                  style={{
                                    gridTemplateColumns: `repeat(${totalBoxes}, minmax(28px, 1fr))`,
                                  }}
                                >
                                  {orderedBoxes.map((boxNum) => {
                                    const isTargetArea =
                                      parsedTarget?.area?.toUpperCase() ===
                                      (activeZone.rackArea || '').toUpperCase();
                                    const isExactCell =
                                      isTargetArea &&
                                      (parsedTarget?.box === boxNum || parsedTarget?.box === null) &&
                                      (parsedTarget?.tier === tierNum || parsedTarget?.tier === null);
                                    const isSameBoxCol =
                                      isTargetArea &&
                                      parsedTarget?.box === boxNum &&
                                      parsedTarget?.tier !== null &&
                                      parsedTarget?.tier !== tierNum;
                                    const lookupKey = `${activeZone.rackArea}.${boxNum}-${tierNum}`;
                                    const filterLoc =
                                      useLetters || usesHyphenFirst
                                        ? `${activeZone.rackArea} - ${tierDisp}.${boxNum}`
                                        : `${activeZone.rackArea}.${boxNum} - ${tierNum}`;
                                    const cellCount = cellCountMap.get(lookupKey.toUpperCase()) || 0;
                                    const cellText = `${tierDisp}.${boxNum}`;
                                    return (
                                      <button
                                        key={boxNum}
                                        type="button"
                                        onClick={() => onSelectRackCell?.(filterLoc)}
                                        title={`Tingkat ${tierDisp} · Kotak ${boxNum} (${filterLoc} · ${cellCount} item) — Klik untuk memfilter Stok`}
                                        className={`flex h-7 flex-col items-center justify-center rounded border font-mono text-[9px] leading-none font-medium transition-colors ${
                                          onSelectRackCell ? 'cursor-pointer' : 'cursor-default'
                                        } ${
                                          isExactCell
                                            ? 'border-blue-700 bg-blue-600 text-white shadow-sm hover:bg-blue-700'
                                            : isSameBoxCol
                                              ? 'border-blue-400 bg-blue-100 text-blue-900 hover:bg-blue-200 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                                              : cellCount > 0
                                                ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900 hover:border-blue-400 hover:bg-blue-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                                : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                        }`}
                                      >
                                        <span>{cellText}</span>
                                        {cellCount > 0 && (
                                          <span
                                            className={`text-[8px] ${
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
                              </div>
                            );
                          })}
                          {/* Column Kotak footer aligned with grid */}
                          <div className="flex items-center gap-1 pt-0.5">
                            <span className="w-5 shrink-0 text-right font-mono text-[8px] text-slate-400">
                              K
                            </span>
                            <div
                              className="grid flex-1 gap-1"
                              style={{
                                gridTemplateColumns: `repeat(${totalBoxes}, minmax(28px, 1fr))`,
                              }}
                            >
                              {orderedBoxes.map((boxNum) => (
                                <span
                                  key={boxNum}
                                  className="text-center font-mono text-[8px] font-semibold text-slate-400"
                                >
                                  .{boxNum}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                    {onSelectRackCell && (
                      <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                        Angka dalam kurung = jumlah part. Klik kotak untuk memfilter Stok.
                      </p>
                    )}
                    {parsedTarget?.suffix && (
                      <p className="mt-1.5 text-[10px] text-slate-600 dark:text-slate-300">
                        Info tambahan: <strong>{parsedTarget.suffix}</strong>
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add/Edit Zone Form Modal */}
      {showAddZone && editMode && onUpdateLayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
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
                            setZW(zH > zW ? 1 : rec.w);
                            setZH(zH > zW ? rec.w : 1);
                            if (!zLabel.trim() || /^Lemari\s+/i.test(zLabel)) {
                              setZLabel(`Lemari ${key}`);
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
                            setZArea(a.area);
                            setZLabel(`Lemari ${a.area}`);
                            setZBoxes(a.recBoxes);
                            setZTiers(a.recTiers);
                            setZW(a.recBoxes);
                            setZH(1);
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
                        if (zH > zW) {
                          setZW(1);
                          setZH(rec.boxes);
                        } else {
                          setZW(rec.w);
                          setZH(1);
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
                    max={Math.max(layout.cols - 1, zX)}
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
                    max={Math.max(layout.rows - 1, zY)}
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
                    max={60}
                    value={zW}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                      setZW(val);
                      if (zKind === 'rack' && val >= zH) {
                        setZBoxes(Math.min(20, val));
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
                    max={40}
                    value={zH}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(40, Number(e.target.value) || 1));
                      setZH(val);
                      if (zKind === 'rack' && val > zW) {
                        setZBoxes(Math.min(20, val));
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
                      <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Jml Kotak (1–20)</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={zBoxes}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                          setZBoxes(val);
                          if (zH > zW) {
                            setZH(val);
                            setZW(1);
                          } else {
                            setZW(val);
                            setZH(1);
                          }
                        }}
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-0.5 block text-slate-600 dark:text-slate-400">Jml Tingkat (1–15)</span>
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={zTiers}
                        onChange={(e) => setZTiers(Number(e.target.value))}
                        className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                      />
                    </label>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    1 kotak pada rak = 1 kotak grid di peta (tinggi default rak: 1).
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
    </div>
  );
};
