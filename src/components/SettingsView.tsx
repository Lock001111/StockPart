import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Laptop,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import { formatTimestampId } from '../constants/defaults';
import type {
  AppMeta,
  AppSettings,
  ColorRule,
  DimParamDef,
  DimTemplate,
  PartDimensionType,
  ThemeMode,
} from '../types';
import { IconBtn } from './IconBtn';

interface SettingsViewProps {
  settings: AppSettings;
  meta: AppMeta;
  editMode: boolean;
  totalParts: number;
  totalMachines: number;
  totalRefs: number;
  pwaState: {
    isInstallable: boolean;
    isInstalled: boolean;
    isIOS: boolean;
    isOnline: boolean;
    swReady: boolean;
    install: () => Promise<boolean>;
  };
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetFromSeed: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  meta,
  editMode,
  totalParts,
  totalMachines,
  totalRefs,
  pwaState,
  onUpdateSettings,
  onResetFromSeed,
}) => {
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#0D9488');
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeTemplate, setNewTypeTemplate] = useState<DimTemplate>('lip_seal');
  const [newTypeKeywords, setNewTypeKeywords] = useState('');
  const [resetConfirm, setResetConfirm] = useState(false);

  // Per-part parameter addition drafts
  const [paramDraft, setParamDraft] = useState<Record<string, { label: string; short: string; unit: string; role: DimParamDef['role'] }>>({});

  const updateColorRule = (key: string, patch: Partial<ColorRule>) => {
    onUpdateSettings({
      colorRules: settings.colorRules.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    });
  };

  const addColorRule = () => {
    const name = newColorName.trim();
    if (!name) return;
    const cleanHex = newColorHex.replace('#', '').toUpperCase();
    const key = `custom_${Date.now()}`;
    onUpdateSettings({
      colorRules: [
        ...settings.colorRules,
        {
          key,
          name,
          label: '',
          bgLight: '#FFFFFF',
          textLight: newColorHex,
          bgDark: '#0F172A',
          textDark: newColorHex,
          swatchHex: newColorHex,
          excelBgHex: 'FFFFFF',
          excelTextHex: cleanHex.length === 6 ? cleanHex : '0F172A',
        },
      ],
    });
    setNewColorName('');
  };

  const updateDimType = (typeId: string, updater: (dt: PartDimensionType) => PartDimensionType) => {
    onUpdateSettings({
      dimensionTypes: settings.dimensionTypes.map((dt) => (dt.id === typeId ? updater(dt) : dt)),
    });
  };

  const moveDimensionOrder = (typeId: string, idx: number, dir: -1 | 1) => {
    updateDimType(typeId, (dt) => {
      const nextOrder = [...dt.dimensionOrder];
      const target = idx + dir;
      if (target < 0 || target >= nextOrder.length) return dt;
      [nextOrder[idx], nextOrder[target]] = [nextOrder[target], nextOrder[idx]];
      return { ...dt, dimensionOrder: nextOrder };
    });
  };

  const toggleParamInOrder = (typeId: string, paramKey: string) => {
    updateDimType(typeId, (dt) => {
      const exists = dt.dimensionOrder.includes(paramKey);
      if (exists && dt.dimensionOrder.length <= 2) return dt;
      return {
        ...dt,
        dimensionOrder: exists
          ? dt.dimensionOrder.filter((k) => k !== paramKey)
          : [...dt.dimensionOrder, paramKey],
      };
    });
  };

  const addParamToType = (typeId: string) => {
    const draft = paramDraft[typeId];
    if (!draft || !draft.label.trim()) return;
    const shortLabel = (draft.short.trim() || draft.label.slice(0, 3)).toUpperCase();
    const keyBase = shortLabel.replace(/[^A-Z0-9_]/gi, '') || `P${Date.now()}`;
    updateDimType(typeId, (dt) => {
      const uniqueKey = dt.params.some((p) => p.key === keyBase) ? `${keyBase}_${dt.params.length + 1}` : keyBase;
      return {
        ...dt,
        params: [
          ...dt.params,
          {
            key: uniqueKey,
            label: draft.label.trim(),
            shortLabel,
            unit: draft.unit.trim() || 'mm',
            role: draft.role,
          },
        ],
        sampleValues: { ...dt.sampleValues, [uniqueKey]: 10 },
      };
    });
    setParamDraft((prev) => ({
      ...prev,
      [typeId]: { label: '', short: '', unit: 'mm', role: 'width' },
    }));
  };

  const removeParamFromType = (typeId: string, paramKey: string) => {
    updateDimType(typeId, (dt) => {
      if (dt.params.length <= 1) return dt;
      const nextParams = dt.params.filter((p) => p.key !== paramKey);
      const nextOrder = dt.dimensionOrder.filter((k) => k !== paramKey);
      const nextAutoKey = dt.autoParamKey === paramKey ? null : dt.autoParamKey;
      return {
        ...dt,
        params: nextParams,
        dimensionOrder: nextOrder.length > 0 ? nextOrder : [nextParams[0].key],
        autoParamKey: nextAutoKey,
        autoCalcMode: nextAutoKey ? dt.autoCalcMode : 'none',
      };
    });
  };

  const addDimensionType = () => {
    const name = newTypeName.trim();
    if (!name) return;
    const id = `dim_${Date.now()}`;
    const kwList = newTypeKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const newType: PartDimensionType = {
      id,
      name,
      template: newTypeTemplate,
      keywords: kwList.length > 0 ? kwList : [name.toLowerCase()],
      params:
        newTypeTemplate === 'torus'
          ? [
              { key: 'CS', label: 'Tebal (CS)', shortLabel: 'CS', unit: 'mm', role: 'cs' },
              { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id' },
              { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od' },
            ]
          : [
              { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id' },
              { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od' },
              { key: 'W', label: 'Tebal / Lebar (T)', shortLabel: 'T', unit: 'mm', role: 'width' },
            ],
      dimensionOrder: newTypeTemplate === 'torus' ? ['CS', 'ID'] : ['ID', 'OD', 'W'],
      autoCalcMode: newTypeTemplate === 'torus' ? 'torus' : 'none',
      autoParamKey: newTypeTemplate === 'torus' ? 'OD' : null,
      sampleValues: newTypeTemplate === 'torus' ? { CS: 3, ID: 20, OD: 26 } : { ID: 30, OD: 50, W: 10 },
    };
    onUpdateSettings({ dimensionTypes: [...settings.dimensionTypes, newType] });
    setNewTypeName('');
    setNewTypeKeywords('');
  };

  const deleteDimensionType = (id: string) => {
    if (settings.dimensionTypes.length <= 1) return;
    onUpdateSettings({
      dimensionTypes: settings.dimensionTypes.filter((d) => d.id !== id),
    });
  };

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col gap-4 overflow-y-auto pb-24 text-xs md:pb-6">
      {/* 1. Theme Selection */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Tema Tampilan
        </h2>
        <p className="mt-0.5 text-slate-500 dark:text-slate-400">
          Default mengikuti pengaturan perangkat (Terang / Gelap).
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ['system', 'Ikuti Sistem', Monitor],
              ['light', 'Terang', Sun],
              ['dark', 'Gelap', Moon],
            ] as [ThemeMode, string, React.FC<{ className?: string }>][]
          ).map(([mode, lbl, Icon]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onUpdateSettings({ themeMode: mode })}
              className={`inline-flex h-9 items-center gap-2 rounded-md border px-3 font-medium transition-colors cursor-pointer ${
                settings.themeMode === mode
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {lbl}
            </button>
          ))}
        </div>
      </section>

      {/* 2. Editable Font-Color Rules Matching Source Spreadsheet (#6) */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Pengaturan Warna Font Status (Sesuai File Asli)
        </h2>
        <p className="mt-0.5 text-slate-500 dark:text-slate-400">
          Aplikasi menampilkan warna pada <strong>teks/font</strong> (latar putih bersih) agar sama persis dengan file Excel sumber. Keterangan warna lain dapat dikosongi atau diisi sesuai kebutuhan.
        </p>
        <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {settings.colorRules.map((c) => (
            <div key={c.key} className="flex flex-wrap items-center gap-2 py-2">
              <span
                className="inline-flex h-7 w-9 shrink-0 items-center justify-center rounded border border-slate-300 font-mono text-xs font-bold"
                style={{ backgroundColor: c.bgLight, color: c.textLight }}
                title="Pratinjau warna teks pada tabel"
              >
                Aa
              </span>
              <span className="w-16 font-medium text-slate-800 dark:text-slate-200">{c.name}</span>
              <input
                type="text"
                value={c.label}
                onChange={(e) => updateColorRule(c.key, { label: e.target.value })}
                placeholder="Isi keterangan arti warna..."
                className="h-8 min-w-[160px] flex-1 rounded border border-slate-300 bg-slate-50 px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <label className="flex items-center gap-1 text-[10px] text-slate-500" title="Warna teks (font)">
                <span>Teks</span>
                <input
                  type="color"
                  value={c.textLight}
                  onChange={(e) => {
                    const hex = e.target.value;
                    updateColorRule(c.key, {
                      textLight: hex,
                      swatchHex: hex,
                      excelTextHex: hex.replace('#', '').toUpperCase(),
                    });
                  }}
                  className="h-7 w-8 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-slate-700"
                />
              </label>
              <label className="flex items-center gap-1 text-[10px] text-slate-500" title="Warna latar (opsional, default putih)">
                <span>Latar</span>
                <input
                  type="color"
                  value={c.bgLight}
                  onChange={(e) => {
                    const hex = e.target.value;
                    updateColorRule(c.key, {
                      bgLight: hex,
                      excelBgHex: hex.replace('#', '').toUpperCase(),
                    });
                  }}
                  className="h-7 w-8 cursor-pointer rounded border border-slate-300 bg-transparent dark:border-slate-700"
                />
              </label>
              {!c.isDefault && editMode && (
                <IconBtn
                  size="sm"
                  tone="danger"
                  tooltip="Hapus warna kustom"
                  onClick={() =>
                    onUpdateSettings({
                      colorRules: settings.colorRules.filter((x) => x.key !== c.key),
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </IconBtn>
              )}
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <input
            type="text"
            value={newColorName}
            onChange={(e) => setNewColorName(e.target.value)}
            placeholder="Tambah nama warna baru..."
            className="h-8 w-44 rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="color"
            value={newColorHex}
            onChange={(e) => setNewColorHex(e.target.value)}
            className="h-8 w-9 cursor-pointer rounded border border-slate-300 dark:border-slate-700"
            title="Pilih warna font baru"
          />
          <button
            type="button"
            onClick={addColorRule}
            className="inline-flex h-8 items-center gap-1 rounded bg-slate-900 px-3 font-medium text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Warna
          </button>
        </div>
      </section>

      {/* 3. Dimension Order, Smart Search Aliases, Auto-Calc & Custom Params (#7, #11) */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Susunan Ukuran Part, Alias Smart Search & Parameter Otomatis
        </h2>
        <p className="mt-0.5 text-slate-500 dark:text-slate-400">
          Atur urutan dimensi ketat untuk <strong>Defined Search</strong>, daftar alias kata kunci untuk <strong>Smart Search</strong> (mis. <code className="font-mono">o-ring, oring, o ring</code>), serta parameter kustom tiap part.
        </p>

        <div className="mt-3 space-y-3">
          {settings.dimensionTypes.map((dt) => {
            const pDraft = paramDraft[dt.id] || { label: '', short: '', unit: 'mm', role: 'width' };
            const autoVal = dt.autoCalcMode === 'torus' && dt.autoParamKey ? dt.autoParamKey : '__none__';

            return (
              <div key={dt.id} className="space-y-2.5 rounded-md border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{dt.name}</span>
                    <span className="ml-2 font-mono text-blue-700 dark:text-blue-300">
                      ({dt.dimensionOrder.join(' × ')})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400">
                      <span>Otomatis:</span>
                      <select
                        value={autoVal}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateDimType(dt.id, (cur) => ({
                            ...cur,
                            autoCalcMode: v === '__none__' ? 'none' : 'torus',
                            autoParamKey: v === '__none__' ? null : v,
                          }));
                        }}
                        className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      >
                        <option value="__none__">Tidak ada</option>
                        {dt.params
                          .filter((p) => p.role === 'id' || p.role === 'od' || p.role === 'cs')
                          .map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.shortLabel}
                            </option>
                          ))}
                      </select>
                    </label>
                    {settings.dimensionTypes.length > 1 && (
                      <IconBtn
                        size="sm"
                        tone="danger"
                        tooltip="Hapus tipe part"
                        onClick={() => deleteDimensionType(dt.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconBtn>
                    )}
                  </div>
                </div>

                {/* Defined Search Order */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-500">Urutan Defined:</span>
                  {dt.dimensionOrder.map((k, idx) => {
                    const p = dt.params.find((x) => x.key === k);
                    return (
                      <div
                        key={k}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
                      >
                        <span className="font-mono text-[11px] font-semibold">
                          {idx + 1}. {p?.shortLabel || k}
                        </span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveDimensionOrder(dt.id, idx, -1)}
                          title="Geser ke depan"
                          className="rounded p-0.5 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3 -rotate-90" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === dt.dimensionOrder.length - 1}
                          onClick={() => moveDimensionOrder(dt.id, idx, 1)}
                          title="Geser ke belakang"
                          className="rounded p-0.5 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3 -rotate-90" />
                        </button>
                      </div>
                    );
                  })}
                  <span className="text-[11px] text-slate-400">|</span>
                  {dt.params.map((p) => {
                    const active = dt.dimensionOrder.includes(p.key);
                    return (
                      <label key={p.key} className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleParamInOrder(dt.id, p.key)}
                        />
                        <span>{p.shortLabel}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Smart Search Alias Keywords (#7) */}
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-500">
                    Alias / Kata Kunci Smart Search (pisahkan dengan koma)
                  </span>
                  <input
                    value={dt.keywords.join(', ')}
                    onChange={(e) => {
                      const nextKws = e.target.value
                        .split(',')
                        .map((s) => s.trim().toLowerCase())
                        .filter(Boolean);
                      updateDimType(dt.id, (cur) => ({ ...cur, keywords: nextKws }));
                    }}
                    placeholder="cth: o-ring, oring, o ring"
                    className="h-8 w-full rounded border border-slate-300 bg-slate-50 px-2.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </label>

                {/* Custom Parameters List + Quick Add (#11) */}
                <div className="space-y-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                  <span className="block text-[11px] font-medium text-slate-500">
                    Parameter Dimensi ({dt.params.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {dt.params.map((p) => (
                      <div
                        key={p.key}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                      >
                        <span className="font-semibold">{p.label}</span>
                        <span className="font-mono text-slate-400">({p.shortLabel}, {p.unit})</span>
                        {dt.params.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeParamFromType(dt.id, p.key)}
                            className="ml-0.5 text-red-500 hover:text-red-700 cursor-pointer"
                            title="Hapus parameter"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <input
                      value={pDraft.label}
                      onChange={(e) =>
                        setParamDraft((prev) => ({
                          ...prev,
                          [dt.id]: { ...pDraft, label: e.target.value },
                        }))
                      }
                      placeholder="Label parameter baru"
                      className="h-7 min-w-[140px] flex-1 rounded border border-slate-300 bg-white px-2 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      value={pDraft.short}
                      onChange={(e) =>
                        setParamDraft((prev) => ({
                          ...prev,
                          [dt.id]: { ...pDraft, short: e.target.value },
                        }))
                      }
                      placeholder="Kode"
                      className="h-7 w-16 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      value={pDraft.unit}
                      onChange={(e) =>
                        setParamDraft((prev) => ({
                          ...prev,
                          [dt.id]: { ...pDraft, unit: e.target.value },
                        }))
                      }
                      placeholder="mm"
                      className="h-7 w-12 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    />
                    <select
                      value={pDraft.role}
                      onChange={(e) =>
                        setParamDraft((prev) => ({
                          ...prev,
                          [dt.id]: { ...pDraft, role: e.target.value as DimParamDef['role'] },
                        }))
                      }
                      className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="width">Lebar/T</option>
                      <option value="id">ID</option>
                      <option value="od">OD</option>
                      <option value="cs">CS</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => addParamToType(dt.id)}
                      className="inline-flex h-7 items-center gap-1 rounded bg-slate-800 px-2.5 text-[11px] font-medium text-white dark:bg-slate-200 dark:text-slate-900 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Param
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <input
            type="text"
            value={newTypeName}
            onChange={(e) => setNewTypeName(e.target.value)}
            placeholder="Daftarkan tipe part baru (cth: V-Belt, Mechanical Seal)"
            className="h-8 min-w-[200px] flex-1 rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={newTypeKeywords}
            onChange={(e) => setNewTypeKeywords(e.target.value)}
            placeholder="Alias (cth: v-belt, vbelt)"
            className="h-8 w-44 rounded border border-slate-300 bg-white px-2.5 dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={newTypeTemplate}
            onChange={(e) => setNewTypeTemplate(e.target.value as DimTemplate)}
            className="h-8 rounded border border-slate-300 bg-white px-2 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="lip_seal">Model 3D Lip Seal</option>
            <option value="oil_seal">Model 3D Oil Seal</option>
            <option value="torus">Model 3D O-Ring</option>
            <option value="bearing">Model 3D Bearing</option>
            <option value="custom">Model 3D Cincin Kustom</option>
          </select>
          <button
            type="button"
            onClick={addDimensionType}
            className="inline-flex h-8 items-center gap-1 rounded bg-blue-600 px-3 font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Daftar Tipe
          </button>
        </div>
      </section>

      {/* 4. Offline PWA Readiness */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Status Offline & Instalasi PWA (PC & HP)
            </h2>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              Akses internet hanya diperlukan 1 kali saat membuka link <code className="font-mono">github.io</code>.
            </p>
          </div>
          {!pwaState.isInstalled && pwaState.isInstallable && (
            <button
              type="button"
              onClick={pwaState.install}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-blue-600 px-3.5 font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Install di Perangkat Ini
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Cache Offline (SW)</div>
            <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {pwaState.swReady ? 'Siap Offline' : 'Aktif setelah build'}
            </div>
          </div>
          <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Mode Instalasi</div>
            <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
              {pwaState.isInstalled ? 'Terinstal (Standalone)' : 'Browser'}
            </div>
          </div>
          <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Baris Lokal</div>
            <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
              {totalParts.toLocaleString('id-ID')} / {totalMachines} msn
            </div>
          </div>
          <div className="rounded border border-slate-200 p-2.5 dark:border-slate-800">
            <div className="text-[10px] text-slate-500">Ref. Dimensi Offline</div>
            <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
              {totalRefs} tersimpan
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded bg-slate-50 p-3 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
          <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <div>
            <strong>Cara Install di PC (Chrome / Edge / Brave):</strong> buka tautan <code className="font-mono">github.io</code> → klik ikon <em>Install GudangPart</em> di sisi kanan address bar (atau tombol di atas) → aplikasi muncul di Desktop/Start Menu dan berjalan 100% offline.
            <br />
            <strong>Cara Install di HP:</strong> Android Chrome → menu titik tiga → <em>Tambahkan ke layar utama</em>. iPhone Safari → ikon <em>Share</em> → <em>Add to Home Screen</em>.
          </div>
        </div>
      </section>

      {/* 5. GitHub Pages Deployment Guide */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Panduan Deploy ke GitHub Pages (<code className="font-mono">github.io</code>)
        </h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-slate-700 dark:text-slate-300">
          <li>Buat repositori baru di GitHub (mis. <code className="font-mono">gudang-part</code>) dan unggah/push seluruh kode proyek ke branch <code className="font-mono">main</code>.</li>
          <li>File workflow otomatis sudah disiapkan di <code className="font-mono">.github/workflows/deploy.yml</code>.</li>
          <li>Di GitHub, buka <strong>Settings → Pages → Build and deployment → Source</strong> lalu pilih <strong>GitHub Actions</strong>.</li>
          <li>Setiap kali ada push ke <code className="font-mono">main</code>, GitHub akan mem-build folder <code className="font-mono">dist/</code> dan menayangkan di <code className="font-mono">https://&lt;username&gt;.github.io/gudang-part/</code>.</li>
          <li>Buka tautan tersebut <strong>1 kali dengan internet</strong> di PC dan HP, tunggu hingga status <em>Siap Offline</em> muncul, lalu install sebagai aplikasi PWA. Setelah itu seluruh fitur (termasuk kamera QR & P2P lokal) berjalan offline lewat HTTPS cache.</li>
        </ol>
      </section>

      {/* 6. Reset Data */}
      <section className="rounded-lg border border-red-200 bg-red-50/40 p-4 dark:border-red-900/60 dark:bg-red-950/20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-red-800 dark:text-red-300">
              Muat Ulang Data Awal CSV
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Update terakhir: {formatTimestampId(meta.lastBulkUpdateAt)} · Sumber: {meta.lastSourceFile}
            </p>
          </div>
          {!resetConfirm ? (
            <button
              type="button"
              onClick={() => setResetConfirm(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-red-300 bg-white px-3 font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset ke CSV Awal
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setResetConfirm(false)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  setResetConfirm(false);
                  await onResetFromSeed();
                }}
                className="rounded bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                Ya, Muat Ulang
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
