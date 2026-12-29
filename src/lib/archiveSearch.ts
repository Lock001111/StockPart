import { extractSynonymGroupTokens } from '../constants/defaults';
import { extractDisplayPartCode, normalizeDashes } from './codeParser';
import type {
  DimParamDef,
  Machine,
  PartDimensionType,
  SavedDimensionRef,
  SearchSynonymGroup,
  SparePart,
} from '../types';

export interface ArchiveStockMatch {
  part: SparePart;
  matchedRef: SavedDimensionRef;
  matchedCodes: string[];
  reason: string;
  confidence: 'exact-alias' | 'model-code';
  /** True when matched via +1 standard electrical rating step (e.g. 16A -> 20A, 2.2kW -> 3.7kW) */
  isRatingStepUp?: boolean;
  /** Human label for stepped-up rating match, e.g. "2.2→3.7 kW" */
  ratingStepLabel?: string;
}

export interface ArchiveRefMatchMeta {
  ref: SavedDimensionRef;
  isRatingStepUp: boolean;
  ratingStepLabel?: string;
}

export interface ArchiveSearchResult {
  matchedRefs: SavedDimensionRef[];
  matchedRefMeta: ArchiveRefMatchMeta[];
  stockMatches: ArchiveStockMatch[];
  stockQueryCodes: string[];
}

const ELECTRICAL_RATING_LADDERS: Record<string, number[]> = {
  KW: [0.18, 0.25, 0.37, 0.4, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 3.7, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110],
  AMP: [1, 2, 4, 6, 10, 13, 16, 18, 20, 25, 32, 40, 50, 63, 65, 80, 100, 125, 160, 200, 250, 315, 400],
};

const NOISE_CODE_SET = new Set([
  'OPEN', 'ISO', 'DIN', 'JIS', 'ANSI', 'AS568', 'HTD', 'MM', 'KW', 'HP', 'VAC', 'VDC',
  '220V', '380V', '110V', '24V', '12V', '50HZ', '60HZ', 'SS304', 'SS316',
  'NBR', 'VITON', 'FKM', 'PTFE', 'NPN', 'PNP', 'RELAY', 'MINI', 'LIGHT', 'MEDIUM', 'HEAVY',
]);

/**
 * Count available offline archive entries per registered PartDimensionType.id
 * (also falls back to case-insensitive partTypeName when partTypeId changed/custom).
 */
export function getArchiveCountByType(
  dimensionTypes: PartDimensionType[],
  savedRefs: SavedDimensionRef[],
): Map<string, number> {
  const counts = new Map<string, number>();
  const nameToId = new Map<string, string>();
  const validIds = new Set<string>();

  for (const dt of dimensionTypes) {
    validIds.add(dt.id);
    counts.set(dt.id, 0);
    const n = dt.name.trim().toLowerCase();
    if (n && !nameToId.has(n)) nameToId.set(n, dt.id);
  }

  for (const ref of savedRefs) {
    if (validIds.has(ref.partTypeId)) {
      counts.set(ref.partTypeId, (counts.get(ref.partTypeId) || 0) + 1);
      continue;
    }
    const byNameId = nameToId.get((ref.partTypeName || '').trim().toLowerCase());
    if (byNameId) {
      counts.set(byNameId, (counts.get(byNameId) || 0) + 1);
    }
  }

  return counts;
}

/**
 * Extract searchable model / standard codes from a SavedDimensionRef.
 * Uses explicit `ref.searchCodes` when present (built-in catalogs), or dynamically parses
 * user-created offline reference titles & notes.
 */
