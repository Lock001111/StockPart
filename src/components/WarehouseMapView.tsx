import React, { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Grid3x3, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react';
import { parseRackLocation } from '../lib/codeParser';
import type { SparePart, WarehouseLayout, WarehouseZone, ZoneKind } from '../types';
import { IconBtn } from './IconBtn';

interface WarehouseMapViewProps {
  layout: WarehouseLayout;
  editMode: boolean;
  allParts?: SparePart[];
  targetPart?: SparePart | null;
  onClearTarget?: () => void;
  onBackToStock?: () => void;
  onUpdateLayout?: (layout: WarehouseLayout) => void;
  isModal?: boolean;
}

const ZONE_KIND_LABELS: Record<Exclude<ZoneKind, 'empty'>, string> = {
  room: 'Ruangan',
  door: 'Pintu',
  aisle: 'Lorong',
  rack: 'Lemari / Rak',
};

const ROMAN_ORDER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];

function compareRackAreas(a: string, b: string): number {
  const ai = ROMAN_ORDER.indexOf(a);
  const bi = ROMAN_ORDER.indexOf(b);
  if (ai !== -1 && bi !== -1) return ai - bi;
  if (ai !== -1) return 1;
  if (bi !== -1) return -1;
  return a.localeCompare(b, 'id', { numeric: true });
}

