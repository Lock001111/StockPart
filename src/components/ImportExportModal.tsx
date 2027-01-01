import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import {
  formatSaldoId,
  formatTimestampId,
  getAdaptiveRuleTextColor,
  isLightSwatch,
  normalizeHex6,
} from '../constants/defaults';
import { extractDisplayPartCode } from '../lib/codeParser';
import { computeImportDiff } from '../lib/diffEngine';
import {
  exportToExcel,
  exportToPdf,
  matchColorKeyFromFontHex,
  parseImportFile,
} from '../lib/excelPdf';
import type {
  ColorRule,
  ImportColorAuditRow,
  ImportDiffSummary,
  Machine,
  PartOverride,
  SavedDimensionRef,
  SparePart,
} from '../types';
import { ColorInspectorPanel } from './ColorInspectorPanel';
import { IconBtn } from './IconBtn';

interface ImportExportModalProps {
  open: boolean;
  initialTab: 'export' | 'import';
  allParts: SparePart[];
  filteredParts: SparePart[];
  machines: Machine[];
  dimensionRefs: SavedDimensionRef[];
  partOverrides: PartOverride[];
  colorRules: ColorRule[];
  isDark?: boolean;
  lastUpdatedAt: string;
  onClose: () => void;
  onCommitImport: (summary: ImportDiffSummary) => Promise<void>;
  onUpdateColorRules?: (rules: ColorRule[]) => void;
}