export function extractArchiveSearchCodes(ref: SavedDimensionRef): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const allowShortTimingProfile = ref.partTypeId === 'timing_belt';
  const push = (raw: string, fromExplicitCodes = false) => {
    const clean = normalizeDashes(raw).trim();
    const isShortTiming = fromExplicitCodes && allowShortTimingProfile && /^(?:L|H)$/i.test(clean);
    if (clean.length < 2 && !isShortTiming) return;
    const upper = clean.toUpperCase();
    if (NOISE_CODE_SET.has(upper)) return;
    if (/^\d+(?:[.,]\d+)?(?:\s*[x×*]\s*\d+(?:[.,]\d+)?)+$/i.test(clean)) return;
    if (!seen.has(upper)) {
      seen.add(upper);
      out.push(clean);
    }
  };

  if (ref.searchCodes && ref.searchCodes.length > 0) {
    for (const c of ref.searchCodes) push(c, true);
  }

  if (out.length > 0) return out;

  // Dynamic extraction for custom user-saved offline refs or legacy items without searchCodes
  const rawTitle = normalizeDashes(ref.referenceTitle || '').trim();
  const primarySegment = rawTitle.split(/\s+—\s+/)[0].replace(/\([^)]*\)/g, ' ').trim();
  const strippedLead = primarySegment
    .replace(
      /^(?:bearing|o-?ring|oring|v-?belt|timing belt|oil seal|bushing|roller chain|festo|baut metrik|baterai|kabel|schneider|omron|delta|mitsubishi|abb|autonics)\s+/i,
      '',
    )
    .trim();

  // If title has slash-separated aliases (e.g. "CF8 / KR19" or "MB1620 / DU1620")
  if (strippedLead.includes('/')) {
    strippedLead.split(/\s*\/\s*/).forEach((seg) => {
      const s = seg.trim();
      if (s.length >= 2 && s.length <= 28 && /\d/.test(s)) push(s);
    });
  } else if (strippedLead.length >= 3 && strippedLead.length <= 28 && /\d/.test(strippedLead)) {
    push(strippedLead);
  }

  // Extract alphanumeric industrial part codes from title & notes
  const textToScan = `${rawTitle} ${normalizeDashes(ref.notes || '')}`;
  const matches =
    textToScan.match(/\b(?:[A-Z]{1,6}[-\s]?\d{1,5}[A-Z0-9./-]*|\d{4,5}(?:[- ]?(?:2RS|ZZ|Z))?)\b/gi) ||
    [];
  for (const m of matches) {
    const t = m.trim();
    if (t.length < 3 || t.length > 26) continue;
    if (/^\d{4}$/.test(t) || /^\d{5}$/.test(t) || /[A-Za-z]/.test(t)) {
      push(t);
    }
    if (out.length >= 6) break;
  }

  return out;
}

function parseNumericRefValue(
  ref: SavedDimensionRef,
  key: string,
  allowTextScan: boolean,
  paramUnit?: string,
): number | null {
  const direct = ref.values?.[key];
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) {
    return direct;
  }

  const specStr = ref.specValues?.[key];
  if (specStr) {
    const parsed = Number.parseFloat(specStr.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }

  const order = ref.orderSnapshot || [];
  const idx = order.indexOf(key);
  if (idx >= 0 && ref.queryKey) {
    const tokens = normalizeDashes(ref.queryKey)
      .split(/\s*[x*]\s*/i)
      .map((s) => Number.parseFloat(s.replace(',', '.')));
    if (Number.isFinite(tokens[idx]) && tokens[idx] > 0) {
      return tokens[idx];
    }
  }

  if (allowTextScan) {
    const blob = normalizeDashes(`${ref.referenceTitle} ${ref.queryKey} ${ref.notes || ''}`);
    const u = (paramUnit || '').trim();
    if (u) {
      const escU = u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = blob.match(getCachedArchiveRegex(`(\\d+(?:[.,]\\d+)?)\\s*${escU}(?![a-z0-9])`));
      if (m) {
        const n = Number.parseFloat(m[1].replace(',', '.'));
        if (Number.isFinite(n) && n > 0) return n;
      }
    }
  }

  return null;
}

const ARCHIVE_RX_CACHE = new Map<string, RegExp>();

