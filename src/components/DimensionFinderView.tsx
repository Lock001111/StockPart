import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  ExternalLink,
  Globe,
  MapPin,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { EMPTY_COLUMN_FILTERS, formatSaldoId, formatTimestampId } from '../constants/defaults';
import { extractDisplayPartCode } from '../lib/codeParser';
import { extractDimensionTuples, filterAndSortParts } from '../lib/searchEngine';
import type {
  DimParamDef,
  DimTemplate,
  Machine,
  PartDimensionType,
  SavedDimensionRef,
  SparePart,
} from '../types';
import { IconBtn } from './IconBtn';
import { Part3DViewer } from './Part3DViewer';

export interface DimensionViewState {
  quickQuery: string;
  matchedTypeId: string | null;
  inputs: Record<string, string>;
  showNearby: boolean;
}

interface DimensionFinderViewProps {
  dimensionTypes: PartDimensionType[];
  savedRefs: SavedDimensionRef[];
  parts: SparePart[];
  machineMap: Map<string, Machine>;
  isDark: boolean;
  isOnline: boolean;
  persistedState?: DimensionViewState;
  onStateChange?: (next: DimensionViewState) => void;
  onSaveRef: (ref: SavedDimensionRef) => void;
  onDeleteRef: (id: string) => void;
  onUpdateDimensionTypes: (next: PartDimensionType[]) => void;
  onSearchInStock: (partTypeId: string, query: string) => void;
  onCheckLocation?: (part: SparePart) => void;
  onOverlayChange?: (id: string, closer: (() => void) | null) => void;
  initialScrollTop?: number;
  onScrollTopChange?: (top: number) => void;
}

