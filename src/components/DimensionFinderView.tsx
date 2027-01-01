import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Hash,
  MapPin,
  PackageCheck,
  Plus,
  Ruler,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  X,
  Zap,
  ArrowLeftRight,
} from 'lucide-react';
import {
  buildKeywordsWithPartName,
  EMPTY_COLUMN_FILTERS,
  extractSynonymGroupTokens,
  formatSaldoId,
  formatTimestampId,
} from '../constants/defaults';
import { extractDisplayPartCode, normalizeDashes } from '../lib/codeParser';
import {
  findArchiveAssistedStockMatches,
  getArchiveCountByType,
  matchArchiveRefsByParamsWithMeta,
} from '../lib/archiveSearch';
import {
  autoDetectStandardCode,
  convertInchMm,
  findEquivalentParts,
  formatBoltKeySize,
  lookupBoltThreadFromKey,
  type AutoDetectedStandard,
} from '../lib/partIntelligence';
import { extractDimensionTuples, filterAndSortParts } from '../lib/searchEngine';
import { getSafeHttpUrl, isValidOptionalHttpUrl } from '../lib/urlSafety';
import type {
  DimParamDef,
  DimParamInputType,
  DimTemplate,
  Machine,
  PartDimensionType,
  SavedDimensionRef,
  SearchSynonymGroup,
  SmartMatchMode,
  SparePart,
} from '../types';
import {
  BEARING_VARIANTS,
  detectBearingVariantFromText,
  getBearingVariantMeta,
  isBearingVariant,
  resolveBearingDisplayTypeName,
  resolveBearingVariantFromRef,
  type BearingVariant,
} from '../constants/bearingVariants';
import { BearingSchematicSvg } from './BearingSchematicSvg';
import { IconBtn } from './IconBtn';
import { Part3DViewer } from './Part3DViewer';

export type SchematicScale = 'auto' | '1:5' | '1:2' | '1:1' | '2:1' | '4:1';

const SCALE_OPTIONS: { value: SchematicScale; label: string; mult: number | null }[] = [
  { value: 'auto', label: 'Auto', mult: null },
  { value: '1:5', label: '1:5', mult: 0.2 },
  { value: '1:2', label: '1:2', mult: 0.5 },
  { value: '1:1', label: '1:1', mult: 1 },
  { value: '2:1', label: '2:1', mult: 2 },
  { value: '4:1', label: '4:1', mult: 4 },
];

export interface DimensionViewState {
  quickQuery: string;
  matchedTypeId: string | null;
  inputs: Record<string, string>;
  showNearby: boolean;
  enableArchiveSmartSearch?: boolean;
  includeNextElectricalRating?: boolean;
  inStockOnly?: boolean;
  includeHashtags?: boolean;
  includeNotes?: boolean;
  schematicScale?: SchematicScale;
}

interface DimensionFinderViewProps {
  dimensionTypes: PartDimensionType[];
  searchSynonyms?: SearchSynonymGroup[];
  savedRefs: SavedDimensionRef[];
  parts: SparePart[];
  excludedInvalidCount?: number;
  machineMap: Map<string, Machine>;
  isDark: boolean;
  isOnline: boolean;
  persistedState?: DimensionViewState;
  onStateChange?: (next: DimensionViewState) => void;
  onSaveRef: (ref: SavedDimensionRef) => void | Promise<void>;
  onDeleteRef: (id: string) => void;
  onUpdateDimensionTypes: (next: PartDimensionType[]) => void;
  onSearchInStock: (
    partTypeId: string,
    query: string,
    opts?: {
      inStockOnly?: boolean;
      includeHashtags?: boolean;
      includeNotes?: boolean;
      isSmart?: boolean;
      matchMode?: SmartMatchMode;
      archiveFilter?: { label: string; partIds: string[] };
    },
  ) => void;
  onCheckLocation?: (part: SparePart) => void;
  onOverlayChange?: (id: string, closer: (() => void) | null) => void;
  initialScrollTop?: number;
  onScrollTopChange?: (top: number) => void;
}

