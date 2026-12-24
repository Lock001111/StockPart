import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { extractMachineCode, normalizeKode, parseSaldo } from '../lib/codeParser';
import type { ColorRule, Machine, PartNote, SparePart } from '../types';
import { IconBtn } from './IconBtn';

interface PartEditModalProps {
  open: boolean;
  initialPart: SparePart | null;
  machines: Machine[];
  colorRules: ColorRule[];
  onClose: () => void;
  onSave: (part: SparePart, newMachineIfNeeded?: Machine) => void;
}

export const PartEditModal: React.FC<PartEditModalProps> = ({
  open,
  initialPart,
  machines,
  colorRules,
  onClose,
  onSave,
}) => {
  const [kode, setKode] = useState('');
  const [machineCode, setMachineCode] = useState('');
  const [namaBarang, setNamaBarang] = useState('');
  const [satuan, setSatuan] = useState('BH');
  const [saldoRaw, setSaldoRaw] = useState('0');
  const [lokasi, setLokasi] = useState('');
  const [relocationNote, setRelocationNote] = useState('');
  const [kategori, setKategori] = useState('Sparepart');
  const [colorKey, setColorKey] = useState('available');
  const [hashtagsText, setHashtagsText] = useState('');
  const [notes, setNotes] = useState<PartNote[]>([]);
  const [newNote, setNewNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setNewNote('');
    if (initialPart) {
      setKode(initialPart.kode);
      setMachineCode(initialPart.machineCode);
      setNamaBarang(initialPart.namaBarang);
      setSatuan(initialPart.satuan);
      setSaldoRaw(initialPart.saldoRaw || String(initialPart.saldo ?? ''));
      setLokasi(initialPart.lokasi);
      setRelocationNote(initialPart.relocationNote || '');
      setKategori(initialPart.kategori);
      setColorKey(initialPart.colorKey);
      setHashtagsText(initialPart.hashtags.join(', '));
      setNotes(initialPart.notes);
    } else {
      setKode('');
      setMachineCode('');
      setNamaBarang('');
      setSatuan('BH');
      setSaldoRaw('1');
      setLokasi('');
      setRelocationNote('');
      setKategori('Sparepart');
      setColorKey('new');
      setHashtagsText('');
      setNotes([]);
    }
  }, [open, initialPart]);

  if (!open) return null;

  const handleKodeChange = (val: string) => {
    setKode(val);
    if (val.trim()) {
      const link = extractMachineCode(val);
      setMachineCode(link.machineCode);
    }
  };

  const addNote = () => {
    const t = newNote.trim();
    if (!t) return;
    setNotes((prev) => [...prev, { id: `n_${Date.now()}_${prev.length}`, text: t, createdAt: new Date().toISOString() }]);
    setNewNote('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKode = normalizeKode(kode);
    if (!cleanKode) {
      setError('Kode sparepart wajib diisi.');
      return;
    }
    const link = extractMachineCode(cleanKode);
    const finalMachine = (machineCode || link.machineCode).trim().toUpperCase();
    const nowIso = new Date().toISOString();
    const parsedTags = hashtagsText
      .split(/[,;\s]+/)
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean);

    const savedPart: SparePart = {
      id: initialPart ? initialPart.id : `${cleanKode}_${Date.now()}`,
      kode: cleanKode,
      section: link.isLetterPrefixed ? 'SUBKODE' : initialPart?.section || 'SPAREPART',
      machineCode: finalMachine,
      isLetterPrefixed: link.isLetterPrefixed || /^[A-Z]/.test(finalMachine),
      namaBarang: namaBarang.trim(),
      satuan: satuan.trim().toUpperCase(),
      saldo: parseSaldo(saldoRaw),
      saldoRaw: saldoRaw.trim(),
      lokasi: lokasi.trim(),
      relocationNote: relocationNote.trim() || undefined,
      kategori: kategori.trim() || 'Sparepart',
      colorKey,
      hashtags: Array.from(new Set(parsedTags)),
      notes,
      updatedAt: nowIso,
    };

    let autoMachine: Machine | undefined;
    if (!machines.some((m) => m.code === finalMachine)) {
      autoMachine = {
        code: finalMachine,
        isLetterPrefixed: savedPart.isLetterPrefixed,
        prefixLetter: savedPart.isLetterPrefixed ? finalMachine.match(/^[A-Z]+/)?.[0] : undefined,
        name: savedPart.isLetterPrefixed ? `Unit Subkode ${finalMachine}` : `Mesin ${finalMachine}`,
        location: '',
        category: savedPart.section === 'SUBKODE' ? 'Subkode' : 'Umum',
        hashtags: [],
        notes: '',
        updatedAt: nowIso,
      };
    }

    onSave(savedPart, autoMachine);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {initialPart ? `Edit Sparepart — ${initialPart.kode}` : 'Tambah Sparepart Baru'}
          </h2>
          <IconBtn size="sm" tooltip="Tutup" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconBtn>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {error && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block sm:col-span-2">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Kode Barang (cth: 100 -100101 atau E-401.001)
              </span>
              <input
                type="text"
                value={kode}
                onChange={(e) => handleKodeChange(e.target.value)}
                required
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Kode Mesin (Terkait)
              </span>
              <input
                type="text"
                value={machineCode}
                onChange={(e) => setMachineCode(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Nama Barang</span>
            <input
              type="text"
              value={namaBarang}
              onChange={(e) => setNamaBarang(e.target.value)}
              placeholder="cth: LIP SEAL 40x50x25 mm"
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Satuan</span>
              <input
                type="text"
                value={satuan}
                onChange={(e) => setSatuan(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Saldo Stok</span>
              <input
                type="text"
                value={saldoRaw}
                onChange={(e) => setSaldoRaw(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Kategori</span>
              <input
                type="text"
                value={kategori}
                onChange={(e) => setKategori(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Status Warna</span>
              <select
                value={colorKey}
                onChange={(e) => setColorKey(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {colorRules.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name} {c.label ? `(${c.label})` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Lokasi Rak (cth: A.1 - 5 atau III - B.2)
              </span>
              <input
                type="text"
                value={lokasi}
                onChange={(e) => setLokasi(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                Catatan Relokasi / Alias Kode (opsional)
              </span>
              <input
                type="text"
                value={relocationNote}
                onChange={(e) => setRelocationNote(e.target.value)}
                placeholder="cth: PINDAH KODE 263 -263105"
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
              Hashtag (pisahkan dengan koma/spasi, cth: pompa, seal, sama_mesin102)
            </span>
            <input
              type="text"
              value={hashtagsText}
              onChange={(e) => setHashtagsText(e.target.value)}
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </label>

          {/* Notes editor */}
          <div>
            <span className="mb-1.5 block font-medium text-slate-700 dark:text-slate-300">
              Catatan Fungsi & Pemakaian ({notes.length})
            </span>
            <div className="space-y-1.5">
              {notes.map((n, idx) => (
                <div key={n.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={n.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNotes((prev) => prev.map((x, i) => (i === idx ? { ...x, text: val } : x)));
                    }}
                    className="h-8 flex-1 rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <IconBtn
                    size="sm"
                    tone="danger"
                    tooltip="Hapus catatan"
                    onClick={() => setNotes((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </IconBtn>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addNote();
                    }
                  }}
                  placeholder="Ketik catatan baru lalu tekan +"
                  className="h-8 flex-1 rounded border border-dashed border-slate-300 bg-slate-50 px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <IconBtn size="sm" tone="primary" tooltip="Tambah catatan (+)" onClick={addNote}>
                  <Plus className="h-4 w-4" />
                </IconBtn>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              Simpan Perubahan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
