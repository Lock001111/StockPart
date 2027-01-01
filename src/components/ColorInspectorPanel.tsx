import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Save,
  Search,
} from 'lucide-react';
import { getAdaptiveRuleTextColor, isLightSwatch } from '../constants/defaults';
import { matchColorKeyFromFontHex } from '../lib/excelPdf';
import type { ColorRule, ImportColorAuditRow, OdsColumnKey } from '../types';

interface ColorInspectorPanelProps {
  auditRows: ImportColorAuditRow[];
  colorRules: ColorRule[];
  hexOverrides: Record<string, string>;
  isDark: boolean;
  onOverrideHex: (hex6: string, ruleKey: string) => void;
  onSaveMappingsToSettings?: (overrides: Record<string, string>) => void;
}

const AUDIT_COLS: { key: OdsColumnKey; label: string }[] = [
  { key: 'nama', label: 'Font Nama' },
  { key: 'kode', label: 'Font Kode' },
  { key: 'satuan', label: 'Font Sat' },
  { key: 'saldo', label: 'Font Saldo' },
  { key: 'lokasi', label: 'Font Lokasi' },
];

const SOURCE_LABELS: Record<ImportColorAuditRow['resolvedSourceCol'], string> = {
  nama: 'Nama',
  kode: 'Kode',
  satuan: 'Sat',
  saldo: 'Saldo',
  lokasi: 'Lokasi',
  'status-col': 'Status',
  default: 'Default',
};

const PAGE_SIZE = 50;

const SwatchBox: React.FC<{ hex: string; size?: 'sm' | 'md' }> = ({ hex, size = 'md' }) => {
  const clean = hex.replace('#', '').toUpperCase();
  const fullHex = clean.startsWith('#') ? clean : `#${clean}`;
  const light = isLightSwatch(fullHex);
  const dimClass = size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5';
  if (light) {
    return (
      <span
        className={`inline-flex ${dimClass} shrink-0 items-center justify-center rounded-sm border border-slate-500/60 bg-[#1E293B] p-[1px]`}
        title={fullHex}
      >
        <span className="h-full w-full rounded-[1px]" style={{ backgroundColor: fullHex }} />
      </span>
    );
  }
  return (
    <span
      className={`inline-block ${dimClass} shrink-0 rounded-sm border border-black/20 dark:border-white/20`}
      style={{ backgroundColor: fullHex }}
      title={fullHex}
    />
  );
};

interface HexSummaryEntry {
  hex6: string;
  priorityCount: number;
  totalCellCount: number;
  samples: { kode: string; namaBarang: string }[];
  defaultRuleKey: string;
}

