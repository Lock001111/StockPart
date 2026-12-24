import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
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
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  EMPTY_COLUMN_FILTERS,
  SEED_VERSION,
  SETTINGS_VERSION,
} from './constants/defaults';
import { DimensionFinderView } from './components/DimensionFinderView';
import { IconBtn } from './components/IconBtn';
import { ImportExportModal } from './components/ImportExportModal';
import { MachinesView } from './components/MachinesView';
import { PartEditModal } from './components/PartEditModal';
import { SettingsView } from './components/SettingsView';
import { StockView } from './components/StockView';
import { SyncModal } from './components/SyncModal';
import { WarehouseMapView } from './components/WarehouseMapView';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  deleteDimensionRef,
  deleteMachineByCode,
  deletePartById,
  loadAllDimensionRefs,
  loadAllMachines,
  loadAllParts,
  loadMeta,
  replaceFullDataset,
  saveMeta,
  upsertDimensionRef,
  upsertMachine,
  upsertPart,
} from './lib/db';
import { isValidPartCodeFormat } from './lib/codeParser';
import { filterAndSortParts } from './lib/searchEngine';
import { loadSeedFromCsv } from './lib/seedLoader';
import type {
  AppMeta,
  AppSettings,
  AppView,
  ImportDiffSummary,
  Machine,
  SavedDimensionRef,
  SearchOptions,
  SortDir,
  SortField,
  SparePart,
} from './types';

const SETTINGS_KEY = 'gp_settings_v1';
const SETTINGS_VERSION_KEY = 'gp_settings_version';

function loadSavedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const savedVer = Number(localStorage.getItem(SETTINGS_VERSION_KEY) || '1');
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const needsV2Migration = savedVer < SETTINGS_VERSION;

    // Migrate v1 dimension types to include autoCalcMode & autoParamKey (Lip Seal/Oil Seal/Bearing -> 'none')
    const migratedDimTypes =
      Array.isArray(parsed.dimensionTypes) && parsed.dimensionTypes.length > 0
        ? parsed.dimensionTypes.map((dt) => {
            if (dt.autoCalcMode !== undefined) return dt;
            const isOring = dt.id === 'oring' || dt.template === 'torus';
            return {
              ...dt,
              autoCalcMode: (isOring ? 'torus' : 'none') as 'none' | 'torus',
              autoParamKey: isOring ? 'OD' : null,
            };
          })
        : DEFAULT_SETTINGS.dimensionTypes;

    const nextSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      // Upgrade v1 background-heavy color rules to clean source-matched font colors
      colorRules:
        !needsV2Migration && Array.isArray(parsed.colorRules) && parsed.colorRules.length > 0
          ? parsed.colorRules
          : DEFAULT_SETTINGS.colorRules,
      warehouseLayout: parsed.warehouseLayout?.zones?.length
        ? parsed.warehouseLayout
        : DEFAULT_SETTINGS.warehouseLayout,
      dimensionTypes: migratedDimTypes,
    };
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

  // Search, sort, pagination
  const [searchOptions, setSearchOptions] = useState<SearchOptions>({
    query: '',
    engineMode: 'smart',
    matchMode: 'and',
    includeHashtags: true,
    includeNotes: true,
    activePartTypeId: settings.dimensionTypes[0]?.id || 'lip_seal',
    columnFilters: { ...EMPTY_COLUMN_FILTERS },
  });
  const deferredSearchOptions = useDeferredValue(searchOptions);
  const [sortField, setSortField] = useState<SortField>('kode');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [pageSize, setPageSize] = useState<number>(settings.defaultPageSize || 50);
  const [page, setPage] = useState<number>(1);
  const [machineInitialSearch, setMachineInitialSearch] = useState('');

  // Modals & cross-view target state
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);
  const [partModalOpen, setPartModalOpen] = useState(false);
  const [warehouseTargetPart, setWarehouseTargetPart] = useState<SparePart | null>(null);
  const [warehouseReturnToStock, setWarehouseReturnToStock] = useState(false);
  const [ioModalOpen, setIoModalOpen] = useState(false);
  const [ioTab, setIoTab] = useState<'export' | 'import'>('export');
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'part'; item: SparePart } | { kind: 'machine'; code: string } | null
  >(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [toast, setToast] = useState('');

  const pwa = usePWAInstall();

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? '' : cur));
    }, 2800);
  }, []);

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

  // Boot offline dataset from IndexedDB (or auto-parse trimmed CSV seed once)
  const bootData = useCallback(async (forceReset = false) => {
    setLoading(true);
    setLoadError('');
    try {
      if (!forceReset) {
        const [storedParts, storedMachines, storedRefs, storedMeta] = await Promise.all([
          loadAllParts(),
          loadAllMachines(),
          loadAllDimensionRefs(),
          loadMeta(),
        ]);
        if (storedParts.length > 0) {
          setParts(storedParts);
          setMachines(storedMachines);
          setDimensionRefs(storedRefs);
          if (storedMeta) setMeta(storedMeta);
          setLoading(false);
          return;
        }
      }

      const seed = await loadSeedFromCsv();
      await replaceFullDataset(seed.parts, seed.machines, [], seed.meta);
      setParts(seed.parts);
      setMachines(seed.machines);
      setDimensionRefs([]);
      setMeta(seed.meta);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Gagal memuat data inventaris offline.');
    } finally {
      setLoading(false);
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

  // Separate valid-format codes from invalid-format codes (#3)
  const { validParts, invalidParts } = useMemo(() => {
    const valid: SparePart[] = [];
    const invalid: { part: SparePart; reason: string }[] = [];
    for (const p of parts) {
      const check = isValidPartCodeFormat(p.kode);
      if (check.valid) valid.push(p);
      else invalid.push({ part: p, reason: check.reason || 'Format tidak valid' });
    }
    return { validParts: valid, invalidParts: invalid };
  }, [parts]);

  const filteredParts = useMemo(
    () =>
      filterAndSortParts(
        validParts,
        machineMap,
        deferredSearchOptions,
        sortField,
        sortDir,
        settings.dimensionTypes,
      ),
    [validParts, machineMap, deferredSearchOptions, sortField, sortDir, settings.dimensionTypes],
  );

  const handleChangeSearchOptions = useCallback((patch: Partial<SearchOptions>) => {
    setSearchOptions((prev) => ({ ...prev, ...patch }));
    setPage(1);
  }, []);

  const handleToggleSort = useCallback((field: SortField) => {
    setSortField((prev) => {
      if (prev === field) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prev;
      }
      setSortDir('asc');
      return field;
    });
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Part CRUD
  const handleSavePart = async (part: SparePart, autoMachine?: Machine) => {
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
    notify(`Sparepart ${part.kode} disimpan.`);
  };

  const handleQuickAddNote = async (part: SparePart, noteText: string) => {
    const updated: SparePart = {
      ...part,
      notes: [
        ...part.notes,
        { id: `n_${Date.now()}`, text: noteText, createdAt: new Date().toISOString() },
      ],
      updatedAt: new Date().toISOString(),
    };
    await upsertPart(updated);
    setParts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    notify('Catatan ditambahkan.');
  };

  const handleQuickDeleteNote = async (part: SparePart, noteId: string) => {
    const updated: SparePart = {
      ...part,
      notes: part.notes.filter((n) => n.id !== noteId),
      updatedAt: new Date().toISOString(),
    };
    await upsertPart(updated);
    setParts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    notify('Catatan dihapus.');
  };

  // Machine CRUD
  const handleSaveMachine = async (machine: Machine) => {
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
  };

  // Confirmed deletion
  const executeDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'part') {
      await deletePartById(confirmDelete.item.id);
      setParts((prev) => prev.filter((p) => p.id !== confirmDelete.item.id));
      notify(`Sparepart ${confirmDelete.item.kode} dihapus.`);
    } else {
      await deleteMachineByCode(confirmDelete.code);
      setMachines((prev) => prev.filter((m) => m.code !== confirmDelete.code));
      notify(`Mesin ${confirmDelete.code} dihapus.`);
    }
    setConfirmDelete(null);
  };

  // Dimension Reference Archive (auto-saved offline)
  const handleSaveDimRef = async (ref: SavedDimensionRef) => {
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
  };

  const handleDeleteDimRef = async (id: string) => {
    await deleteDimensionRef(id);
    setDimensionRefs((prev) => prev.filter((r) => r.id !== id));
    notify('Arsip dimensi dihapus.');
  };

  // Import & Sync commits
  const handleCommitImport = async (summary: ImportDiffSummary) => {
    const nextMeta: AppMeta = {
      ...meta,
      lastBulkUpdateAt: new Date().toISOString(),
      lastSourceFile: summary.sourceLabel,
      totalRowsAtLastUpdate: summary.mergedParts.length,
    };
    await replaceFullDataset(
      summary.mergedParts,
      summary.mergedMachines,
      summary.mergedDimensionRefs,
      nextMeta,
    );
    setParts(summary.mergedParts);
    setMachines(summary.mergedMachines);
    setDimensionRefs(summary.mergedDimensionRefs);
    setMeta(nextMeta);
    setPage(1);
    notify(`Data diperbarui dari ${summary.sourceLabel}.`);
  };

  const handleApplySyncDiff = async (
    summary: ImportDiffSummary,
    incomingSettings?: Partial<AppSettings>,
  ) => {
    const nextMeta: AppMeta = {
      ...meta,
      lastSyncAt: new Date().toISOString(),
      lastBulkUpdateAt: new Date().toISOString(),
      totalRowsAtLastUpdate: summary.mergedParts.length,
    };
    await replaceFullDataset(
      summary.mergedParts,
      summary.mergedMachines,
      summary.mergedDimensionRefs,
      nextMeta,
    );
    setParts(summary.mergedParts);
    setMachines(summary.mergedMachines);
    setDimensionRefs(summary.mergedDimensionRefs);
    setMeta(nextMeta);
    if (incomingSettings) {
      setSettings((prev) => ({
        ...prev,
        ...incomingSettings,
      }));
    }
    notify('Sinkronisasi lokal berhasil diterapkan.');
  };

  const cycleTheme = () => {
    const next = settings.themeMode === 'system' ? 'light' : settings.themeMode === 'light' ? 'dark' : 'system';
    handleUpdateSettings({ themeMode: next });
    notify(`Tema: ${next === 'system' ? 'Ikuti Sistem' : next === 'light' ? 'Terang' : 'Gelap'}`);
  };

  const navItems: { id: AppView; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'stock', label: 'Stok', icon: Boxes },
    { id: 'machines', label: 'Mesin', icon: Cpu },
    { id: 'warehouse', label: 'Peta', icon: Grid3x3 },
    { id: 'dimensions', label: 'Dimensi', icon: Compass },
    { id: 'settings', label: 'Setelan', icon: Settings },
  ];

  return (
    <div className="flex h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* Compact 3-zone top bar */}
      <header className="sticky top-0 z-30 flex h-13 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 md:gap-8 md:px-5">
        {/* Zone 1: Single-line wordmark */}
        <button
          type="button"
          onClick={() => setView('stock')}
          className="font-display whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-slate-900 dark:text-white cursor-pointer"
        >
          GudangPart
        </button>

        {/* Zone 2: Desktop single-line nav links */}
        <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
          {navItems.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-3.5 transition-colors cursor-pointer ${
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

      {/* Main Content Viewport */}
      <main className="min-h-0 flex-1 overflow-hidden p-2.5 md:p-4">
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
            onChangePageSize={setPageSize}
            page={page}
            onChangePage={setPage}
            editMode={editMode}
            isDark={isDark}
            lastBulkUpdateAt={meta.lastBulkUpdateAt}
            showColumnFilters={settings.showColumnFilters}
            onToggleColumnFilters={() =>
              handleUpdateSettings({ showColumnFilters: !settings.showColumnFilters })
            }
            onCheckLocation={(part) => {
              setWarehouseTargetPart(part);
              setWarehouseReturnToStock(true);
              setView('warehouse');
            }}
            onAddPart={() => {
              setEditingPart(null);
              setPartModalOpen(true);
            }}
            onEditPart={(part) => {
              setEditingPart(part);
              setPartModalOpen(true);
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
          />
        ) : view === 'machines' ? (
          <MachinesView
            machines={machines}
            parts={parts}
            editMode={editMode}
            initialSearch={machineInitialSearch}
            onSaveMachine={handleSaveMachine}
            onDeleteMachine={(code) => setConfirmDelete({ kind: 'machine', code })}
            onViewMachineParts={(code) => {
              setSearchOptions((prev) => ({
                ...prev,
                query: '',
                columnFilters: { ...EMPTY_COLUMN_FILTERS, machineCode: code },
              }));
              setPage(1);
              setView('stock');
            }}
          />
        ) : view === 'warehouse' ? (
          <WarehouseMapView
            layout={settings.warehouseLayout}
            editMode={editMode}
            allParts={parts}
            targetPart={warehouseTargetPart}
            onClearTarget={() => setWarehouseTargetPart(null)}
            onBackToStock={
              warehouseReturnToStock
                ? () => {
                    setWarehouseReturnToStock(false);
                    setView('stock');
                  }
                : undefined
            }
            onUpdateLayout={(next) => {
              handleUpdateSettings({ warehouseLayout: next });
              notify('Layout peta gudang disimpan.');
            }}
          />
        ) : view === 'dimensions' ? (
          <DimensionFinderView
            dimensionTypes={settings.dimensionTypes}
            savedRefs={dimensionRefs}
            isDark={isDark}
            isOnline={pwa.isOnline}
            onSaveRef={handleSaveDimRef}
            onDeleteRef={handleDeleteDimRef}
            onUpdateDimensionTypes={(next) => {
              handleUpdateSettings({ dimensionTypes: next });
            }}
            onSearchInStock={(partTypeId, tupleQuery) => {
              setSearchOptions((prev) => ({
                ...prev,
                engineMode: 'defined',
                activePartTypeId: partTypeId,
                query: tupleQuery.replace(/x/g, ' x '),
                columnFilters: { ...EMPTY_COLUMN_FILTERS },
              }));
              setPage(1);
              setView('stock');
            }}
          />
        ) : (
          <SettingsView
            settings={settings}
            meta={meta}
            editMode={editMode}
            totalParts={parts.length}
            totalMachines={machines.length}
            totalRefs={dimensionRefs.length}
            pwaState={pwa}
            onUpdateSettings={handleUpdateSettings}
            onResetFromSeed={async () => {
              await bootData(true);
              notify('Data dikembalikan ke CSV awal.');
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (Thumb Zone) */}
      <nav
        aria-label="Navigasi utama"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 pb-safe backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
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
        machines={machines}
        colorRules={settings.colorRules}
        onClose={() => setPartModalOpen(false)}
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
        colorRules={settings.colorRules}
        lastUpdatedAt={meta.lastBulkUpdateAt}
        onClose={() => setIoModalOpen(false)}
        onCommitImport={handleCommitImport}
      />

      {/* Local Offline P2P WebRTC Sync Modal */}
      <SyncModal
        open={syncModalOpen}
        parts={parts}
        machines={machines}
        dimensionRefs={dimensionRefs}
        settings={settings}
        meta={meta}
        onClose={() => setSyncModalOpen(false)}
        onApplySyncDiff={handleApplySyncDiff}
      />

      {/* In-app Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Konfirmasi Hapus
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              {confirmDelete.kind === 'part'
                ? `Hapus sparepart ${confirmDelete.item.kode} (${confirmDelete.item.namaBarang || 'tanpa nama'})?`
                : `Hapus kode mesin ${confirmDelete.code}?`}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeDelete}
                className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iOS Safari Install Guide */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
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
    </div>
  );
}