function getCachedArchiveRegex(pattern: string): RegExp {
  let rx = ARCHIVE_RX_CACHE.get(pattern);
  if (!rx) {
    if (ARCHIVE_RX_CACHE.size >= 256) {
      ARCHIVE_RX_CACHE.clear();
    }
    rx = new RegExp(pattern, 'i');
    ARCHIVE_RX_CACHE.set(pattern, rx);
  }
  return rx;
}

function isNearNumeric(a: number, b: number): boolean {
  const ref = Math.max(Math.abs(a), Math.abs(b));
  // Tight tolerance: ±0.05 mm at <=8mm, ~0.6% up to ±1.5 mm at >=250mm (handles inch-to-mm rounding cleanly)
  const tol = Math.max(0.05, Math.min(1.5, ref * 0.006));
  return Math.abs(a - b) <= tol;
}

/**
 * Match electrical ratings (KW / AMP) with optional "+1 standard rating step up"
 * (e.g. 2.2 kW -> 3.7/4 kW, 16 A -> 20 A, 18 A -> 25 A).
 */
function checkElectricalRatingMatch(
  key: string,
  target: number,
  refVal: number,
  unit: string | undefined,
  includeNextRatingUp: boolean,
): { matched: boolean; isStepUp: boolean; label?: string } {
  if (isNearNumeric(target, refVal)) {
    return { matched: true, isStepUp: false };
  }
  const ladder = ELECTRICAL_RATING_LADDERS[key];
  if (!includeNextRatingUp || !ladder || refVal <= target) {
    return { matched: false, isStepUp: false };
  }
  const uSuffix = unit ? ` ${unit}` : key === 'KW' ? ' kW' : ' A';
  // Find the first standard rating strictly greater than target
  const nextIdx = ladder.findIndex((v) => v > target + 0.01);
  if (nextIdx >= 0) {
    const nextStd = ladder[nextIdx];
    // Handle regional paired ratings like 3.0 / 3.7 kW (JIS/Delta/Mitsubishi) & 4.0 kW (IEC/Schneider/Siemens)
    let upperBound = nextStd;
    if (key === 'KW') {
      if (nextStd === 3 && ladder[nextIdx + 1] === 3.7 && ladder[nextIdx + 2] === 4) {
        upperBound = 4;
      } else if (nextIdx + 1 < ladder.length && nextStd === 3.7 && ladder[nextIdx + 1] === 4) {
        upperBound = 4;
      }
    }
    if (refVal <= upperBound + 0.05 && refVal >= target * 1.001) {
      return {
        matched: true,
        isStepUp: true,
        label: `${target}→${refVal}${uSuffix}`,
      };
    }
  } else if (refVal <= target * 1.35) {
    return {
      matched: true,
      isStepUp: true,
      label: `${target}→${refVal}${uSuffix}`,
    };
  }
  return { matched: false, isStepUp: false };
}