export const WarehouseMapView: React.FC<WarehouseMapViewProps> = ({
  layout,
  editMode,
  allParts = [],
  targetPart = null,
  onClearTarget,
  onBackToStock,
  onUpdateLayout,
  isModal = false,
}) => {
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [testLocInput, setTestLocInput] = useState('');
  const [showAddZone, setShowAddZone] = useState(false);
  // Click-to-place mode in Edit Mode (#9)
  const [pendingPlaceArea, setPendingPlaceArea] = useState<string | null>(null);

  // Add/Edit zone draft
  const [zKind, setZKind] = useState<Exclude<ZoneKind, 'empty'>>('rack');
  const [zLabel, setZLabel] = useState('');
  const [zArea, setZArea] = useState('');
  const [zX, setZX] = useState(0);
  const [zY, setZY] = useState(0);
  const [zW, setZW] = useState(3);
  const [zH, setZH] = useState(1);
  const [zBoxes, setZBoxes] = useState(5);
  const [zTiers, setZTiers] = useState(5);
  const [zNote, setZNote] = useState('');

  // Derive all existing rack locations from stock data for quick click-to-place list (#9)
  const stockLocationAreas = useMemo(() => {
    const countMap = new Map<string, number>();
    for (const p of allParts) {
      if (!p.lokasi) continue;
      const parsed = parseRackLocation(p.lokasi);
      if (parsed.area) {
        countMap.set(parsed.area, (countMap.get(parsed.area) || 0) + 1);
      }
    }
    // Also include rack zones already drawn on the map even if count is 0
    for (const z of layout.zones) {
      if (z.kind === 'rack' && z.rackArea) {
        const key = z.rackArea.toUpperCase();
        if (!countMap.has(key)) countMap.set(key, 0);
      }
    }
    return Array.from(countMap.entries())
      .map(([area, count]) => {
        const zone = layout.zones.find(
          (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === area,
        );
        return { area, count, zone };
      })
      .sort((a, b) => compareRackAreas(a.area, b.area));
  }, [allParts, layout.zones]);

  const parsedTarget = useMemo(() => {
    if (testLocInput.trim()) {
      return parseRackLocation(testLocInput.trim());
    }
    if (targetPart) {
      return parseRackLocation(targetPart.lokasi, targetPart.relocationNote || '');
    }
    return null;
  }, [targetPart, testLocInput]);

  const activeZone = useMemo(() => {
    if (parsedTarget?.area) {
      const hit = layout.zones.find(
        (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === parsedTarget.area!.toUpperCase(),
      );
      if (hit) return hit;
    }
    return layout.zones.find((z) => z.id === selectedZoneId) || null;
  }, [layout.zones, parsedTarget, selectedZoneId]);

  const hasHighlight = !!parsedTarget?.area;

  const openEditZone = (z: WarehouseZone) => {
    setSelectedZoneId(z.id);
    setZKind(z.kind);
    setZLabel(z.label);
    setZArea(z.rackArea || '');
    setZX(z.x);
    setZY(z.y);
    setZW(z.w);
    setZH(z.h);
    setZBoxes(z.boxes ?? 4);
    setZTiers(z.tiers ?? 5);
    setZNote(z.note || '');
    setShowAddZone(true);
  };

  const openNewZoneAt = (x = 0, y = 0, presetArea = '') => {
    setSelectedZoneId(null);
    setZKind('rack');
    setZLabel(presetArea ? `Rak ${presetArea}` : '');
    setZArea(presetArea);
    setZX(x);
    setZY(y);
    setZW(3);
    setZH(1);
    setZBoxes(5);
    setZTiers(5);
    setZNote('');
    setShowAddZone(true);
  };

  // Click empty grid cell: if pendingPlaceArea is active, immediately place or move that rack there!
  const handleGridCellClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editMode || !onUpdateLayout) return;
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const gx = Math.floor((e.clientX - rect.left) / cellSize);
    const gy = Math.floor((e.clientY - rect.top) / cellSize);

    if (pendingPlaceArea) {
      const areaKey = pendingPlaceArea.toUpperCase();
      const existing = layout.zones.find(
        (z) => z.kind === 'rack' && (z.rackArea || '').toUpperCase() === areaKey,
      );
      if (existing) {
        const clampedX = Math.max(0, Math.min(gx, layout.cols - existing.w));
        const clampedY = Math.max(0, Math.min(gy, layout.rows - existing.h));
        onUpdateLayout({
          ...layout,
          zones: layout.zones.map((z) =>
            z.id === existing.id ? { ...z, x: clampedX, y: clampedY } : z,
          ),
        });
        setSelectedZoneId(existing.id);
      } else {
        const w = 3;
        const h = 1;
        const clampedX = Math.max(0, Math.min(gx, layout.cols - w));
        const clampedY = Math.max(0, Math.min(gy, layout.rows - h));
        const newZone: WarehouseZone = {
          id: `rack-${areaKey}-${Date.now()}`,
          kind: 'rack',
          label: `Rak ${areaKey}`,
          rackArea: areaKey,
          x: clampedX,
          y: clampedY,
          w,
          h,
          boxes: 5,
          tiers: 5,
        };
        onUpdateLayout({ ...layout, zones: [...layout.zones, newZone] });
        setSelectedZoneId(newZone.id);
      }
      setPendingPlaceArea(null);
      return;
    }

    openNewZoneAt(gx, gy);
  };

  const saveZone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateLayout) return;
    const clampedW = Math.max(1, Math.min(zW, layout.cols));
    const clampedH = Math.max(1, Math.min(zH, layout.rows));
    const clampedX = Math.max(0, Math.min(zX, layout.cols - clampedW));
    const clampedY = Math.max(0, Math.min(zY, layout.rows - clampedH));

    const newZone: WarehouseZone = {
      id: selectedZoneId || `z_${Date.now()}`,
      kind: zKind,
      label: zLabel.trim() || (zKind === 'rack' ? `Lemari ${zArea.toUpperCase() || '?'}` : ZONE_KIND_LABELS[zKind]),
      rackArea: zKind === 'rack' ? zArea.trim().toUpperCase() : undefined,
      x: clampedX,
      y: clampedY,
      w: clampedW,
      h: clampedH,
      boxes: zKind === 'rack' ? Math.max(1, Math.min(8, zBoxes)) : undefined,
      tiers: zKind === 'rack' ? Math.max(1, Math.min(10, zTiers)) : undefined,
      note: zNote.trim() || undefined,
    };

    const nextZones = selectedZoneId
      ? layout.zones.map((z) => (z.id === selectedZoneId ? newZone : z))
      : [...layout.zones, newZone];

    onUpdateLayout({ ...layout, zones: nextZones });
    setShowAddZone(false);
    setSelectedZoneId(newZone.id);
  };

  const deleteZone = (id: string) => {
    if (!onUpdateLayout) return;
    onUpdateLayout({ ...layout, zones: layout.zones.filter((z) => z.id !== id) });
    if (selectedZoneId === id) setSelectedZoneId(null);
    setShowAddZone(false);
  };

  const updateGridSize = (cols: number, rows: number) => {
    if (!onUpdateLayout) return;
    onUpdateLayout({
      ...layout,
      cols: Math.max(12, Math.min(60, cols)),
      rows: Math.max(8, Math.min(40, rows)),
    });
  };

  const cellSize = isModal ? 26 : 30;

  return (
    <div className={`flex flex-col gap-3 ${isModal ? '' : 'h-full overflow-y-auto md:overflow-hidden'}`}>
      {/* Top Lookup / Controls Bar with Back Button (#9) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {onBackToStock && (
            <button
              type="button"
              onClick={onBackToStock}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Stok
            </button>
          )}
          <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Grid3x3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>Peta Grid Gudang</span>
          </div>
          {pendingPlaceArea && editMode && (
            <span className="inline-flex items-center gap-1.5 rounded bg-blue-100 px-2 py-0.5 font-medium text-blue-900 dark:bg-blue-950/70 dark:text-blue-200">
              Klik kotak kosong pada grid untuk meletakkan <strong>Rak {pendingPlaceArea}</strong>
              <button
                type="button"
                onClick={() => setPendingPlaceArea(null)}
                className="rounded hover:bg-blue-200/70 dark:hover:bg-blue-900 cursor-pointer"
                aria-label="Batalkan penempatan"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={testLocInput}
            onChange={(e) => setTestLocInput(e.target.value)}
            placeholder="Cari lokasi (cth: A.1-5, E.1-3)"
            className="h-8 w-44 rounded-md border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          {(testLocInput || targetPart) && (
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
          {editMode && onUpdateLayout && (
            <>
              <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Grid:</span>
                <input
                  type="number"
                  min={12}
                  max={60}
                  value={layout.cols}
                  onChange={(e) => updateGridSize(Number(e.target.value), layout.rows)}
                  className="h-7 w-12 rounded border border-slate-300 bg-white px-1 text-center font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  title="Jumlah kolom grid"
                />
                <span>×</span>
                <input
                  type="number"
                  min={8}
                  max={40}
                  value={layout.rows}
                  onChange={(e) => updateGridSize(layout.cols, Number(e.target.value))}
                  className="h-7 w-12 rounded border border-slate-300 bg-white px-1 text-center font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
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

      {/* Special Target Location Indicator Banner when navigated from Stock (#9) */}
      {targetPart && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>
              Menunjuk lokasi <strong className="font-mono">{targetPart.lokasi || 'Tanpa lokasi'}</strong> untuk{' '}
              <strong className="font-mono">{targetPart.kode}</strong> — {targetPart.namaBarang || 'Tanpa nama'}
            </span>
            {parsedTarget?.area && (
              <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                (Area {parsedTarget.area}
                {parsedTarget.box ? ` · Kotak ${parsedTarget.box}` : ''}
                {parsedTarget.tier ? ` · Tingkat ${parsedTarget.tier}` : ''})
              </span>
            )}
          </div>
          {parsedTarget?.relocationNote && (
            <span className="rounded bg-amber-100 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-950/80 dark:text-amber-300">
              {parsedTarget.relocationNote}
            </span>
          )}
        </div>
      )}

      {/* Main grid + detail inspector + rack list */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-4">
        {/* Left panel: List of existing rack locations for click-to-place (#9) */}
        {!isModal && (
          <div className="flex max-h-60 flex-col gap-2 overflow-hidden rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:max-h-none">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <div>
                <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Daftar Lokasi Rak ({stockLocationAreas.length})
                </h3>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {editMode
                    ? 'Klik lokasi lalu klik grid untuk meletakkan/memindahkan.'
                    : 'Klik lokasi untuk menyorot posisi pada peta.'}
                </p>
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
              {stockLocationAreas.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-slate-400">Belum ada data lokasi.</p>
              ) : (
                stockLocationAreas.map(({ area, count, zone }) => {
                  const isPending = pendingPlaceArea === area;
                  const isHighlighted = parsedTarget?.area?.toUpperCase() === area;
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => {
                        if (editMode && onUpdateLayout) {
                          setPendingPlaceArea(isPending ? null : area);
                          if (zone) setSelectedZoneId(zone.id);
                        } else {
                          setTestLocInput(area);
                          if (zone) setSelectedZoneId(zone.id);
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                        isPending
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : isHighlighted
                            ? 'border-blue-400 bg-blue-50 text-blue-900 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-200'
                            : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold">{area}</span>
                        <span className={`truncate text-[10px] ${isPending ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                          {count.toLocaleString('id-ID')} item
                        </span>
                      </div>
                      {zone ? (
                        <CheckCircle2
                          className={`h-3.5 w-3.5 shrink-0 ${isPending ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`}
                          aria-label="Sudah di peta"
                        />
                      ) : (
                        <span
                          className={`shrink-0 text-[10px] font-medium ${
                            isPending ? 'text-white' : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          Belum
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Interactive Grid Canvas */}
        <div
          className={`overflow-auto rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 ${
            isModal ? 'lg:col-span-3' : 'lg:col-span-2'
          }`}
        >
          <div
            className={`relative mx-auto border bg-slate-50 dark:bg-slate-950 ${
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
          >
            {layout.zones.map((z) => {
              const isMatchedRack =
                hasHighlight &&
                z.kind === 'rack' &&
                (z.rackArea || '').toUpperCase() === parsedTarget?.area?.toUpperCase();
              const isSelected = z.id === selectedZoneId;

              let bgClass = '';
              if (hasHighlight && !isMatchedRack) {
                bgClass =
                  'bg-slate-200/80 text-slate-400 border-slate-300 dark:bg-slate-800/70 dark:text-slate-500 dark:border-slate-700';
              } else if (isMatchedRack) {
                bgClass =
                  'bg-blue-600 text-white border-blue-800 ring-4 ring-blue-500/35 z-20 dark:bg-blue-500 dark:border-blue-300';
              } else if (z.kind === 'room') {
                bgClass =
                  'bg-slate-200 text-slate-800 border-slate-400 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600';
              } else if (z.kind === 'door') {
                bgClass =
                  'bg-amber-200/90 text-amber-950 border-amber-500 dark:bg-amber-900/70 dark:text-amber-100 dark:border-amber-600';
              } else if (z.kind === 'aisle') {
                bgClass =
                  'bg-slate-100/70 text-slate-400 border-dashed border-slate-300 dark:bg-slate-900/50 dark:text-slate-600 dark:border-slate-700';
              } else {
                bgClass =
                  'bg-emerald-100 text-emerald-950 border-emerald-500 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700 dark:hover:bg-emerald-900/80';
              }

              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (editMode && onUpdateLayout && !pendingPlaceArea) openEditZone(z);
                    else setSelectedZoneId(z.id);
                  }}
                  title={`${z.label}${z.rackArea ? ` (Area ${z.rackArea})` : ''}${z.note ? ` — ${z.note}` : ''}`}
                  style={{
                    left: z.x * cellSize,
                    top: z.y * cellSize,
                    width: z.w * cellSize,
                    height: z.h * cellSize,
                  }}
                  className={`absolute flex flex-col items-center justify-center overflow-hidden rounded-sm border px-1 text-center leading-tight transition-all duration-150 cursor-pointer ${bgClass} ${
                    isSelected && !isMatchedRack ? 'ring-2 ring-blue-500' : ''
                  }`}
                >
                  <span className="truncate w-full text-[10px] font-semibold">{z.label}</span>
                  {z.kind === 'rack' && z.boxes && z.tiers && z.h >= 1 && (
                    <span className="text-[9px] opacity-75">
                      {z.boxes}K×{z.tiers}T
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs border border-blue-800 bg-blue-600" />
              Lokasi Part Aktif
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs border border-emerald-500 bg-emerald-100 dark:bg-emerald-950" />
              Lemari / Rak
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs border border-slate-400 bg-slate-200 dark:bg-slate-800" />
              Ruangan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-xs border border-amber-500 bg-amber-200 dark:bg-amber-900" />
              Pintu
            </span>
            {editMode && <span>· Klik kotak kosong untuk menambah zona baru</span>}
          </div>
        </div>

        {/* Right panel: Box × Tier cabinet cross-section / Zone detail */}
        <div className="flex flex-col gap-3 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          {!activeZone ? (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              <MapPin className="mb-2 h-6 w-6 opacity-40" />
              <p className="font-medium text-slate-700 dark:text-slate-200">
                {hasHighlight
                  ? `Area rak "${parsedTarget?.area}" belum digambar di peta.`
                  : 'Pilih lemari/zona pada grid'}
              </p>
              <p className="mt-1">
                {hasHighlight
                  ? 'Aktifkan Mode Edit lalu pilih lokasi di daftar kiri untuk menempatkannya.'
                  : 'Detail kotak dan tingkat (1–8 kotak × 1–10 tingkat) akan tampil di sini.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeZone.label}
                  </h3>
                  <p className="text-slate-500 dark:text-slate-400">
                    {ZONE_KIND_LABELS[activeZone.kind]}
                    {activeZone.rackArea ? ` · Kode Area ${activeZone.rackArea}` : ''}
                    {` · ${activeZone.w}×${activeZone.h} kotak`}
                  </p>
                </div>
                {editMode && onUpdateLayout && (
                  <IconBtn size="sm" tooltip="Edit zona ini" onClick={() => openEditZone(activeZone)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </IconBtn>
                )}
              </div>

              {activeZone.note && (
                <p className="rounded bg-slate-50 p-2.5 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                  {activeZone.note}
                </p>
              )}

              {activeZone.kind === 'rack' && activeZone.boxes && activeZone.tiers && (
                <div>
                  <div className="mb-2 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                    <span className="font-medium">Tampak Depan Lemari (Kotak × Tingkat)</span>
                    {parsedTarget && parsedTarget.area === activeZone.rackArea && (
                      <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">
                        {parsedTarget.box ? `K${parsedTarget.box}` : ''}{parsedTarget.tier ? `-T${parsedTarget.tier}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {Array.from({ length: activeZone.tiers }, (_, tIdx) => {
                      const tierNum = activeZone.tiers! - tIdx;
                      return (
                        <div key={tierNum} className="flex items-center gap-1">
                          <span className="w-6 shrink-0 text-right font-mono text-[10px] text-slate-400">
                            T{tierNum}
                          </span>
                          <div
                            className="grid flex-1 gap-1"
                            style={{ gridTemplateColumns: `repeat(${activeZone.boxes}, minmax(0, 1fr))` }}
                          >
                            {Array.from({ length: activeZone.boxes! }, (_, bIdx) => {
                              const boxNum = bIdx + 1;
                              const isTargetArea =
                                parsedTarget?.area?.toUpperCase() === (activeZone.rackArea || '').toUpperCase();
                              const isExactCell =
                                isTargetArea &&
                                (parsedTarget?.box === boxNum || parsedTarget?.box === null) &&
                                (parsedTarget?.tier === tierNum || parsedTarget?.tier === null);
                              return (
                                <div
                                  key={boxNum}
                                  className={`flex h-7 items-center justify-center rounded border font-mono text-[10px] font-medium ${
                                    isExactCell
                                      ? 'border-blue-700 bg-blue-600 text-white shadow-sm'
                                      : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                  }`}
                                >
                                  {activeZone.rackArea}.{boxNum}-{tierNum}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {parsedTarget?.suffix && (
                    <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">
                      Keterangan tambahan lokasi: <strong>{parsedTarget.suffix}</strong>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add/Edit Zone Form Modal */}
      {showAddZone && editMode && onUpdateLayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {selectedZoneId ? 'Edit Zona Gudang' : 'Tambah Zona Gudang'}
              </h3>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowAddZone(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>
            <form onSubmit={saveZone} className="space-y-3 p-4 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Jenis Zona</span>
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
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Kode Area (A/B/III)</span>
                    <input
                      value={zArea}
                      onChange={(e) => setZArea(e.target.value)}
                      placeholder="cth: A"
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                )}
              </div>

              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Label / Nama</span>
                <input
                  value={zLabel}
                  onChange={(e) => setZLabel(e.target.value)}
                  placeholder="cth: Ruang Penjaga Gudang / Lemari A"
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-4 gap-2">
                <label className="block">
                  <span className="mb-1 block text-slate-600 dark:text-slate-400">Kolom X</span>
                  <input
                    type="number"
                    min={0}
                    max={layout.cols - 1}
                    value={zX}
                    onChange={(e) => setZX(Number(e.target.value))}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-slate-600 dark:text-slate-400">Baris Y</span>
                  <input
                    type="number"
                    min={0}
                    max={layout.rows - 1}
                    value={zY}
                    onChange={(e) => setZY(Number(e.target.value))}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-slate-600 dark:text-slate-400">Lebar</span>
                  <input
                    type="number"
                    min={1}
                    max={layout.cols}
                    value={zW}
                    onChange={(e) => setZW(Number(e.target.value))}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-slate-600 dark:text-slate-400">Tinggi</span>
                  <input
                    type="number"
                    min={1}
                    max={layout.rows}
                    value={zH}
                    onChange={(e) => setZH(Number(e.target.value))}
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>

              {zKind === 'rack' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-slate-600 dark:text-slate-400">Jml Kotak (1–8)</span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={zBoxes}
                      onChange={(e) => setZBoxes(Number(e.target.value))}
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-slate-600 dark:text-slate-400">Jml Tingkat (1–10)</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={zTiers}
                      onChange={(e) => setZTiers(Number(e.target.value))}
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
              )}

              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Keterangan</span>
                <input
                  value={zNote}
                  onChange={(e) => setZNote(e.target.value)}
                  className="h-8 w-full rounded border border-slate-300 bg-white px-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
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