function applyHexOverridesToRules(
  baseRules: ColorRule[],
  overrides: Record<string, string>,
): ColorRule[] {
  const normalizedEntries = Object.entries(overrides)
    .map(([rawHex, ruleKey]) => [normalizeHex6(rawHex), ruleKey] as const)
    .filter((pair): pair is [string, string] => Boolean(pair[0]));
  if (normalizedEntries.length === 0) return baseRules;
  const overrideHexSet = new Set(normalizedEntries.map(([h]) => h));
  const addByRule = new Map<string, string[]>();
  for (const [hex, ruleKey] of normalizedEntries) {
    const arr = addByRule.get(ruleKey) || [];
    arr.push(hex);
    addByRule.set(ruleKey, arr);
  }
  return baseRules.map((rule) => {
    const kept = (rule.matchHexes || []).filter((h) => !overrideHexSet.has(h.toUpperCase()));
    const added = addByRule.get(rule.key) || [];
    return {
      ...rule,
      matchHexes: Array.from(new Set([...kept, ...added])),
    };
  });
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  open,
  initialTab,
  allParts,
  filteredParts,
  machines,
  dimensionRefs,
  partOverrides,
  colorRules,
  isDark = false,
  lastUpdatedAt,
  onClose,
  onCommitImport,
  onUpdateColorRules,
}) => {
  const [tab, setTab] = useState<'export' | 'import'>(initialTab);
  const [scope, setScope] = useState<'filtered' | 'all'>('filtered');
  const [previewSheet, setPreviewSheet] = useState<'stock' | 'machines' | 'pdf'>('stock');
  const [includeParts, setIncludeParts] = useState(true);
  const [includeMachines, setIncludeMachines] = useState(true);
  const [reportTitle, setReportTitle] = useState('Laporan Stok Sparepart Gudang');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Import state
  const [importMode, setImportMode] = useState<'update' | 'replace'>('update');
  const [preserveNotes, setPreserveNotes] = useState(true);
  const [removeMissingOnUpdate, setRemoveMissingOnUpdate] = useState(false);
  const [diffSummary, setDiffSummary] = useState<ImportDiffSummary | null>(null);
  const [parsedCache, setParsedCache] = useState<{
    sourceLabel: string;
    parts: SparePart[];
    machines: Machine[];
    colorAuditRows?: ImportColorAuditRow[];
  } | null>(null);
  const [hexOverrides, setHexOverrides] = useState<Record<string, string>>({});
  const [overrideChoices, setOverrideChoices] = useState<Record<string, boolean>>({});
  const [diffFilter, setDiffFilter] = useState<
    'all' | 'added' | 'modified' | 'removed' | 'machines_added'
  >('all');
  const [errorMsg, setErrorMsg] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setStatusMsg('');
      setErrorMsg('');
      setDiffSummary(null);
      setParsedCache(null);
      setHexOverrides({});
      setOverrideChoices({});
      setDiffFilter('all');
    } else {
      setParsedCache(null);
      setHexOverrides({});
    }
  }, [open, initialTab]);

  const exportParts = scope === 'filtered' ? filteredParts : allParts;
  const colorMap = useMemo(() => new Map(colorRules.map((c) => [c.key, c])), [colorRules]);
  const machineMap = useMemo(() => new Map(machines.map((m) => [m.code, m])), [machines]);
  const previewRows = useMemo(() => exportParts.slice(0, 12), [exportParts]);

  const detectedColorStats = useMemo(() => {
    if (!diffSummary) return [];
    const counts = new Map<string, number>();
    for (const p of diffSummary.mergedParts) {
      counts.set(p.colorKey, (counts.get(p.colorKey) || 0) + 1);
    }
    return colorRules
      .map((cr) => ({ rule: cr, count: counts.get(cr.key) || 0 }))
      .filter((x) => x.count > 0);
  }, [diffSummary, colorRules]);

  if (!open) return null;

  const handleExportExcel = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      await exportToExcel({
        parts: exportParts,
        machines,
        colorRules,
        lastUpdatedAt,
        title: reportTitle,
        includeParts,
        includeMachines,
      });
      setStatusMsg(`File Excel (.xlsx) berhasil dibuat (${exportParts.length.toLocaleString('id-ID')} baris).`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal membuat file Excel.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPdf = () => {
    setBusy(true);
    setErrorMsg('');
    try {
      exportToPdf({
        parts: exportParts,
        machines,
        colorRules,
        lastUpdatedAt,
        title: reportTitle,
        includeParts,
        includeMachines,
      });
      setStatusMsg(`File PDF berhasil dibuat (${exportParts.length.toLocaleString('id-ID')} baris).`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal membuat file PDF.');
    } finally {
      setBusy(false);
    }
  };

  const recomputeDiff = (
    parsed: { sourceLabel: string; parts: SparePart[]; machines: Machine[] },
    nextChoices: Record<string, boolean>,
    nextMode: 'update' | 'replace' = importMode,
    nextPreserve = preserveNotes,
    nextRemoveMissing = removeMissingOnUpdate,
  ) => {
    const summary = computeImportDiff({
      mode: nextMode,
      sourceLabel: parsed.sourceLabel,
      currentParts: allParts,
      incomingParts: parsed.parts,
      currentMachines: machines,
      incomingMachines: parsed.machines,
      currentDimRefs: dimensionRefs,
      partOverrides,
      overrideChoices: nextChoices,
      preserveLocalAnnotationsOnUpdate: nextPreserve,
      removeMissingPartsOnUpdate: nextRemoveMissing,
    });
    setDiffSummary(summary);
  };

  const handleFilePick = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setErrorMsg('');
    setDiffSummary(null);
    setHexOverrides({});
    try {
      const parsed = await parseImportFile(file, colorRules);
      const initialChoices: Record<string, boolean> = {};
      for (const ov of partOverrides) initialChoices[ov.originalKode] = true;
      const nextCache = {
        sourceLabel: parsed.sourceLabel,
        parts: parsed.parts,
        machines: parsed.machines,
        colorAuditRows: parsed.colorAuditRows,
      };
      setParsedCache(nextCache);
      setOverrideChoices(initialChoices);
      recomputeDiff(
        { sourceLabel: parsed.sourceLabel, parts: parsed.parts, machines: parsed.machines },
        initialChoices,
        importMode,
        preserveNotes,
        removeMissingOnUpdate,
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal membaca file impor.');
    } finally {
      setBusy(false);
    }
  };

  const handleOverrideHex = (hex6: string, ruleKey: string) => {
    const clean = normalizeHex6(hex6);
    if (!clean || !parsedCache?.colorAuditRows) return;
    const nextOverrides = { ...hexOverrides, [clean]: ruleKey };
    setHexOverrides(nextOverrides);

    const effectiveRules = applyHexOverridesToRules(colorRules, nextOverrides);
    const nextParts = [...parsedCache.parts];
    const nextAuditRows = parsedCache.colorAuditRows.map((row) => {
      if (!row.resolvedHex || row.resolvedSourceCol === 'default' || row.resolvedSourceCol === 'status-col') {
        return row;
      }
      const nextKey = matchColorKeyFromFontHex(row.resolvedHex, effectiveRules, true) || 'empty';
      if (nextKey !== row.colorKey && nextParts[row.rowIndex]) {
        nextParts[row.rowIndex] = { ...nextParts[row.rowIndex], colorKey: nextKey };
      }
      return nextKey !== row.colorKey ? { ...row, colorKey: nextKey } : row;
    });

    const nextCache = {
      ...parsedCache,
      parts: nextParts,
      colorAuditRows: nextAuditRows,
    };
    setParsedCache(nextCache);
    recomputeDiff(
      { sourceLabel: nextCache.sourceLabel, parts: nextCache.parts, machines: nextCache.machines },
      overrideChoices,
      importMode,
      preserveNotes,
      removeMissingOnUpdate,
    );
  };

  const handleSaveMappingsToSettings = (overrides: Record<string, string>) => {
    if (!onUpdateColorRules) return;
    const nextRules = applyHexOverridesToRules(colorRules, overrides);
    onUpdateColorRules(nextRules);
    setHexOverrides({});
  };

  const handleToggleOverrideChoice = (origKode: string, nextVal: boolean) => {
    const nextChoices = { ...overrideChoices, [origKode]: nextVal };
    setOverrideChoices(nextChoices);
    if (parsedCache) recomputeDiff(parsedCache, nextChoices);
  };

  const handleToggleAllOverrides = (nextVal: boolean) => {
    if (!diffSummary) return;
    const nextChoices: Record<string, boolean> = { ...overrideChoices };
    for (const m of diffSummary.overrideMatches || []) nextChoices[m.originalKode] = nextVal;
    setOverrideChoices(nextChoices);
    if (parsedCache) recomputeDiff(parsedCache, nextChoices);
  };

  const handleConfirmImport = async () => {
    if (!diffSummary) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await onCommitImport(diffSummary);
      setStatusMsg(
        `Impor "${diffSummary.sourceLabel}" selesai (${diffSummary.mode === 'update' ? 'Update' : 'Replace'}).`,
      );
      setDiffSummary(null);
      setParsedCache(null);
      setHexOverrides({});
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal menyimpan hasil impor.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Impor dan Ekspor Dokumen"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-xs sm:p-3"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800 sm:px-5 sm:py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Impor & Ekspor Dokumen
            </h2>
            <div className="flex flex-wrap rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTab('export')}
                className={`rounded px-3 py-1 font-medium cursor-pointer ${
                  tab === 'export'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Ekspor & Pratinjau
              </button>
              <button
                type="button"
                onClick={() => setTab('import')}
                className={`rounded px-3 py-1 font-medium cursor-pointer ${
                  tab === 'import'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Impor (Update / Replace)
              </button>
            </div>
          </div>
          <IconBtn size="sm" tooltip="Tutup" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconBtn>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 text-xs sm:p-5">
          {errorMsg && (
            <div className="mb-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="mb-3 flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {tab === 'export' ? (
            <div className="space-y-4">
              {/* Controls */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <label className="block md:col-span-2">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                    Judul Header Laporan
                  </span>
                  <input
                    value={reportTitle}
                    onChange={(e) => setReportTitle(e.target.value)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Cakupan Data</span>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as 'filtered' | 'all')}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="filtered">
                      Hasil Filter Saat Ini ({filteredParts.length.toLocaleString('id-ID')})
                    </option>
                    <option value="all">
                      Semua Data ({allParts.length.toLocaleString('id-ID')})
                    </option>
                  </select>
                </label>
                <div className="flex flex-col justify-end gap-1">
                  <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={includeParts}
                      onChange={(e) => setIncludeParts(e.target.checked)}
                    />
                    <span>Sheet Stock Barang</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={includeMachines}
                      onChange={(e) => setIncludeMachines(e.target.checked)}
                    />
                    <span>Sheet Daftar Mesin</span>
                  </label>
                </div>
              </div>

              {/* Preview Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
                <div className="flex flex-wrap gap-1.5 sm:gap-2">
                  {(
                    [
                      ['stock', 'Pratinjau Sheet Stock'],
                      ['machines', 'Pratinjau Daftar Mesin'],
                      ['pdf', 'Pratinjau Halaman PDF'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setPreviewSheet(k)}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                        previewSheet === k
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-500">
                  Menampilkan sampel {Math.min(12, exportParts.length)} dari {exportParts.length.toLocaleString('id-ID')} baris
                </span>
              </div>

              {/* Visual preview frame */}
              <div className="overflow-auto rounded-lg border border-slate-300 bg-white shadow-inner dark:border-slate-700">
                {previewSheet === 'pdf' && (
                  <div className="bg-slate-900 px-4 py-2.5 text-white">
                    <div className="text-sm font-bold">{reportTitle} — Stock Barang</div>
                    <div className="text-[10px] opacity-80">
                      Update Data Terakhir: {formatTimestampId(lastUpdatedAt)} · Dicetak: {formatTimestampId(new Date().toISOString())}
                    </div>
                  </div>
                )}

                {previewSheet === 'machines' ? (
                  <table className="w-full border-collapse text-[11px] text-slate-900">
                    <thead>
                      <tr className="bg-blue-700 text-white">
                        <th className="border border-slate-300 px-2 py-1.5 text-left">KODE MESIN</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">NAMA MESIN</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">LOKASI GEDUNG</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">HASHTAG</th>
                      </tr>
                    </thead>
                    <tbody>
                      {machines.slice(0, 10).map((m, idx) => (
                        <tr key={m.code} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                          <td className="border border-slate-300 px-2 py-1 font-mono font-semibold">{m.code}</td>
                          <td className="border border-slate-300 px-2 py-1">{m.name}</td>
                          <td className="border border-slate-300 px-2 py-1">{m.location || '-'}</td>
                          <td className="border border-slate-300 px-2 py-1">{m.hashtags.map((h) => `#${h}`).join(' ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      {previewSheet === 'stock' && (
                        <tr className="bg-slate-900 text-white">
                          <th colSpan={8} className="px-3 py-1.5 text-left font-semibold">
                            {reportTitle} — Update Terakhir: {formatTimestampId(lastUpdatedAt)}
                          </th>
                        </tr>
                      )}
                      <tr className="bg-blue-700 text-white">
                        <th className="border border-slate-300 px-2 py-1.5 text-left">KODE</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">MESIN</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">GEDUNG</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">NAMA BARANG</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-center">SAT</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-right">SALDO</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">LOKASI RAK</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">STATUS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((p) => {
                        const cr = colorMap.get(p.colorKey);
                        const m = machineMap.get(p.machineCode);
                        return (
                          <tr
                            key={p.id}
                            style={{
                              backgroundColor: cr ? `#${cr.excelBgHex}` : '#FFFFFF',
                              color: cr ? `#${cr.excelTextHex}` : '#0F172A',
                            }}
                          >
                            <td className="border border-slate-300 px-2 py-1 font-mono font-semibold" title={p.kode}>
                              {extractDisplayPartCode(p.kode)}
                            </td>
                            <td className="border border-slate-300 px-2 py-1 font-mono">{p.machineCode}</td>
                            <td className="border border-slate-300 px-2 py-1">{m?.location || '-'}</td>
                            <td className="border border-slate-300 px-2 py-1">{p.namaBarang || '-'}</td>
                            <td className="border border-slate-300 px-2 py-1 text-center">{p.satuan || '-'}</td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold">
                              {formatSaldoId(p.saldo, p.saldoRaw)}
                            </td>
                            <td className="border border-slate-300 px-2 py-1 font-mono">{p.lokasi || '-'}</td>
                            <td className="border border-slate-300 px-2 py-1">{cr ? cr.label || cr.name : p.colorKey}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}

                {previewSheet === 'pdf' && (
                  <div className="flex items-center justify-between border-t border-slate-300 bg-slate-50 px-4 py-1.5 text-[10px] text-slate-500">
                    <span>GudangPart Offline · Laporan Inventaris Sparepart Gudang</span>
                    <span>Halaman 1</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy || (!includeParts && !includeMachines)}
                  onClick={handleExportExcel}
                  className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-600 px-4 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Unduh Excel (.xlsx Berwarna)
                </button>
                <button
                  type="button"
                  disabled={busy || (!includeParts && !includeMachines)}
                  onClick={handleExportPdf}
                  className="inline-flex h-10 items-center gap-2 rounded-md bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <FileText className="h-4 w-4" />
                  Unduh PDF (Header & Footer)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Import Mode & File Drop */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <div className="mb-2 font-semibold text-slate-800 dark:text-slate-100">Mode Impor</div>
                  <div className="space-y-2">
                    <label className="flex cursor-pointer items-start gap-2">
                      <input
                        type="radio"
                        checked={importMode === 'update'}
                        onChange={() => {
                          setImportMode('update');
                          setDiffSummary(null);
                        }}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          Update (Default — Disarankan)
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Memperbarui stok, part baru, dan perubahan lokasi sambil mempertahankan part lama yang tidak tercantum serta catatan/hashtag lokal.
                        </div>
                      </div>
                    </label>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input
                        type="radio"
                        checked={importMode === 'replace'}
                        onChange={() => {
                          setImportMode('replace');
                          setDiffSummary(null);
                        }}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">Replace (Timpa Total)</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Menimpa seluruh data barang dan mesin dengan isi file baru tanpa terkecuali.
                        </div>
                      </div>
                    </label>
                    {importMode === 'update' && (
                      <div className="space-y-1.5 pt-1">
                        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={preserveNotes}
                            onChange={(e) => {
                              const nextVal = e.target.checked;
                              setPreserveNotes(nextVal);
                              if (parsedCache) {
                                recomputeDiff(parsedCache, overrideChoices, importMode, nextVal, removeMissingOnUpdate);
                              }
                            }}
                          />
                          <span>Pertahankan catatan & hashtag lokal saat kolom impor kosong</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={removeMissingOnUpdate}
                            onChange={(e) => {
                              const nextVal = e.target.checked;
                              setRemoveMissingOnUpdate(nextVal);
                              if (parsedCache) {
                                recomputeDiff(parsedCache, overrideChoices, importMode, preserveNotes, nextVal);
                              }
                            }}
                          />
                          <span>Hapus part lama yang tidak ada di file baru</span>
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-slate-700 dark:bg-slate-950">
                  <Upload className="mb-2 h-7 w-7 text-blue-600 dark:text-blue-400" />
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    Pilih file stok baru (.xlsx, .xls, .xlsm, .ods, .csv, .tsv)
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Update terakhir saat ini: {formatTimestampId(lastUpdatedAt)}
                  </p>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv"
                    className="hidden"
                    onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => fileRef.current?.click()}
                    className="mt-3 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                  >
                    {busy ? 'Menganalisis File...' : 'Pilih File & Tinjau Perubahan'}
                  </button>
                </div>
              </div>

              {/* Diff Confirmation Popup Section */}
              {diffSummary && (
                <div className="rounded-lg border border-amber-300 bg-amber-50/60 p-4 dark:border-amber-800 dark:bg-amber-950/25">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <div>
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Konfirmasi Perubahan Impor — {diffSummary.sourceLabel}
                        </h3>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          Mode: <strong>{diffSummary.mode === 'update' ? 'Update' : 'Replace Total'}</strong> · Tinjau sebelum diterapkan.
                        </p>
                      </div>
                    </div>
                  </div>

                  {(diffSummary.duplicateKodes?.length || 0) > 0 && (
                    <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-400 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        Ditemukan <strong>{diffSummary.duplicateKodes!.length}</strong> kode barang duplikat di file impor:{' '}
                        <span className="font-mono font-semibold">
                          {diffSummary.duplicateKodes!.slice(0, 5).join(', ')}
                          {diffSummary.duplicateKodes!.length > 5
                            ? ` (+${diffSummary.duplicateKodes!.length - 5} lainnya)`
                            : ''}
                        </span>
                        . Baris terakhir dipakai sebagai data terbaru.
                      </div>
                    </div>
                  )}

                  <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => setDiffFilter((f) => (f === 'added' ? 'all' : 'added'))}
                      title="Klik untuk memfilter detail Part Baru"
                      className={`rounded border bg-white p-2.5 text-left transition-all dark:bg-slate-900 cursor-pointer ${
                        diffFilter === 'added'
                          ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                          : 'border-emerald-200 hover:border-emerald-400 dark:border-emerald-900'
                      }`}
                    >
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-400">Part Baru</div>
                      <div className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                        +{diffSummary.partsAdded.length.toLocaleString('id-ID')}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiffFilter((f) => (f === 'modified' ? 'all' : 'modified'))}
                      title="Klik untuk memfilter detail Part Berubah"
                      className={`rounded border bg-white p-2.5 text-left transition-all dark:bg-slate-900 cursor-pointer ${
                        diffFilter === 'modified'
                          ? 'border-blue-500 ring-2 ring-blue-500/30'
                          : 'border-blue-200 hover:border-blue-400 dark:border-blue-900'
                      }`}
                    >
                      <div className="text-[11px] text-blue-700 dark:text-blue-400">Part Berubah</div>
                      <div className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                        ~{diffSummary.partsModified.length.toLocaleString('id-ID')}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiffFilter((f) => (f === 'removed' ? 'all' : 'removed'))}
                      title="Klik untuk memfilter detail Part Dihapus / Tidak Ada"
                      className={`rounded border bg-white p-2.5 text-left transition-all dark:bg-slate-900 cursor-pointer ${
                        diffFilter === 'removed'
                          ? 'border-red-500 ring-2 ring-red-500/30'
                          : 'border-red-200 hover:border-red-400 dark:border-red-900'
                      }`}
                    >
                      <div className="text-[11px] text-red-700 dark:text-red-400">Part Dihapus / Tidak Ada</div>
                      <div className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                        -{diffSummary.partsRemoved.length.toLocaleString('id-ID')}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDiffFilter((f) => (f === 'machines_added' ? 'all' : 'machines_added'))
                      }
                      title="Klik untuk memfilter detail Mesin Baru"
                      className={`rounded border bg-white p-2.5 text-left transition-all dark:bg-slate-900 cursor-pointer ${
                        diffFilter === 'machines_added'
                          ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                          : 'border-slate-200 hover:border-slate-400 dark:border-slate-700'
                      }`}
                    >
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Mesin Baru</div>
                      <div className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                        +{diffSummary.machinesAdded.length.toLocaleString('id-ID')}
                      </div>
                    </button>
                  </div>

                  {/* Detected font color counts breakdown so users can verify source colors before applying */}
                  {detectedColorStats.length > 0 && (
                    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded border border-slate-200 bg-white px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Warna terdeteksi:
                      </span>
                      {detectedColorStats.map(({ rule, count }) => {
                        const light = isLightSwatch(rule.swatchHex);
                        return (
                          <span
                            key={rule.key}
                            className="inline-flex items-center gap-1.5 font-medium"
                            style={{ color: getAdaptiveRuleTextColor(rule, isDark) }}
                          >
                            <span
                              className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-black/15 ${
                                light ? 'bg-[#1E293B] p-[1px]' : ''
                              }`}
                              style={light ? undefined : { backgroundColor: rule.swatchHex }}
                            >
                              {light && (
                                <span
                                  className="h-full w-full rounded-[1px]"
                                  style={{ backgroundColor: rule.swatchHex }}
                                />
                              )}
                            </span>
                            <span>{rule.name}</span>
                            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              {count.toLocaleString('id-ID')}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Transient Inspektor Hex Asli & Audit Per Baris */}
                  {parsedCache?.colorAuditRows && parsedCache.colorAuditRows.length > 0 && (
                    <ColorInspectorPanel
                      auditRows={parsedCache.colorAuditRows}
                      colorRules={colorRules}
                      hexOverrides={hexOverrides}
                      isDark={isDark}
                      onOverrideHex={handleOverrideHex}
                      onSaveMappingsToSettings={
                        onUpdateColorRules ? handleSaveMappingsToSettings : undefined
                      }
                    />
                  )}

                  {/* Previously Adjusted Invalid Codes Confirmation Panel (#3) */}
                  {(diffSummary.overrideMatches?.length || 0) > 0 && (
                    <div className="mb-3 rounded-md border border-blue-300 bg-blue-50/70 p-3 dark:border-blue-800 dark:bg-blue-950/30">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-blue-950 dark:text-blue-100">
                            Ditemukan {diffSummary.overrideMatches?.length || 0} data yang pernah disesuaikan manual sebelumnya
                          </div>
                          <p className="text-[11px] text-blue-800/80 dark:text-blue-300/80">
                            Centang untuk tetap memakai penyesuaian yang pernah disimpan, atau hapus centang agar kembali mengikuti data asli file impor.
                          </p>
                        </div>
                        <div className="flex gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleToggleAllOverrides(true)}
                            className="rounded border border-blue-300 bg-white px-2 py-0.5 text-blue-800 hover:bg-blue-100 dark:border-blue-700 dark:bg-slate-900 dark:text-blue-200 cursor-pointer"
                          >
                            Pakai Semua
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAllOverrides(false)}
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                          >
                            Ikuti Asli Semua
                          </button>
                        </div>
                      </div>
                      <div className="max-h-40 space-y-1.5 overflow-y-auto">
                        {(diffSummary.overrideMatches || []).map((m) => (
                          <label
                            key={m.originalKode}
                            className="flex cursor-pointer items-start gap-2 rounded border border-blue-200/80 bg-white px-2.5 py-1.5 text-[11px] dark:border-blue-900 dark:bg-slate-900"
                          >
                            <input
                              type="checkbox"
                              checked={m.apply}
                              onChange={(e) => handleToggleOverrideChoice(m.originalKode, e.target.checked)}
                              className="mt-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-amber-800 line-through dark:text-amber-300">
                                  {m.originalKode}
                                </span>
                                <span>→</span>
                                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                  {m.override.adjustedKode}
                                </span>
                                <span className="text-slate-500">
                                  ({m.apply ? 'Terapkan penyesuaian' : 'Ikuti data impor asli'})
                                </span>
                              </div>
                              <div className="truncate text-slate-600 dark:text-slate-400">
                                {m.override.adjustedNamaBarang || m.incomingNama || '-'} · Stok impor: {m.incomingSaldoRaw || '0'}
                              </div>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Detail preview list of all changes (clickable card filter) */}
                  {(diffSummary.partsRemoved.length > 0 ||
                    diffSummary.partsAdded.length > 0 ||
                    diffSummary.partsModified.length > 0 ||
                    diffSummary.machinesAdded.length > 0) && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-600 dark:text-slate-400">
                          Menampilkan:{' '}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {diffFilter === 'all'
                              ? 'Semua Perubahan'
                              : diffFilter === 'added'
                                ? `Part Baru (${diffSummary.partsAdded.length})`
                                : diffFilter === 'modified'
                                  ? `Part Berubah (${diffSummary.partsModified.length})`
                                  : diffFilter === 'removed'
                                    ? `Part Dihapus / Tidak Ada (${diffSummary.partsRemoved.length})`
                                    : `Mesin Baru (${diffSummary.machinesAdded.length})`}
                          </strong>
                        </span>
                        {diffFilter !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setDiffFilter('all')}
                            className="text-blue-700 hover:underline dark:text-blue-300 cursor-pointer"
                          >
                            Tampilkan semua
                          </button>
                        )}
                      </div>
                      <div className="max-h-64 overflow-auto rounded border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                        <table className="w-full border-collapse text-[11px]">
                          <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <tr>
                              <th className="w-24 px-2 py-1.5 text-left font-semibold">Status</th>
                              <th className="w-32 px-2 py-1.5 text-left font-semibold">Kode</th>
                              <th className="px-2 py-1.5 text-left font-semibold">Nama Barang / Mesin</th>
                              <th className="px-2 py-1.5 text-left font-semibold">Detail</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {(diffFilter === 'all' || diffFilter === 'removed') &&
                              diffSummary.partsRemoved.slice(0, 200).map((item) => (
                                <tr
                                  key={`r_${item.kode}`}
                                  className="bg-red-50/40 dark:bg-red-950/15"
                                >
                                  <td className="px-2 py-1.5 font-semibold text-red-700 dark:text-red-400">
                                    Dihapus
                                  </td>
                                  <td className="px-2 py-1.5 font-mono text-slate-900 dark:text-slate-100" title={item.kode}>
                                    {extractDisplayPartCode(item.kode)}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">
                                    {item.namaBarang || '-'}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                                    Mesin: <strong className="font-mono">{item.before?.machineCode || '-'}</strong>
                                    {' · '}Stok: <strong className="font-mono">{item.before?.saldoRaw || (item.before?.saldo ?? '0')}</strong>
                                    {item.before?.satuan ? ` ${item.before.satuan}` : ''}
                                    {item.before?.lokasi ? ` · Rak: ${item.before.lokasi}` : ''}
                                    {item.before?.notes?.length
                                      ? ` · ${item.before.notes.length} catatan`
                                      : ''}
                                  </td>
                                </tr>
                              ))}
                            {(diffFilter === 'all' || diffFilter === 'added') &&
                              diffSummary.partsAdded.slice(0, 200).map((item) => (
                                <tr
                                  key={`a_${item.kode}`}
                                  className="bg-emerald-50/30 dark:bg-emerald-950/10"
                                >
                                  <td className="px-2 py-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                    Part Baru
                                  </td>
                                  <td className="px-2 py-1.5 font-mono text-slate-900 dark:text-slate-100" title={item.kode}>
                                    {extractDisplayPartCode(item.kode)}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">
                                    {item.namaBarang || '-'}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                                    Mesin: <strong className="font-mono">{item.after?.machineCode || '-'}</strong>
                                    {' · '}Stok: <strong className="font-mono">{item.after?.saldoRaw || (item.after?.saldo ?? '0')}</strong>
                                    {item.after?.satuan ? ` ${item.after.satuan}` : ''}
                                    {item.after?.lokasi ? ` · Rak: ${item.after.lokasi}` : ''}
                                  </td>
                                </tr>
                              ))}
                            {(diffFilter === 'all' || diffFilter === 'machines_added') &&
                              diffSummary.machinesAdded.slice(0, 200).map((item) => (
                                <tr
                                  key={`ma_${item.code}`}
                                  className="bg-indigo-50/40 dark:bg-indigo-950/15"
                                >
                                  <td className="px-2 py-1.5 font-semibold text-indigo-700 dark:text-indigo-400">
                                    Mesin Baru
                                  </td>
                                  <td className="px-2 py-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                    {item.code}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">
                                    {item.name || '-'}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                                    Kategori: <strong>{item.after?.category || '-'}</strong>
                                    {item.after?.location ? ` · Gedung: ${item.after.location}` : ''}
                                  </td>
                                </tr>
                              ))}
                            {(diffFilter === 'all' || diffFilter === 'modified') &&
                              diffSummary.partsModified.slice(0, 200).map((item) => (
                                <tr key={`m_${item.kode}`}>
                                  <td className="px-2 py-1.5 font-semibold text-blue-700 dark:text-blue-400">
                                    Ubah
                                  </td>
                                  <td className="px-2 py-1.5 font-mono text-slate-900 dark:text-slate-100" title={item.kode}>
                                    {extractDisplayPartCode(item.kode)}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">
                                    {item.namaBarang || '-'}
                                  </td>
                                  <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                                    {(item.changes || [])
                                      .map((c) => `${c.field}: ${c.before} → ${c.after}`)
                                      .join(' · ')}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                      {((diffFilter === 'removed' && diffSummary.partsRemoved.length === 0) ||
                        (diffFilter === 'added' && diffSummary.partsAdded.length === 0) ||
                        (diffFilter === 'modified' && diffSummary.partsModified.length === 0) ||
                        (diffFilter === 'machines_added' &&
                          diffSummary.machinesAdded.length === 0)) && (
                        <p className="py-2 text-center text-[11px] italic text-slate-500">
                          Tidak ada item pada kategori ini.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="mt-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDiffSummary(null)}
                      className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleConfirmImport}
                      className="rounded-md bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 cursor-pointer"
                    >
                      Terapkan Impor Sekarang
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
