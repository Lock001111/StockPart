import React, { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { Machine, SparePart } from '../types';
import { IconBtn } from './IconBtn';

interface MachinesViewProps {
  machines: Machine[];
  parts: SparePart[];
  editMode: boolean;
  initialSearch?: string;
  onSaveMachine: (machine: Machine) => void;
  onDeleteMachine: (code: string) => void;
  onViewMachineParts: (machineCode: string) => void;
}

export const MachinesView: React.FC<MachinesViewProps> = ({
  machines,
  parts,
  editMode,
  initialSearch = '',
  onSaveMachine,
  onDeleteMachine,
  onViewMachineParts,
}) => {
  const [query, setQuery] = useState(initialSearch);
  const [locFilter, setLocFilter] = useState('');
  const [editing, setEditing] = useState<Machine | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  // Modal form state
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formCategory, setFormCategory] = useState('Umum');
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
    setFormCategory('Umum');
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
      category: formCategory.trim() || 'Umum',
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
    <div className="flex h-full flex-col gap-3">
      <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kode mesin (100, E-401), nama, lokasi gedung, atau #hashtag..."
              className="h-10 w-full rounded-md border border-slate-300 bg-slate-50 pl-9 pr-8 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Hapus pencarian"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <select
            value={locFilter}
            onChange={(e) => setLocFilter(e.target.value)}
            aria-label="Filter lokasi gedung"
            className="h-10 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="">Semua Gedung</option>
            {uniqueLocations.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          {editMode && (
            <IconBtn tooltip="Tambah kode mesin baru" tone="primary" onClick={openAdd}>
              <Plus className="h-4 w-4" />
            </IconBtn>
          )}
        </div>
        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">{filtered.length}</span>{' '}
          dari {machines.length} mesin · Kode berhuruf (mis. E-401) tetap dipertahankan terpisah dari kode numerik.
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <tr>
              <th className="px-3 py-2.5 font-semibold">Kode Mesin</th>
              <th className="px-3 py-2.5 font-semibold">Tipe</th>
              <th className="px-3 py-2.5 font-semibold">Nama Mesin</th>
              <th className="px-3 py-2.5 font-semibold">Lokasi Gedung</th>
              <th className="px-3 py-2.5 font-semibold">Kategori</th>
              <th className="px-3 py-2.5 text-right font-semibold">Jml Part</th>
              <th className="px-3 py-2.5 font-semibold">Hashtag</th>
              <th className="px-3 py-2.5 font-semibold">Catatan</th>
              <th className="px-3 py-2.5 text-center font-semibold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {filtered.map((m) => {
              const cnt = partCounts.get(m.code) || 0;
              return (
                <tr key={m.code} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {m.code}
                  </td>
                  <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                    {m.isLetterPrefixed ? `Huruf (${m.prefixLetter || '-'})` : 'Numerik'}
                  </td>
                  <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">{m.name}</td>
                  <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                    {m.location || <span className="text-slate-400">Belum diset</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{m.category}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    <button
                      type="button"
                      onClick={() => onViewMachineParts(m.code)}
                      className="text-blue-700 hover:underline dark:text-blue-400 cursor-pointer"
                    >
                      {cnt.toLocaleString('id-ID')}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                    {m.hashtags.map((t) => `#${t}`).join(' · ') || '-'}
                  </td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{m.notes || '-'}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex items-center justify-center gap-0.5">
                      <IconBtn
                        size="sm"
                        tooltip={`Lihat ${cnt} sparepart mesin ${m.code}`}
                        onClick={() => onViewMachineParts(m.code)}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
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
      <div className="flex-1 space-y-2 overflow-y-auto pb-20 md:hidden">
        {filtered.map((m) => {
          const cnt = partCounts.get(m.code) || 0;
          return (
            <div
              key={m.code}
              className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {m.code} · <span className="font-sans text-xs font-normal text-slate-500">{m.isLetterPrefixed ? 'Huruf' : 'Numerik'}</span>
                  </div>
                  <div className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">{m.name}</div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Gedung: <strong className="text-slate-700 dark:text-slate-200">{m.location || 'Belum diset'}</strong> · {cnt} part
                  </div>
                </div>
                <div className="flex gap-1">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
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
            <form onSubmit={submitForm} className="space-y-3 px-5 py-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Kode Mesin</span>
                  <input
                    required
                    disabled={!isAdding}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="cth: 100 atau E-401"
                    className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 font-mono text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Kategori</span>
                  <input
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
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
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Catatan</span>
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