export const DimensionFinderView: React.FC<DimensionFinderViewProps> = ({
  dimensionTypes,
  searchSynonyms,
  savedRefs,
  parts,
  excludedInvalidCount = 0,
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
  const isElectricalOrGeneric = useMemo(
    () =>
      !!activeType &&
      (activeType.category === 'electrical' ||
        activeType.category === 'custom' ||
        activeType.category === 'other' ||
        activeType.template === 'electrical' ||
        activeType.template === 'generic'),
    [activeType],
  );
  // Unified smart dimension search input (#10, #19)
  const [quickQuery, setQuickQuery] = useState(persistedState?.quickQuery ?? '');
  const lastEscRef = useRef<number>(0);
  const [inputs, setInputs] = useState<Record<string, string>>(persistedState?.inputs ?? {});
  const [showNearby, setShowNearby] = useState<boolean>(persistedState?.showNearby ?? false);
  const [enableArchiveSmartSearch, setEnableArchiveSmartSearch] = useState<boolean>(
    persistedState?.enableArchiveSmartSearch ?? true,
  );
  const [includeNextElectricalRating, setIncludeNextElectricalRating] = useState<boolean>(
    persistedState?.includeNextElectricalRating ?? false,
  );
  const [showArchiveDirectory, setShowArchiveDirectory] = useState<boolean>(false);
  const [showAllMatchedRefs, setShowAllMatchedRefs] = useState<boolean>(false);
  const [inStockOnly, setInStockOnly] = useState<boolean>(persistedState?.inStockOnly ?? false);
  const [includeHashtags, setIncludeHashtags] = useState<boolean>(persistedState?.includeHashtags ?? true);
  const [includeNotes, setIncludeNotes] = useState<boolean>(persistedState?.includeNotes ?? true);
  const [schematicScale, setSchematicScale] = useState<SchematicScale>(
    persistedState?.schematicScale ?? 'auto',
  );

  // Sync Dimensi state upward so switching main menu tabs does not reset it
  useEffect(() => {
    onStateChange?.({
      quickQuery,
      matchedTypeId,
      inputs,
      showNearby,
      enableArchiveSmartSearch,
      includeNextElectricalRating,
      inStockOnly,
      includeHashtags,
      includeNotes,
      schematicScale,
    });
  }, [
    quickQuery,
    matchedTypeId,
    inputs,
    showNearby,
    enableArchiveSmartSearch,
    includeNextElectricalRating,
    inStockOnly,
    includeHashtags,
    includeNotes,
    schematicScale,
    onStateChange,
  ]);

  // Restore scroll position once when returning via Back button or switching tabs
  const didRestoreScrollRef = useRef(false);
  useEffect(() => {
    if (didRestoreScrollRef.current) return;
    if (initialScrollTop > 0 && scrollContainerRef.current) {
      const id = window.requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = initialScrollTop;
        }
      });
      didRestoreScrollRef.current = true;
      return () => window.cancelAnimationFrame(id);
    }
    didRestoreScrollRef.current = true;
  }, [initialScrollTop]);
  const [refTitle, setRefTitle] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [refNotes, setRefNotes] = useState('');
  const [refSearchCodes, setRefSearchCodes] = useState('');
  const [refArchiveFilter, setRefArchiveFilter] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [detectedStd, setDetectedStd] = useState<AutoDetectedStandard | null>(null);
  const [selectedBearingVariant, setSelectedBearingVariant] = useState<BearingVariant | null>(null);
  const [showConverter, setShowConverter] = useState(false);
  const [convInput, setConvInput] = useState('');
  const convResult = useMemo(() => convertInchMm(convInput), [convInput]);

  // Online reference lookup (manual review before saving offline)
  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [onlineResults, setOnlineResults] = useState<
    { pageid: number; title: string; snippet: string; url: string }[]
  >([]);
  const onlineSectionRef = useRef<HTMLDivElement | null>(null);

  // Add Part modal (#11, #5)
  const [showAddPart, setShowAddPart] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<'mechanical' | 'electrical' | 'custom'>('mechanical');
  const [newTemplate, setNewTemplate] = useState<DimTemplate>('lip_seal');
  const [newKeywords, setNewKeywords] = useState('');
  const [newAutoMode, setNewAutoMode] = useState<'none' | 'torus'>('none');

  // Customize active part's parameters modal (#11, #5)
  const [showParamEditor, setShowParamEditor] = useState(false);
  const [newParamLabel, setNewParamLabel] = useState('');
  const [newParamShort, setNewParamShort] = useState('');
  const [newParamUnit, setNewParamUnit] = useState('mm');
  const [newParamRole, setNewParamRole] = useState<DimParamDef['role']>('width');
  const [newParamInputType, setNewParamInputType] = useState<DimParamInputType>('number');
  const [newParamOptions, setNewParamOptions] = useState('');
  const [newParamRequired, setNewParamRequired] = useState(true);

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

  const toastTimerRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const flash = (msg: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg('');
      toastTimerRef.current = 0;
    }, 2800);
  };

  const resetSearchAndParams = () => {
    setQuickQuery('');
    setMatchedTypeId(null);
    setInputs({});
    setDetectedStd(null);
    setSelectedBearingVariant(null);
  };

  const getTypeSearchTerms = (dt: PartDimensionType): string[] => {
    const base = new Set<string>();
    const addTerm = (t: string) => {
      const clean = normalizeDashes(t).trim().toLowerCase();
      if (clean) base.add(clean);
    };
    addTerm(dt.name);
    dt.keywords.forEach(addTerm);
    if (searchSynonyms) {
      for (const grp of searchSynonyms) {
        if (!grp.enabled) continue;
        const terms = extractSynonymGroupTokens(grp)
          .map((t) => normalizeDashes(t).trim().toLowerCase())
          .filter(Boolean);
        if (terms.some((t) => base.has(t))) {
          terms.forEach(addTerm);
        }
      }
    }
    return Array.from(base);
  };

  const findMatchedPartType = (trimmed: string): PartDimensionType | null => {
    const lower = normalizeDashes(trimmed).toLowerCase();
    const compact = lower.replace(/[\s\-_]+/g, '');
    const candidates: { dt: PartDimensionType; term: string; termCompact: string }[] = [];
    for (const dt of dimensionTypes) {
      for (const term of getTypeSearchTerms(dt)) {
        candidates.push({ dt, term, termCompact: term.replace(/[\s\-_]+/g, '') });
      }
    }
    // Check longest / most specific alias or name first
    candidates.sort((a, b) => b.term.length - a.term.length);
    for (const { dt, term, termCompact } of candidates) {
      if (term.length === 1) {
        if (lower === term) return dt;
        continue;
      }
      const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const wordRe = new RegExp(`(^|[\\s,;/()\\-_])${esc}(?=[\\s,;/()\\-_0-9]|$)`, 'i');
      if (wordRe.test(lower)) return dt;
      if (
        termCompact.length >= 2 &&
        (compact === termCompact ||
          new RegExp(`^${termCompact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[0-9]|$)`).test(compact))
      ) {
        return dt;
      }
    }
    return null;
  };

  // Re-sync matched type if dimensionTypes in Settings changed while Dimensi query is present
  useEffect(() => {
    const trimmed = quickQuery.trim();
    if (!trimmed) return;
    if (matchedTypeId && !dimensionTypes.some((d) => d.id === matchedTypeId)) {
      setMatchedTypeId(null);
      setInputs({});
      return;
    }
    if (!matchedTypeId) {
      const matched = findMatchedPartType(trimmed);
      if (matched) {
        setMatchedTypeId(matched.id);
      }
    }
  }, [dimensionTypes, searchSynonyms]);

  // Unified search parser: ONLY matches part types registered in "Susunan Ukuran Part, Elektrik & Parameter Kustom"
  // plus auto-detects standard industrial codes (V-Belt A-51, Timing 360H150, Festo DSNU-25-100, O-Ring G75/219, MB1620, UCP205)
  const handleQuickQueryChange = (val: string) => {
    setQuickQuery(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setMatchedTypeId(null);
      setInputs({});
      setDetectedStd(null);
      setSelectedBearingVariant(null);
      return;
    }

    const std = autoDetectStandardCode(trimmed, dimensionTypes, savedRefs);
    if (std) {
      setDetectedStd(std);
      setMatchedTypeId(std.partTypeId);
      setInputs({ ...std.numericValues, ...std.specValues });
      if (std.partTypeId === 'bearing') {
        const v = detectBearingVariantFromText(`${std.label} ${trimmed}`);
        setSelectedBearingVariant(v);
      } else {
        setSelectedBearingVariant(null);
      }
      return;
    }
    setDetectedStd(null);

    const matchedType = findMatchedPartType(trimmed);
    const tuples = extractDimensionTuples(trimmed);

    if (matchedType) {
      const matchedIsElec =
        matchedType.category === 'electrical' ||
        matchedType.category === 'other' ||
        matchedType.template === 'electrical' ||
        matchedType.template === 'generic';
      setMatchedTypeId(matchedType.id);
      if (matchedType.id === 'bearing' || matchedType.template === 'bearing') {
        const v = detectBearingVariantFromText(trimmed);
        setSelectedBearingVariant(v);
      } else {
        setSelectedBearingVariant(null);
      }
      if (!matchedIsElec && tuples.length > 0) {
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
      setSelectedBearingVariant(null);
      setInputs({});
    }
  };

  const handleSelectRegisteredType = (typeId: string) => {
    if (!typeId) {
      resetSearchAndParams();
      return;
    }
    if (typeId.startsWith('bearing::')) {
      const rawVariant = typeId.slice(9);
      const bearingType =
        dimensionTypes.find((dt) => dt.id === 'bearing') ||
        dimensionTypes.find((dt) => dt.template === 'bearing');
      if (!bearingType || !isBearingVariant(rawVariant)) return;
      const meta = getBearingVariantMeta(rawVariant);
      setMatchedTypeId(bearingType.id);
      setSelectedBearingVariant(rawVariant);
      setDetectedStd(null);
      setQuickQuery(meta.defaultQuery);
      setInputs({});
      return;
    }
    const target = dimensionTypes.find((dt) => dt.id === typeId);
    if (!target) return;
    setMatchedTypeId(target.id);
    setSelectedBearingVariant(null);
    setDetectedStd(null);
    setQuickQuery(target.name);
    setInputs({});
  };

  const partialTypeSuggestions = useMemo(() => {
    const trimmed = quickQuery.trim();
    if (!trimmed || activeType) return [];
    const lower = normalizeDashes(trimmed).toLowerCase();
    const compact = lower.replace(/[\s\-_]+/g, '');
    return dimensionTypes.filter((dt) =>
      getTypeSearchTerms(dt).some(
        (term) =>
          term.includes(lower) ||
          (compact.length > 0 && term.replace(/[\s\-_]+/g, '').includes(compact)),
      ),
    );
  }, [quickQuery, activeType, dimensionTypes, searchSynonyms]);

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

    const pIdDef = activeType.params.find((p) => p.role === 'id');
    const pOdDef = activeType.params.find((p) => p.role === 'od');
    const pCsDef = activeType.params.find((p) => p.role === 'cs');
    const pWDef = activeType.params.find((p) => p.role === 'width');

    const pId = pIdDef?.key || '';
    const pOd = pOdDef?.key || '';
    const pCs = pCsDef?.key;
    const pW = pWDef?.key;

    const rawId = pId ? numOf(pId) : null;
    const rawOd = pOd ? numOf(pOd) : null;
    let idVal = rawId;
    let odVal = rawOd;
    let csVal = pCs ? numOf(pCs) : null;
    let wVal = pW ? numOf(pW) : null;
    let error = '';

    const isConcentricTemplate =
      activeType.template === 'torus' ||
      activeType.template === 'lip_seal' ||
      activeType.template === 'oil_seal' ||
      activeType.template === 'rod_seal' ||
      activeType.template === 'bearing' ||
      activeType.template === 'bushing' ||
      activeType.template === 'snap_ring' ||
      activeType.template === 'disc' ||
      activeType.template === 'custom';

    const autoKey = activeType.autoCalcMode === 'torus' ? activeType.autoParamKey : null;

    const isBearingTarget = !!activeType && (activeType.id === 'bearing' || activeType.template === 'bearing');
    const effSample: Record<string, number> =
      isBearingTarget && selectedBearingVariant
        ? getBearingVariantMeta(selectedBearingVariant).sampleValues
        : activeType.sampleValues;

    if (autoKey && pCs && pId && pOd) {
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
      idVal = idVal ?? effSample[pId] ?? 15;
      csVal = csVal ?? effSample[pCs] ?? 2;
      odVal = odVal ?? Number((idVal + 2 * csVal).toFixed(3));
      wVal = wVal ?? csVal;
    } else {
      // Validate OD > ID ONLY when BOTH params exist on this part type, it's concentric, and user typed both
      if (isConcentricTemplate && pIdDef && pOdDef && rawId !== null && rawOd !== null && rawOd <= rawId) {
        error = 'Diameter Luar (OD) harus lebih besar dari Diameter Dalam (ID).';
      }
      idVal = idVal ?? (pId ? effSample[pId] : undefined) ?? 15;
      odVal = odVal ?? (pOd ? effSample[pOd] : undefined) ?? 30;
      wVal = wVal ?? (pW ? effSample[pW] ?? 25 : 10);
      if (pCs) {
        csVal = csVal ?? effSample[pCs] ?? Math.max(0.5, Number(((odVal - idVal) / 2).toFixed(3)));
      }
    }

    activeType.params.forEach((p) => {
      if (pId && p.key === pId) vals[p.key] = idVal!;
      else if (pOd && p.key === pOd) vals[p.key] = odVal!;
      else if (pCs && p.key === pCs) vals[p.key] = csVal ?? 2;
      else if (pW && p.key === pW) vals[p.key] = wVal ?? 10;
      else vals[p.key] = numOf(p.key) ?? activeType.sampleValues[p.key] ?? 0;
    });

    return {
      id: idVal ?? 15,
      od: odVal ?? 30,
      cs: csVal ?? Math.max(1, (odVal! - idVal!) / 2),
      width: wVal ?? 10,
      values: vals,
      error,
    };
  }, [activeType, inputs, selectedBearingVariant]);

  const isBearingType = !!activeType && (activeType.id === 'bearing' || activeType.template === 'bearing');

  // Count saved archive refs per bearing subtype for accurate dropdown counts
  const bearingVariantCountMap = useMemo(() => {
    const map = new Map<BearingVariant, number>();
    for (const r of savedRefs) {
      if (r.partTypeId !== 'bearing') continue;
      const v = resolveBearingVariantFromRef(r);
      map.set(v, (map.get(v) || 0) + 1);
    }
    return map;
  }, [savedRefs]);

  // Fallback generic params when user hasn't typed a registered part name yet (#10)
  const genericParams: DimParamDef[] = useMemo(
    () => [
      { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id' },
      { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od' },
      { key: 'W', label: 'Tebal / Lebar (T)', shortLabel: 'T', unit: 'mm', role: 'width' },
    ],
    [],
  );

  // When searching by dimensions alone inside Bearing (e.g. 20x35x10 -> 51104), auto-infer bearing variant if archive matches unanimously
  const inferredBearingVariantFromRefs = useMemo<BearingVariant | null>(() => {
    if (!isBearingType || selectedBearingVariant) return null;
    const fromStd = detectedStd ? detectBearingVariantFromText(detectedStd.label) : null;
    if (fromStd) return fromStd;
    const fromQ = detectBearingVariantFromText(quickQuery);
    if (fromQ) return fromQ;
    const rawId = Number.parseFloat((inputs.ID || '').trim().replace(',', '.'));
    const rawOd = Number.parseFloat((inputs.OD || '').trim().replace(',', '.'));
    const rawW = Number.parseFloat((inputs.W || '').trim().replace(',', '.'));
    if (!Number.isFinite(rawId) || !Number.isFinite(rawOd) || !Number.isFinite(rawW)) return null;
    const matches = savedRefs.filter(
      (r) =>
        r.partTypeId === 'bearing' &&
        Math.abs((r.values?.ID ?? -1) - rawId) < 0.05 &&
        Math.abs((r.values?.OD ?? -1) - rawOd) < 0.05 &&
        Math.abs((r.values?.W ?? -1) - rawW) < 0.05,
    );
    if (matches.length === 0) return null;
    const variants = Array.from(new Set(matches.map((r) => resolveBearingVariantFromRef(r))));
    return variants.length === 1 ? variants[0] : null;
  }, [isBearingType, selectedBearingVariant, detectedStd, quickQuery, inputs.ID, inputs.OD, inputs.W, savedRefs]);

  const activeBearingVariant: BearingVariant = isBearingType
    ? selectedBearingVariant || inferredBearingVariantFromRefs || 'deep_groove'
    : 'deep_groove';
  const activeBearingMeta = getBearingVariantMeta(activeBearingVariant);
  const hasSpecificBearingCue =
    isBearingType && (!!selectedBearingVariant || !!inferredBearingVariantFromRefs);
  const effectiveDisplayName = isBearingType
    ? hasSpecificBearingCue
      ? activeBearingMeta.label
      : activeType?.name || 'Bearing (Semua Jenis)'
    : activeType?.name || '';

  const displayedParams = useMemo(() => {
    if (!activeType) return genericParams;
    if (!isBearingType) return activeType.params;
    const pl = activeBearingMeta.paramLabels;
    return activeType.params.map((p) => {
      if (p.key === 'ID') return { ...p, label: pl.ID.label, shortLabel: pl.ID.shortLabel };
      if (p.key === 'OD') return { ...p, label: pl.OD.label, shortLabel: pl.OD.shortLabel };
      if (p.key === 'W') return { ...p, label: pl.W.label, shortLabel: pl.W.shortLabel };
      return p;
    });
  }, [activeType, genericParams, isBearingType, activeBearingMeta]);
  const effectiveOrder = activeType ? activeType.dimensionOrder : ['ID', 'OD', 'W'];

  const parsePositive = (raw: string | undefined) => {
    const s = (raw || '').trim().replace(',', '.');
    if (!s) return null;
    const n = Number.parseFloat(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  // Determine which required parameters are still empty/invalid
  const autoTargetKey =
    !isElectricalOrGeneric && activeType && activeType.autoCalcMode === 'torus'
      ? activeType.autoParamKey || null
      : null;

  const missingParamKeys = useMemo(() => {
    if (isElectricalOrGeneric && activeType) {
      const requiredParams = activeType.params.filter((p) => p.required !== false);
      const checkList = requiredParams.length > 0 ? requiredParams : activeType.params.slice(0, 1);
      return checkList
        .filter((p) => {
          const raw = (inputs[p.key] || '').trim();
          if (!raw) return true;
          if ((p.inputType || 'number') === 'number') return parsePositive(raw) === null;
          return false;
        })
        .map((p) => p.key);
    }
    return effectiveOrder.filter((key) => {
      if (autoTargetKey && key === autoTargetKey) return false;
      return parsePositive(inputs[key]) === null;
    });
  }, [isElectricalOrGeneric, activeType, effectiveOrder, inputs, autoTargetKey]);

  const areParamsComplete =
    !!activeType &&
    missingParamKeys.length === 0 &&
    (isElectricalOrGeneric || !computed.error);

  const missingParamLabels = useMemo(() => {
    return missingParamKeys.map((k) => {
      const def = displayedParams.find((p) => p.key === k);
      return def?.shortLabel || k;
    });
  }, [missingParamKeys, displayedParams]);

  const filledSpecPairs = useMemo(() => {
    if (!activeType) return [];
    return activeType.params
      .map((p) => ({ param: p, raw: (inputs[p.key] || '').trim() }))
      .filter((x) => x.raw.length > 0);
  }, [activeType, inputs]);

  const queryTuple = useMemo(() => {
    if (!areParamsComplete) return '';
    if (isElectricalOrGeneric && activeType) {
      return filledSpecPairs
        .map(({ param, raw }) => (param.unit && !raw.toLowerCase().includes(param.unit.toLowerCase()) ? `${raw}${param.unit}` : raw))
        .join(' ');
    }
    if (activeType) {
      return activeType.dimensionOrder
        .map((k) => {
          if (autoTargetKey && k === autoTargetKey) return computed.values[k] ?? 0;
          return parsePositive(inputs[k]) ?? computed.values[k] ?? 0;
        })
        .join('x');
    }
    return effectiveOrder.map((k) => parsePositive(inputs[k]) ?? 0).join('x');
  }, [areParamsComplete, isElectricalOrGeneric, activeType, filledSpecPairs, autoTargetKey, computed.values, effectiveOrder, inputs]);

  // Build clean single searchable part-name/alias (never pass "/" or "&" separated labels into Smart Search AND)
  const searchPartLabel = useMemo(() => {
    if (!activeType) return '';
    const pickCleanAlias = (raw: string): string => {
      const cleaned = normalizeDashes(raw)
        .split(/\s*(?:\/|&|,|\(|\))\s*/)[0]
        .replace(/\s+/g, ' ')
        .trim();
      return cleaned;
    };
    const rawQ = quickQuery.trim();
    if (rawQ && !/[\/&]/.test(rawQ)) {
      const qLower = normalizeDashes(rawQ).toLowerCase();
      const matchedTerm = getTypeSearchTerms(activeType).find(
        (t) => t.length >= 2 && (qLower === t || qLower.includes(t)),
      );
      if (matchedTerm) return rawQ;
    }
    if (isBearingType && hasSpecificBearingCue) {
      return activeBearingMeta.label;
    }
    const cleanFromName = pickCleanAlias(activeType.name);
    if (cleanFromName.length >= 2) return cleanFromName;
    const firstKw = activeType.keywords
      .map((k) => pickCleanAlias(k))
      .find((k) => k.length >= 2);
    return firstKw || activeType.name;
  }, [activeType, quickQuery, searchSynonyms, isBearingType, hasSpecificBearingCue, activeBearingMeta]);

  // Search results ONLY appear when all required parameters are complete and valid
  const effectiveMatchQuery = useMemo(() => {
    if (!areParamsComplete || !queryTuple) return '';
    const baseName = searchPartLabel || activeType?.name || '';
    if (isElectricalOrGeneric && activeType) {
      return `${baseName} ${queryTuple}`.trim();
    }
    if (activeType?.id === 'fastener') {
      const mVal = parsePositive(inputs.ID);
      const lenVal = parsePositive(inputs.W);
      const mat = (inputs.MAT || '').trim();
      const partsArr = [baseName];
      if (mVal) partsArr.push(`M${mVal}`);
      if (lenVal) partsArr.push(String(lenVal));
      if (mat) partsArr.push(mat);
      return partsArr.join(' ').trim();
    }
    const tupleDisp = queryTuple.includes('x') ? queryTuple.replace(/x/g, ' x ') : queryTuple;
    return `${baseName} ${tupleDisp}`.trim();
  }, [areParamsComplete, queryTuple, searchPartLabel, isElectricalOrGeneric, activeType, inputs]);

  const liveMatches = useMemo(() => {
    if (!areParamsComplete || !effectiveMatchQuery || !activeType) return [];
    const kwList = Array.from(
      new Set([
        ...activeType.keywords.map((k) => normalizeDashes(k).trim().toLowerCase()).filter((k) => k.length >= 2),
        normalizeDashes(activeType.name).trim().toLowerCase(),
        ...(quickQuery.trim().length >= 2 ? [normalizeDashes(quickQuery).trim().toLowerCase()] : []),
      ]),
    );
    // Include enabled user synonyms that share any keyword with this type
    if (searchSynonyms) {
      for (const grp of searchSynonyms) {
        if (!grp.enabled) continue;
        const terms = grp.terms.map((t) => normalizeDashes(t).trim().toLowerCase()).filter((t) => t.length >= 2);
        if (terms.some((t) => kwList.includes(t))) {
          terms.forEach((t) => {
            if (!kwList.includes(t)) kwList.push(t);
          });
        }
      }
    }

    const matchesPartAlias = (p: SparePart) => {
      const machine = machineMap.get(p.machineCode);
      const pieces = [p.namaBarang];
      if (includeHashtags) pieces.push(...p.hashtags, ...(machine?.hashtags || []));
      if (includeNotes) pieces.push(...p.notes.map((n) => n.text));
      const blob = normalizeDashes(pieces.join(' ')).toLowerCase();
      const blobCompact = blob.replace(/[\s\-_]+/g, '');
      const kwOk = kwList.some(
        (kw) => blob.includes(kw) || blobCompact.includes(kw.replace(/[\s\-_]+/g, '')),
      );
      return { kwOk, blob, blobCompact };
    };

    // For electrical/custom/generic specs OR single/optional mechanical specs (e.g. bolt, snap ring, tubing)
    const useSpecFilter =
      isElectricalOrGeneric ||
      activeType.id === 'fastener' ||
      !queryTuple.includes('x');

    if (useSpecFilter) {
      return parts.filter((p) => {
        if (inStockOnly && !(p.saldo !== null && p.saldo > 0)) return false;
        const { kwOk, blob, blobCompact } = matchesPartAlias(p);
        if (!kwOk) return false;
        // Every filled parameter (skip KEY_SIZE/HEAD_TYPE auto-helper when matching free-text inventory if empty)
        return filledSpecPairs.every(({ param, raw }) => {
          if (activeType.id === 'fastener' && param.key === 'ID') {
            const mNum = raw.replace(/,/g, '.').trim();
            const escM = mNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return new RegExp(`(^|[^a-z0-9])m\\s*${escM}(?![0-9.,])`, 'i').test(blob);
          }
          if (activeType.id === 'fastener' && param.key === 'HEAD_TYPE') {
            const ht = raw.toLowerCase();
            if (ht.includes('hexagon')) return /\bhex/i.test(blob);
            if (ht.includes('socket')) return /\b(socket|baut\s*l|cap\s*l|\bl\b)/i.test(blob);
            if (ht.includes('verseng')) return /(verseng|countersunk|cs\b)/i.test(blob);
            if (ht.includes('flange')) return /flange/i.test(blob);
            return true;
          }
          if (activeType.id === 'fastener' && param.key === 'KEY_SIZE') {
            return true; // interlock helper for user reference; don't exclude inventory items that omit wrench size
          }
          const valNorm = normalizeDashes(raw).toLowerCase();
          const valCompact = valNorm.replace(/[\s\-_]+/g, '');
          if ((param.inputType || 'number') === 'number') {
            const num = valNorm.replace(',', '.');
            const unit = (param.unit || '').trim().toLowerCase();
            const escNum = num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const numRe = unit
              ? new RegExp(`(^|[^0-9.,])${escNum}\\s*${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])|(^|[^0-9.,])${escNum}(?![0-9.,])`, 'i')
              : new RegExp(`(^|[^0-9.,])${escNum}(?![0-9.,])`, 'i');
            return numRe.test(blob);
          }
          return blob.includes(valNorm) || (valCompact.length >= 2 && blobCompact.includes(valCompact));
        });
      });
    }

    // Mechanical multi-dimension tuple search: MUST match part name/alias AND exact ordered dimension tuple!
    const tupleOnlyQuery = queryTuple.replace(/x/g, ' x ');
    return filterAndSortParts(
      parts,
      machineMap,
      {
        query: tupleOnlyQuery,
        engineMode: 'defined',
        matchMode: 'and',
        inStockOnly,
        includeHashtags,
        includeNotes,
        activePartTypeId: activeType.id,
        columnFilters: { ...EMPTY_COLUMN_FILTERS },
      },
      'kode',
      'asc',
      dimensionTypes,
      searchSynonyms,
    ).filter((p) => matchesPartAlias(p).kwOk);
  }, [
    areParamsComplete,
    effectiveMatchQuery,
    isElectricalOrGeneric,
    activeType,
    queryTuple,
    quickQuery,
    inputs,
    filledSpecPairs,
    parts,
    machineMap,
    inStockOnly,
    includeHashtags,
    includeNotes,
    dimensionTypes,
    searchSynonyms,
  ]);

  // Equivalent / substitute parts (e.g., bearing seal suffix / cross-brand)
  const equivalentMatches = useMemo(() => {
    if (!quickQuery.trim()) return [];
    const exclude = new Set(liveMatches.map((p) => p.kode));
    return findEquivalentParts(parts, quickQuery, exclude, 8);
  }, [parts, quickQuery, liveMatches]);

  // Closest/approximate size recommendations (mechanical only, enabled via checkbox toggle)
  const nearbyMatches = useMemo(() => {
    if (isElectricalOrGeneric || !showNearby || !areParamsComplete || effectiveOrder.length === 0) return [];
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
      if (exactIds.has(p.id)) continue;
      if (inStockOnly && !(p.saldo !== null && p.saldo > 0)) continue;
      const machine = machineMap.get(p.machineCode);
      const sourcePieces = [p.namaBarang];
      if (includeHashtags) sourcePieces.push(...p.hashtags, ...(machine?.hashtags || []));
      if (includeNotes) sourcePieces.push(...p.notes.map((n) => n.text));
      const sourceText = sourcePieces.join(' ').trim();
      if (!sourceText) continue;
      const tuples = extractDimensionTuples(sourceText);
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

      const lowerName = sourceText.toLowerCase();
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
    isElectricalOrGeneric,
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
    machineMap,
    inStockOnly,
    includeHashtags,
    includeNotes,
  ]);

  // Archive capability map & smart search (Mechanical + Electrical)
  const archiveCountByType = useMemo(
    () => getArchiveCountByType(dimensionTypes, savedRefs),
    [dimensionTypes, savedRefs],
  );
  const activeArchiveCount = activeType ? archiveCountByType.get(activeType.id) || 0 : 0;

  const archiveTypesMeta = useMemo(() => {
    const classify = (dt: PartDimensionType): 'mechanical' | 'electrical' | 'custom' => {
      if (dt.category === 'electrical' || dt.template === 'electrical') return 'electrical';
      if (dt.category === 'custom' || dt.category === 'other' || (!dt.category && dt.template === 'generic')) {
        return 'custom';
      }
      return 'mechanical';
    };
    const mechAll = dimensionTypes.filter((d) => classify(d) === 'mechanical');
    const elecAll = dimensionTypes.filter((d) => classify(d) === 'electrical');
    const customAll = dimensionTypes.filter((d) => classify(d) === 'custom');
    const withArchiveCount = dimensionTypes.filter((d) => (archiveCountByType.get(d.id) || 0) > 0).length;
    return { mechAll, elecAll, customAll, withArchiveCount, classify };
  }, [dimensionTypes, archiveCountByType]);

  const hasElectricalRatingParam = useMemo(
    () =>
      !!activeType &&
      isElectricalOrGeneric &&
      activeType.params.some((p) => p.key === 'KW' || p.key === 'AMP'),
    [activeType, isElectricalOrGeneric],
  );

  const archiveSearchResult = useMemo(() => {
    if (!enableArchiveSmartSearch || !areParamsComplete || !activeType || activeArchiveCount === 0) {
      return {
        matchedRefs: [],
        matchedRefMeta: [],
        stockMatches: [],
        directIdSet: new Set<string>(),
        stockQueryCodes: [],
      };
    }
    const matchedRefMeta = matchArchiveRefsByParamsWithMeta({
      activeType,
      isElectricalOrGeneric,
      filledSpecPairs,
      computedValues: computed.values,
      autoTargetKey,
      savedRefs,
      includeNextRatingUp: hasElectricalRatingParam && includeNextElectricalRating,
    });
    if (matchedRefMeta.length === 0) {
      return {
        matchedRefs: [],
        matchedRefMeta: [],
        stockMatches: [],
        directIdSet: new Set<string>(),
        stockQueryCodes: [],
      };
    }
    const directIds = new Set(liveMatches.map((p) => p.id));
    const fullResult = findArchiveAssistedStockMatches({
      activeType,
      matchedRefs: matchedRefMeta.map((m) => m.ref),
      matchedRefMeta,
      parts,
      machineMap,
      excludePartIds: new Set(),
      inStockOnly,
      includeHashtags,
      includeNotes,
      searchSynonyms,
      limit: 250,
    });
    const usedCodes = new Set<string>();
    for (const m of fullResult.stockMatches) {
      m.matchedCodes.forEach((c) => usedCodes.add(c));
    }
    return {
      matchedRefs: fullResult.matchedRefs,
      matchedRefMeta: fullResult.matchedRefMeta,
      stockMatches: fullResult.stockMatches,
      directIdSet: directIds,
      stockQueryCodes: Array.from(usedCodes),
    };
  }, [
    enableArchiveSmartSearch,
    areParamsComplete,
    activeType,
    activeArchiveCount,
    isElectricalOrGeneric,
    filledSpecPairs,
    computed.values,
    autoTargetKey,
    savedRefs,
    hasElectricalRatingParam,
    includeNextElectricalRating,
    liveMatches,
    parts,
    machineMap,
    inStockOnly,
    includeHashtags,
    includeNotes,
    searchSynonyms,
  ]);

  const archiveStockQueryPayload = useMemo(() => {
    const codes = archiveSearchResult.stockQueryCodes;
    if (codes.length === 0) return null;
    if (codes.length === 1) {
      const c = codes[0];
      const hasLetters = /[A-Za-z]/.test(c);
      return {
        query: hasLetters && c.replace(/[\s\-_/]+/g, '').length >= 6 ? c : `${searchPartLabel} ${c}`.trim(),
        matchMode: 'and' as SmartMatchMode,
      };
    }
    const allHaveLetters = codes.every((c) => /[A-Za-z]/.test(c));
    if (allHaveLetters) {
      return {
        query: codes.slice(0, 8).join(' '),
        matchMode: 'or' as SmartMatchMode,
      };
    }
    return {
      query: `${searchPartLabel} ${codes[0]}`.trim(),
      matchMode: 'and' as SmartMatchMode,
    };
  }, [archiveSearchResult.stockQueryCodes, searchPartLabel]);

  const saveCurrentOffline = async (source: 'manual' | 'online-auto') => {
    if (!activeType) return;
    const rawUrl = refUrl.trim();
    if (!isValidOptionalHttpUrl(rawUrl)) {
      flash('Tautan sumber harus diawali http:// atau https://');
      return;
    }
    const safeUrl = getSafeHttpUrl(rawUrl);
    const numericVals: Record<string, number> = isElectricalOrGeneric ? {} : { ...computed.values };
    const specVals: Record<string, string> = {};
    for (const p of activeType.params) {
      const raw = (inputs[p.key] || '').trim();
      if (!raw) continue;
      if ((p.inputType || 'number') === 'number') {
        const parsed = Number.parseFloat(raw.replace(',', '.'));
        if (Number.isFinite(parsed) && parsed > 0) {
          numericVals[p.key] = parsed;
        }
      } else {
        specVals[p.key] = raw;
      }
    }
    const parsedSearchCodes = Array.from(
      new Set(
        refSearchCodes
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length >= 2),
      ),
    );
    const defaultTitle = isElectricalOrGeneric
      ? `${activeType.name} ${queryTuple}`.trim()
      : `${activeType.name} ${queryTuple.replace(/x/g, '×')} mm`;
    const slug = (queryTuple || 'spec').toLowerCase().replace(/[^a-z0-9x.]+/g, '_');
    const uniqueSuffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const ref: SavedDimensionRef = {
      id: `ref_${activeType.id}_${slug}_${uniqueSuffix}`,
      partTypeId: activeType.id,
      partTypeName: isBearingType ? activeBearingMeta.label : activeType.name,
      queryKey: queryTuple,
      orderSnapshot: [...activeType.dimensionOrder],
      values: numericVals,
      ...(Object.keys(specVals).length > 0 ? { specValues: specVals } : {}),
      ...(parsedSearchCodes.length > 0 ? { searchCodes: parsedSearchCodes } : {}),
      source,
      referenceTitle: refTitle.trim() || defaultTitle,
      referenceUrl: safeUrl,
      notes: refNotes.trim(),
      savedAt: new Date().toISOString(),
    };
    try {
      await onSaveRef(ref);
      if (parsedSearchCodes.length > 0) setRefSearchCodes('');
      flash(
        source === 'online-auto'
          ? 'Referensi online berhasil disimpan offline!'
          : 'Spesifikasi dimensi berhasil disimpan offline.',
      );
    } catch (err) {
      flash(
        err instanceof Error
          ? `Gagal menyimpan arsip: ${err.message}`
          : 'Gagal menyimpan referensi ke penyimpanan lokal.',
      );
    }
  };

  const stripHtmlToText = (html: string): string => {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
    } catch {
      return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
  };

  const runOnlineSearch = async (rawQuery?: string) => {
    const q = (rawQuery ?? onlineQuery).trim();
    if (!q) {
      setOnlineError('Masukkan kata kunci part/ukuran untuk dicari online.');
      return;
    }
    if (!isOnline) {
      setOnlineError('Perangkat sedang offline. Hubungkan ke internet untuk mencari referensi online.');
      return;
    }
    setOnlineQuery(q);
    setOnlineLoading(true);
    setOnlineError('');
    try {
      const endpoint = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        q,
      )}&format=json&origin=*&srlimit=6`;
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        query?: {
          search?: { pageid: number; title: string; snippet: string }[];
        };
      };
      const items = (json.query?.search || []).map((item) => ({
        pageid: item.pageid,
        title: item.title,
        snippet: stripHtmlToText(item.snippet || ''),
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/\s+/g, '_'))}`,
      }));
      setOnlineResults(items);
      if (items.length === 0) {
        setOnlineError('Tidak ada hasil di Wikipedia untuk kata kunci tersebut. Coba tautan Google Datasheet / 123Bearing di bawah.');
      }
    } catch {
      setOnlineError('Gagal mengambil hasil online. Periksa koneksi internet atau gunakan tautan pencarian langsung di bawah.');
      setOnlineResults([]);
    } finally {
      setOnlineLoading(false);
    }
  };

  useEffect(() => {
    setShowAllMatchedRefs(false);
  }, [activeType?.id, queryTuple]);

  const applySavedRef = (r: SavedDimensionRef) => {
    const targetType =
      dimensionTypes.find((d) => d.id === r.partTypeId) ||
      findMatchedPartType(r.partTypeName) ||
      dimensionTypes.find((d) => d.name.toLowerCase() === r.partTypeName.toLowerCase()) ||
      null;

    const next: Record<string, string> = {};
    if (r.values) {
      Object.entries(r.values).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          next[k] = String(v);
        }
      });
    }
    if (r.specValues) {
      Object.entries(r.specValues).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          next[k] = String(v);
        }
      });
    }

    // Fallback: parse r.queryKey (e.g. "20x47x14") into orderSnapshot / targetType.dimensionOrder
    const orderKeys =
      r.orderSnapshot && r.orderSnapshot.length > 0
        ? r.orderSnapshot
        : targetType?.dimensionOrder || [];
    if (orderKeys.length > 0 && r.queryKey) {
      const nums = r.queryKey
        .split(/\s*[x×*]\s*/i)
        .map((s) => s.trim())
        .filter(Boolean);
      orderKeys.forEach((paramKey, idx) => {
        if (!next[paramKey] && nums[idx] !== undefined) {
          next[paramKey] = nums[idx];
        }
      });
    }

    const isBrgRef = (targetType?.id || r.partTypeId) === 'bearing';
    const refVariant = isBrgRef ? resolveBearingVariantFromRef(r) : null;
    const typeName = refVariant ? getBearingVariantMeta(refVariant).label : targetType?.name || r.partTypeName;
    const cleanTuple = r.queryKey ? r.queryKey.trim() : '';
    const parsedSearchText = cleanTuple ? `${typeName} ${cleanTuple}` : typeName;

    setMatchedTypeId(targetType?.id || r.partTypeId);
    setSelectedBearingVariant(refVariant);
    setQuickQuery(parsedSearchText);
    setInputs(next);
    setRefTitle(r.referenceTitle);
    setRefUrl(r.referenceUrl || '');
    setRefNotes(r.notes || '');
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    flash(`Fast Search aktif: ${r.referenceTitle}`);
  };

  const handleCreatePartType = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const id = `dim_${Date.now()}`;
    const kwList = buildKeywordsWithPartName(
      name,
      newKeywords
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    );
    const isNonCad = newCategory === 'electrical' || newCategory === 'custom';
    const params: DimParamDef[] = isNonCad
      ? [
          { key: 'SPEC1', label: 'Spesifikasi Utama', shortLabel: 'Utama', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: 2.2 kW / 16A / NPN', required: true },
          { key: 'BRAND', label: 'Merk', shortLabel: 'Merk', unit: '', role: 'spec', inputType: 'text', placeholder: 'cth: Schneider, Omron', required: false },
        ]
      : newTemplate === 'torus'
        ? [
            { key: 'CS', label: 'Tebal Karet (CS)', shortLabel: 'CS', unit: 'mm', role: 'cs', inputType: 'number', required: true },
            { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
            { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
          ]
        : [
            { key: 'ID', label: 'Diameter Dalam (ID)', shortLabel: 'ID', unit: 'mm', role: 'id', inputType: 'number', required: true },
            { key: 'OD', label: 'Diameter Luar (OD)', shortLabel: 'OD', unit: 'mm', role: 'od', inputType: 'number', required: true },
            { key: 'W', label: 'Tebal / Lebar (T)', shortLabel: 'T', unit: 'mm', role: 'width', inputType: 'number', required: true },
          ];
    const created: PartDimensionType = {
      id,
      name,
      category: newCategory,
      template: newCategory === 'electrical' ? 'electrical' : newCategory === 'custom' ? 'generic' : newTemplate,
      keywords: kwList,
      params,
      dimensionOrder: isNonCad ? [] : newTemplate === 'torus' ? ['CS', 'ID'] : ['ID', 'OD', 'W'],
      autoCalcMode: isNonCad ? 'none' : newAutoMode,
      autoParamKey: !isNonCad && newAutoMode === 'torus' ? 'OD' : null,
      sampleValues: isNonCad ? {} : newTemplate === 'torus' ? { CS: 3, ID: 20, OD: 26 } : { ID: 30, OD: 50, W: 10 },
    };
    onUpdateDimensionTypes([...dimensionTypes, created]);
    setMatchedTypeId(id);
    setQuickQuery(name);
    setInputs({});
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
    const shortLabel = (newParamShort.trim() || label.slice(0, 4)).toUpperCase();
    if (!label) return;
    const key = shortLabel.replace(/[^A-Z0-9_]/gi, '') || `P${Date.now()}`;
    const uniqueKey = activeType.params.some((p) => p.key === key) ? `${key}_${activeType.params.length + 1}` : key;
    const opts =
      newParamInputType === 'select'
        ? newParamOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    const nextParams: DimParamDef[] = [
      ...activeType.params,
      {
        key: uniqueKey,
        label,
        shortLabel,
        unit: newParamUnit.trim(),
        role: isElectricalOrGeneric ? 'spec' : newParamRole,
        inputType: newParamInputType,
        options: opts,
        required: newParamRequired,
      },
    ];
    updateActiveType({
      params: nextParams,
      sampleValues: isElectricalOrGeneric
        ? activeType.sampleValues
        : { ...activeType.sampleValues, [uniqueKey]: 10 },
    });
    setNewParamLabel('');
    setNewParamShort('');
    setNewParamUnit(isElectricalOrGeneric ? '' : 'mm');
    setNewParamOptions('');
    setNewParamRequired(true);
  };

  const handleRemoveParam = (paramKey: string) => {
    if (!activeType || activeType.params.length <= 1) return;
    const nextParams = activeType.params.filter((p) => p.key !== paramKey);
    const nextOrder = activeType.dimensionOrder.filter((k) => k !== paramKey);
    const nextAutoKey = activeType.autoParamKey === paramKey ? null : activeType.autoParamKey;
    updateActiveType({
      params: nextParams,
      dimensionOrder: isElectricalOrGeneric
        ? nextOrder
        : nextOrder.length > 0
          ? nextOrder
          : [nextParams[0].key],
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

  const activeScaleObj = SCALE_OPTIONS.find((s) => s.value === schematicScale) || SCALE_OPTIONS[0];
  // 2D SVG scaling math: 96 DPI ≈ 3.78 px/mm × scale multiplier
  const svgMetrics = useMemo(() => {
    const od = Math.max(computed.od, 1);
    const id = Math.max(0, Math.min(computed.id, od - 0.5));
    const widthOrCs = Math.max(
      0.5,
      activeType?.template === 'torus' ? computed.cs : computed.width,
    );
    const pxPerMm =
      activeScaleObj.mult !== null ? 3.78 * activeScaleObj.mult : 116 / Math.max(od, widthOrCs * 2.2, 10);
    const rOut = Math.max(8, Math.min(92, (od / 2) * pxPerMm));
    const rIn = Math.max(3, Math.min(rOut - 2, (id / 2) * pxPerMm));
    const crossW = Math.max(6, Math.min(72, widthOrCs * pxPerMm));
    const crossH = Math.max(4, Math.min(60, (rOut - rIn)));
    const isClamped = (od / 2) * pxPerMm > 92;

    // Pick a clean round mm scale bar length whose visual width sits between ~28 and ~92 px
    const niceSteps = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
    let barMm = 10;
    for (const step of niceSteps) {
      const px = step * pxPerMm;
      if (px >= 28 && px <= 92) {
        barMm = step;
        break;
      }
      if (px > 92) break;
      barMm = step;
    }
    const barPx = Math.max(16, Math.min(100, barMm * pxPerMm));

    return { rOut, rIn, crossW, crossH, pxPerMm, barMm, barPx, isClamped };
  }, [computed.od, computed.id, computed.cs, computed.width, activeType?.template, activeScaleObj.mult]);

  return (
    <div
      ref={scrollContainerRef}
      onScroll={(e) => onScrollTopChange?.(e.currentTarget.scrollTop)}
      className="flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto overflow-x-hidden pb-2"
    >
      {/* Unified search + parameters only — no part selector buttons (#10, #19) */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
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
              placeholder="Ketik part & ukuran/spek (cth: o-ring 2x15, lip seal 40x50x25, inverter, mcb, sensor) — ESC 2× hapus"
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

          <div className="flex w-full min-w-0 items-center gap-1.5 text-[11px] sm:w-auto sm:shrink-0">
            <select
              value={isBearingType && selectedBearingVariant ? `bearing::${selectedBearingVariant}` : activeType?.id || ''}
              onChange={(e) => handleSelectRegisteredType(e.target.value)}
              aria-label="Pilih jenis part terdaftar"
              className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 sm:w-64 sm:flex-none"
            >
              <option value="">Pilih Part Terdaftar...</option>
              <optgroup label="Mekanik">
                {archiveTypesMeta.mechAll.map((d) => {
                  const cnt = archiveCountByType.get(d.id) || 0;
                  return (
                    <option key={d.id} value={d.id}>
                      {cnt > 0 ? `★ ${d.name} (${cnt} arsip)` : d.name}
                    </option>
                  );
                })}
              </optgroup>
              {dimensionTypes.some((d) => d.id === 'bearing' || d.template === 'bearing') && (
                <optgroup label="Jenis Bearing (Skema Spesifik)">
                  {BEARING_VARIANTS.map((bv) => {
                    const cnt = bearingVariantCountMap.get(bv.id) || 0;
                    return (
                      <option key={bv.id} value={`bearing::${bv.id}`}>
                        {cnt > 0 ? `• ${bv.label} (${cnt})` : `• ${bv.label}`}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              {archiveTypesMeta.elecAll.length > 0 && (
                <optgroup label="Elektrik">
                  {archiveTypesMeta.elecAll.map((d) => {
                    const cnt = archiveCountByType.get(d.id) || 0;
                    return (
                      <option key={d.id} value={d.id}>
                        {cnt > 0 ? `⚡★ ${d.name} (${cnt} arsip)` : `⚡ ${d.name}`}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              {archiveTypesMeta.customAll.length > 0 && (
                <optgroup label="Kustom / Umum">
                  {archiveTypesMeta.customAll.map((d) => {
                    const cnt = archiveCountByType.get(d.id) || 0;
                    return (
                      <option key={d.id} value={d.id}>
                        {cnt > 0 ? `★ ${d.name} (${cnt} arsip)` : d.name}
                      </option>
                    );
                  })}
                </optgroup>
              )}
            </select>
            <IconBtn
              size="sm"
              tone={showConverter ? 'primary' : 'default'}
              tooltipPlacement="bottom-end"
              tooltip="Konverter Cepat Inci ↔ mm"
              onClick={() => setShowConverter((v) => !v)}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </IconBtn>
            <IconBtn
              size="sm"
              tone="primary"
              tooltipPlacement="bottom-end"
              tooltip="Daftarkan jenis part baru"
              onClick={() => setShowAddPart(true)}
            >
              <Plus className="h-3.5 w-3.5" />
            </IconBtn>
          </div>
        </div>

        {showConverter && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] dark:border-slate-700 dark:bg-slate-950/70">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
              <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              Konverter Inci ↔ mm:
            </span>
            <input
              type="text"
              value={convInput}
              onChange={(e) => setConvInput(e.target.value)}
              placeholder='cth: 1/4, 24x24x12", 12.7'
              className="h-7 w-full rounded border border-slate-300 bg-white px-2 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-48"
            />
            {convResult ? (
              <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">
                {convResult.summary}
              </span>
            ) : (
              <span className="text-slate-400">Ketik angka, pecahan (1/2), atau ukuran 24x24x12&quot;.</span>
            )}
          </div>
        )}

        {detectedStd && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <strong className="font-mono">{detectedStd.label}</strong>
            <span className="text-emerald-700 dark:text-emerald-300">— {detectedStd.detail}</span>
          </div>
        )}

        {activeType && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1">
                {isElectricalOrGeneric && <Zap className="h-3 w-3 text-amber-500" />}
                Terdeteksi:{' '}
                <strong className="text-blue-700 dark:text-blue-300">{effectiveDisplayName}</strong>
                {isBearingType && hasSpecificBearingCue && (
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    ({activeBearingMeta.seriesHint})
                  </span>
                )}
              </span>
              <span>·</span>
              {isElectricalOrGeneric ? (
                <span>
                  Mode: <strong className="text-amber-700 dark:text-amber-300">Spesifikasi Elektrik / Umum</strong>
                </span>
              ) : (
                <span>
                  Susunan Defined Search:{' '}
                  <strong className="font-mono text-slate-800 dark:text-slate-100">
                    {activeType.dimensionOrder.join(' × ')}
                  </strong>
                </span>
              )}
              {activeType.keywords.length > 0 && (
                <span className="hidden lg:inline">
                  · Alias: <span className="font-mono">{activeType.keywords.slice(0, 6).join(', ')}{activeType.keywords.length > 6 ? '…' : ''}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {!isElectricalOrGeneric && (
                <select
                  value={autoSelectVal}
                  onChange={(e) => handleChangeAutoParam(e.target.value)}
                  aria-label="Pilih parameter otomatis"
                  className="h-7 rounded border border-slate-300 bg-slate-50 px-1.5 text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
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
              )}
              <IconBtn
                size="sm"
                tooltipPlacement="bottom-end"
                tooltip="Atur parameter kustom part ini"
                onClick={() => setShowParamEditor(true)}
                className="!h-7 !w-7 !min-h-[28px] !min-w-[28px]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </IconBtn>
            </div>
          </div>
        )}

        {activeType ? (
          <>
            {isBearingType && (
              <div className="mt-2.5 rounded-md border border-slate-200 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Jenis Bearing Aktif:{' '}
                    <span className="text-blue-700 dark:text-blue-300">{activeBearingMeta.label}</span>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {activeBearingMeta.description}
                  </span>
                </div>
                <div className="flex gap-1 overflow-x-auto pb-1">
                  {BEARING_VARIANTS.map((bv) => {
                    const active = activeBearingVariant === bv.id;
                    const cnt = bearingVariantCountMap.get(bv.id) || 0;
                    return (
                      <button
                        key={bv.id}
                        type="button"
                        onClick={() => setSelectedBearingVariant(bv.id)}
                        title={`${bv.label} (${bv.seriesHint})`}
                        className={`shrink-0 rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {bv.shortLabel}
                        {cnt > 0 && (
                          <span className={`ml-1 font-mono text-[9px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                            {cnt}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div
              className={`mt-2.5 grid grid-cols-1 gap-2.5 ${
                displayedParams.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
              }`}
            >
              {displayedParams.map((p) => {
                const rawVal = inputs[p.key] ?? '';
                const calcVal = activeType && !isElectricalOrGeneric ? computed.values[p.key] : undefined;
                const isAutoTarget =
                  !isElectricalOrGeneric &&
                  !!activeType &&
                  activeType.autoCalcMode === 'torus' &&
                  activeType.autoParamKey === p.key;
                const inputType = p.inputType || 'number';
                const isOptional = p.required === false;

                const updateParamWithInterlock = (val: string) => {
                  setInputs((prev) => {
                    const next = { ...prev, [p.key]: val };
                    // ISO metric bolt interlock: thread M ↔ wrench / L key size
                    if (activeType?.id === 'fastener') {
                      if (p.key === 'ID') {
                        const mNum = Number.parseFloat(val.trim().replace(',', '.'));
                        if (Number.isFinite(mNum) && mNum > 0) {
                          const keyStr = formatBoltKeySize(mNum, prev.HEAD_TYPE);
                          if (keyStr) next.KEY_SIZE = keyStr;
                        } else if (!val.trim()) {
                          next.KEY_SIZE = '';
                        }
                      } else if (p.key === 'KEY_SIZE') {
                        const mFound = lookupBoltThreadFromKey(val, prev.HEAD_TYPE);
                        if (mFound !== null) {
                          next.ID = String(mFound);
                        }
                      } else if (p.key === 'HEAD_TYPE') {
                        const mNum = Number.parseFloat((prev.ID || '').trim().replace(',', '.'));
                        if (Number.isFinite(mNum) && mNum > 0) {
                          const keyStr = formatBoltKeySize(mNum, val);
                          if (keyStr) next.KEY_SIZE = keyStr;
                        }
                      }
                    }
                    return next;
                  });
                };

                return (
                  <label key={p.key} className="block">
                    <span className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      <span>{p.label}</span>
                      {isAutoTarget ? (
                        <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                          Otomatis
                        </span>
                      ) : isOptional ? (
                        <span className="text-[10px] font-normal text-slate-400">Opsional</span>
                      ) : null}
                    </span>
                    <div className="relative">
                      {inputType === 'select' ? (
                        <select
                          value={rawVal}
                          onChange={(e) => updateParamWithInterlock(e.target.value)}
                          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value="">-- {isOptional ? 'Semua' : 'Pilih'} --</option>
                          {(p.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <>
                          <input
                            type="text"
                            inputMode={inputType === 'number' ? 'decimal' : 'text'}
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
                              updateParamWithInterlock(e.target.value);
                            }}
                            placeholder={isAutoTarget ? 'Otomatis' : p.placeholder || ''}
                            className={`h-8 w-full rounded-md border px-2.5 text-xs focus:border-blue-600 focus:outline-none ${
                              p.unit ? 'pr-9' : ''
                            } ${inputType === 'number' ? 'font-mono' : ''} ${
                              isAutoTarget
                                ? 'border-blue-300 bg-blue-50/70 text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200'
                                : 'border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
                            }`}
                          />
                          {p.unit && (
                            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                              {p.unit}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>

            {!isElectricalOrGeneric && activeType && computed.error && (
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
                ) : isElectricalOrGeneric && activeType ? (
                  <>
                    Spesifikasi aktif:{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">
                      {filledSpecPairs
                        .map(({ param, raw }) => `${param.shortLabel}: ${raw}${param.unit ? ` ${param.unit}` : ''}`)
                        .join(' · ')}
                    </strong>
                  </>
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
                {!isElectricalOrGeneric && (
                  <label
                    className={`inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
                      showNearby
                        ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={showNearby}
                      onChange={(e) => setShowNearby(e.target.checked)}
                      className="h-3.5 w-3.5 accent-amber-600"
                    />
                    <span>Rekomendasi ukuran terdekat</span>
                  </label>
                )}
                <button
                  type="button"
                  disabled={!areParamsComplete || !effectiveMatchQuery}
                  onClick={() =>
                    onSearchInStock(
                      activeType?.id || dimensionTypes[0]?.id || '',
                      effectiveMatchQuery,
                      {
                        inStockOnly,
                        includeHashtags,
                        includeNotes,
                        isSmart: true,
                      },
                    )
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5" />
                  Cari Stok{effectiveMatchQuery ? ` (${effectiveMatchQuery})` : ''}
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-2.5 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {quickQuery.trim() ? (
              partialTypeSuggestions.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>Saran part terdaftar:</span>
                  {partialTypeSuggestions.map((dt) => (
                    <button
                      key={dt.id}
                      type="button"
                      onClick={() => handleSelectRegisteredType(dt.id)}
                      className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 cursor-pointer"
                    >
                      {dt.name}
                    </button>
                  ))}
                </div>
              ) : (
                <span>
                  Kata kunci <strong className="font-mono">"{quickQuery.trim()}"</strong> belum terdaftar di{' '}
                  <strong>Susunan Ukuran Part, Elektrik & Parameter Kustom</strong>. Pilih dari dropdown{' '}
                  <strong>Pilih Part Terdaftar</strong> atau klik tombol <strong>+</strong> untuk mendaftarkannya.
                </span>
              )
            ) : (
              <span>
                Ketik nama part terdaftar atau pilih dari dropdown <strong>Pilih Part Terdaftar</strong> untuk menampilkan field parameter.
              </span>
            )}
          </div>
        )}

        {toastMsg && (
          <div className="mt-2 rounded bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
            {toastMsg}
          </div>
        )}
      </div>

      {/* Automatic Live Matching Spareparts Panel (#18, #3) */}
      {effectiveMatchQuery && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Part Cocok Otomatis — <span className="font-mono text-blue-700 dark:text-blue-300">{effectiveMatchQuery}</span>{' '}
              <span className="font-mono font-normal text-slate-500">({liveMatches.length} ditemukan)</span>
              {excludedInvalidCount > 0 && (
                <span
                  className="ml-1.5 font-normal text-slate-400 dark:text-slate-500"
                  title={`${excludedInvalidCount} part berkode non-standar tidak diikutsertakan dalam pencocokan dimensi`}
                >
                  · {excludedInvalidCount} non-standar dikecualikan
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Filter buttons matching Stok view (#3) */}
              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                aria-pressed={inStockOnly}
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                  inStockOnly
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <PackageCheck className="h-3.5 w-3.5" />
                Ada Saldo
              </button>
              <button
                type="button"
                onClick={() => setIncludeHashtags((v) => !v)}
                aria-pressed={includeHashtags}
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                  includeHashtags
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Hash className="h-3.5 w-3.5" />
                Hashtag
              </button>
              <button
                type="button"
                onClick={() => setIncludeNotes((v) => !v)}
                aria-pressed={includeNotes}
                className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                  includeNotes
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <StickyNote className="h-3.5 w-3.5" />
                Catatan
              </button>
              {liveMatches.length > 10 && (
                <button
                  type="button"
                  onClick={() =>
                    onSearchInStock(
                      activeType?.id || dimensionTypes[0]?.id || '',
                      effectiveMatchQuery,
                      {
                        inStockOnly,
                        includeHashtags,
                        includeNotes,
                        isSmart: true,
                      },
                    )
                  }
                  className="inline-flex h-7 items-center gap-1 rounded bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  <ExternalLink className="h-3 w-3" />
                  Lihat semua ({liveMatches.length})
                </button>
              )}
            </div>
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

      {/* Archive-Assisted Smart Search Panel (Mechanical + Electrical) */}
      {enableArchiveSmartSearch &&
        areParamsComplete &&
        activeType &&
        (archiveSearchResult.stockMatches.length > 0 || archiveSearchResult.matchedRefs.length > 0) && (
          <div className="rounded-lg border border-indigo-200 bg-white p-3.5 dark:border-indigo-900/60 dark:bg-slate-900">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Kecocokan Cerdas via Arsip Dimensi ({archiveSearchResult.stockMatches.length} di stok)
                </span>
                {archiveSearchResult.matchedRefMeta.slice(0, 3).map(({ ref: r, isRatingStepUp, ratingStepLabel }) => (
                  <span
                    key={r.id}
                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                      isRatingStepUp
                        ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                    }`}
                    title={isRatingStepUp && ratingStepLabel ? `Rating +1 tingkat (${ratingStepLabel})` : undefined}
                  >
                    {r.referenceTitle.split('—')[0].trim()}
                    {isRatingStepUp && <span className="text-[9px] font-sans">↑</span>}
                  </span>
                ))}
                {archiveSearchResult.matchedRefs.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllMatchedRefs((v) => !v)}
                    className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50/70 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/70 cursor-pointer"
                  >
                    <span>
                      {showAllMatchedRefs
                        ? 'Tutup detail seri'
                        : `+${archiveSearchResult.matchedRefs.length - 3} seri lain`}
                    </span>
                    {showAllMatchedRefs ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                )}
              </div>
              {archiveSearchResult.stockMatches.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const partIds = archiveSearchResult.stockMatches.map((m) => m.part.id);
                    const label = `${activeType.name}${effectiveMatchQuery ? ` (${effectiveMatchQuery})` : ''}`;
                    onSearchInStock(activeType.id, archiveStockQueryPayload?.query || '', {
                      inStockOnly,
                      includeHashtags,
                      includeNotes,
                      isSmart: true,
                      matchMode: archiveStockQueryPayload?.matchMode,
                      archiveFilter: { label, partIds },
                    });
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded bg-indigo-600 px-2.5 text-[11px] font-medium text-white hover:bg-indigo-700 cursor-pointer"
                >
                  <ExternalLink className="h-3 w-3" />
                  Lihat di Stok ({archiveSearchResult.stockMatches.length})
                </button>
              )}
            </div>

            {showAllMatchedRefs && archiveSearchResult.matchedRefMeta.length > 0 && (
              <div className="mb-2.5 rounded-md border border-indigo-200 bg-indigo-50/40 p-2.5 dark:border-indigo-900/70 dark:bg-indigo-950/30">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-indigo-950 dark:text-indigo-200">
                    Semua Seri Arsip Cocok ({archiveSearchResult.matchedRefMeta.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllMatchedRefs(false)}
                    className="text-[10px] font-medium text-indigo-700 hover:underline dark:text-indigo-300 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-0.5 md:grid-cols-2 lg:grid-cols-3">
                  {archiveSearchResult.matchedRefMeta.map(({ ref: r, isRatingStepUp, ratingStepLabel }) => {
                    const specEntries = Object.entries(r.specValues || {});
                    const codes = r.searchCodes || [];
                    return (
                      <div
                        key={r.id}
                        className="flex flex-col justify-between gap-1.5 rounded border border-indigo-200/80 bg-white p-2 text-[11px] dark:border-indigo-900/60 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex flex-wrap items-start justify-between gap-1">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {r.referenceTitle}
                            </span>
                            {r.partTypeId === 'bearing' && (
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[9px] font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                                {resolveBearingDisplayTypeName(r)}
                              </span>
                            )}
                            {isRatingStepUp && (
                              <span className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-[9px] font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                +1 tingkat{ratingStepLabel ? ` (${ratingStepLabel})` : ''}
                              </span>
                            )}
                          </div>
                          {codes.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {codes.slice(0, 6).map((c) => (
                                <span
                                  key={c}
                                  className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[9px] font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="mt-1 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                            {r.queryKey.replace(/x/gi, '×')}
                            {specEntries.length > 0
                              ? ` · ${specEntries.map(([k, v]) => `${k}: ${v}`).join(' · ')}`
                              : ''}
                          </div>
                          {r.notes && (
                            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                              {r.notes}
                            </p>
                          )}
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => applySavedRef(r)}
                            className="rounded border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:bg-indigo-900 cursor-pointer"
                          >
                            Gunakan
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {archiveSearchResult.stockMatches.length === 0 ? (
              <p className="py-1 text-[11px] text-slate-600 dark:text-slate-400">
                Parameter cocok dengan arsip standar{' '}
                <strong className="font-mono text-indigo-700 dark:text-indigo-300">
                  {archiveSearchResult.matchedRefs
                    .slice(0, 4)
                    .map((r) => r.referenceTitle.split('—')[0].trim())
                    .join(', ')}
                </strong>
                , namun belum ditemukan item stok dengan kode seri tersebut.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="border-b border-slate-200 bg-indigo-50/70 text-slate-700 dark:border-slate-800 dark:bg-indigo-950/30 dark:text-slate-300">
                    <tr>
                      <th className="px-2 py-1.5 font-semibold">Mesin</th>
                      <th className="px-2 py-1.5 font-semibold">Kode</th>
                      <th className="px-2 py-1.5 font-semibold">Nama Barang</th>
                      <th className="px-2 py-1.5 font-semibold">Referensi Arsip</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Saldo</th>
                      <th className="px-2 py-1.5 font-semibold">Lokasi Rak</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {archiveSearchResult.stockMatches.slice(0, 12).map(({ part: p, matchedCodes, reason, isRatingStepUp, ratingStepLabel }) => {
                      const alsoDirect = archiveSearchResult.directIdSet.has(p.id);
                      return (
                        <tr key={p.id} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                          <td className="px-2 py-1.5 font-mono font-semibold text-slate-700 dark:text-slate-300">
                            {p.machineCode}
                          </td>
                          <td className="px-2 py-1.5 font-mono text-slate-900 dark:text-slate-100">
                            {extractDisplayPartCode(p.kode)}
                          </td>
                          <td className="px-2 py-1.5 text-slate-800 dark:text-slate-200">
                            <span>{p.namaBarang || '-'}</span>
                            {alsoDirect && (
                              <span className="ml-1.5 inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1 py-0.2 text-[9px] font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                                Juga cocok langsung
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-[10px]">
                            <span className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono font-medium text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300">
                              {matchedCodes[0]}
                            </span>
                            {isRatingStepUp && (
                              <span className="ml-1 inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-[9px] font-medium text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                +1 tingkat{ratingStepLabel ? ` (${ratingStepLabel})` : ''}
                              </span>
                            )}
                            <span className="ml-1 text-slate-500 dark:text-slate-400">{reason}</span>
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
                      );
                    })}
                  </tbody>
                </table>
                {archiveSearchResult.stockMatches.length > 12 && (
                  <div className="mt-1.5 text-center text-[11px] text-slate-500">
                    Menampilkan 12 dari {archiveSearchResult.stockMatches.length} hasil arsip. Klik &quot;Lihat di Stok&quot; di atas untuk melihat semuanya.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      {/* Bearing / Substitute Equivalent Suggestions (read-only) */}
      {equivalentMatches.length > 0 && (
        <div className="rounded-lg border border-sky-200 bg-white p-3.5 dark:border-sky-900/60 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-sky-900 dark:text-sky-200">
              Kemungkinan Substitusi / Seri Dasar Sama ({equivalentMatches.length})
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              Cek kembali tipe penutup (ZZ / 2RS / Open) sebelum dipakai
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[11px]">
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {equivalentMatches.map(({ part: p, reason }) => (
                  <tr key={p.id} className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40">
                    <td className="px-2 py-1 font-mono font-semibold text-slate-700 dark:text-slate-300">{p.machineCode}</td>
                    <td className="px-2 py-1 font-mono text-slate-900 dark:text-slate-100">{extractDisplayPartCode(p.kode)}</td>
                    <td className="px-2 py-1 text-slate-800 dark:text-slate-200">{p.namaBarang || '-'}</td>
                    <td className="px-2 py-1 text-[10px] text-sky-700 dark:text-sky-300">{reason}</td>
                    <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums">
                      {formatSaldoId(p.saldo, p.saldoRaw)} {p.satuan}
                    </td>
                    <td className="px-2 py-1 font-mono">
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

      {/* 2D SVG + 3D Offline Three.js Split (Mechanical) */}

      {activeType && !isElectricalOrGeneric && (
        <div className="space-y-2">
          {/* Scale selector bar for 2D & 3D schematics (#2) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <Ruler className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span className="font-semibold">Skala Skema 2D & 3D</span>
              {svgMetrics.isClamped && activeScaleObj.mult !== null && (
                <span className="text-[10px] text-amber-700 dark:text-amber-400">
                  (tampilan 2D dibatasi agar muat)
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {SCALE_OPTIONS.map((opt) => {
                const active = schematicScale === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSchematicScale(opt.value)}
                    className={`h-7 rounded border px-2 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-display font-semibold text-slate-800 dark:text-slate-100">
                  Skematik Teknis 2D ({effectiveDisplayName})
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Skala: {activeScaleObj.label} · SVG
                </span>
              </div>
              {isBearingType ? (
                <BearingSchematicSvg
                  variant={activeBearingVariant}
                  idMm={computed.id}
                  odMm={computed.od}
                  widthMm={computed.width}
                  rIn={svgMetrics.rIn}
                  rOut={svgMetrics.rOut}
                  crossW={svgMetrics.crossW}
                  crossH={svgMetrics.crossH}
                  barPx={svgMetrics.barPx}
                  barMm={svgMetrics.barMm}
                  isDark={isDark}
                  scaleLabel={activeScaleObj.label}
                />
              ) : (
              <svg
                viewBox="0 0 360 220"
                className="h-56 w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950 sm:h-60"
                role="img"
                aria-label={`Diagram 2D ${activeType.name} skala ${activeScaleObj.label}`}
              >
                <defs>
                  <pattern id="cadGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeWidth="0.7" />
                  </pattern>
                </defs>
                <rect width="360" height="220" fill="url(#cadGrid)" />

                {activeType.template === 'belt' ? (
                  <>
                    {/* Left: Loop overview */}
                    <g transform="translate(116, 108)">
                      <rect x="-78" y="-40" width="156" height="80" rx="40" fill="none" stroke="#1E293B" strokeWidth="10" className="dark:stroke-slate-300" />
                      <rect x="-78" y="-40" width="156" height="80" rx="40" fill="none" stroke="#2563EB" strokeWidth="1.6" strokeDasharray="5,4" />
                      <line x1="-78" y1="-56" x2="78" y2="-56" stroke="#1D4ED8" strokeWidth="1.2" />
                      <text x="0" y="-62" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        Keliling/Li {computed.id} mm
                      </text>
                      <text x="0" y="4" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 font-sans text-[10px]">
                        Sabuk / Loop
                      </text>
                    </g>
                    {/* Right: Trapezoidal cross-section */}
                    <g transform="translate(282, 108)">
                      <polygon points="-32,-26 32,-26 18,26 -18,26" fill="#2563EB" fillOpacity="0.22" stroke="#2563EB" strokeWidth="2" />
                      <line x1="-32" y1="-38" x2="32" y2="-38" stroke="#1D4ED8" strokeWidth="1.1" />
                      <text x="0" y="-44" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        W/Pitch {computed.od} mm
                      </text>
                      <line x1="42" y1="-26" x2="42" y2="26" stroke="#0F172A" strokeWidth="1.1" className="dark:stroke-slate-300" />
                      <text x="0" y="48" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                        T/Lebar {computed.width} mm
                      </text>
                      <text x="0" y="-76" textAnchor="middle" className="fill-slate-500 font-sans text-[10px]">Penampang Sabuk</text>
                    </g>
                  </>
                ) : activeType.template === 'spring' ? (
                  <>
                    <g transform="translate(180, 108)">
                      <line x1="-115" y1="0" x2="115" y2="0" stroke="#64748B" strokeWidth="0.8" strokeDasharray="5,4" />
                      <path
                        d="M -90,-36 L -72,36 L -54,-36 L -36,36 L -18,-36 L 0,36 L 18,-36 L 36,36 L 54,-36 L 72,36 L 90,-36"
                        fill="none"
                        stroke="#2563EB"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <line x1="-90" y1="-58" x2="90" y2="-58" stroke="#1D4ED8" strokeWidth="1.2" />
                      <text x="0" y="-64" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        Panjang (L) {computed.width} mm
                      </text>
                      <text x="0" y="64" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                        Ø Kawat {computed.cs} mm · ID {computed.id} mm · OD {computed.od} mm
                      </text>
                    </g>
                  </>
                ) : activeType.template === 'fastener' ? (
                  (() => {
                    const headType = (inputs.HEAD_TYPE || 'Hexagon').toLowerCase();
                    const isSocket = headType.includes('socket') || headType.startsWith('l ');
                    const isCs = headType.includes('verseng');
                    const isPhillips = headType.includes('phillips') || headType.includes('+');
                    const isSlotted = headType.includes('slotted') || headType.includes('-');
                    const isFlange = headType.includes('flange');
                    const keyLabel = (inputs.KEY_SIZE || formatBoltKeySize(computed.id, inputs.HEAD_TYPE) || '').trim();
                    const lenEntered = parsePositive(inputs.W);
                    return (
                      <>
                        {/* Side View: head axis strictly perpendicular to flat wrench faces, coaxial with threaded shank */}
                        <g transform="translate(135, 108)">
                          <line x1="-102" y1="0" x2="108" y2="0" stroke="#64748B" strokeWidth="0.9" strokeDasharray="5,4" />
                          {isCs ? (
                            <polygon points="-85,-32 -52,-15 -52,15 -85,32" fill="#94A3B8" fillOpacity="0.45" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                          ) : isSocket ? (
                            <>
                              <rect x="-86" y="-26" width="34" height="52" rx="3" fill="#94A3B8" fillOpacity="0.45" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <rect x="-86" y="-11" width="16" height="22" fill="none" stroke="#1D4ED8" strokeWidth="1.2" strokeDasharray="3,2" />
                            </>
                          ) : isFlange ? (
                            <>
                              <rect x="-84" y="-26" width="24" height="52" rx="2" fill="#94A3B8" fillOpacity="0.45" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <line x1="-84" y1="-13" x2="-60" y2="-13" stroke="#334155" strokeWidth="1.3" className="dark:stroke-slate-300" />
                              <line x1="-84" y1="13" x2="-60" y2="13" stroke="#334155" strokeWidth="1.3" className="dark:stroke-slate-300" />
                              <rect x="-60" y="-36" width="8" height="72" rx="2" fill="#94A3B8" fillOpacity="0.55" stroke="#334155" strokeWidth="1.8" className="dark:stroke-slate-300" />
                            </>
                          ) : isPhillips || isSlotted ? (
                            <path d="M -52,-26 L -70,-26 A 26,26 0 0,0 -70,26 L -52,26 Z" fill="#94A3B8" fillOpacity="0.45" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                          ) : (
                            /* Standard Hex Head side view showing 3 flat facets perpendicular to shank axis */
                            <>
                              <rect x="-84" y="-32" width="32" height="64" rx="2" fill="#94A3B8" fillOpacity="0.45" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <line x1="-84" y1="-16" x2="-52" y2="-16" stroke="#334155" strokeWidth="1.4" className="dark:stroke-slate-300" />
                              <line x1="-84" y1="16" x2="-52" y2="16" stroke="#334155" strokeWidth="1.4" className="dark:stroke-slate-300" />
                            </>
                          )}
                          {/* Threaded shank coaxial with head */}
                          <rect x="-52" y="-15" width="146" height="30" rx="2" fill="#2563EB" fillOpacity="0.2" stroke="#2563EB" strokeWidth="2" />
                          {Array.from({ length: 11 }).map((_, i) => (
                            <line key={i} x1={-6 + i * 9} y1="-15" x2={-10 + i * 9} y2="15" stroke="#1D4ED8" strokeWidth="1.2" />
                          ))}
                          <line x1="-52" y1="-44" x2="94" y2="-44" stroke="#1D4ED8" strokeWidth="1.2" />
                          <text x="21" y="-51" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                            {lenEntered ? `Panjang (L) ${lenEntered} mm` : 'Panjang (L) Opsional'}
                          </text>
                          <text x="12" y="54" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                            Ulir M{computed.id}{keyLabel ? ` · Kunci/L: ${keyLabel}` : ''}
                          </text>
                        </g>

                        {/* Front/End Axial View looking straight along the bolt axis */}
                        <g transform="translate(310, 108)">
                          <text x="0" y="-52" textAnchor="middle" className="fill-slate-500 font-sans text-[9px]">
                            Tampak Kepala
                          </text>
                          {isSocket ? (
                            <>
                              <circle r="32" fill="#94A3B8" fillOpacity="0.4" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <polygon points="16,0 8,13.9 -8,13.9 -16,0 -8,-13.9 8,-13.9" fill={isDark ? '#020617' : '#F8FAFC'} stroke="#1D4ED8" strokeWidth="2" />
                            </>
                          ) : isCs ? (
                            <>
                              <circle r="32" fill="#94A3B8" fillOpacity="0.4" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <polygon points="14,0 7,12.1 -7,12.1 -14,0 -7,-12.1 7,-12.1" fill={isDark ? '#020617' : '#F8FAFC'} stroke="#1D4ED8" strokeWidth="1.8" />
                            </>
                          ) : isPhillips ? (
                            <>
                              <circle r="32" fill="#94A3B8" fillOpacity="0.4" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <path d="M -5,-18 L 5,-18 L 5,-5 L 18,-5 L 18,5 L 5,5 L 5,18 L -5,18 L -5,5 L -18,5 L -18,-5 L -5,-5 Z" fill={isDark ? '#020617' : '#F8FAFC'} stroke="#1D4ED8" strokeWidth="1.6" />
                            </>
                          ) : isSlotted ? (
                            <>
                              <circle r="32" fill="#94A3B8" fillOpacity="0.4" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <rect x="-26" y="-4" width="52" height="8" fill={isDark ? '#020617' : '#F8FAFC'} stroke="#1D4ED8" strokeWidth="1.5" />
                            </>
                          ) : (
                            <>
                              {isFlange && (
                                <circle r="38" fill="#94A3B8" fillOpacity="0.22" stroke="#64748B" strokeWidth="1.2" />
                              )}
                              <polygon points="32,0 16,27.7 -16,27.7 -32,0 -16,-27.7 16,-27.7" fill="#94A3B8" fillOpacity="0.45" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <circle r="14" fill="none" stroke="#2563EB" strokeWidth="1.3" strokeDasharray="3,2" />
                            </>
                          )}
                          {keyLabel && (
                            <text x="0" y="54" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[9px] font-semibold">
                              {keyLabel}
                            </text>
                          )}
                        </g>
                      </>
                    );
                  })()
                ) : activeType.template === 'pin' ? (
                  (() => {
                    const hasHeight = parsePositive(inputs.OD) !== null;
                    return (
                      <>
                        {/* Side view: cylindrical dowel/taper pin OR rectangular parallel key (spie) */}
                        <g transform="translate(135, 108)">
                          <line x1="-100" y1="0" x2="100" y2="0" stroke="#64748B" strokeWidth="0.9" strokeDasharray="5,4" />
                          {hasHeight ? (
                            <rect x="-82" y="-22" width="164" height="44" rx="16" fill="#2563EB" fillOpacity="0.2" stroke="#2563EB" strokeWidth="2" />
                          ) : (
                            <>
                              <path d="M -78,-18 L 78,-18 L 86,-11 L 86,11 L 78,18 L -78,18 L -86,11 L -86,-11 Z" fill="#94A3B8" fillOpacity="0.38" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                              <line x1="-78" y1="-18" x2="-78" y2="18" stroke="#334155" strokeWidth="1.2" className="dark:stroke-slate-300" />
                              <line x1="78" y1="-18" x2="78" y2="18" stroke="#334155" strokeWidth="1.2" className="dark:stroke-slate-300" />
                            </>
                          )}
                          <line x1="-86" y1="-36" x2="86" y2="-36" stroke="#1D4ED8" strokeWidth="1.2" />
                          <text x="0" y="-44" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                            Panjang (L) {computed.width} mm
                          </text>
                          <text x="0" y="44" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                            {hasHeight ? `Spie: L ${computed.id} × T ${computed.od} mm` : `Dowel Pin: Ø ${computed.id} mm`}
                          </text>
                        </g>
                        {/* Cross-section end view */}
                        <g transform="translate(306, 108)">
                          <text x="0" y="-50" textAnchor="middle" className="fill-slate-500 font-sans text-[9px]">
                            Penampang
                          </text>
                          {hasHeight ? (
                            <rect x="-24" y="-20" width="48" height="40" rx="2" fill="#2563EB" fillOpacity="0.22" stroke="#2563EB" strokeWidth="2" />
                          ) : (
                            <circle r="24" fill="#94A3B8" fillOpacity="0.4" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                          )}
                          <text x="0" y="44" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[9px] font-semibold">
                            {hasHeight ? `${computed.id}×${computed.od}` : `Ø ${computed.id}`}
                          </text>
                        </g>
                      </>
                    );
                  })()
                ) : activeType.template === 'box_filter' ? (
                  <>
                    <g transform="translate(120, 110)">
                      <rect x="-72" y="-56" width="144" height="112" rx="3" fill="#2563EB" fillOpacity="0.1" stroke="#334155" strokeWidth="4" className="dark:stroke-slate-300" />
                      {Array.from({ length: 9 }).map((_, i) => (
                        <line key={i} x1={-56 + i * 14} y1="-52" x2={-56 + i * 14} y2="52" stroke="#2563EB" strokeWidth="1.5" />
                      ))}
                      <text x="0" y="-66" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        P {computed.od} mm
                      </text>
                      <text x="0" y="72" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                        L {computed.id} mm
                      </text>
                    </g>
                    <g transform="translate(278, 110)">
                      <rect x="-26" y="-56" width="52" height="112" rx="2" fill="#2563EB" fillOpacity="0.2" stroke="#2563EB" strokeWidth="2" />
                      <text x="0" y="72" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        Tebal {computed.width} mm
                      </text>
                      <text x="0" y="-66" textAnchor="middle" className="fill-slate-500 font-sans text-[10px]">Samping</text>
                    </g>
                  </>
                ) : activeType.template === 'heater' ? (
                  <>
                    <g transform="translate(192, 110)">
                      <rect x="-105" y="-22" width="210" height="44" rx="4" fill="#CBD5E1" fillOpacity="0.45" stroke="#334155" strokeWidth="2" className="dark:stroke-slate-300" />
                      <rect x="-105" y="-22" width="16" height="44" rx="2" fill="#CA8A04" fillOpacity="0.65" />
                      <path d="M -105 -8 C -130 -12, -142 -26, -158 -18" fill="none" stroke="#DC2626" strokeWidth="3" />
                      <path d="M -105 8 C -130 14, -142 26, -158 18" fill="none" stroke="#1E293B" strokeWidth="3" className="dark:stroke-slate-300" />
                      <line x1="-105" y1="-40" x2="105" y2="-40" stroke="#1D4ED8" strokeWidth="1.2" />
                      <text x="0" y="-48" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        Panjang (L) {computed.width} mm
                      </text>
                      <text x="0" y="48" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                        Ø {computed.id} mm · Daya {computed.od} W
                      </text>
                    </g>
                  </>
                ) : activeType.template === 'cable' ? (
                  <>
                    <g transform="translate(115, 110)">
                      <circle r="54" fill="#1E293B" fillOpacity="0.88" stroke="#64748B" strokeWidth="2" />
                      {Array.from({ length: Math.max(1, Math.min(5, Math.round(computed.width))) }).map((_, idx, arr) => {
                        const ang = (idx / arr.length) * Math.PI * 2;
                        const dist = arr.length === 1 ? 0 : 22;
                        const colors = ['#2563EB', '#B45309', '#EAB308', '#64748B', '#16A34A'];
                        return (
                          <g key={idx} transform={`translate(${Math.cos(ang) * dist}, ${Math.sin(ang) * dist})`}>
                            <circle r={arr.length === 1 ? 26 : 13} fill={colors[idx % colors.length]} stroke="#FFF" strokeWidth="1" />
                            <circle r={arr.length === 1 ? 14 : 6} fill="#D97706" />
                          </g>
                        );
                      })}
                      <text x="0" y="76" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                        {Math.round(computed.width)} Core × {computed.id} mm²
                      </text>
                    </g>
                    <g transform="translate(270, 110)">
                      <rect x="-58" y="-28" width="90" height="56" rx="4" fill="#1E293B" stroke="#64748B" strokeWidth="1.5" />
                      <rect x="32" y="-12" width="32" height="24" rx="2" fill="#D97706" />
                      <text x="0" y="54" textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        OD ≈ {computed.od} mm
                      </text>
                    </g>
                  </>
                ) : (
                  <>
                    <g transform="translate(115, 108)">
                      <circle
                        r={svgMetrics.rOut}
                        fill={activeType.template === 'disc' ? '#334155' : '#2563EB'}
                        fillOpacity={activeType.template === 'disc' ? 0.32 : 0.14}
                        stroke={activeType.template === 'disc' ? '#475569' : '#2563EB'}
                        strokeWidth="2"
                        strokeDasharray={activeType.template === 'snap_ring' ? `${svgMetrics.rOut * 5.6} ${svgMetrics.rOut * 0.7}` : undefined}
                      />
                      <circle
                        r={svgMetrics.rIn}
                        fill={isDark ? '#020617' : '#F8FAFC'}
                        stroke="#0F172A"
                        className="dark:stroke-slate-200"
                        strokeWidth="1.8"
                      />
                      <line x1={-svgMetrics.rOut - 10} y1="0" x2={svgMetrics.rOut + 10} y2="0" stroke="#64748B" strokeWidth="0.8" strokeDasharray="5,4" />
                      <line x1="0" y1={-svgMetrics.rOut - 10} x2="0" y2={svgMetrics.rOut + 10} stroke="#64748B" strokeWidth="0.8" strokeDasharray="5,4" />
                      <line x1={-svgMetrics.rOut} y1={-svgMetrics.rOut - 12} x2={svgMetrics.rOut} y2={-svgMetrics.rOut - 12} stroke="#1D4ED8" strokeWidth="1.2" />
                      <line x1={-svgMetrics.rOut} y1={-svgMetrics.rOut} x2={-svgMetrics.rOut} y2={-svgMetrics.rOut - 16} stroke="#1D4ED8" strokeWidth="0.8" />
                      <line x1={svgMetrics.rOut} y1={-svgMetrics.rOut} x2={svgMetrics.rOut} y2={-svgMetrics.rOut - 16} stroke="#1D4ED8" strokeWidth="0.8" />
                      <text x="0" y={Math.max(-96, -svgMetrics.rOut - 16)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        OD {computed.od} mm
                      </text>
                      <text x="0" y={Math.min(96, svgMetrics.rOut + 18)} textAnchor="middle" className="fill-slate-800 dark:fill-slate-200 font-mono text-[10px] font-semibold">
                        ID {computed.id} mm
                      </text>
                    </g>

                    <g transform="translate(278, 108)">
                      <line x1="-50" y1="0" x2="50" y2="0" stroke="#64748B" strokeWidth="0.8" strokeDasharray="5,4" />
                      {activeType.template === 'torus' ? (
                        <>
                          <circle cx="0" cy={-(svgMetrics.rIn + svgMetrics.crossH / 2)} r={Math.max(4, svgMetrics.crossH / 2)} fill="#1E293B" stroke="#2563EB" strokeWidth="2" />
                          <circle cx="0" cy={svgMetrics.rIn + svgMetrics.crossH / 2} r={Math.max(4, svgMetrics.crossH / 2)} fill="#1E293B" stroke="#2563EB" strokeWidth="2" />
                        </>
                      ) : (
                        <>
                          <rect
                            x={-svgMetrics.crossW / 2}
                            y={-svgMetrics.rOut}
                            width={svgMetrics.crossW}
                            height={svgMetrics.crossH}
                            rx="3"
                            fill={activeType.template === 'bushing' ? '#CA8A04' : '#2563EB'}
                            fillOpacity="0.3"
                            stroke={activeType.template === 'bushing' ? '#A16207' : '#2563EB'}
                            strokeWidth="2"
                          />
                          <rect
                            x={-svgMetrics.crossW / 2}
                            y={svgMetrics.rIn}
                            width={svgMetrics.crossW}
                            height={svgMetrics.crossH}
                            rx="3"
                            fill={activeType.template === 'bushing' ? '#CA8A04' : '#2563EB'}
                            fillOpacity="0.3"
                            stroke={activeType.template === 'bushing' ? '#A16207' : '#2563EB'}
                            strokeWidth="2"
                          />
                          {activeType.template === 'bearing' && (
                            <>
                              <circle cx="0" cy={-(svgMetrics.rIn + svgMetrics.crossH / 2)} r={Math.max(3, Math.min(svgMetrics.crossW, svgMetrics.crossH) * 0.35)} fill="#CBD5E1" stroke="#334155" strokeWidth="1.5" />
                              <circle cx="0" cy={svgMetrics.rIn + svgMetrics.crossH / 2} r={Math.max(3, Math.min(svgMetrics.crossW, svgMetrics.crossH) * 0.35)} fill="#CBD5E1" stroke="#334155" strokeWidth="1.5" />
                            </>
                          )}
                        </>
                      )}
                      <text x="0" y={Math.min(96, svgMetrics.rOut + 18)} textAnchor="middle" className="fill-blue-700 dark:fill-blue-300 font-mono text-[10px] font-semibold">
                        {activeType.template === 'torus' ? `CS ${computed.cs} mm` : `T/B/L ${computed.width} mm`}
                      </text>
                      <text x="0" y="-88" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-sans text-[10px]">
                        Penampang Samping
                      </text>
                    </g>
                  </>
                )}

                {/* Dynamic mm reference scale bar */}
                <g transform="translate(14, 206)">
                  <line x1="0" y1="0" x2={svgMetrics.barPx} y2="0" stroke="currentColor" className="text-slate-700 dark:text-slate-300" strokeWidth="2" />
                  <line x1="0" y1="-4" x2="0" y2="4" stroke="currentColor" className="text-slate-700 dark:text-slate-300" strokeWidth="1.5" />
                  <line x1={svgMetrics.barPx} y1="-4" x2={svgMetrics.barPx} y2="4" stroke="currentColor" className="text-slate-700 dark:text-slate-300" strokeWidth="1.5" />
                  <text x={svgMetrics.barPx + 6} y="3" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px] font-semibold">
                    {svgMetrics.barMm} mm
                  </text>
                </g>
              </svg>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-display font-semibold text-slate-800 dark:text-slate-100">
                  Pratinjau 3D Interaktif ({effectiveDisplayName})
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Skala: {activeScaleObj.label} · WebGL
                </span>
              </div>
              <Part3DViewer
                template={activeType.template}
                bearingVariant={activeBearingVariant}
                idMm={computed.id}
                odMm={computed.od}
                widthMm={activeType.template === 'torus' ? computed.cs : computed.width}
                isDark={isDark}
                scaleValue={activeScaleObj.mult}
                scaleLabel={activeScaleObj.label}
              />
            </div>
          </div>
        </div>
      )}

      {/* Offline Reference Archive Container (includes all archive-related controls & smart search toggles) */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <BookmarkCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Arsip Referensi Dimensi Tersimpan Offline ({savedRefs.length})
            </h3>
            {activeType && (
              activeArchiveCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  Arsip Cerdas ({activeType.name}) · {activeArchiveCount}
                </span>
              ) : (
                <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  {activeType.name}: belum ada arsip
                </span>
              )
            )}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Kelola katalog arsip lokal & pengaturan Pencarian Cerdas via Arsip
          </span>
        </div>

        {/* Archive-related controls consolidated inside Arsip container */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-md border border-indigo-100 bg-indigo-50/40 p-2 dark:border-indigo-900/50 dark:bg-indigo-950/20">
          <button
            type="button"
            onClick={() => setShowArchiveDirectory((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
              showArchiveDirectory
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-indigo-950/60'
            }`}
          >
            <Sparkles className={`h-3.5 w-3.5 ${showArchiveDirectory ? 'text-indigo-100' : 'text-indigo-600 dark:text-indigo-400'}`} />
            <span>Part Arsip</span>
            <span className="font-mono text-[10px] font-semibold">
              {archiveTypesMeta.withArchiveCount}/{dimensionTypes.length}
            </span>
            {showArchiveDirectory ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          <label
            className={`inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
              enableArchiveSmartSearch
                ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-200'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <input
              type="checkbox"
              checked={enableArchiveSmartSearch}
              onChange={(e) => setEnableArchiveSmartSearch(e.target.checked)}
              className="h-3.5 w-3.5 accent-indigo-600"
            />
            <Sparkles className="h-3 w-3" />
            <span>Pencarian cerdas via Arsip</span>
          </label>

          {enableArchiveSmartSearch && (
            <label
              className={`inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors ${
                includeNextElectricalRating
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <input
                type="checkbox"
                checked={includeNextElectricalRating}
                onChange={(e) => setIncludeNextElectricalRating(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-600"
              />
              <Zap className="h-3 w-3" />
              <span>Rating +1 tingkat (Elektrik)</span>
            </label>
          )}
        </div>

        {showArchiveDirectory && (
          <div className="mb-3 rounded-md border border-indigo-200/80 bg-indigo-50/40 p-2.5 text-[11px] dark:border-indigo-900/60 dark:bg-indigo-950/25">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-indigo-950 dark:text-indigo-200">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Status Pencarian Cerdas Berbasis Arsip ({archiveTypesMeta.withArchiveCount} jenis aktif)</span>
              </div>
              <span className="text-[10px] text-slate-600 dark:text-slate-400">
                Badge <strong className="text-indigo-700 dark:text-indigo-300">Arsip · N</strong> menandakan part sudah memiliki katalog arsip untuk pencarian kode seri otomatis (klik untuk memilih)
              </span>
            </div>
            <div className="space-y-2">
              {[
                { label: 'Mekanik', items: archiveTypesMeta.mechAll, isElec: false },
                { label: 'Elektrik', items: archiveTypesMeta.elecAll, isElec: true },
                { label: 'Kustom / Umum', items: archiveTypesMeta.customAll, isElec: false },
              ]
                .filter((grp) => grp.items.length > 0)
                .map((grp) => (
                  <div key={grp.label}>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {grp.label}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.items.map((dt) => {
                        const cnt = archiveCountByType.get(dt.id) || 0;
                        const isSelected = activeType?.id === dt.id;
                        return (
                          <button
                            key={dt.id}
                            type="button"
                            onClick={() => {
                              handleSelectRegisteredType(dt.id);
                              setShowArchiveDirectory(false);
                              scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-blue-600 bg-blue-600 font-semibold text-white'
                                : cnt > 0
                                  ? 'border-indigo-200 bg-white text-slate-800 hover:border-indigo-400 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-indigo-950/60'
                                  : 'border-slate-200 bg-white/70 text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                            }`}
                          >
                            {grp.isElec && (
                              <Zap className={`h-3 w-3 ${isSelected ? 'text-amber-200' : 'text-amber-500'}`} />
                            )}
                            <span>{dt.name}</span>
                            {cnt > 0 ? (
                              <span
                                className={`rounded px-1 py-0.2 font-mono text-[10px] font-semibold ${
                                  isSelected
                                    ? 'bg-blue-700 text-white'
                                    : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                                }`}
                              >
                                Arsip · {cnt}
                              </span>
                            ) : (
                              <span className="text-[10px] opacity-65">·</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {savedRefs.length > 0 && (
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={refArchiveFilter}
              onChange={(e) => setRefArchiveFilter(e.target.value)}
              placeholder="Ketik min. 3 karakter nama/kode/ukuran (cth: 6204, HK2020, 51104, needle, thrust, 20x47)..."
              className="h-8 w-full rounded border border-slate-300 bg-white pl-8 pr-8 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            {refArchiveFilter && (
              <button
                type="button"
                onClick={() => setRefArchiveFilter('')}
                aria-label="Hapus filter arsip"
                className="absolute right-2 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {savedRefs.length === 0 ? (
          <p className="py-4 text-center text-xs italic text-slate-500 dark:text-slate-400">
            Belum ada referensi dimensi tersimpan offline. Cari referensi online di atas atau simpan ukuran aktif secara manual.
          </p>
        ) : (() => {
          const rf = refArchiveFilter.trim().toLowerCase();
          if (rf.length < 3) {
            return (
              <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {rf.length === 0 ? (
                  <>
                    Ketik minimal <strong>3 karakter</strong> nama/kode part pada kolom pencarian arsip di atas untuk menampilkan daftar & fast search.
                  </>
                ) : (
                  <>
                    Ketik minimal <strong>3 karakter</strong> ({3 - rf.length} karakter lagi) untuk mencari arsip dimensi.
                  </>
                )}
              </p>
            );
          }
          const filteredArchiveRefs = savedRefs.filter((r) => {
            const valsText = Object.entries(r.values || {})
              .map(([k, v]) => `${k} ${v}`)
              .join(' ');
            const specText = Object.entries(r.specValues || {})
              .map(([k, v]) => `${k} ${v}`)
              .join(' ');
            const codeText = (r.searchCodes || []).join(' ');
            return `${r.referenceTitle} ${resolveBearingDisplayTypeName(r)} ${r.partTypeName} ${r.queryKey} ${r.notes || ''} ${valsText} ${specText} ${codeText}`
              .toLowerCase()
              .includes(rf);
          });
          if (filteredArchiveRefs.length === 0) {
            return (
              <p className="py-4 text-center text-xs italic text-slate-500 dark:text-slate-400">
                Tidak ada arsip offline yang cocok dengan "{refArchiveFilter}".
              </p>
            );
          }
          return (
            <div className="space-y-2">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Ditemukan <strong className="font-mono text-slate-800 dark:text-slate-200">{filteredArchiveRefs.length}</strong> arsip cocok — klik salah satu untuk mengisi parameter & cek stok otomatis.
              </div>
              <div className="grid max-h-[380px] grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2 lg:grid-cols-3">
                {filteredArchiveRefs.map((r) => {
                  const isNumericTuple =
                    r.orderSnapshot.length > 0 &&
                    /^\d+([.,]\d+)?(\s*[x×]\s*\d+([.,]\d+)?)*$/i.test(r.queryKey.trim());
                  const specPairs = Object.entries(r.specValues || {});
                  return (
                  <div
                    key={r.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => applySavedRef(r)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        applySavedRef(r);
                      }
                    }}
                    className="flex cursor-pointer flex-col justify-between gap-2 rounded-md border border-slate-200 p-3 text-left text-xs transition-colors hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-800 dark:hover:border-blue-700 dark:hover:bg-blue-950/30"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {r.referenceTitle}
                        </span>
                        <span
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <IconBtn size="sm" tone="danger" tooltip="Hapus arsip" onClick={() => onDeleteRef(r.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconBtn>
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-blue-700 dark:text-blue-300">
                        {isNumericTuple
                          ? `${resolveBearingDisplayTypeName(r)} · ${r.orderSnapshot.join('×')} = ${r.queryKey.replace(/x/gi, '×')} mm`
                          : `${resolveBearingDisplayTypeName(r)} · ${r.queryKey}`}
                      </div>
                      {specPairs.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {specPairs.slice(0, 4).map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                            >
                              {k}: {v}
                            </span>
                          ))}
                        </div>
                      )}
                      {r.notes && <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{r.notes}</p>}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>{r.source === 'online-auto' ? 'Dari referensi online' : 'Arsip offline'} · Klik untuk Fast Search</span>
                      {(() => {
                        const safeHref = getSafeHttpUrl(r.referenceUrl);
                        if (!safeHref) return null;
                        return (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-blue-600 hover:underline dark:text-blue-400"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        );
                      })()}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Standalone Bottom Container: Cari Referensi Online & Simpan Offline */}
      <div
        ref={onlineSectionRef}
        className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cari Referensi Online & Simpan Offline
            </h3>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {isOnline
              ? 'Terhubung internet: cari referensi online, tinjau hasilnya, lalu simpan ke arsip offline.'
              : 'Sedang offline: tetap bisa menyimpan spesifikasi aktif ke arsip offline perangkat.'}
          </span>
        </div>

        {/* Inline Online Reference Search */}
        <div className="mb-3 rounded-md border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:flex-1">
              <Globe className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-600 dark:text-emerald-400" />
              <input
                value={onlineQuery}
                onChange={(e) => setOnlineQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    runOnlineSearch();
                  }
                }}
                placeholder={
                  activeType && queryTuple
                    ? `Cari online, mis. ${activeType.name} ${queryTuple.replace(/x/g, 'x')} mm`
                    : 'Cari referensi online (cth: O-ring ISO 3601, lip seal, 6204 bearing)'
                }
                className="h-8 w-full rounded border border-slate-300 bg-white pl-8 pr-7 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {(onlineQuery || onlineResults.length > 0 || onlineError) && (
                <button
                  type="button"
                  onClick={() => {
                    setOnlineQuery('');
                    setOnlineResults([]);
                    setOnlineError('');
                  }}
                  aria-label="Reset pencarian online"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={!isOnline || onlineLoading}
              onClick={() => runOnlineSearch()}
              className="inline-flex h-8 items-center gap-1.5 rounded bg-emerald-600 px-3 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              {onlineLoading ? 'Mencari...' : 'Cari Online'}
            </button>
            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(
                `${onlineQuery.trim() || `${activeType?.name || 'oil seal'} ${queryTuple.replace(/x/g, 'x')}`} datasheet ID OD`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Google Datasheet
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={`https://www.123bearing.com/search?q=${encodeURIComponent(
                onlineQuery.trim() || queryTuple.replace(/x/g, 'x'),
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              123Bearing
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {onlineError && (
            <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{onlineError}</p>
          )}

          {onlineResults.length > 0 && (
            <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-2">
              {onlineResults.map((item) => (
                <div
                  key={item.pageid}
                  className="flex flex-col justify-between gap-2 rounded border border-slate-200 bg-white p-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-blue-600 hover:underline dark:text-blue-400"
                        aria-label="Buka halaman sumber"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    {item.snippet && (
                      <p className="mt-1 line-clamp-2 text-slate-600 dark:text-slate-400">
                        {item.snippet}
                      </p>
                    )}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setRefTitle(item.title);
                        setRefUrl(item.url);
                        setRefNotes(item.snippet.slice(0, 220));
                        flash('Hasil dimuat ke form referensi — tinjau lalu klik "Simpan ke Arsip Offline".');
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded border border-emerald-600 px-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/50 cursor-pointer"
                    >
                      Pilih & Tinjau
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Save Offline Form */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          {activeType ? (
            <span>
              Part aktif untuk disimpan:{' '}
              <strong className="text-slate-900 dark:text-slate-100">{activeType.name}</strong>
              {queryTuple ? (
                <>
                  {' '}· <strong className="font-mono text-blue-700 dark:text-blue-300">{queryTuple.replace(/x/g, '×')}</strong>
                </>
              ) : null}
            </span>
          ) : (
            <span className="text-amber-700 dark:text-amber-400">
              Pilih atau ketik jenis part di bagian atas terlebih dahulu sebelum menyimpan ke arsip offline.
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <input
            value={refTitle}
            onChange={(e) => setRefTitle(e.target.value)}
            placeholder="Label referensi (opsional)"
            className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            value={refSearchCodes}
            onChange={(e) => setRefSearchCodes(e.target.value)}
            placeholder="Kode seri cari (cth: 6003, LC1D18)"
            className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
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
            placeholder="Catatan material / standar (cth: NBR)"
            className="h-8 rounded border border-slate-300 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="button"
            disabled={!activeType}
            onClick={() => saveCurrentOffline(refUrl.trim() ? 'online-auto' : 'manual')}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded bg-blue-600 px-3 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-45 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan ke Arsip Offline
          </button>
        </div>
      </div>

      {/* Add New Part Type Modal (#11, #5) */}
      {showAddPart && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tambah Jenis Part Baru"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
        >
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
                  placeholder="cth: Contactor / Relay / Mechanical Seal"
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Kategori</span>
                <select
                  value={newCategory}
                  onChange={(e) => {
                    const cat = e.target.value as 'mechanical' | 'electrical' | 'custom';
                    setNewCategory(cat);
                    if (cat === 'electrical') {
                      setNewTemplate('electrical');
                      setNewAutoMode('none');
                    } else if (cat === 'custom') {
                      setNewTemplate('generic');
                      setNewAutoMode('none');
                    } else {
                      setNewTemplate('lip_seal');
                    }
                  }}
                  className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="mechanical">Mekanik (Skematik 2D/3D mm)</option>
                  <option value="electrical">Elektrik (Parameter Spesifikasi)</option>
                  <option value="custom">Kustom / Umum (Parameter Spesifikasi)</option>
                </select>
              </label>
              {newCategory === 'mechanical' && (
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
                    <option value="rod_seal">Rod / Wiper Seal</option>
                    <option value="bearing">Bearing (tanpa parameter otomatis)</option>
                    <option value="bushing">Bushing / Sleeve</option>
                    <option value="belt">V-Belt / Timing Belt</option>
                    <option value="snap_ring">Snap Ring / Circlip</option>
                    <option value="spring">Spring / Pegas</option>
                    <option value="fastener">Baut (Hexagon / L / + / - / Verseng)</option>
                    <option value="pin">Pin Dowel / Tirus / Spie</option>
                    <option value="box_filter">Filter Kotak / Carbon Brush</option>
                    <option value="heater">Heater Cartridge</option>
                    <option value="disc">Batu Gerinda / Disc</option>
                    <option value="cable">Kabel Multi-Core</option>
                    <option value="torus">O-Ring / Torus (rumus OD = ID + 2×CS)</option>
                    <option value="custom">Cincin Kustom</option>
                  </select>
                </label>
              )}
              <label className="block">
                <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">
                  Alias Smart Search (pisahkan dengan koma)
                </span>
                <input
                  value={newKeywords}
                  onChange={(e) => setNewKeywords(e.target.value)}
                  placeholder="cth: contactor, kontaktor, relay"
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

      {/* Custom Parameter Editor Modal for Active Part (#11, #5) */}
      {showParamEditor && activeType && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Parameter Kustom"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Parameter Kustom — {activeType.name}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tambah, ubah label, tipe input (Angka/Teks/Dropdown), satuan, status Wajib/Opsional, atau hapus parameter.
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
                  className="space-y-1.5 rounded border border-slate-200 p-2 dark:border-slate-800"
                >
                  <div className="grid grid-cols-12 items-center gap-1.5">
                    <input
                      value={p.label}
                      onChange={(e) => handleRenameParam(p.key, { label: e.target.value })}
                      className="col-span-4 h-8 rounded border border-slate-300 bg-white px-2 dark:border-slate-700 dark:bg-slate-950"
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
                      className="col-span-1 h-8 rounded border border-slate-300 bg-white px-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
                      placeholder="Sat."
                    />
                    <select
                      value={p.inputType || 'number'}
                      onChange={(e) =>
                        handleRenameParam(p.key, { inputType: e.target.value as DimParamInputType })
                      }
                      className="col-span-2 h-8 rounded border border-slate-300 bg-white px-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="number">Angka</option>
                      <option value="text">Teks</option>
                      <option value="select">Dropdown</option>
                    </select>
                    <label className="col-span-2 flex items-center justify-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={p.required !== false}
                        onChange={(e) => handleRenameParam(p.key, { required: e.target.checked })}
                      />
                      <span>Wajib</span>
                    </label>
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
                  {(p.inputType || 'number') === 'select' && (
                    <input
                      value={(p.options || []).join(', ')}
                      onChange={(e) =>
                        handleRenameParam(p.key, {
                          options: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      placeholder="Opsi dropdown (pisahkan koma, cth: NPN, PNP, Relay)"
                      className="h-7 w-full rounded border border-slate-300 bg-slate-50 px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    />
                  )}
                </div>
              ))}

              <form
                onSubmit={handleAddParam}
                className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800"
              >
                <div className="grid grid-cols-12 items-center gap-1.5">
                  <input
                    value={newParamLabel}
                    onChange={(e) => setNewParamLabel(e.target.value)}
                    placeholder="Parameter baru (cth: Merk / Arus)"
                    className="col-span-4 h-8 rounded border border-slate-300 bg-slate-50 px-2 dark:border-slate-700 dark:bg-slate-950"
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
                    placeholder="Sat."
                    className="col-span-1 h-8 rounded border border-slate-300 bg-slate-50 px-1.5 font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                  <select
                    value={newParamInputType}
                    onChange={(e) => setNewParamInputType(e.target.value as DimParamInputType)}
                    className="col-span-2 h-8 rounded border border-slate-300 bg-slate-50 px-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="number">Angka</option>
                    <option value="text">Teks</option>
                    <option value="select">Dropdown</option>
                  </select>
                  <label className="col-span-2 flex items-center justify-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={newParamRequired}
                      onChange={(e) => setNewParamRequired(e.target.checked)}
                    />
                    <span>Wajib</span>
                  </label>
                  <div className="col-span-1 flex justify-end">
                    <IconBtn type="submit" size="sm" tone="primary" tooltip="Tambah parameter">
                      <Plus className="h-4 w-4" />
                    </IconBtn>
                  </div>
                </div>
                {!isElectricalOrGeneric && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span>Peran dimensi mekanis:</span>
                    <select
                      value={newParamRole}
                      onChange={(e) => setNewParamRole(e.target.value as DimParamDef['role'])}
                      className="h-7 rounded border border-slate-300 bg-slate-50 px-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="width">Lebar/T</option>
                      <option value="id">ID</option>
                      <option value="od">OD</option>
                      <option value="cs">CS</option>
                      <option value="spec">Spek Umum</option>
                    </select>
                  </div>
                )}
                {newParamInputType === 'select' && (
                  <input
                    value={newParamOptions}
                    onChange={(e) => setNewParamOptions(e.target.value)}
                    placeholder="Opsi dropdown (pisahkan koma, cth: 1P, 2P, 3P, 4P)"
                    className="h-8 w-full rounded border border-slate-300 bg-slate-50 px-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                  />
                )}
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