function matchesTextOrSelectRef(
  ref: SavedDimensionRef,
  paramKey: string,
  rawInput: string,
): boolean {
  const cleanIn = normalizeDashes(rawInput).trim().toLowerCase();
  if (!cleanIn) return true;

  // Strip descriptive parenthesis from dropdown options e.g. "S (External DIN 471)" -> "s", "Overload (OLR)" -> "overload"
  const baseOption = cleanIn.replace(/\s*\([^)]*\)\s*/g, '').trim();
  const parenMatch = cleanIn.match(/\(([^)]+)\)/);
  const altParen = parenMatch ? parenMatch[1].trim() : '';

  const specVal = ref.specValues?.[paramKey];
  if (specVal !== undefined && specVal !== '') {
    const svNorm = normalizeDashes(specVal).trim().toLowerCase();
    const svBase = svNorm.replace(/\s*\([^)]*\)\s*/g, '').trim();
    if (svNorm === cleanIn || svBase === baseOption) return true;
    if (svNorm.includes(cleanIn) || (baseOption.length >= 2 && svNorm.includes(baseOption))) return true;
    if (altParen && svNorm.includes(altParen)) return true;
    const inCompact = baseOption.replace(/[\s\-_]+/g, '');
    const svCompact = svBase.replace(/[\s\-_]+/g, '');
    if (inCompact.length >= 2 && svCompact === inCompact) return true;
    if ((svBase === 'flange' && baseOption === 'flendes') || (svBase === 'flendes' && baseOption === 'flange')) {
      return true;
    }
    if (paramKey === 'THREAD') {
      const mIn = baseOption.match(/^[gr]?(\d+\/\d+)$/i);
      const mSv = svBase.match(/^[gr]?(\d+\/\d+)$/i);
      if (mIn && mSv && mIn[1] === mSv[1]) return true;
    }
    return false;
  }

  // Fallback for user-saved refs or legacy refs without specValues
  const blob = normalizeDashes(
    `${ref.referenceTitle || ''} ${ref.queryKey || ''} ${ref.notes || ''}`,
  ).toLowerCase();

  // Handle multi-part voltage/phase tokens like "3P 380V" or "1P 220V"
  const parts = cleanIn.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    return parts.every((pt) => {
      const esc = pt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return getCachedArchiveRegex(`(^|[^a-z0-9])${esc}(?=$|[^a-z0-9])`).test(blob);
    });
  }

  const candidateTerms = [cleanIn, baseOption, altParen].filter((t) => t.length >= 2);
  if (baseOption === 'flendes' || cleanIn === 'flendes') candidateTerms.push('flange');
  if (baseOption === 'flange' || cleanIn === 'flange') candidateTerms.push('flendes');
  if (candidateTerms.length > 0) {
    return candidateTerms.some((t) => blob.includes(t));
  }

  // Single-char option like "S", "H", "E", "A", "B", "C", "Z"
  const esc = baseOption.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return getCachedArchiveRegex(
    `(^|[^a-z0-9])${esc}(?=$|[^a-z0-9])|(^|[^a-z])${esc}[-\\s]?\\d`,
  ).test(blob);
}

/**
 * Find offline archive references (`savedRefs`) whose mechanical dimensions or
 * electrical specs match the user's currently entered parameters, with optional
 * "+1 standard electrical rating step up" support for KW/AMP.
 */