export const DimensionFinderView: React.FC<DimensionFinderViewProps> = ({
  dimensionTypes,
  savedRefs,
  parts,
  machineMap,
  isDark,
  isOnline,
  persistedState,
  onStateChange,
  onSaveRef,
  onDeleteRef,
  onUpdateDimensionTypes,
  onSearchInStock,
  onCheckLocation,
  onOverlayChange,
  initialScrollTop = 0,
  onScrollTopChange,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  // Only set when user types keywords matching a registered part type or loads a saved ref (#10)
  const [matchedTypeId, setMatchedTypeId] = useState<string | null>(
    persistedState?.matchedTypeId ?? null,
  );
  const activeType = useMemo(
    () => (matchedTypeId ? dimensionTypes.find((d) => d.id === matchedTypeId) || null : null),
    [dimensionTypes, matchedTypeId],
  );
  // Unified smart dimension search input (#10, #19)
  const [quickQuery, setQuickQuery] = useState(persistedState?.quickQuery ?? '');
  const lastEscRef = useRef<number>(0);
  const [inputs, setInputs] = useState<Record<string, string>>(persistedState?.inputs ?? {});
  const [showNearby, setShowNearby] = useState<boolean>(persistedState?.showNearby ?? false);

  // Sync Dimensi state upward so switching main menu tabs does not reset it
  useEffect(() => {
    onStateChange?.({ quickQuery, matchedTypeId, inputs, showNearby });
  }, [quickQuery, matchedTypeId, inputs, showNearby, onStateChange]);

  // Restore scroll position when returning via Back button (#6)
  useEffect(() => {
    if (scrollContainerRef.current && initialScrollTop > 0) {
      scrollContainerRef.current.scrollTop = initialScrollTop;
    }
  }, [initialScrollTop]);
  const [refTitle, setRefTitle] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [refNotes, setRefNotes] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Add Part modal (#11)
  const [showAddPart, setShowAddPart] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTemplate, setNewTemplate] = useState<DimTemplate>('lip_seal');
  const [newKeywords, setNewKeywords] = useState('');
  const [newAutoMode, setNewAutoMode] = useState<'none' | 'torus'>('none');

  // Customize active part's parameters modal (#11)
  const [showParamEditor, setShowParamEditor] = useState(false);
  const [newParamLabel, setNewParamLabel] = useState('');
  const [newParamShort, setNewParamShort] = useState('');
  const [newParamUnit, setNewParamUnit] = useState('mm');
  const [newParamRole, setNewParamRole] = useState<DimParamDef['role']>('width');

  // Register modals with LIFO ESC / mobile Back stack (#13)
  useEffect(() => {
    if (!onOverlayChange) return;
    if (showAddPart) onOverlayChange('dim-add-part', () => setShowAddPart(false));
    else onOverlayChange('dim-add-part', null);
    return () => onOverlayChange('dim-add-part', null);
  }, [showAddPart, onOverlayChange]);

  useEffect(() => {
    if (!onOverlayChange) return;
    if (showParamEditor) onOverlayChange('dim-param-editor', () => setShowParamEditor(false));
    else onOverlayChange('dim-param-editor', null);
    return () => onOverlayChange('dim-param-editor', null);
  }, [showParamEditor, onOverlayChange]);

  const flash = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2800);
  };

  const resetSearchAndParams = () => {
    setQuickQuery('');
    setMatchedTypeId(null);
    setInputs({});
  };

  // Unified search parser: detects registered part type and fills parameters ONLY if dimensions are typed
  const handleQuickQueryChange = (val: string) => {
    setQuickQuery(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setMatchedTypeId(null);
      setInputs({});
      return;
    }
    const lower = trimmed.toLowerCase();
    const compact = lower.replace(/[\s\-_]+/g, '');
    const matchedType = dimensionTypes.find((dt) =>
      dt.keywords.some((kw) => {
        const k = kw.trim().toLowerCase();
        return k && (lower.includes(k) || compact.includes(k.replace(/[\s\-_]+/g, '')));
      }),
    );
    const tuples = extractDimensionTuples(trimmed);

    if (matchedType) {
      setMatchedTypeId(matchedType.id);
      if (tuples.length > 0) {
        const nums = tuples[0].split('x');
        const nextInputs: Record<string, string> = {};
        matchedType.params.forEach((p) => {
          nextInputs[p.key] = '';
        });
        matchedType.dimensionOrder.forEach((paramKey, idx) => {
          if (nums[idx] !== undefined) nextInputs[paramKey] = nums[idx];
        });
        setInputs(nextInputs);
      } else if (matchedType.id !== matchedTypeId) {
        // Keep parameters empty when switching to a newly matched part name without numbers
        setInputs({});
      }
    } else {
      setMatchedTypeId(null);
      if (tuples.length > 0) {
        const nums = tuples[0].split('x');
        setInputs({
          ID: nums[0] || '',
          OD: nums[1] || '',
          W: nums[2] || '',
        });
      }
    }
  };

  const updateActiveType = (patch: Partial<PartDimensionType>) => {
    if (!activeType) return;
    onUpdateDimensionTypes(
      dimensionTypes.map((dt) => (dt.id === activeType.id ? { ...dt, ...patch } : dt)),
    );
  };

  // Switch which parameter is auto-calculated (or None) — reset ALL parameters to empty
  const handleChangeAutoParam = (val: string) => {
    if (!activeType) return;
    setInputs({});
    if (val === '__none__') {
      updateActiveType({ autoCalcMode: 'none', autoParamKey: null });
      return;
    }
    updateActiveType({ autoCalcMode: 'torus', autoParamKey: val });
  };

  // Compute values respecting activeType.autoCalcMode & activeType.autoParamKey
  const computed = useMemo(() => {
    if (!activeType) {
      return { id: 15, od: 19, cs: 2, width: 2, values: {} as Record<string, number>, error: '' };
    }
    const vals: Record<string, number> = {};
    const numOf = (k: string) => {
      const s = (inputs[k] || '').trim().replace(',', '.');
      if (!s) return null;
      const n = Number.parseFloat(s);
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    const pId = activeType.params.find((p) => p.role === 'id')?.key || 'ID';
    const pOd = activeType.params.find((p) => p.role === 'od')?.key || 'OD';
    const pCs = activeType.params.find((p) => p.role === 'cs')?.key;
    const pW = activeType.params.find((p) => p.role === 'width')?.key;

    let idVal = numOf(pId);
    let odVal = numOf(pOd);
    let csVal = pCs ? numOf(pCs) : null;
    let wVal = pW ? numOf(pW) : null;
    let error = '';

    const autoKey = activeType.autoCalcMode === 'torus' ? activeType.autoParamKey : null;

    if (autoKey && pCs) {
      // Auto-calculate ONLY the user-selected parameter
      if (autoKey === pOd && idVal !== null && csVal !== null) {
        odVal = Number((idVal + 2 * csVal).toFixed(3));
      } else if (autoKey === pId && odVal !== null && csVal !== null) {
        idVal = Number((odVal - 2 * csVal).toFixed(3));
        if (idVal <= 0) error = 'OD harus lebih besar dari 2 × CS.';
      } else if (autoKey === pCs && idVal !== null && odVal !== null) {
        csVal = Number(((odVal - idVal) / 2).toFixed(3));
        if (csVal <= 0) error = 'OD harus lebih besar dari ID.';
      }
      idVal = idVal ?? activeType.sampleValues[pId] ?? 15;
      csVal = csVal ?? activeType.sampleValues[pCs] ?? 2;
      odVal = odVal ?? Number((idVal + 2 * csVal).toFixed(3));
      wVal = wVal ?? csVal;
    } else {
      // NO automatic calculation — every field comes directly from user input (falling back to sample for preview only)
      idVal = idVal ?? activeType.sampleValues[pId] ?? 40;
      odVal = odVal ?? activeType.sampleValues[pOd] ?? 50;
      wVal = wVal ?? (pW ? activeType.sampleValues[pW] ?? 25 : 10);
      if (odVal <= idVal) error = 'Diameter Luar (OD) harus lebih besar dari Diameter Dalam (ID).';
      if (pCs) {
        csVal = csVal ?? activeType.sampleValues[pCs] ?? Number(((odVal - idVal) / 2).toFixed(3));
      }
    }

    activeType.params.forEach((p) => {
      if (p.key === pId) vals[p.key] = idVal!;
      else if (p.key === pOd) vals[p.key] = odVal!;
      else if (pCs && p.key === pCs) vals[p.key] = csVal ?? 2;
      else if (pW && p.key === pW) vals[p.key] = wVal ?? 10;
      else vals[p.key] = numOf(p.key) ?? activeType.sampleValues[p.key] ?? 0;
    });

    return {
      id: idVal ?? 15,
      od: odVal ?? 19,
      cs: csVal ?? Math.max(1, (odVal! - idVal!) / 2),
      width: wVal ?? 10,
      values: vals,
      error,
    };
  }, [activeType, inputs]);

  // Fallback generic params when user hasn't typed a registered part name yet (#10)
  const genericParams: DimParamDef[] = useMemo(
    () => [
      { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id' },
      { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od' },
      { key: 'W', label: 'Tebal / Lebar (T)', shortLabel: 'T', unit: 'mm', role: 'width' },
    ],
    [],
  );

  const displayedParams = activeType ? activeType.params : genericParams;
  const effectiveOrder = activeType ? activeType.dimensionOrder : ['ID', 'OD', 'W'];

  const parsePositive = (raw: string | undefined) => {
    const s = (raw || '').trim().replace(',', '.');
    if (!s) return null;
    const n = Number.parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  // Determine which required parameters in effectiveOrder are still empty/invalid
  const autoTargetKey =
    activeType && activeType.autoCalcMode === 'torus' ? activeType.autoParamKey || null : null;

  const missingParamKeys = useMemo(() => {
    return effectiveOrder.filter((key) => {
      if (autoTargetKey && key === autoTargetKey) return false;
      return parsePositive(inputs[key]) === null;
    });
  }, [effectiveOrder, inputs, autoTargetKey]);

  const areParamsComplete = missingParamKeys.length === 0 && !(activeType && computed.error);

  const missingParamLabels = useMemo(() => {
    return missingParamKeys.map((k) => {
      const def = displayedParams.find((p) => p.key === k);
      return def?.shortLabel || k;
    });
  }, [missingParamKeys, displayedParams]);

  const queryTuple = useMemo(() => {
    if (!areParamsComplete) return '';
    if (activeType) {
      return activeType.dimensionOrder
        .map((k) => {
          if (autoTargetKey && k === autoTargetKey) return computed.values[k] ?? 0;
          return parsePositive(inputs[k]) ?? computed.values[k] ?? 0;
        })
        .join('x');
    }
    return effectiveOrder.map((k) => parsePositive(inputs[k]) ?? 0).join('x');
  }, [areParamsComplete, activeType, autoTargetKey, computed.values, effectiveOrder, inputs]);

  // Search results ONLY appear when all required parameters are complete and valid
  const effectiveMatchQuery = useMemo(() => {
    if (!areParamsComplete || !queryTuple) return '';
    return queryTuple.replace(/x/g, ' x ');
  }, [areParamsComplete, queryTuple]);

  const liveMatches = useMemo(() => {
    if (!areParamsComplete || !effectiveMatchQuery) return [];
    return filterAndSortParts(
      parts,
      machineMap,
      {
        query: effectiveMatchQuery,
        engineMode: 'defined',
        matchMode: 'and',
        includeHashtags: true,
        includeNotes: true,
        activePartTypeId: activeType?.id || dimensionTypes[0]?.id || '',
        columnFilters: { ...EMPTY_COLUMN_FILTERS },
      },
      'kode',
      'asc',
      dimensionTypes,
    );
  }, [areParamsComplete, effectiveMatchQuery, activeType, parts, machineMap, dimensionTypes]);

  // Closest/approximate size recommendations (enabled via checkbox toggle)
  const nearbyMatches = useMemo(() => {
    if (!showNearby || !areParamsComplete || effectiveOrder.length === 0) return [];
    const targetNums = effectiveOrder.map((k) => {
      if (autoTargetKey && k === autoTargetKey) return computed.values[k] ?? 0;
      return parsePositive(inputs[k]) ?? 0;
    });
    if (targetNums.some((n) => !Number.isFinite(n) || n <= 0)) return [];

    const exactIds = new Set(liveMatches.map((p) => p.id));
    const kwList = activeType
      ? activeType.keywords
          .map((kw) => kw.trim().toLowerCase())
          .filter((kw) => kw.length >= 2)
      : [];

    const labels = effectiveOrder.map((k) => {
      const def = displayedParams.find((p) => p.key === k);
      return def?.shortLabel || k;
    });

    const formatSignedDiff = (val: number) => {
      const rounded = Number(val.toFixed(2));
      if (Math.abs(rounded) < 1e-6) return '0';
      return rounded > 0 ? `+${rounded}` : `${rounded}`;
    };

    const candidates: {
      part: SparePart;
      tupleLabel: string;
      diffLabel: string;
      score: number;
      sameType: boolean;
    }[] = [];

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (exactIds.has(p.id) || !p.namaBarang) continue;
      const tuples = extractDimensionTuples(p.namaBarang);
      if (tuples.length === 0) continue;

      let bestScore = Infinity;
      let bestNums: number[] | null = null;
      for (const tup of tuples) {
        const nums = tup.split('x').map((x) => Number.parseFloat(x));
        if (nums.length !== targetNums.length) continue;
        if (nums.some((n) => !Number.isFinite(n) || n <= 0)) continue;
        let score = 0;
        for (let j = 0; j < nums.length; j++) {
          score += Math.abs(nums[j] - targetNums[j]);
        }
        if (score > 0 && score < bestScore) {
          bestScore = score;
          bestNums = nums;
        }
      }
      if (!bestNums) continue;

      const lowerName = p.namaBarang.toLowerCase();
      const compactName = lowerName.replace(/[\s\-_]+/g, '');
      const sameType =
        kwList.length > 0 &&
        kwList.some((kw) => lowerName.includes(kw) || compactName.includes(kw.replace(/[\s\-_]+/g, '')));

      candidates.push({
        part: p,
        tupleLabel: bestNums.join(' × '),
        diffLabel: bestNums.map((n, j) => `${labels[j]} ${formatSignedDiff(n - targetNums[j])}`).join(', '),
        score: bestScore,
        sameType,
      });
    }

    candidates.sort((a, b) => {
      if (kwList.length > 0 && a.sameType !== b.sameType) return a.sameType ? -1 : 1;
      return a.score - b.score;
    });

    return candidates.slice(0, 10);
  }, [
    showNearby,
    areParamsComplete,
    effectiveOrder,
    autoTargetKey,
    computed.values,
    inputs,
    liveMatches,
    activeType,
    displayedParams,
    parts,
  ]);

  const saveCurrentOffline = (source: 'manual' | 'online-auto') => {
    if (!activeType) return;
    const ref: SavedDimensionRef = {
      id: `ref_${activeType.id}_${queryTuple}`,
      partTypeId: activeType.id,
      partTypeName: activeType.name,
      queryKey: queryTuple,
      orderSnapshot: [...activeType.dimensionOrder],
      values: { ...computed.values },
      source,
      referenceTitle: refTitle.trim() || `${activeType.name} ${queryTuple.replace(/x/g, '×')} mm`,
      referenceUrl: refUrl.trim() || undefined,
      notes: refNotes.trim(),
      savedAt: new Date().toISOString(),
    };
    onSaveRef(ref);
    flash(
      source === 'online-auto'
        ? 'Referensi online cocok & otomatis tersimpan offline!'
        : 'Spesifikasi dimensi berhasil disimpan offline.',
    );
  };

  const handleOnlineLookup = () => {
    if (!activeType) return;
    saveCurrentOffline('online-auto');
    if (isOnline) {
      const q = `${activeType.name} ${queryTuple.replace(/x/g, 'x')} mm datasheet ID OD`;
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
      const a = document.createElement('a');
      a.href = searchUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  };

  const applySavedRef = (r: SavedDimensionRef) => {
    setMatchedTypeId(r.partTypeId);
    setQuickQuery(r.partTypeName);
    const next: Record<string, string> = {};
    Object.entries(r.values).forEach(([k, v]) => {
      next[k] = String(v);
    });
    setInputs(next);
    setRefTitle(r.referenceTitle);
    setRefUrl(r.referenceUrl || '');
    setRefNotes(r.notes);
    flash(`Memuat arsip offline: ${r.referenceTitle}`);
  };

  const handleCreatePartType = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const id = `dim_${Date.now()}`;
    const kwList = newKeywords
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const params: DimParamDef[] =
      newTemplate === 'torus'
        ? [
            { key: 'CS', label: 'Tebal Karet (CS)', shortLabel: 'CS', unit: 'mm', role: 'cs' },
            { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id' },
            { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od' },
          ]
        : [
            { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id' },
            { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od' },
            { key: 'W', label: 'Tebal / Lebar (T)', shortLabel: 'T', unit: 'mm', role: 'width' },
          ];
    const created: PartDimensionType = {
      id,
      name,
      template: newTemplate,
      keywords: kwList.length > 0 ? kwList : [name.toLowerCase()],
      params,
      dimensionOrder: newTemplate === 'torus' ? ['CS', 'ID'] : ['ID', 'OD', 'W'],
      autoCalcMode: newAutoMode,
      autoParamKey: newAutoMode === 'torus' ? (newTemplate === 'torus' ? 'OD' : 'OD') : null,
      sampleValues: newTemplate === 'torus' ? { CS: 3, ID: 20, OD: 26 } : { ID: 30, OD: 50, W: 10 },
    };
    onUpdateDimensionTypes([...dimensionTypes, created]);
    setMatchedTypeId(id);
    setQuickQuery(name);
    setNewName('');
    setNewKeywords('');
    setNewAutoMode('none');
    setShowAddPart(false);
    flash(`Part "${name}" ditambahkan.`);
  };

  const handleAddParam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeType) return;
    const label = newParamLabel.trim();
    const shortLabel = (newParamShort.trim() || label.slice(0, 3)).toUpperCase();
    if (!label) return;
    const key = shortLabel.replace(/[^A-Z0-9_]/gi, '') || `P${Date.now()}`;
    const uniqueKey = activeType.params.some((p) => p.key === key) ? `${key}_${activeType.params.length + 1}` : key;
    const nextParams: DimParamDef[] = [
      ...activeType.params,
      {
        key: uniqueKey,
        label,
        shortLabel,
        unit: newParamUnit.trim() || 'mm',
        role: newParamRole,
      },
    ];
    updateActiveType({
      params: nextParams,
      sampleValues: { ...activeType.sampleValues, [uniqueKey]: 10 },
    });
    setNewParamLabel('');
    setNewParamShort('');
    setNewParamUnit('mm');
  };

  const handleRemoveParam = (paramKey: string) => {
    if (!activeType || activeType.params.length <= 1) return;
    const nextParams = activeType.params.filter((p) => p.key !== paramKey);
    const nextOrder = activeType.dimensionOrder.filter((k) => k !== paramKey);
    const nextAutoKey = activeType.autoParamKey === paramKey ? null : activeType.autoParamKey;
    updateActiveType({
      params: nextParams,
      dimensionOrder: nextOrder.length > 0 ? nextOrder : [nextParams[0].key],
      autoParamKey: nextAutoKey,
      autoCalcMode: nextAutoKey ? activeType.autoCalcMode : 'none',
    });
  };

  const handleRenameParam = (paramKey: string, patch: Partial<DimParamDef>) => {
    if (!activeType) return;
    updateActiveType({
      params: activeType.params.map((p) => (p.key === paramKey ? { ...p, ...patch } : p)),
    });
  };

  const autoSelectVal =
    activeType && activeType.autoCalcMode === 'torus' && activeType.autoParamKey
      ? activeType.autoParamKey
      : '__none__';

  return (
    <div
      ref={scrollContainerRef}
      onScroll={(e) => onScrollTopChange?.(e.currentTarget.scrollTop)}
      className="flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto overflow-x-hidden pb-16 md:pb-2"
    >
      {/* Unified search + parameters only — no part selector buttons (#10, #19) */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600 dark:text-blue-400" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => handleQuickQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && quickQuery) {
                  e.stopPropagation();
                  const now = Date.now();
                  if (now - lastEscRef.current < 800) {
                    resetSearchAndParams();
                    lastEscRef.current = 0;
                  } else {
                    lastEscRef.current = now;
                  }
                }
              }}
              placeholder="Ketik part & ukuran (cth: o-ring 2x15, lip seal 40 x 50 x 25, bearing 6204) — ESC 2× hapus"
              className="h-9 w-full rounded-md border border-blue-300 bg-blue-50/40 pl-9 pr-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-blue-900 dark:bg-blue-950/30 dark:text-slate-100"
            />
            {(quickQuery || Object.values(inputs).some((v) => v.trim() !== '')) && (
              <button
                type="button"
                onClick={resetSearchAndParams}
                aria-label="Hapus pencarian dan kosongkan parameter"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
            {activeType ? (
              <>
                <span className="text-slate-500 dark:text-slate-400">
                  Terdeteksi:{' '}
                  <strong className="text-blue-700 dark:text-blue-300">{activeType.name}</strong>
                </span>
                <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <select
                    value={autoSelectVal}
                    onChange={(e) => handleChangeAutoParam(e.target.value)}
                    aria-label="Pilih parameter otomatis"
                    className="h-8 rounded border border-slate-300 bg-slate-50 px-1.5 text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <option value="__none__">Manual</option>
                    {activeType.params
                      .filter((p) => p.role === 'id' || p.role === 'od' || p.role === 'cs')
                      .map((p) => (
                        <option key={p.key} value={p.key}>
                          Auto {p.shortLabel}
                        </option>
                      ))}
                  </select>
                </label>
                <IconBtn
                  size="sm"
                  tooltip="Atur parameter kustom part ini"
                  onClick={() => setShowParamEditor(true)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </IconBtn>
              </>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">
                Ketik nama part terdaftar untuk tampilkan skematik
              </span>
            )}
            <IconBtn
              size="sm"
              tone="primary"
              tooltip="Daftarkan jenis part baru"
              onClick={() => setShowAddPart(true)}
            >
              <Plus className="h-3.5 w-3.5" />
            </IconBtn>
          </div>
        </div>

        {activeType && (
          <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Susunan Defined Search:{' '}
            <strong className="font-mono text-slate-800 dark:text-slate-100">
              {activeType.dimensionOrder.join(' × ')}
            </strong>
            {activeType.keywords.length > 0 && (
              <>
                {' '}· Alias:{' '}
                <span className="font-mono">{activeType.keywords.join(', ')}</span>
              </>
            )}
          </div>
        )}

        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {displayedParams.map((p) => {
            const rawVal = inputs[p.key] ?? '';
            const calcVal = activeType ? computed.values[p.key] : undefined;
            const isAutoTarget =
              !!activeType && activeType.autoCalcMode === 'torus' && activeType.autoParamKey === p.key;
            return (
              <label key={p.key} className="block">
                <span className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  <span>{p.label}</span>
                  {isAutoTarget && (
                    <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                      Otomatis
                    </span>
                  )}
                </span>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={
                      isAutoTarget
                        ? areParamsComplete
                          ? String(calcVal ?? '')
                          : ''
                        : rawVal
                    }
                    readOnly={isAutoTarget}
                    onChange={(e) => {
                      if (isAutoTarget) return;
                      setInputs((prev) => ({ ...prev, [p.key]: e.target.value }));
                    }}
                    placeholder={isAutoTarget ? 'Otomatis' : ''}
                    className={`h-8 w-full rounded-md border px-2.5 pr-9 font-mono text-xs focus:border-blue-600 focus:outline-none ${
                      isAutoTarget
                        ? 'border-blue-300 bg-blue-50/70 text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200'
                        : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
                    }`}
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                    {p.unit}
                  </span>
                </div>
              </label>
            );
          })}
        </div>

        {activeType && computed.error && (
          <p className="mt-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
            {computed.error}
          </p>
        )}

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            {!areParamsComplete ? (
              <span className="text-amber-700 dark:text-amber-400">
                Lengkapi parameter:{' '}
                <strong className="font-mono">{missingParamLabels.join(', ')}</strong> untuk menampilkan hasil pencarian.
              </span>
            ) : activeType ? (
              <>
                Hasil terukur:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  ID {computed.id} · OD {computed.od} ·{' '}
                  {activeType.template === 'torus' ? `CS ${computed.cs}` : `T/B ${computed.width}`} mm
                </strong>
              </>
            ) : (
              <span>
                Ukuran lengkap:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {queryTuple.replace(/x/g, ' × ')} mm
                </strong>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              className={`inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
                showNearby
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              title="Tampilkan daftar part dengan ukuran mendekati parameter yang diisi"
            >
              <input
                type="checkbox"
                checked={showNearby}
                onChange={(e) => setShowNearby(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-600"
              />
              <span>Rekomendasi ukuran terdekat</span>
            </label>
            <button
              type="button"
              disabled={!areParamsComplete || !queryTuple}
              onClick={() =>
                onSearchInStock(
                  activeType?.id || dimensionTypes[0]?.id || '',
                  queryTuple,
                )
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              Cari Stok{queryTuple ? ` (${queryTuple.replace(/x/g, '×')})` : ''}
            </button>
            {activeType && (
              <>
                <button
                  type="button"
                  onClick={() => saveCurrentOffline('manual')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  Simpan Offline
                </button>
                <button
                  type="button"
                  onClick={handleOnlineLookup}
                  disabled={!isOnline}
                  title={
                    isOnline
                      ? 'Buka pencarian referensi online & simpan otomatis ke offline'
                      : 'Sedang offline — gunakan arsip tersimpan di bawah'
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-600 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-45 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/50 cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5" />
                  Cari Online & Auto-Simpan
                </button>
              </>
            )}
          </div>
        </div>

        {toastMsg && (
          <div className="mt-2 rounded bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
            {toastMsg}
          </div>
        )}
      </div>

      {/* Automatic Live Matching Spareparts Panel (#18) */}
      {effectiveMatchQuery && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Part Cocok Otomatis — <span className="font-mono text-blue-700 dark:text-blue-300">{effectiveMatchQuery}</span>{' '}
              <span className="font-mono font-normal text-slate-500">({liveMatches.length} ditemukan)</span>
            </div>
            {liveMatches.length > 10 && (
              <button
                type="button"
                onClick={() =>
                  onSearchInStock(
                    activeType?.id || dimensionTypes[0]?.id || '',
                    effectiveMatchQuery,
                  )
                }
                className="inline-flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                <ExternalLink className="h-3 w-3" />
                Lihat semua ({liveMatches.length}) di Stok
              </button>
            )}
          </div>
          {liveMatches.length === 0 ? (
            <p className="py-2 text-xs italic text-slate-500 dark:text-slate-400">
              Tidak ada sparepart di stok lokal yang cocok dengan parameter "{effectiveMatchQuery}".
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">Mesin</th>
                    <th className="px-2 py-1.5 font-semibold">Kode</th>
                    <th className="px-2 py-1.5 font-semibold">Nama Barang</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Saldo</th>
                    <th className="px-2 py-1.5 font-semibold">Lokasi Rak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {liveMatches.slice(0, 10).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-2 py-1.5 font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {p.machineCode}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-slate-900 dark:text-slate-100">
                        {extractDisplayPartCode(p.kode)}
                      </td>
                      <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">{p.namaBarang || '-'}</td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums">
                        {formatSaldoId(p.saldo, p.saldoRaw)} {p.satuan}
                      </td>
                      <td className="px-2 py-1.5 font-mono">
                        {p.lokasi && onCheckLocation ? (
                          <button
                            type="button"
                            onClick={() => onCheckLocation(p)}
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300 cursor-pointer"
                          >
                            <MapPin className="h-3 w-3" />
                            {p.lokasi}
                          </button>
                        ) : (
                          p.lokasi || '-'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {liveMatches.length > 10 && (
                <div className="mt-1.5 text-center text-[11px] text-slate-500">
                  Menampilkan 10 dari {liveMatches.length} hasil. Gunakan tombol di atas untuk melihat semuanya di Stok.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Approximate / Closest Size Recommendations Panel */}
      {showNearby && areParamsComplete && (
        <div className="rounded-lg border border-amber-200 bg-white p-3.5 dark:border-amber-900/60 dark:bg-slate-900">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Rekomendasi Ukuran Terdekat ({nearbyMatches.length})
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Diurutkan berdasarkan selisih ukuran terkecil (mm)
            </span>
          </div>
          {nearbyMatches.length === 0 ? (
            <p className="py-2 text-xs italic text-slate-500 dark:text-slate-400">
              Tidak ditemukan sparepart lain dengan susunan jumlah parameter yang sama untuk dibandingkan.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="border-b border-slate-200 bg-amber-50/70 text-slate-700 dark:border-slate-800 dark:bg-amber-950/30 dark:text-slate-300">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">Mesin</th>
                    <th className="px-2 py-1.5 font-semibold">Kode</th>
                    <th className="px-2 py-1.5 font-semibold">Nama Barang</th>
                    <th className="px-2 py-1.5 font-semibold">Ukuran</th>
                    <th className="px-2 py-1.5 font-semibold">Selisih</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Saldo</th>
                    <th className="px-2 py-1.5 font-semibold">Lokasi Rak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {nearbyMatches.map(({ part: p, tupleLabel, diffLabel }) => (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-2 py-1.5 font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {p.machineCode}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-slate-900 dark:text-slate-100">
                        {extractDisplayPartCode(p.kode)}
                      </td>
                      <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">
                        {p.namaBarang || '-'}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 font-mono text-slate-800 dark:text-slate-200">
                        {tupleLabel}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 font-mono text-amber-700 dark:text-amber-300">
                        {diffLabel}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono font-semibold tabular-nums">
                        {formatSaldoId(p.saldo, p.saldoRaw)} {p.satuan}
                      </td>
                      <td className="px-2 py-1.5 font-mono">
                        {p.lokasi && onCheckLocation ? (
                          <button
                            type="button"
                            onClick={() => onCheckLocation(p)}
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-300 cursor-pointer"
                          >
                            <MapPin className="h-3 w-3" />
                            {p.lokasi}
                          </button>
                        ) : (
                          p.lokasi || '-'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2D SVG + 3D Offline Three.js Split — ONLY shown when user typed a registered part (#10) */}
      {activeType && (
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-display font-semibold text-slate-800 dark:text-slate-100">
                Skematik Teknis 2D ({activeType.name})
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">Offline SVG</span>
            </div>
            <svg
              viewBox="0 0 360 220"
              className="h-56 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 sm:h-60"
              role="img"
              aria-label={`Diagram 2D ${activeType.name}`}
            >
              <defs>
                <pattern id="cadGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                  <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="0.7" />
                </pattern>
              </defs>
              <rect width="360" height="220" fill="url(#cadGrid)" />

              <g transform="translate(105, 110)">
                <circle r="66" fill="#2563EB" fillOpacity="0.14" stroke="#2563EB" strokeWidth="2" />
                <circle
                  r={Math.max(20, Math.min(52, (computed.id / Math.max(computed.od, 1)) * 66))}
                  fill={isDark ? '#020617' : '#F8FAFC'}
                  stroke="#0F172A"
                  className="dark:stroke-slate-200"
                  strokeWidth="1.8"
                />
                <line x1="-78" y1="0" x2="78" y2="0" stroke="#64748B" strokeWidth="0.8" strokeDasharray="5,4" />
                <line x1="0" y1="-78" x2="0" y2="78" stroke="#64748B" strokeWidth="0.8" strokeDasharray="5,4" />
                <line x1="-66" y1="-82" x2="66" y2="-82" stroke="#1D4ED8" strokeWidth="1.2" />
                <line x1="-66" y1="-66" x2="-66" y2="-88" stroke="#1D4ED8" strokeWidth="0.8" />
                <line x1="66" y1="-66" x2="66" y2="-88" stroke="#1D4ED8" strokeWidth="0.8" />
                <text x="0" y="-87" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[11px] font-semibold">
                  OD {computed.od} mm
                </text>
                <text x="0" y="92" textAnchor="middle" className="fill-slate-800 dark:fill-slate-200 font-mono text-[11px] font-semibold">
                  ID {computed.id} mm
                </text>
              </g>

              <g transform="translate(272, 110)">
                <line x1="-55" y1="0" x2="55" y2="0" stroke="#64748B" strokeWidth="0.8" strokeDasharray="5,4" />
                {activeType.template === 'torus' ? (
                  <>
                    <circle cx="0" cy="-42" r="20" fill="#1E293B" stroke="#2563EB" strokeWidth="2" />
                    <circle cx="0" cy="42" r="20" fill="#1E293B" stroke="#2563EB" strokeWidth="2" />
                  </>
                ) : (
                  <>
                    <rect x="-24" y="-62" width="48" height="32" rx="4" fill="#2563EB" fillOpacity="0.28" stroke="#2563EB" strokeWidth="2" />
                    <rect x="-24" y="30" width="48" height="32" rx="4" fill="#2563EB" fillOpacity="0.28" stroke="#2563EB" strokeWidth="2" />
                    {activeType.template === 'bearing' && (
                      <>
                        <circle cx="0" cy="-46" r="10" fill="#CBD5E1" stroke="#334155" strokeWidth="1.5" />
                        <circle cx="0" cy="46" r="10" fill="#CBD5E1" stroke="#334155" strokeWidth="1.5" />
                      </>
                    )}
                  </>
                )}
                <line x1="-24" y1="78" x2="24" y2="78" stroke="#1D4ED8" strokeWidth="1.2" />
                <text x="0" y="92" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[11px] font-semibold">
                  {activeType.template === 'torus' ? `CS ${computed.cs} mm` : `T/B ${computed.width} mm`}
                </text>
                <text x="0" y="-82" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[10px]">
                  Penampang Samping
                </text>
              </g>
            </svg>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-display font-semibold text-slate-800 dark:text-slate-100">
                Pratinjau 3D Interaktif ({activeType.name})
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">WebGL Offline</span>
            </div>
            <Part3DViewer
              template={activeType.template}
              idMm={computed.id}
              odMm={computed.od}
              widthMm={activeType.template === 'torus' ? computed.cs : computed.width}
              isDark={isDark}
            />
          </div>
        </div>
      )}

      {/* Offline Reference Archive */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookmarkCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Arsip Referensi Dimensi Tersimpan Offline ({savedRefs.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Data yang cocok dari pencarian online disimpan otomatis ke IndexedDB perangkat ini.
          </span>
        </div>

        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            value={refTitle}
            onChange={(e) => setRefTitle(e.target.value)}
            placeholder="Label referensi (opsional)"
            className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            value={refUrl}
            onChange={(e) => setRefUrl(e.target.value)}
            placeholder="Tautan sumber online (opsional)"
            className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            value={refNotes}
            onChange={(e) => setRefNotes(e.target.value)}
            placeholder="Catatan material / standar (cth: NBR / Viton)"
            className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        {savedRefs.length === 0 ? (
          <p className="py-4 text-center text-xs italic text-slate-500 dark:text-slate-400">
            Belum ada referensi dimensi tersimpan offline. Tekan "Simpan Offline" atau "Cari Online & Auto-Simpan".
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {savedRefs.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-2 rounded-md border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => applySavedRef(r)}
                      className="text-left font-semibold text-slate-900 hover:text-blue-700 dark:text-slate-100 dark:hover:text-blue-300 cursor-pointer"
                    >
                      {r.referenceTitle}
                    </button>
                    <IconBtn size="sm" tone="danger" tooltip="Hapus arsip" onClick={() => onDeleteRef(r.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconBtn>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {r.partTypeName} · {r.orderSnapshot.join('×')} = {r.queryKey.replace(/x/g, '×')} mm
                  </div>
                  {r.notes && <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{r.notes}</p>}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>{r.source === 'online-auto' ? 'Auto-simpan online' : 'Simpan manual'} · {formatTimestampId(r.savedAt)}</span>
                  {r.referenceUrl && (
                    <a
                      href={r.referenceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add New Part Type Modal (#11) */}
      {showAddPart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tambah Jenis Part Baru
              </h3>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowAddPart(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>
            <form onSubmit={handleCreatePartType} className="space-y-3 p-4 text-xs">
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Nama Part</span>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="cth: Mechanical Seal / V-Belt"
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Model 3D & Skematik</span>
                <select
                  value={newTemplate}
                  onChange={(e) => {
                    const tpl = e.target.value as DimTemplate;
                    setNewTemplate(tpl);
                    setNewAutoMode(tpl === 'torus' ? 'torus' : 'none');
                  }}
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="lip_seal">Lip Seal (tanpa parameter otomatis)</option>
                  <option value="oil_seal">Oil Seal (tanpa parameter otomatis)</option>
                  <option value="bearing">Bearing (tanpa parameter otomatis)</option>
                  <option value="torus">O-Ring / Torus (rumus OD = ID + 2×CS)</option>
                  <option value="custom">Cincin Kustom</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Alias Smart Search (pisahkan dengan koma)
                </span>
                <input
                  value={newKeywords}
                  onChange={(e) => setNewKeywords(e.target.value)}
                  placeholder="cth: mech seal, mechanical seal, m-seal"
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddPart(false)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Tambah
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Parameter Editor Modal for Active Part (#11) */}
      {showParamEditor && activeType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Parameter Kustom — {activeType.name}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tambah, ubah label, satuan, atau hapus parameter sesuai kebutuhan part ini.
                </p>
              </div>
              <IconBtn size="sm" tooltip="Tutup" onClick={() => setShowParamEditor(false)}>
                <X className="h-4 w-4" />
              </IconBtn>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4 text-xs">
              {activeType.params.map((p) => (
                <div
                  key={p.key}
                  className="grid grid-cols-12 items-center gap-2 rounded border border-slate-200 p-2 dark:border-slate-800"
                >
                  <input
                    value={p.label}
                    onChange={(e) => handleRenameParam(p.key, { label: e.target.value })}
                    className="col-span-5 h-8 rounded border border-slate-300 bg-white px-2 dark:border-slate-700 dark:bg-slate-950"
                    placeholder="Label parameter"
                  />
                  <input
                    value={p.shortLabel}
                    onChange={(e) => handleRenameParam(p.key, { shortLabel: e.target.value })}
                    className="col-span-2 h-8 rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    placeholder="Singkat"
                  />
                  <input
                    value={p.unit}
                    onChange={(e) => handleRenameParam(p.key, { unit: e.target.value })}
                    className="col-span-2 h-8 rounded border border-slate-300 bg-white px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                    placeholder="mm"
                  />
                  <select
                    value={p.role}
                    onChange={(e) =>
                      handleRenameParam(p.key, { role: e.target.value as DimParamDef['role'] })
                    }
                    className="col-span-2 h-8 rounded border border-slate-300 bg-white px-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="id">ID</option>
                    <option value="od">OD</option>
                    <option value="cs">CS</option>
                    <option value="width">Lebar/T</option>
                  </select>
                  <div className="col-span-1 flex justify-end">
                    <IconBtn
                      size="sm"
                      tone="danger"
                      tooltip="Hapus parameter"
                      disabled={activeType.params.length <= 1}
                      onClick={() => handleRemoveParam(p.key)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconBtn>
                  </div>
                </div>
              ))}

              <form
                onSubmit={handleAddParam}
                className="grid grid-cols-12 items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800"
              >
                <input
                  value={newParamLabel}
                  onChange={(e) => setNewParamLabel(e.target.value)}
                  placeholder="Parameter baru (cth: Sudut Bibir)"
                  className="col-span-5 h-8 rounded border border-slate-300 bg-slate-50 px-2 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  value={newParamShort}
                  onChange={(e) => setNewParamShort(e.target.value)}
                  placeholder="Kode"
                  className="col-span-2 h-8 rounded border border-slate-300 bg-slate-50 px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  value={newParamUnit}
                  onChange={(e) => setNewParamUnit(e.target.value)}
                  placeholder="mm"
                  className="col-span-2 h-8 rounded border border-slate-300 bg-slate-50 px-2 font-mono dark:border-slate-700 dark:bg-slate-950"
                />
                <select
                  value={newParamRole}
                  onChange={(e) => setNewParamRole(e.target.value as DimParamDef['role'])}
                  className="col-span-2 h-8 rounded border border-slate-300 bg-slate-50 px-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="width">Lebar/T</option>
                  <option value="id">ID</option>
                  <option value="od">OD</option>
                  <option value="cs">CS</option>
                </select>
                <div className="col-span-1 flex justify-end">
                  <IconBtn type="submit" size="sm" tone="primary" tooltip="Tambah parameter">
                    <Plus className="h-4 w-4" />
                  </IconBtn>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
