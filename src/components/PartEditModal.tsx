import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  composeFullKode,
  extractDisplayPartCode,
  extractMachineCode,
  isValidLocationFormat,
  isValidPartCodeFormat,
  normalizeKode,
  parseSaldo,
} from '../lib/codeParser';
import type { ColorRule, CustomLocationRule, Machine, PartNote, SparePart } from '../types';
import { IconBtn } from './IconBtn';

interface PartEditModalProps {
  open: boolean;
  initialPart: SparePart | null;
  existingParts?: SparePart[];
  isAdjustingInvalid?: boolean;
  adjustMode?: 'code' | 'location' | null;
  machines: Machine[];
  colorRules: ColorRule[];
  customLocationRules?: CustomLocationRule[];
  onClose: () => void;
  onSave: (
    part: SparePart,
    newMachineIfNeeded?: Machine,
    originalKode?: string,
    adjustKind?: 'code' | 'location',
  ) => void;
}

export const PartEditModal: React.FC<PartEditModalProps> = ({
  open,
  initialPart,
  existingParts = [],
  isAdjustingInvalid = false,
  adjustMode = null,
  machines,
  colorRules,
  customLocationRules = [],
  onClose,
  onSave,
}) => {
  const [kode6, setKode6] = useState('');
  const [machineCode, setMachineCode] = useState('');
  const [namaBarang, setNamaBarang] = useState('');
  const [satuan, setSatuan] = useState('BH');
  const [saldoRaw, setSaldoRaw] = useState('0');
  const [lokasi, setLokasi] = useState('');
  const [relocationNote, setRelocationNote] = useState('');
  const [kategori, setKategori] = useState('SPAREPART');
  const defaultRuleKey =
    colorRules.find((c) => c.key !== 'empty')?.key || colorRules[0]?.key || 'hitam';
  const [colorKey, setColorKey] = useState(defaultRuleKey);
  const [hashtagsText, setHashtagsText] = useState('');
  const [notes, setNotes] = useState<PartNote[]>([]);
  const [newNote, setNewNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setNewNote('');
    if (initialPart) {
      const link = extractMachineCode(initialPart.kode, initialPart.section);
      const valid = isValidPartCodeFormat(initialPart.kode).valid;
      // Show only 6-digit code in Kode Barang field (#7)
      setKode6(valid ? extractDisplayPartCode(initialPart.kode) : initialPart.kode);
      setMachineCode(link.machineCode === 'UMUM' ? initialPart.machineCode : link.machineCode);
      setNamaBarang(initialPart.namaBarang);
      setSatuan(initialPart.satuan);
      setSaldoRaw(initialPart.saldoRaw || String(initialPart.saldo ?? ''));
      setLokasi(initialPart.lokasi);
      setRelocationNote(initialPart.relocationNote || '');
      setKategori(initialPart.kategori || (link.isLetterPrefixed ? 'SUBKODE' : 'SPAREPART'));
      setColorKey(initialPart.colorKey);
      setHashtagsText(initialPart.hashtags.join(', '));
      setNotes(initialPart.notes);
    } else {
      setKode6('');
      setMachineCode('');
      setNamaBarang('');
      setSatuan('BH');
      setSaldoRaw('1');
      setLokasi('');
      setRelocationNote('');
      setKategori('SPAREPART');
      setColorKey(defaultRuleKey);
      setHashtagsText('');
      setNotes([]);
    }
  }, [open, initialPart, defaultRuleKey]);

  if (!open) return null;

  const previewFullKode = composeFullKode(machineCode, kode6);
  const previewValid = isValidPartCodeFormat(previewFullKode);
  const locationValidation = isValidLocationFormat(lokasi, customLocationRules);
  const effectiveAdjustMode = adjustMode ?? (isAdjustingInvalid ? 'code' : null);

  const handleKode6Change = (val: string) => {
    // If user pastes a full canonical code, auto-split it cleanly
    if (isValidPartCodeFormat(val).valid) {
      const link = extractMachineCode(val);
      setMachineCode(link.machineCode);
      setKode6(extractDisplayPartCode(val));
      return;
    }
    setKode6(val);
  };

  const addNote = () => {
    const t = newNote.trim();
    if (!t) return;
    setNotes((prev) => [...prev, { id: `n_${Date.now()}_${prev.length}`, text: t, createdAt: new Date().toISOString() }]);
    setNewNote('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const composed = normalizeKode(composeFullKode(machineCode, kode6));
    if (!composed) {
      setError('Kode sparepart wajib diisi.');
      return;
    }
    const formatCheck = isValidPartCodeFormat(composed);
    if (isAdjustingInvalid && !formatCheck.valid) {
      setError(`Kode masih belum valid: ${formatCheck.reason}. Gunakan Kode Mesin + 6 digit (mis. 100 + 100101 atau E + 401002).`);
      return;
    }
    const duplicate = existingParts.find(
      (p) => p.id !== initialPart?.id && normalizeKode(p.kode) === composed,
    );
    if (duplicate) {
      setError(`Kode "${composed}" sudah terdaftar pada item lain (${duplicate.namaBarang || 'tanpa nama'}). Gunakan kode berbeda.`);
      return;
    }
    const link = extractMachineCode(composed);
    const finalMachine = (link.isLetterPrefixed ? link.machineCode : machineCode || link.machineCode)
      .trim()
      .toUpperCase();
    const nowIso = new Date().toISOString();
    const parsedTags = hashtagsText
      .split(/[,;\s]+/)
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean);

    const savedPart: SparePart = {
      id: initialPart ? initialPart.id : `${composed}_${Date.now()}`,
      kode: composed,
      section: link.isLetterPrefixed ? 'SUBKODE' : initialPart?.section || 'SPAREPART',
      machineCode: finalMachine,
      isLetterPrefixed: link.isLetterPrefixed || /^[A-Z]/.test(finalMachine),
      namaBarang: namaBarang.trim(),
      satuan: satuan.trim().toUpperCase(),
      saldo: parseSaldo(saldoRaw),
      saldoRaw: saldoRaw.trim(),
      lokasi: lokasi.trim(),
      relocationNote: relocationNote.trim() || undefined,
      kategori: kategori.trim() || (link.isLetterPrefixed ? 'SUBKODE' : 'SPAREPART'),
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
        category: savedPart.section === 'SUBKODE' ? 'SUBKODE' : 'SPAREPART',
        hashtags: [],
        notes: '',
        updatedAt: nowIso,
      };
    }

    const isCodeAdjustment = effectiveAdjustMode === 'code' || (!!initialPart && initialPart.kode !== composed);
    const isLocationAdjustment =
      effectiveAdjustMode === 'location' ||
      (!!initialPart && initialPart.lokasi.trim() !== lokasi.trim());

    const originalKodeToTrack =
      initialPart && (isCodeAdjustment || isLocationAdjustment) ? initialPart.kode : undefined;
    const adjustKind: 'code' | 'location' | undefined = isCodeAdjustment
      ? 'code'
      : isLocationAdjustment
        ? 'location'
        : undefined;

    onSave(savedPart, autoMachine, originalKodeToTrack, adjustKind);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initialPart ? 'Edit Sparepart' : 'Tambah Sparepart Baru'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-xs sm:p-3"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800 sm:px-4">
          <h2 className="min-w-0 truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {effectiveAdjustMode === 'code'
              ? `Sesuaikan Kode Tidak Valid — ${initialPart?.kode || '(kosong)'}`
              : effectiveAdjustMode === 'location'
                ? `Sesuaikan Lokasi Tidak Sesuai Format — ${extractDisplayPartCode(initialPart?.kode || '')}`
                : initialPart
                  ? `Edit Sparepart — ${extractDisplayPartCode(initialPart.kode)}`
                  : 'Tambah Sparepart Baru'}
          </h2>
          <IconBtn size="sm" tooltip="Tutup" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconBtn>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-3 text-xs sm:px-4">
          {(effectiveAdjustMode === 'code' || effectiveAdjustMode === 'location') && (
            <div className="mb-2.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              {effectiveAdjustMode === 'location'
                ? 'Penyesuaian lokasi ini akan memperbaiki format penyimpanan rak dan '
                : 'Penyesuaian ini akan memindahkan item ke stok valid dan '}
              <strong>diingat otomatis</strong> saat impor ulang file dari sumber yang sama.
            </div>
          )}
          {error && (
            <div className="mb-2.5 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-[11px] text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 md:grid-cols-12">
            {/* Left column: core sparepart fields */}
            <div className="space-y-2.5 md:col-span-7">
              <div className="grid grid-cols-12 gap-2">
                <label className="col-span-4 block">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Kode Mesin
                  </span>
                  <input
                    type="text"
                    value={machineCode}
                    onChange={(e) => setMachineCode(e.target.value.toUpperCase())}
                    placeholder="100 / E"
                    required
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="col-span-8 block">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Kode Barang (6 digit saja)
                  </span>
                  <input
                    type="text"
                    value={kode6}
                    onChange={(e) => handleKode6Change(e.target.value)}
                    placeholder="100101 atau 401002"
                    required
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
              </div>

              <div className="-mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Kode gabungan:</span>
                <strong
                  className={`font-mono ${
                    previewValid.valid
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {previewFullKode || '-'}
                </strong>
                {!previewValid.valid && kode6 && (
                  <span className="text-amber-700 dark:text-amber-400">({previewValid.reason})</span>
                )}
              </div>

              <label className="block">
                <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Nama Barang
                </span>
                <input
                  type="text"
                  value={namaBarang}
                  onChange={(e) => setNamaBarang(e.target.value)}
                  placeholder="cth: LIP SEAL 40x50x25 mm"
                  className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
                <label className="block sm:col-span-2">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Satuan
                  </span>
                  <input
                    type="text"
                    value={satuan}
                    onChange={(e) => setSatuan(e.target.value)}
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="block sm:col-span-3">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Saldo Stok
                  </span>
                  <input
                    type="text"
                    value={saldoRaw}
                    onChange={(e) => setSaldoRaw(e.target.value)}
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="block sm:col-span-3">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Kategori
                  </span>
                  <input
                    type="text"
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value)}
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
                <label className="block sm:col-span-4">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Status Warna
                  </span>
                  <select
                    value={colorKey}
                    onChange={(e) => setColorKey(e.target.value)}
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {colorRules.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name} {c.label ? `(${c.label})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Lokasi Rak (cth: A.1 - 3.4, A.1 - 5, atau VIII - B.1)
                  </span>
                  <input
                    type="text"
                    value={lokasi}
                    onChange={(e) => setLokasi(e.target.value)}
                    placeholder="cth: A.1 - 3.4 / A.1 - 5 / VIII - B.1"
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {lokasi.trim() && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      {locationValidation.valid ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {locationValidation.matchedRuleName
                            ? `✓ Format lokasi dikenali (Aturan: ${locationValidation.matchedRuleName})`
                            : '✓ Format lokasi sesuai standar'}
                        </span>
                      ) : (
                        <>
                          <span className="text-amber-700 dark:text-amber-300">
                            {locationValidation.reason}
                          </span>
                          {locationValidation.suggested && (
                            <button
                              type="button"
                              onClick={() => setLokasi(locationValidation.suggested!)}
                              className="rounded border border-blue-300 bg-blue-50 px-1.5 py-0.5 font-mono font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 cursor-pointer"
                            >
                              Pakai: {locationValidation.suggested}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </label>
                <label className="block">
                  <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Relokasi / Alias Kode
                  </span>
                  <input
                    type="text"
                    value={relocationNote}
                    onChange={(e) => setRelocationNote(e.target.value)}
                    placeholder="cth: PINDAH KODE 263 -263105"
                    className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-0.5 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Hashtag (pisahkan koma/spasi)
                </span>
                <input
                  type="text"
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  placeholder="pompa, seal, sama_mesin102"
                  className="h-8 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>

            {/* Right column: compact Notes editor */}
            <div className="flex flex-col rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/50 md:col-span-5">
              <span className="mb-1.5 block text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Catatan Fungsi &amp; Pemakaian ({notes.length})
              </span>
              <div className="flex-1 space-y-1.5">
                {notes.length === 0 ? (
                  <p className="py-2 text-[11px] italic text-slate-400">
                    Belum ada catatan. Tambahkan di bawah.
                  </p>
                ) : (
                  notes.map((n, idx) => (
                    <div key={n.id} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={n.text}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNotes((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, text: val } : x)),
                          );
                        }}
                        className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <IconBtn
                        size="sm"
                        tone="danger"
                        tooltip="Hapus catatan"
                        onClick={() => setNotes((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3 w-3" />
                      </IconBtn>
                    </div>
                  ))
                )}
              </div>
              <div className="mt-2 flex items-center gap-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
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
                  placeholder="Catatan baru lalu tekan +"
                  className="h-8 min-w-0 flex-1 rounded border border-dashed border-slate-300 bg-white px-2 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <IconBtn size="sm" tone="primary" tooltip="Tambah catatan (+)" onClick={addNote}>
                  <Plus className="h-4 w-4" />
                </IconBtn>
              </div>
            </div>
          </div>

          <div className="mt-3 flex justify-end gap-2 border-t border-slate-200 pt-2.5 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              Simpan Perubahan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