export function matchArchiveRefsByParamsWithMeta(params: {
  activeType: PartDimensionType;
  isElectricalOrGeneric: boolean;
  filledSpecPairs: { param: DimParamDef; raw: string }[];
  computedValues: Record<string, number>;
  autoTargetKey: string | null;
  savedRefs: SavedDimensionRef[];
  includeNextRatingUp?: boolean;
}): ArchiveRefMatchMeta[] {
  const {
    activeType,
    isElectricalOrGeneric,
    filledSpecPairs,
    computedValues,
    autoTargetKey,
    savedRefs,
    includeNextRatingUp = false,
  } = params;

  const activeNameLower = activeType.name.trim().toLowerCase();
  const candidates = savedRefs.filter(
    (r) =>
      r.partTypeId === activeType.id ||
      (r.partTypeName || '').trim().toLowerCase() === activeNameLower,
  );
  if (candidates.length === 0) return [];

  // Build effective numeric & categorical constraints from the user's inputs
  const numericChecks: { key: string; target: number; unit?: string }[] = [];
  const textChecks: { key: string; raw: string }[] = [];

  for (const { param, raw } of filledSpecPairs) {
    if (activeType.id === 'fastener' && (param.key === 'KEY_SIZE' || param.key === 'HEAD_TYPE')) {
      continue; // bolt interlock helpers shouldn't over-restrict M-size archive lookup
    }
    if ((param.inputType || 'number') === 'number') {
      const n = Number.parseFloat(raw.trim().replace(',', '.'));
      if (Number.isFinite(n) && n > 0) {
        numericChecks.push({ key: param.key, target: n, unit: param.unit });
      }
    } else {
      textChecks.push({ key: param.key, raw });
    }
  }

  // Include auto-calculated parameter (e.g., OD for O-Ring when CS & ID are filled)
  if (
    !isElectricalOrGeneric &&
    autoTargetKey &&
    !numericChecks.some((c) => c.key === autoTargetKey) &&
    Number.isFinite(computedValues[autoTargetKey]) &&
    computedValues[autoTargetKey] > 0
  ) {
    const def = activeType.params.find((p) => p.key === autoTargetKey);
    numericChecks.push({
      key: autoTargetKey,
      target: computedValues[autoTargetKey],
      unit: def?.unit,
    });
  }

  if (numericChecks.length === 0 && textChecks.length === 0) return [];

  const matched: ArchiveRefMatchMeta[] = [];
  const hasTimingFamilyFilter = textChecks.length > 0 || numericChecks.some((x) => x.key === 'OD');
  const hasOtherBoltFilter = numericChecks.some((x) => x.key !== 'W');
  for (const ref of candidates) {
    let ok = true;
    let isRatingStepUp = false;
    const stepLabels: string[] = [];
    const isSeededTimingPitchFamily = ref.id.startsWith('ref_std_tbelt_') && hasTimingFamilyFilter;
    const isSeededBoltSample = ref.id.startsWith('ref_std_bolt_') && hasOtherBoltFilter;

    for (const nc of numericChecks) {
      if (isSeededTimingPitchFamily && (nc.key === 'ID' || nc.key === 'W')) {
        continue;
      }
      if (isSeededBoltSample && nc.key === 'W') {
        continue;
      }
      const refVal = parseNumericRefValue(ref, nc.key, isElectricalOrGeneric, nc.unit);
      if (refVal === null) {
        ok = false;
        break;
      }
      if (isElectricalOrGeneric && nc.key in ELECTRICAL_RATING_LADDERS) {
        const check = checkElectricalRatingMatch(
          nc.key,
          nc.target,
          refVal,
          nc.unit,
          includeNextRatingUp,
        );
        if (!check.matched) {
          ok = false;
          break;
        }
        if (check.isStepUp) {
          isRatingStepUp = true;
          if (check.label) stepLabels.push(check.label);
        }
      } else if (!isNearNumeric(nc.target, refVal)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    for (const tc of textChecks) {
      if (!matchesTextOrSelectRef(ref, tc.key, tc.raw)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    matched.push({
      ref,
      isRatingStepUp,
      ratingStepLabel: stepLabels.length > 0 ? stepLabels.join(', ') : undefined,
    });
  }

  // Exact rating matches always appear before +1 step-up electrical matches
  matched.sort((a, b) => Number(a.isRatingStepUp) - Number(b.isRatingStepUp));
  return matched;
}

/** Backwards-compatible wrapper returning plain SavedDimensionRef[] */
export function matchArchiveRefsByParams(params: {
  activeType: PartDimensionType;
  isElectricalOrGeneric: boolean;
  filledSpecPairs: { param: DimParamDef; raw: string }[];
  computedValues: Record<string, number>;
  autoTargetKey: string | null;
  savedRefs: SavedDimensionRef[];
  includeNextRatingUp?: boolean;
}): SavedDimensionRef[] {
  return matchArchiveRefsByParamsWithMeta(params).map((m) => m.ref);
}

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFlexibleTokenPattern(token: string, partTypeId: string): string {
  const norm = normalizeDashes(token).trim();
  if (/^\d+(?:[.,]\d+)?(?:[x×*]\d+(?:[.,]\d+)?)+$/i.test(norm)) {
    return norm
      .split(/[x×*]/i)
      .map((n) => escapeRegexLiteral(n).replace(/\\\./g, '[.,]'))
      .join('\\s*[x×*\\-]\\s*');
  }

  const hyphenParts = norm.split(/[-]+/).filter(Boolean);
  const compiledHyphenParts = hyphenParts.map((chunk) => {
    // Allow optional spacing/hyphen between letter-digit transitions (e.g. P18 <-> P-18, UCP205 <-> UCP-205, LC1D18 <-> LC1-D18)
    const splitPieces = chunk
      .replace(/([A-Za-z])(\d)/g, '$1\0$2')
      .replace(/(\d)([A-Za-z])/g, '$1\0$2')
      .split('\0')
      .filter(Boolean);
    return splitPieces
      .map((p) => {
        const esc = escapeRegexLiteral(p);
        return /^\d+\.\d+$/.test(p) ? esc.replace(/\\\./g, '[.,]') : esc;
      })
      .join('[-\\s]?');
  });

  const joiner = partTypeId === 'pneumatic_cylinder' ? '[-\\s]*[x×*]?[-\\s]*' : '[-\\s]?';
  return compiledHyphenParts.join(joiner);
}

function buildSingleCodeRegex(norm: string, partTypeId: string): RegExp | null {
  if (!norm) return null;
  if (partTypeId === 'timing_belt' && /^(?:MXL|XL|L|H)$/i.test(norm)) {
    const esc = escapeRegexLiteral(norm);
    return new RegExp(
      `(?:(?:^|[^a-z0-9])${esc}(?=$|[^a-z0-9])|(?:^|[^a-z0-9])\\d{2,4}${esc}\\d{2,4}(?=$|[^a-z0-9]))`,
      'i',
    );
  }

  const spaceParts = norm.split(/\s+/).filter(Boolean);
  if (spaceParts.length === 0) return null;
  const joined = spaceParts.map((sp) => buildFlexibleTokenPattern(sp, partTypeId)).join('[-\\s]?');

  let trailing: string;
  if (partTypeId === 'oring') {
    trailing = '(?=$|[^a-z0-9])';
  } else if (/\d$/.test(norm)) {
    trailing =
      '(?=$|[^a-z0-9]|[x×*](?=\\d)|(?:[-/\\s]?(?:2rs(?:r|h|1)?|2nse\\d*|2z|zzc[234]|2rsc[234]|rs|zz|z|open|llu|ddu|c[234]|du|bu|bk|cb|jr|nr|k|n|e|mm[2²]?|amp|a|v|kw))(?=$|[^a-z0-9]))';
  } else {
    trailing = '(?=$|[^a-z0-9]|[a-z]{1,2}(?=$|[^a-z0-9]))';
  }

  try {
    return new RegExp(`(?:^|[^a-z0-9])${joined}${trailing}`, 'i');
  } catch {
    return null;
  }
}

interface CompiledCodeMatcher {
  code: string;
  regex: RegExp;
  tokenRegexes: RegExp[];
  strong: boolean;
}

function compileCodeMatcher(code: string, partTypeId: string): CompiledCodeMatcher | null {
  const norm = normalizeDashes(code).trim();
  const isShortTiming = partTypeId === 'timing_belt' && /^(?:L|H)$/i.test(norm);
  if (norm.length < 2 && !isShortTiming) return null;
  const regex = buildSingleCodeRegex(norm, partTypeId);
  if (!regex) return null;

  const spaceTokens = norm.split(/\s+/).filter(Boolean);
  let tokenRegexes: RegExp[] = [];
  if (spaceTokens.length >= 2 && norm.replace(/\s+/g, '').length >= 4) {
    const built = spaceTokens
      .map((t) => buildSingleCodeRegex(t, partTypeId))
      .filter((r): r is RegExp => r !== null);
    if (built.length === spaceTokens.length) {
      tokenRegexes = built;
    }
  }

  return {
    code,
    regex,
    tokenRegexes,
    strong: isStrongIndustrialCode(code),
  };
}

function isStrongIndustrialCode(code: string): boolean {
  const compact = code.replace(/[\s\-_/]+/g, '');
  // At least 6 chars containing both letters and digits (e.g. E2E-X5MB1, LC1D18M7, VFD022M43B, ATV310HU22N4, UCP204, HK2020, CR2032, AS568-016)
  return compact.length >= 6 && /[A-Za-z]/.test(compact) && /\d/.test(compact);
}

/**
 * Use matched archive references (both mechanical & electrical) to discover
 * matching warehouse inventory items by model/series code even when the inventory
 * row doesn't explicitly list raw millimeter dimensions or kW/A/V text.
 */
export function findArchiveAssistedStockMatches(options: {
  activeType: PartDimensionType;
  matchedRefs: SavedDimensionRef[];
  matchedRefMeta?: ArchiveRefMatchMeta[];
  parts: SparePart[];
  machineMap: Map<string, Machine>;
  excludePartIds: Set<string>;
  inStockOnly: boolean;
  includeHashtags: boolean;
  includeNotes: boolean;
  searchSynonyms?: SearchSynonymGroup[];
  limit?: number;
}): ArchiveSearchResult {
  const {
    activeType,
    matchedRefs,
    matchedRefMeta,
    parts,
    machineMap,
    excludePartIds,
    inStockOnly,
    includeHashtags,
    includeNotes,
    searchSynonyms,
    limit = 250,
  } = options;

  const effectiveMeta: ArchiveRefMatchMeta[] =
    matchedRefMeta && matchedRefMeta.length > 0
      ? matchedRefMeta
      : matchedRefs.map((ref) => ({ ref, isRatingStepUp: false }));

  if (effectiveMeta.length === 0) {
    return { matchedRefs: [], matchedRefMeta: [], stockMatches: [], stockQueryCodes: [] };
  }

  // Build active part-type alias list (with enabled user synonyms)
  const kwList = Array.from(
    new Set([
      ...activeType.keywords.map((k) => normalizeDashes(k).trim().toLowerCase()).filter((k) => k.length >= 2),
      normalizeDashes(activeType.name).trim().toLowerCase(),
    ]),
  );
  if (searchSynonyms) {
    for (const grp of searchSynonyms) {
      if (!grp.enabled) continue;
      const terms = extractSynonymGroupTokens(grp)
        .map((t) => normalizeDashes(t).trim().toLowerCase())
        .filter((t) => t.length >= 2);
      if (terms.some((t) => kwList.includes(t))) {
        terms.forEach((t) => {
          if (!kwList.includes(t)) kwList.push(t);
        });
      }
    }
  }
  const kwCompacts = kwList.map((k) => ({ kw: k, compact: k.replace(/[\s\-_.]+/g, '') }));

  const compiledRefs = effectiveMeta
    .map((meta) => {
      const codes = extractArchiveSearchCodes(meta.ref);
      const matchers = codes
        .map((c) => compileCodeMatcher(c, meta.ref.partTypeId || activeType.id))
        .filter((m): m is CompiledCodeMatcher => m !== null);
      return { meta, matchers };
    })
    .filter((entry) => entry.matchers.length > 0);

  if (compiledRefs.length === 0) {
    return {
      matchedRefs: effectiveMeta.map((m) => m.ref),
      matchedRefMeta: effectiveMeta,
      stockMatches: [],
      stockQueryCodes: [],
    };
  }

  const stockMatches: ArchiveStockMatch[] = [];

  // Full scan so priority ranking puts exact+in-stock matches ahead of everything else
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (excludePartIds.has(p.id)) continue;
    if (inStockOnly && !(p.saldo !== null && p.saldo > 0)) continue;

    const machine = machineMap.get(p.machineCode);
    const displayKode = extractDisplayPartCode(p.kode);
    const pieces = [
      p.namaBarang,
      p.kode,
      ...(displayKode && displayKode !== p.kode ? [displayKode] : []),
    ];
    if (includeHashtags) pieces.push(...p.hashtags, ...(machine?.hashtags || []));
    if (includeNotes) pieces.push(...p.notes.map((n) => n.text));
    const blob = normalizeDashes(pieces.join(' ')).toLowerCase();
    if (!blob.trim()) continue;
    const blobCompact = blob.replace(/[\s\-_.]+/g, '');

    let hasAlias = kwCompacts.some(
      ({ kw, compact }) => blob.includes(kw) || (compact.length >= 2 && blobCompact.includes(compact)),
    );
    if (!hasAlias && activeType.id === 'v_belt') {
      hasAlias = /\bbelt\b/.test(blob) && !/\b(?:timing|timming|tooth|toothed|htd)\b/.test(blob);
    }

    let bestMatch: ArchiveStockMatch | null = null;

    for (const { meta, matchers } of compiledRefs) {
      const ref = meta.ref;
      const hitCodes: string[] = [];
      let hitStrong = false;

      for (const m of matchers) {
        // Require part-type alias when code is short/numeric (e.g. "6003", "P18", "C16", "S-20")
        if (!m.strong && !hasAlias) continue;
        const matched =
          m.regex.test(blob) ||
          (m.tokenRegexes.length >= 2 && m.tokenRegexes.every((tr) => tr.test(blob)));
        if (matched) {
          hitCodes.push(m.code);
          if (m.strong) hitStrong = true;
        }
      }

      if (hitCodes.length > 0) {
        const refLabel = ref.referenceTitle.split('—')[0].trim();
        const confidence: 'exact-alias' | 'model-code' = hasAlias ? 'exact-alias' : 'model-code';
        const reason = `Arsip ${refLabel} (${ref.queryKey.replace(/x/g, '×')})`;
        const candidate: ArchiveStockMatch = {
          part: p,
          matchedRef: ref,
          matchedCodes: hitCodes,
          reason,
          confidence,
          isRatingStepUp: meta.isRatingStepUp,
          ratingStepLabel: meta.ratingStepLabel,
        };
        if (!bestMatch) {
          bestMatch = candidate;
        } else {
          // Prefer exact rating over step-up rating, then alias+code over code-only, then strong code
          const betterExact = !candidate.isRatingStepUp && !!bestMatch.isRatingStepUp;
          const sameExact = Boolean(candidate.isRatingStepUp) === Boolean(bestMatch.isRatingStepUp);
          const betterAlias = sameExact && confidence === 'exact-alias' && bestMatch.confidence !== 'exact-alias';
          const betterStrong =
            sameExact &&
            confidence === bestMatch.confidence &&
            hitStrong &&
            !bestMatch.matchedCodes.some(isStrongIndustrialCode);
          if (betterExact || betterAlias || betterStrong) {
            bestMatch = candidate;
          }
        }
      }
    }

    if (bestMatch) {
      stockMatches.push(bestMatch);
    }
  }

  // Priority ranking:
  // 1) In-stock (saldo > 0) before saldo <= 0
  // 2) Exact rating match before +1 step-up electrical rating
  // 3) Alias + code match before strong code-only match
  // 4) Higher saldo first, then alphabetical namaBarang
  const scoreMatch = (m: ArchiveStockMatch): number => {
    const hasSaldo = m.part.saldo !== null && m.part.saldo > 0 ? 0 : 4;
    const isStepUp = m.isRatingStepUp ? 2 : 0;
    const isCodeOnly = m.confidence === 'exact-alias' ? 0 : 1;
    return hasSaldo + isStepUp + isCodeOnly;
  };
  stockMatches.sort((a, b) => {
    const sa = scoreMatch(a);
    const sb = scoreMatch(b);
    if (sa !== sb) return sa - sb;
    const balA = a.part.saldo ?? -1;
    const balB = b.part.saldo ?? -1;
    if (balA !== balB) return balB - balA;
    return (a.part.namaBarang || '').localeCompare(b.part.namaBarang || '', 'id', { numeric: true });
  });

  const cappedMatches = limit > 0 ? stockMatches.slice(0, limit) : stockMatches;
  const usedStockCodes = new Set<string>();
  cappedMatches.forEach((m) => m.matchedCodes.forEach((c) => usedStockCodes.add(c)));

  return {
    matchedRefs: effectiveMeta.map((m) => m.ref),
    matchedRefMeta: effectiveMeta,
    stockMatches: cappedMatches,
    stockQueryCodes: Array.from(usedStockCodes),
  };
}
