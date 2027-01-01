import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { Machine, SparePart } from '../types';
import { IconBtn } from './IconBtn';

interface MachinesViewProps {
  machines: Machine[];
  parts: SparePart[];
  invalidPartsCount?: number;
  editMode: boolean;
  initialSearch?: string;
  onSaveMachine: (machine: Machine) => void;
  onDeleteMachine: (code: string) => void;
  onViewMachineParts: (machineCode: string) => void;
  onViewMachineOnMap: (machineCode: string) => void;
  onBack?: () => void;
  backLabel?: string;
  onOverlayChange?: (id: string, closer: (() => void) | null) => void;
  initialScrollTop?: number;
  onScrollTopChange?: (top: number) => void;
}

export const MachinesView: React.FC<MachinesViewProps> = ({
  machines,
  parts,
  invalidPartsCount = 0,
  editMode,
  initialSearch = '',
  onSaveMachine,
  onDeleteMachine,
  onViewMachineParts,
  onViewMachineOnMap,
  onBack,
  backLabel,
  onOverlayChange,
  initialScrollTop = 0,
  onScrollTopChange,
}) => {
  const [query, setQuery] = useState(initialSearch);
  const [locFilter, setLocFilter] = useState('');
  const [editing, setEditing] = useState<Machine | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const lastEscRef = useRef<number>(0);
  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const didRestoreScrollRef = useRef(false);

  useEffect(() => {
    if (didRestoreScrollRef.current) return;
    if (initialScrollTop > 0) {
      const id = window.requestAnimationFrame(() => {
        if (desktopScrollRef.current && desktopScrollRef.current.offsetParent !== null) {
          desktopScrollRef.current.scrollTop = initialScrollTop;
        } else if (mobileScrollRef.current) {
          mobileScrollRef.current.scrollTop = initialScrollTop;
        }
      });
      didRestoreScrollRef.current = true;
      return () => window.cancelAnimationFrame(id);
    }
    didRestoreScrollRef.current = true;
  }, [initialScrollTop]);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (editing || isAdding) {
      onOverlayChange('machines-edit-modal', () => {
        setEditing(null);
        setIsAdding(false);
      });
    } else {
      onOverlayChange('machines-edit-modal', null);
    }
    return () => onOverlayChange('machines-edit-modal', null);
  }, [editing, isAdding, onOverlayChange]);

  // Modal form state
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formCategory, setFormCategory] = useState('SPAREPART');
  const [formTags, setFormTags] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const partCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of parts) {
      m.set(p.machineCode, (m.get(p.machineCode) || 0) + 1);
    }
    return m;
  }, [parts]);

  const uniqueLocations = useMemo(() => {
    const s = new Set<string>();
    for (const m of machines) if (m.location.trim()) s.add(m.location.trim());
    return Array.from(s).sort();
  }, [machines]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return machines.filter((m) => {
      if (locFilter && m.location.trim() !== locFilter) return false;
      if (!q) return true;
      const blob = `${m.code} ${m.name} ${m.location} ${m.category} ${m.hashtags.join(' ')} ${m.notes}`.toLowerCase();
      return blob.includes(q);
    });
  }, [machines, query, locFilter]);

  const openEdit = (m: Machine) => {
    setEditing(m);
    setIsAdding(false);
    setFormCode(m.code);
    setFormName(m.name);
    setFormLocation(m.location);
    setFormCategory(m.category);
    setFormTags(m.hashtags.join(', '));
    setFormNotes(m.notes);
  };

  const openAdd = () => {
    setEditing(null);
    setIsAdding(true);
    setFormCode('');
    setFormName('');
    setFormLocation('');
    setFormCategory('SPAREPART');
    setFormTags('');
    setFormNotes('');
  };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = formCode.trim().toUpperCase();
    if (!cleanCode) return;
    const isLetter = /^[A-Z]/.test(cleanCode);
    onSaveMachine({
      code: cleanCode,
      isLetterPrefixed: isLetter,
      prefixLetter: isLetter ? cleanCode.match(/^[A-Z]+/)?.[0] : undefined,
      name: formName.trim() || `Mesin ${cleanCode}`,
      location: formLocation.trim(),
      category: formCategory.trim() || (isLetter ? 'SUBKODE' : 'SPAREPART'),
      hashtags: formTags
        .split(/[,;\s]+/)
        .map((t) => t.replace(/^#/, '').trim())
        .filter(Boolean),
      notes: formNotes.trim(),
      updatedAt: new Date().toISOString(),
    });
    setEditing(null);
    setIsAdding(false);
  };

  return (
    <div className="flex h-full flex-col gap-2 overflow-x-hidden">
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel || 'Kembali'}
            </button>
          )}
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  const now = Date.now();
                  if (now - lastEscRef.current < 800) {
                    setQuery('');
                    lastEscRef.current = 0;
                  } else {
                    lastEscRef.current = now;
                  }
                }
              }}
              placeholder="Cari kode mesin (100, E), nama, gedung, atau #hashtag... (ESC 2× hapus)"
              className="h-9 w-full rounded-md border border-slate-300 bg-slate-50 pl-9 pr-8 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={locFilter}
            onChange={(e) => setLocFilter(e.target.value)}
            aria-label="Filter lokasi gedung"
            className="h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Semua Gedung</option>
            {uniqueLocations.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <span
            className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap"
            title={
              invalidPartsCount > 0
                ? `Hitungan part mencakup ${invalidPartsCount} part berkode non-standar`
                : undefined
            }
          >
            <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">{filtered.length}</span>/{machines.length} mesin
            {invalidPartsCount > 0 && (
              <span className="ml-1 hidden text-[10px] text-amber-700 sm:inline dark:text-amber-400">
                · tmsk. {invalidPartsCount} non-standar
              </span>
            )}
          </span>

          {editMode && (
            <IconBtn size="sm" tooltip="Tambah kode mesin baru" tone="primary" onClick={openAdd}>
              <Plus className="h-4 w-4" />
            </IconBtn>
          )}
        </div>
      </div>

      {/* Desktop compact table — zero horizontal scroll (#4, #12) */}
      <div
        ref={desktopScrollRef}
        onScroll={(e) => onScrollTopChange?.(e.currentTarget.scrollTop)}
        className="hidden min-h-0 flex-1 overflow-y-auto overflow-x-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:block"
      >
        <table className="w-full table-fixed border-collapse text-left text-[11px]">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <tr>
              <th className="w-[10%] px-2.5 py-2 font-semibold">Kode</th>
              <th className="w-[22%] px-2 py-2 font-semibold">Nama Mesin</th>
              <th className="w-[14%] px-2 py-2 font-semibold">Gedung</th>
              <th className="w-[11%] px-2 py-2 font-semibold">Kategori</th>
              <th className="w-[8%] px-2 py-2 text-right font-semibold">Part</th>
              <th className="w-[11%] px-2 py-2 font-semibold">Hashtag</th>
              <th className="w-[12%] px-2 py-2 font-semibold">Keterangan</th>
              <th className="w-[12%] px-2 py-2 text-center font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {filtered.map((m) => {
              const cnt = partCounts.get(m.code) || 0;
              return (
                <tr key={m.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <td className="truncate px-2.5 py-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100" title={m.code}>
                    {m.code}
                  </td>
                  <td className="truncate px-2 py-1.5 font-medium text-slate-800 dark:text-slate-200" title={m.name}>
                    {m.name}
                  </td>
                  <td className="truncate px-2 py-1.5 text-slate-700 dark:text-slate-300" title={m.location || 'Belum diset'}>
                    {m.location || <span className="text-slate-400">-</span>}
                  </td>
                  <td className="truncate px-2 py-1.5 text-slate-600 dark:text-slate-400" title={m.category}>
                    {m.category}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                    <button
                      type="button"
                      onClick={() => onViewMachineParts(m.code)}
                      className="text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                      title={`Lihat ${cnt} sparepart mesin ${m.code}`}
                    >
                      {cnt.toLocaleString('id-ID')}
                    </button>
                  </td>
                  <td className="truncate px-2 py-1.5 text-slate-600 dark:text-slate-400" title={m.hashtags.map((t) => `#${t}`).join(' ')}>
                    {m.hashtags.map((t) => `#${t}`).join(' ') || '-'}
                  </td>
                  <td className="truncate px-2 py-1.5 text-slate-600 dark:text-slate-400" title={m.notes}>
                    {m.notes || '-'}
                  </td>
                  <td className="px-1.5 py-1">
                    <div className="flex items-center justify-center gap-0.5">
                      <IconBtn
                        size="sm"
                        tooltip={`Lihat ${cnt} sparepart mesin ${m.code}`}
                        onClick={() => onViewMachineParts(m.code)}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </IconBtn>
                      <IconBtn
                        size="sm"
                        tooltip={`Lihat lokasi penyimpanan part mesin ${m.code} di peta`}
                        onClick={() => onViewMachineOnMap(m.code)}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                      </IconBtn>
                      {editMode && (
                        <>
                          <IconBtn size="sm" tooltip="Edit mesin & lokasi gedung" onClick={() => openEdit(m)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </IconBtn>
                          <IconBtn
                            size="sm"
                            tone="danger"
                            tooltip="Hapus mesin"
                            disabled={cnt > 0}
                            onClick={() => onDeleteMachine(m.code)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconBtn>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile card list */}
      <div
        ref={mobileScrollRef}
        onScroll={(e) => onScrollTopChange?.(e.currentTarget.scrollTop)}
        className="flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden pb-2 md:hidden"
      >
        {filtered.map((m) => {
          const cnt = partCounts.get(m.code) || 0;
          return (
            <div
              key={m.code}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {m.code} <span className="font-sans text-[11px] font-normal text-slate-500">· {m.category}</span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-700 dark:text-slate-300">{m.name}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Gedung: <strong className="text-slate-700 dark:text-slate-200">{m.location || '-'}</strong> · {cnt} part
                  </div>
                </div>
                <div className="flex shrink-0 gap-0.5">
                  <IconBtn size="sm" tooltip="Lihat di peta" onClick={() => onViewMachineOnMap(m.code)}>
                    <MapPin className="h-4 w-4" />
                  </IconBtn>
                  <IconBtn size="sm" tooltip="Lihat sparepart" onClick={() => onViewMachineParts(m.code)}>
                    <ExternalLink className="h-4 w-4" />
                  </IconBtn>
                  {editMode && (
                    <IconBtn size="sm" tooltip="Edit mesin" onClick={() => openEdit(m)}>
                      <Pencil className="h-4 w-4" />
                    </IconBtn>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit/Add Modal */}
      {(editing || isAdding) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isAdding ? 'Tambah Kode Mesin' : 'Edit Mesin'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-xs sm:p-3"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:px-5 sm:py-3.5">
              <h3 className="min-w-0 truncate font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {isAdding ? 'Tambah Kode Mesin' : `Edit Mesin — ${editing?.code}`}
              </h3>
              <IconBtn
                size="sm"
                tooltip="Tutup"
                onClick={() => {
                  setEditing(null);
                  setIsAdding(false);
                }}
              >
                <X className="h-4 w-4" />
              </IconBtn>
            </div>
            <form onSubmit={submitForm} className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-4 py-4 text-xs sm:px-5">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Kode Mesin</span>
                  <input
                    required
                    disabled={!isAdding}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="cth: 100 atau E"
                    className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 font-mono text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Kategori</span>
                  <input
                    list="machine-category-opts"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="SPAREPART / SUBKODE"
                    className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <datalist id="machine-category-opts">
                    <option value="SPAREPART" />
                    <option value="SUBKODE" />
                  </datalist>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Nama Mesin</span>
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Lokasi Gedung / Area (cth: Gedung A, Gedung B, Ruang Boiler)
                </span>
                <input
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="cth: Gedung A"
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Hashtag (pisahkan dengan koma/spasi)
                </span>
                <input
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder="cth: mixer, line1, hidrolik"
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Keterangan / Catatan</span>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white p-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(null);
                    setIsAdding(false);
                  }}
                  className="rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