export const ColorInspectorPanel: React.FC<ColorInspectorPanelProps> = ({
  auditRows,
  colorRules,
  hexOverrides,
  isDark,
  onOverrideHex,
  onSaveMappingsToSettings,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<'summary' | 'rows'>('summary');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterValue, setFilterValue] = useState('all'); // 'all' | 'rule:<key>' | 'hex:<HEX6>'
  const [onlyMultiColor, setOnlyMultiColor] = useState(false);
  const [page, setPage] = useState(1);
  const [savedNotice, setSavedNotice] = useState('');
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const ruleMap = useMemo(() => new Map(colorRules.map((r) => [r.key, r])), [colorRules]);

  const { hexEntries, multiColorCount } = useMemo(() => {
    const map = new Map<
      string,
      {
        hex6: string;
        priorityCount: number;
        totalCellCount: number;
        prioritySamples: { kode: string; namaBarang: string }[];
        cellSamples: { kode: string; namaBarang: string }[];
        seenCodes: Set<string>;
      }
    >();
    let multi = 0;

    const ensure = (hex6: string) => {
      let entry = map.get(hex6);
      if (!entry) {
        entry = {
          hex6,
          priorityCount: 0,
          totalCellCount: 0,
          prioritySamples: [],
          cellSamples: [],
          seenCodes: new Set(),
        };
        map.set(hex6, entry);
      }
      return entry;
    };

    for (const row of auditRows) {
      if (row.hasMultiColumnColor) multi += 1;
      if (row.resolvedHex) {
        const hex = row.resolvedHex.replace('#', '').toUpperCase();
        const entry = ensure(hex);
        entry.priorityCount += 1;
        if (entry.prioritySamples.length < 2 && !entry.seenCodes.has(row.kode)) {
          entry.prioritySamples.push({ kode: row.kode, namaBarang: row.namaBarang });
          entry.seenCodes.add(row.kode);
        }
      }
      for (const col of AUDIT_COLS) {
        const raw = row.columnFontHexes[col.key];
        if (!raw) continue;
        const hex = raw.replace('#', '').toUpperCase();
        const entry = ensure(hex);
        entry.totalCellCount += 1;
        if (
          entry.prioritySamples.length + entry.cellSamples.length < 2 &&
          !entry.seenCodes.has(row.kode)
        ) {
          entry.cellSamples.push({ kode: row.kode, namaBarang: row.namaBarang });
          entry.seenCodes.add(row.kode);
        }
      }
    }

    const entries: HexSummaryEntry[] = Array.from(map.values())
      .map((item) => ({
        hex6: item.hex6,
        priorityCount: item.priorityCount,
        totalCellCount: item.totalCellCount,
        samples: [...item.prioritySamples, ...item.cellSamples].slice(0, 2),
        defaultRuleKey: matchColorKeyFromFontHex(item.hex6, colorRules, true) || 'empty',
      }))
      .sort(
        (a, b) =>
          b.priorityCount - a.priorityCount ||
          b.totalCellCount - a.totalCellCount ||
          a.hex6.localeCompare(b.hex6),
      );

    return { hexEntries: entries, multiColorCount: multi };
  }, [auditRows, colorRules]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditRows.filter((row) => {
      if (onlyMultiColor && !row.hasMultiColumnColor) return false;
      if (filterValue.startsWith('rule:')) {
        const targetRule = filterValue.slice(5);
        if (row.colorKey !== targetRule) return false;
      } else if (filterValue.startsWith('hex:')) {
        const targetHex = filterValue.slice(4);
        const inResolved = row.resolvedHex?.toUpperCase() === targetHex;
        const inCols = AUDIT_COLS.some(
          (c) => row.columnFontHexes[c.key]?.toUpperCase() === targetHex,
        );
        if (!inResolved && !inCols) return false;
      }
      if (!q) return true;
      return `${row.kode} ${row.namaBarang}`.toLowerCase().includes(q);
    });
  }, [auditRows, searchQuery, filterValue, onlyMultiColor]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageRows = filteredRows.slice(pageStart, pageStart + PAGE_SIZE);

  const overrideCount = Object.keys(hexOverrides).length;

  const handleSaveMappings = () => {
    if (!onSaveMappingsToSettings || overrideCount === 0) return;
    onSaveMappingsToSettings(hexOverrides);
    setSavedNotice('Pemetaan hex disimpan ke Setting → Warna Font.');
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSavedNotice('');
      noticeTimerRef.current = null;
    }, 3500);
  };

  return (
    <div className="mb-3 overflow-hidden rounded-md border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
      {/* Collapsible Header */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 bg-slate-100/80 px-3 py-2 text-left transition-colors hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Inspektor Hex Asli
          </div>
          <div className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
            {hexEntries.length.toLocaleString('id-ID')} hex unik ·{' '}
            {multiColorCount.toLocaleString('id-ID')} baris multi-warna antar kolom ·{' '}
            {auditRows.length.toLocaleString('id-ID')} baris diaudit
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          {expanded ? 'Sembunyikan' : 'Tampilkan'}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-slate-200 dark:border-slate-800">
          {/* Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 dark:border-slate-800">
            <div className="flex items-center gap-4 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('summary')}
                className={`border-b-2 py-2 transition-colors cursor-pointer ${
                  activeTab === 'summary'
                    ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Ringkasan Hex Unik ({hexEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rows')}
                className={`border-b-2 py-2 transition-colors cursor-pointer ${
                  activeTab === 'rows'
                    ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Audit &amp; Verifikasi Per Baris ({auditRows.length.toLocaleString('id-ID')})
              </button>
            </div>
            {overrideCount > 0 && onSaveMappingsToSettings && (
              <div className="flex items-center gap-2 py-1.5">
                {savedNotice && (
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {savedNotice}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleSaveMappings}
                  className="inline-flex h-7 items-center gap-1 rounded border border-blue-600 bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  <Save className="h-3 w-3" />
                  Simpan Pemetaan Hex ke Setting
                </button>
              </div>
            )}
          </div>

          {/* Tab 1: Ringkasan Hex Unik */}
          {activeTab === 'summary' && (
            <div className="max-h-72 overflow-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 dark:bg-slate-800/95 dark:text-slate-300">
                  <tr className="border-b border-slate-200 dark:border-slate-700">
                    <th className="px-2.5 py-1.5 text-left font-semibold">Kode Hex</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Baris Prioritas</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Total Sel</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold">Contoh Barang</th>
                    <th className="w-52 px-2.5 py-1.5 text-left font-semibold">Petakan ke Aturan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {hexEntries.map((entry) => {
                    const selectedKey = hexOverrides[entry.hex6] || entry.defaultRuleKey;
                    const activeRule = ruleMap.get(selectedKey);
                    const isOverridden = Boolean(hexOverrides[entry.hex6]);
                    return (
                      <tr
                        key={entry.hex6}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-2.5 py-1.5">
                          <div className="flex items-center gap-2">
                            <SwatchBox hex={entry.hex6} />
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              #{entry.hex6}
                            </span>
                            {isOverridden && (
                              <span className="text-[10px] font-medium text-blue-700 dark:text-blue-300">
                                (diubah)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {entry.priorityCount.toLocaleString('id-ID')}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {entry.totalCellCount.toLocaleString('id-ID')}
                        </td>
                        <td className="max-w-[260px] px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                          {entry.samples.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="space-y-0.5">
                              {entry.samples.map((s) => (
                                <div key={s.kode} className="truncate">
                                  <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                                    {s.kode}
                                  </span>{' '}
                                  <span>{s.namaBarang || '-'}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <div className="flex items-center gap-1.5">
                            {activeRule && <SwatchBox hex={activeRule.swatchHex} size="sm" />}
                            <select
                              aria-label={`Petakan #${entry.hex6} ke aturan warna`}
                              value={selectedKey}
                              onChange={(e) => onOverrideHex(entry.hex6, e.target.value)}
                              className="h-7 w-full rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            >
                              {colorRules.map((r) => (
                                <option key={r.key} value={r.key}>
                                  {r.name}
                                  {r.label ? ` — ${r.label}` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 2: Audit & Verifikasi Per Baris */}
          {activeTab === 'rows' && (
            <div>
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-950/50">
                <div className="relative min-w-[180px] flex-1 max-w-xs">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Cari Kode Barang / Nama Barang..."
                    className="h-7 w-full rounded border border-slate-300 bg-white pl-7 pr-2 text-[11px] text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  aria-label="Filter warna atau hex"
                  value={filterValue}
                  onChange={(e) => {
                    setFilterValue(e.target.value);
                    setPage(1);
                  }}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">Semua Warna &amp; Hex</option>
                  <optgroup label="Aturan Warna">
                    {colorRules.map((r) => (
                      <option key={`rule:${r.key}`} value={`rule:${r.key}`}>
                        {r.name}
                        {r.label ? ` — ${r.label}` : ''}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Kode Hex Unik">
                    {hexEntries.map((h) => (
                      <option key={`hex:${h.hex6}`} value={`hex:${h.hex6}`}>
                        #{h.hex6} ({h.priorityCount.toLocaleString('id-ID')} prioritas)
                      </option>
                    ))}
                  </optgroup>
                </select>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={onlyMultiColor}
                    onChange={(e) => {
                      setOnlyMultiColor(e.target.checked);
                      setPage(1);
                    }}
                  />
                  Hanya Baris Multi-Warna Antar Kolom
                </label>
              </div>

              {/* Rows Table */}
              <div className="max-h-80 overflow-auto">
                <table className="w-full border-collapse text-[11px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 dark:bg-slate-800/95 dark:text-slate-300">
                    <tr className="border-b border-slate-200 dark:border-slate-700">
                      <th className="w-14 px-2 py-1.5 text-right font-semibold">Baris</th>
                      <th className="min-w-[170px] px-2 py-1.5 text-left font-semibold">
                        Kode &amp; Nama
                      </th>
                      {AUDIT_COLS.map((c) => (
                        <th key={c.key} className="w-24 px-2 py-1.5 text-left font-semibold">
                          {c.label}
                        </th>
                      ))}
                      <th className="w-32 px-2 py-1.5 text-left font-semibold">Warna Final</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pageRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-3 py-6 text-center text-slate-500 dark:text-slate-400"
                        >
                          Tidak ada baris yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((row) => {
                        const finalRule = ruleMap.get(row.colorKey);
                        return (
                          <tr
                            key={`${row.rowNumber}_${row.rowIndex}`}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                          >
                            <td className="px-2 py-1.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {row.rowNumber}
                            </td>
                            <td className="max-w-[240px] px-2 py-1.5">
                              <div className="truncate font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {row.kode}
                              </div>
                              <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                {row.namaBarang || '-'}
                              </div>
                            </td>
                            {AUDIT_COLS.map((col) => {
                              const rawHex = row.columnFontHexes[col.key];
                              const isAuto = Boolean(row.columnIsWindowBlack?.[col.key]);
                              const isSource = row.resolvedSourceCol === col.key;
                              return (
                                <td
                                  key={col.key}
                                  className={`px-2 py-1.5 font-mono text-[10px] ${
                                    isSource
                                      ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-300/60 dark:bg-blue-950/30 dark:ring-blue-800/60'
                                      : ''
                                  }`}
                                >
                                  {rawHex ? (
                                    <div className="flex items-center gap-1.5">
                                      <SwatchBox hex={rawHex} size="sm" />
                                      <span className="text-slate-800 dark:text-slate-200">
                                        #{rawHex.toUpperCase()}
                                      </span>
                                      {isAuto && (
                                        <span className="text-[9px] text-slate-400">Auto</span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600">—</span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="px-2 py-1.5">
                              <div className="flex items-center gap-1.5">
                                {finalRule && <SwatchBox hex={finalRule.swatchHex} size="sm" />}
                                <div className="min-w-0 leading-tight">
                                  <div
                                    className="truncate font-semibold"
                                    style={
                                      finalRule
                                        ? { color: getAdaptiveRuleTextColor(finalRule, isDark) }
                                        : undefined
                                    }
                                  >
                                    {finalRule?.name || row.colorKey}
                                  </div>
                                  <div className="text-[9px] text-slate-500 dark:text-slate-400">
                                    Sumber: {SOURCE_LABELS[row.resolvedSourceCol]}
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/60 px-3 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/40">
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  {filteredRows.length === 0
                    ? '0 baris'
                    : `Menampilkan ${(pageStart + 1).toLocaleString('id-ID')}–${Math.min(
                        pageStart + PAGE_SIZE,
                        filteredRows.length,
                      ).toLocaleString('id-ID')} dari ${filteredRows.length.toLocaleString('id-ID')} baris`}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-6 items-center gap-0.5 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="h-3 w-3" />
                    Prev
                  </button>
                  <span className="px-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex h-6 items-center gap-0.5 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Next
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
