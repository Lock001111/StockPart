import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  History,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatTimestampId } from '../constants/defaults';
import { extractDisplayPartCode } from '../lib/codeParser';
import type { ImportLogEntry, ImportLogPartItem } from '../types';
import { IconBtn } from './IconBtn';

interface ImportLogModalProps {
  open: boolean;
  logs: ImportLogEntry[];
  onClose: () => void;
  onDeleteLog: (id: string) => void;
  onClearAllLogs: () => void;
}

type DiffFilter = 'all' | 'saldo' | 'other' | 'added' | 'removed';

const PAGE_SIZE = 50;

export const ImportLogModal: React.FC<ImportLogModalProps> = ({
  open,
  logs,
  onClose,
  onDeleteLog,
  onClearAllLogs,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<DiffFilter>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    if (logs.length === 0) {
      setSelectedId(null);
    } else if (!selectedId || !logs.some((l) => l.id === selectedId)) {
      setSelectedId(logs[0].id);
    }
  }, [open, logs, selectedId]);

  useEffect(() => {
    setPage(1);
  }, [selectedId, filter, query]);

  const activeLog = useMemo(
    () => logs.find((l) => l.id === selectedId) || logs[0] || null,
    [logs, selectedId],
  );

  const combinedItems = useMemo<ImportLogPartItem[]>(() => {
    if (!activeLog) return [];
    return [
      ...activeLog.partsModified,
      ...activeLog.partsAdded,
      ...activeLog.partsRemoved,
    ];
  }, [activeLog]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combinedItems.filter((item) => {
      if (filter === 'saldo') {
        const hasSaldo =
          item.status === 'modified' &&
          (item.changes || []).some((c) => c.field === 'Saldo');
        if (!hasSaldo) return false;
      } else if (filter === 'other') {
        const hasOther =
          item.status === 'modified' &&
          (item.changes || []).some((c) => c.field !== 'Saldo');
        if (!hasOther) return false;
      } else if (filter === 'added') {
        if (item.status !== 'added') return false;
      } else if (filter === 'removed') {
        if (item.status !== 'removed') return false;
      }

      if (!q) return true;
      const changesText = (item.changes || [])
        .map((c) => `${c.field} ${c.before} ${c.after}`)
        .join(' ');
      return `${item.kode} ${item.namaBarang} ${item.machineCode || ''} ${item.lokasi || ''} ${changesText}`
        .toLowerCase()
        .includes(q);
    });
  }, [combinedItems, filter, query]);

  const otherModifiedCount = useMemo(() => {
    if (!activeLog) return 0;
    return activeLog.partsModified.filter((p) =>
      (p.changes || []).some((c) => c.field !== 'Saldo'),
    ).length;
  }, [activeLog]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredItems.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Log Perubahan Impor Data"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-xs sm:p-3"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800 sm:px-5 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <History className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Log Perubahan Impor Data ({logs.length})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Setiap kali file baru diimpor, satu tab perbandingan file lama vs file baru otomatis ditambahkan di sini.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {logs.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 px-2.5 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-900/70 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Semua Log
              </button>
            )}
            {confirmClear && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-8 rounded-md border border-slate-300 px-2.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(false);
                    onClearAllLogs();
                  }}
                  className="h-8 rounded-md bg-red-600 px-2.5 text-[11px] font-medium text-white hover:bg-red-700 cursor-pointer"
                >
                  Ya, Hapus
                </button>
              </div>
            )}
            <IconBtn size="sm" tooltipPlacement="bottom-end" tooltip="Tutup" onClick={onClose}>
              <X className="h-4 w-4" />
            </IconBtn>
          </div>
        </div>

        {logs.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
            <History className="h-8 w-8 text-slate-300 dark:text-slate-600" />
            <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Belum ada riwayat perubahan impor
            </div>
            <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
              Saat Anda mengimpor file update Excel/ODS/CSV baru melalui tombol Impor/Ekspor, tab perbandingan lengkap (termasuk perubahan saldo dan kolom lainnya) akan muncul otomatis di sini.
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Horizontal Import Tabs */}
            <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-3 pt-2 dark:border-slate-800 dark:bg-slate-950/60">
              {logs.map((log, idx) => {
                const isActive = activeLog?.id === log.id;
                const tabNum = logs.length - idx;
                return (
                  <div
                    key={log.id}
                    className={`group flex shrink-0 items-center gap-1.5 rounded-t-md border border-b-0 px-3 py-1.5 text-[11px] transition-colors ${
                      isActive
                        ? 'border-slate-200 bg-white font-semibold text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300'
                        : 'border-transparent bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(log.id)}
                      className="flex flex-col items-start text-left cursor-pointer"
                    >
                      <span className="max-w-[190px] truncate">
                        #{tabNum} · {log.sourceLabel || 'Impor'}
                      </span>
                      <span className="font-mono text-[10px] font-normal text-slate-400">
                        {formatTimestampId(log.timestamp)} · {log.mode === 'replace' ? 'Replace' : 'Update'}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus tab log ${log.sourceLabel}`}
                      title="Hapus tab log ini"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteLog(log.id);
                      }}
                      className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {activeLog && (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4 text-xs">
                {/* Summary strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <span>
                      Sumber: <strong className="text-slate-900 dark:text-slate-100">{activeLog.sourceLabel}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Mode:{' '}
                      <strong className="uppercase text-slate-900 dark:text-slate-100">
                        {activeLog.mode}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Total: {activeLog.totalBefore.toLocaleString('id-ID')} →{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {activeLog.totalAfter.toLocaleString('id-ID')}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      Tetap: {activeLog.unchangedCount.toLocaleString('id-ID')}
                    </span>
                  </div>
                </div>

                {/* KPI cards */}
                <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-5">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
                      filter === 'all'
                        ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Semua Perubahan
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {combinedItems.length.toLocaleString('id-ID')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('saldo')}
                    className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
                      filter === 'saldo'
                        ? 'border-amber-500 bg-amber-50/80 dark:border-amber-500 dark:bg-amber-950/40'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-[10px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">
                      Saldo Berubah
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-800 dark:text-amber-300">
                      {activeLog.saldoChangedCount.toLocaleString('id-ID')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('other')}
                    className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
                      filter === 'other'
                        ? 'border-blue-500 bg-blue-50/80 dark:border-blue-500 dark:bg-blue-950/40'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-[10px] font-medium uppercase tracking-wide text-blue-700 dark:text-blue-400">
                      Perubahan Lain
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-blue-800 dark:text-blue-300">
                      {otherModifiedCount.toLocaleString('id-ID')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('added')}
                    className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
                      filter === 'added'
                        ? 'border-emerald-500 bg-emerald-50/80 dark:border-emerald-500 dark:bg-emerald-950/40'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-[10px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                      Part Baru
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                      +{activeLog.addedCount.toLocaleString('id-ID')}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('removed')}
                    className={`rounded-md border p-2.5 text-left transition-colors cursor-pointer ${
                      filter === 'removed'
                        ? 'border-red-500 bg-red-50/80 dark:border-red-500 dark:bg-red-950/40'
                        : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="text-[10px] font-medium uppercase tracking-wide text-red-700 dark:text-red-400">
                      Part Dihapus
                    </div>
                    <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-red-800 dark:text-red-300">
                      -{activeLog.removedCount.toLocaleString('id-ID')}
                    </div>
                  </button>
                </div>

                {/* Search */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                  <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[220px] sm:flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Cari kode part, nama barang, kolom yang berubah, atau nilai lama/baru..."
                      className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        aria-label="Hapus pencarian log"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    Menampilkan {filteredItems.length.toLocaleString('id-ID')} item
                  </div>
                </div>

                {/* Table */}
                <div className="min-h-0 flex-1 overflow-auto rounded-md border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[720px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      <tr>
                        <th className="w-24 px-2.5 py-2">Status</th>
                        <th className="w-36 px-2.5 py-2">Kode Part</th>
                        <th className="px-2.5 py-2">Nama Barang</th>
                        <th className="w-28 px-2.5 py-2">Saldo</th>
                        <th className="px-2.5 py-2">Detail Perubahan (File Lama → File Baru)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                      {pageItems.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center italic text-slate-500 dark:text-slate-400">
                            Tidak ada perubahan yang cocok dengan filter saat ini.
                          </td>
                        </tr>
                      ) : (
                        pageItems.map((item, idx) => {
                          const statusLabel =
                            item.status === 'added'
                              ? 'BARU'
                              : item.status === 'removed'
                                ? 'DIHAPUS'
                                : 'DIUBAH';
                          const statusCls =
                            item.status === 'added'
                              ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-900'
                              : item.status === 'removed'
                                ? 'text-red-700 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:border-red-900'
                                : 'text-blue-700 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-900';

                          const saldoChange = (item.changes || []).find((c) => c.field === 'Saldo');

                          return (
                            <tr
                              key={`${item.status}-${item.kode}-${idx}`}
                              className="align-top hover:bg-slate-50 dark:hover:bg-slate-800/40"
                            >
                              <td className="px-2.5 py-2">
                                <span
                                  className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${statusCls}`}
                                >
                                  {statusLabel}
                                </span>
                              </td>
                              <td className="px-2.5 py-2 font-mono font-medium text-slate-900 dark:text-slate-100" title={item.kode}>
                                {extractDisplayPartCode(item.kode)}
                                {item.machineCode && (
                                  <div className="text-[10px] font-normal text-slate-500">
                                    Mesin {item.machineCode}
                                  </div>
                                )}
                              </td>
                              <td className="px-2.5 py-2 text-slate-800 dark:text-slate-200">
                                {item.namaBarang || '-'}
                                {item.lokasi && item.status !== 'modified' && (
                                  <div className="font-mono text-[10px] text-slate-500">
                                    Lokasi: {item.lokasi}
                                  </div>
                                )}
                              </td>
                              <td className="px-2.5 py-2 font-mono tabular-nums">
                                {item.status === 'modified' && saldoChange ? (
                                  <div className="text-amber-800 dark:text-amber-300">
                                    <span className="line-through opacity-75">{saldoChange.before || '0'}</span>
                                    <span className="mx-1">→</span>
                                    <strong className="font-semibold">{saldoChange.after || '0'}</strong>
                                  </div>
                                ) : (
                                  <span className="text-slate-600 dark:text-slate-400">
                                    {item.saldoAfter ?? item.saldoBefore ?? '-'}
                                    {item.satuan ? ` ${item.satuan}` : ''}
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-2">
                                {item.status === 'added' ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">
                                    Ditambahkan dari file baru
                                    {item.satuan ? ` (${item.saldoAfter || '0'} ${item.satuan})` : ''}
                                  </span>
                                ) : item.status === 'removed' ? (
                                  <span className="text-red-700 dark:text-red-400">
                                    Tidak ditemukan di file baru (dihapus)
                                  </span>
                                ) : (
                                  <div className="space-y-0.5">
                                    {(item.changes || []).map((c, ci) => (
                                      <div key={ci} className="flex flex-wrap items-baseline gap-1">
                                        <span
                                          className={`font-semibold ${
                                            c.field === 'Saldo'
                                              ? 'text-amber-700 dark:text-amber-400'
                                              : 'text-slate-700 dark:text-slate-300'
                                          }`}
                                        >
                                          {c.field}:
                                        </span>
                                        <span className="font-mono text-red-700 line-through dark:text-red-400">
                                          {c.before || '(kosong)'}
                                        </span>
                                        <span className="text-slate-400">→</span>
                                        <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                                          {c.after || '(kosong)'}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex shrink-0 items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      Halaman {safePage} / {totalPages}
                    </span>
                    <div className="flex items-center gap-1">
                      <IconBtn
                        size="sm"
                        tooltip="Halaman sebelumnya"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </IconBtn>
                      <IconBtn
                        size="sm"
                        tooltip="Halaman berikutnya"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </IconBtn>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
