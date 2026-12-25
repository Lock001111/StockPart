import type {
  Machine,
  PartDimensionType,
  SearchOptions,
  SearchSynonymGroup,
  SortDir,
  SortField,
  SparePart,
} from '../types';
import { extractSynonymGroupTokens } from '../constants/defaults';
import { extractDisplayPartCode, normalizeDashes, parseRackLocation } from './codeParser';

/**
 * Normalize dimensions inside text so "40 x 50 x 25", "40×50×25", "40*50*25", "40 - 50 - 25"
 * all turn into canonical "40x50x25" while preserving exact numeric sequence.
 */
export function canonicalizeDimensions(text: string): string {
  const norm = normalizeDashes(text).toLowerCase();
  return norm.replace(/(\d+(?:[.,]\d+)?)\s*(?:x|×|\*|\/|-)\s*(?=\d)/g, '$1x').replace(/(\d),(\d)/g, '$1.$2');
}

/**
 * Extract all ordered numeric dimension tuples (length >= 2) from a string.
 * Example: "Lip Seal 40 x 50 x 25 mm" -> ["40x50x25"]
 * Example: "O-ring 2x15" -> ["2x15"]
 */
export function extractDimensionTuples(text: string): string[] {
  const norm = normalizeDashes(text).toLowerCase();
  const tuples: string[] = [];
  const regex = /(\d+(?:[.,]\d+)?)(?:\s*(?:x|×|\*|-)\s*(\d+(?:[.,]\d+)?)){1,3}/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(norm)) !== null) {
    const rawTuple = m[0];
    const parts = rawTuple
      .split(/\s*(?:x|×|\*|-)\s*/)
      .map((p) => {
        const num = Number.parseFloat(p.replace(',', '.'));
        return Number.isFinite(num) ? String(num) : p.trim();
      })
      .filter(Boolean);
    if (parts.length >= 2) {
      tuples.push(parts.join('x'));
    }
  }
  return tuples;
}

/** Build fast search index string for a spare part */
export function buildPartSearchBlob(
  part: SparePart,
  machine: Machine | undefined,
  includeHashtags: boolean,
  includeNotes: boolean,
): string {
  const pieces = [
    part.kode,
    part.machineCode,
    part.namaBarang,
    part.satuan,
    part.saldoRaw,
    part.lokasi,
    part.relocationNote || '',
    part.kategori,
    machine?.name || '',
    machine?.location || '',
    machine?.category || '',
  ];
  if (includeHashtags) {
    pieces.push(...part.hashtags, ...(machine?.hashtags || []));
  }
  if (includeNotes) {
    pieces.push(...part.notes.map((n) => n.text));
  }
  return pieces.join(' ').toLowerCase();
}

/** Build annotated label for a part matching a dimension type's configured order */
export function formatDimensionLabels(
  tupleStr: string,
  dimType: PartDimensionType | undefined,
): string {
  if (!dimType) return tupleStr.replace(/x/g, ' × ');
  const values = tupleStr.split('x');
  const order = dimType.dimensionOrder;
  const labeled = values.map((val, idx) => {
    const key = order[idx];
    const param = dimType.params.find((p) => p.key === key);
    return param ? `${param.shortLabel} ${val}` : val;
  });
  return `${labeled.join(' · ')} ${dimType.params[0]?.unit || 'mm'}`;
}

/** Normalize keyword for alias matching (strips spaces, hyphens, underscores) */
function compactKey(s: string): string {
  return normalizeDashes(s).toLowerCase().replace(/[\s\-_]+/g, '');
}

/**
 * Build alias matchers so:
 * 1) User-configured enabled SearchSynonymGroups match bidirectionally across ALL terms in the same group
 *    (e.g., searching "oring" also matches "o-ring" and "o ring", and searching "laher" also matches "bearing").
 * 2) Dimension type keywords sharing the same compactKey (spelling variants) also match each other.
 * Distinct ungrouped words stay strict in AND mode.
 */
function buildAliasGroupLookup(
  dimensionTypes?: PartDimensionType[],
  searchSynonyms?: SearchSynonymGroup[],
): {
  byCompact: Map<string, string[]>;
  phrases: { phrase: string; compact: string; aliases: string[]; fromSynonymGroup: boolean }[];
} {
  const byCompact = new Map<string, string[]>();
  const phrases: { phrase: string; compact: string; aliases: string[]; fromSynonymGroup: boolean }[] = [];

  const mergeVariants = (keys: string[], allVariants: string[]) => {
    for (const ck of keys) {
      if (ck.length < 2) continue;
      const existing = byCompact.get(ck) || [];
      for (const v of allVariants) {
        if (!existing.includes(v)) existing.push(v);
      }
      if (existing.length > 0) {
        byCompact.set(ck, existing);
      }
    }
  };

  // 1. Enabled user synonym groups (bidirectional across every term in the group)
  if (searchSynonyms && searchSynonyms.length > 0) {
    for (const grp of searchSynonyms) {
      if (!grp.enabled) continue;
      const cleanTerms = Array.from(
        new Set(
          extractSynonymGroupTokens(grp)
            .map((t) => normalizeDashes(t).trim().toLowerCase())
            .filter((t) => t.length >= 2),
        ),
      );
      if (cleanTerms.length < 2) continue;
      const compacts = Array.from(
        new Set(cleanTerms.map((t) => compactKey(t)).filter((c) => c.length >= 2)),
      );
      const allVariants = Array.from(new Set([...cleanTerms, ...compacts]));
      mergeVariants(compacts, allVariants);
      for (const term of cleanTerms) {
        if (term.includes(' ') || term.includes('-')) {
          phrases.push({
            phrase: term,
            compact: compactKey(term),
            aliases: allVariants,
            fromSynonymGroup: true,
          });
        }
      }
    }
  }

  // 2. Fallback spelling-variant buckets from dimensionTypes (only same compactKey so AND mode stays strict)
  if (dimensionTypes) {
    for (const dt of dimensionTypes) {
      const cleanAliases = Array.from(
        new Set(
          dt.keywords
            .map((k) => normalizeDashes(k).trim().toLowerCase())
            .filter((k) => k.length >= 2),
        ),
      );
      if (cleanAliases.length < 2) continue;
      const buckets = new Map<string, string[]>();
      for (const al of cleanAliases) {
        const ck = compactKey(al);
        if (ck.length < 2) continue;
        const list = buckets.get(ck) || [];
        if (!list.includes(al)) list.push(al);
        buckets.set(ck, list);
      }

      for (const [ck, variants] of buckets.entries()) {
        if (variants.length < 2) continue;
        mergeVariants([ck], Array.from(new Set([...variants, ck])));
        const merged = byCompact.get(ck) || variants;
        for (const v of variants) {
          if (v.includes(' ') || v.includes('-')) {
            phrases.push({
              phrase: v,
              compact: ck,
              aliases: merged,
              fromSynonymGroup: false,
            });
          }
        }
      }
    }
  }

  phrases.sort((a, b) => b.phrase.length - a.phrase.length);
  return { byCompact, phrases };
}

/** Expand Smart Search query into token groups (each group matches if ANY synonym/variant hits) */
function tokenizeSmartQueryWithAliases(
  qNorm: string,
  qCanonical: string,
  matchMode: SearchOptions['matchMode'],
  lookup: ReturnType<typeof buildAliasGroupLookup>,
): { variants: string[] }[] {
  let working = qCanonical;
  const groups: { variants: string[] }[] = [];

  // 1. Extract multi-word synonym/spelling phrases first (e.g. "o ring", "o-ring", "lip seal")
  for (const item of lookup.phrases) {
    if (matchMode === 'and' && !item.fromSynonymGroup && item.aliases.length < 2) continue;
    const escaped = item.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(^|\\s)#?${escaped}(?=\\s|$)`, 'gi');
    if (re.test(working)) {
      groups.push({ variants: Array.from(new Set([...item.aliases, item.compact])) });
      working = working.replace(re, ' ');
    }
  }

  // 2. Process remaining tokens individually
  const rawTokens = working
    .split(/\s+/)
    .map((t) => t.replace(/^#/, '').trim())
    .filter(Boolean);

  for (const tok of rawTokens) {
    const ck = compactKey(tok);
    const aliasList = lookup.byCompact.get(ck);
    if (aliasList && aliasList.length > 1) {
      groups.push({ variants: Array.from(new Set([...aliasList, ck])) });
    } else {
      const rawHasHyphen = qNorm.includes(tok) ? tok : '';
      groups.push({ variants: rawHasHyphen && rawHasHyphen !== ck ? [tok, ck] : [tok] });
    }
  }

  return groups;
}

/**
 * Filter spare parts using either:
 * - Smart Search: word-order independent, alias expansion, dimension-spacing normalization, AND/OR/min2/min3/exact
 * - Defined Search: strict positional dimension tuple matching (40x50x25 does NOT match 50x40x25)
 */
export function filterAndSortParts(
  parts: SparePart[],
  machineMap: Map<string, Machine>,
  options: SearchOptions,
  sortField: SortField,
  sortDir: SortDir,
  dimensionTypes?: PartDimensionType[],
  searchSynonyms?: SearchSynonymGroup[],
): SparePart[] {
  const { query, engineMode, matchMode, includeHashtags, includeNotes, columnFilters } = options;
  const trimmedQ = query.trim();
  const hasGlobalQ = trimmedQ.length > 0;

  // Pre-parse column filters
  const cfKode = columnFilters.kode.trim().toLowerCase();
  const cfMachine = columnFilters.machineCode.trim().toLowerCase();
  const cfGedung = columnFilters.machineLocation.trim().toLowerCase();
  const cfNama = columnFilters.namaBarang.trim().toLowerCase();
  const cfSat = columnFilters.satuan.trim().toLowerCase();
  const cfSaldo = columnFilters.saldo.trim().toLowerCase();
  const cfLokasi = columnFilters.lokasi.trim().toLowerCase();
  const cfKat = columnFilters.kategori.trim().toLowerCase();
  const cfColor = columnFilters.colorKey.trim();
  const cfTag = columnFilters.hashtag.trim().toLowerCase().replace(/^#/, '');

  const hasColFilter =
    !!cfKode ||
    !!cfMachine ||
    !!cfGedung ||
    !!cfNama ||
    !!cfSat ||
    !!cfSaldo ||
    !!cfLokasi ||
    !!cfKat ||
    !!cfColor ||
    !!cfTag;

  // Pre-parse location filter structurally so "A.1-5" matches "A.1 - 5", "A. 1 - 5", etc.
  const cfLokasiCompact = cfLokasi ? normalizeDashes(cfLokasi).replace(/[\s._-]+/g, '').toLowerCase() : '';
  const cfLokasiParsed = cfLokasi ? parseRackLocation(cfLokasi) : null;
  const cfLokasiHasCell =
    !!cfLokasiParsed?.area && (cfLokasiParsed.box !== null || cfLokasiParsed.tier !== null);

  // Pre-parse global query
  const qNorm = normalizeDashes(trimmedQ).toLowerCase();
  const qCanonical = canonicalizeDimensions(trimmedQ);
  const qDimTuples = extractDimensionTuples(trimmedQ);
  // Remaining non-dimension text tokens for Defined Search
  const qTextWithoutDims =
    engineMode === 'defined'
      ? qNorm
          .replace(/(\d+(?:[.,]\d+)?)(?:\s*(?:x|×|\*|-)\s*(\d+(?:[.,]\d+)?)){1,3}/g, ' ')
          .split(/\s+/)
          .filter(Boolean)
      : [];
  const aliasLookup = buildAliasGroupLookup(dimensionTypes, searchSynonyms);
  const smartTokenGroups =
    engineMode === 'smart' && hasGlobalQ
      ? tokenizeSmartQueryWithAliases(qNorm, qCanonical, matchMode, aliasLookup)
      : [];

  const matched: SparePart[] = [];

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];

    // 0. Quick filter: only parts with saldo > 0
    if (options.inStockOnly && !(part.saldo !== null && part.saldo > 0)) {
      continue;
    }

    const machine = machineMap.get(part.machineCode);

    // 1. In-field column filters (always exact substring AND)
    if (hasColFilter) {
      if (cfKode) {
        const displayKode = extractDisplayPartCode(part.kode).toLowerCase();
        const cfKodeNorm = normalizeDashes(cfKode);
        if (
          !normalizeDashes(part.kode).toLowerCase().includes(cfKodeNorm) &&
          !displayKode.includes(cfKodeNorm)
        ) {
          continue;
        }
      }
      if (cfMachine && !part.machineCode.toLowerCase().includes(cfMachine)) continue;
      if (cfGedung && !(machine?.location || '').toLowerCase().includes(cfGedung)) continue;
      if (cfNama) {
        const namaBlob = canonicalizeDimensions(part.namaBarang);
        const cfNamaCan = canonicalizeDimensions(cfNama);
        if (!part.namaBarang.toLowerCase().includes(cfNama) && !namaBlob.includes(cfNamaCan)) continue;
      }
      if (cfSat && !part.satuan.toLowerCase().includes(cfSat)) continue;
      if (cfSaldo) {
        if (cfSaldo.startsWith('>=')) {
          const n = Number.parseFloat(cfSaldo.slice(2));
          if (Number.isFinite(n) && (part.saldo === null || part.saldo < n)) continue;
        } else if (cfSaldo.startsWith('<=')) {
          const n = Number.parseFloat(cfSaldo.slice(2));
          if (Number.isFinite(n) && (part.saldo === null || part.saldo > n)) continue;
        } else if (cfSaldo.startsWith('>')) {
          const n = Number.parseFloat(cfSaldo.slice(1));
          if (Number.isFinite(n) && (part.saldo === null || part.saldo <= n)) continue;
        } else if (cfSaldo.startsWith('<')) {
          const n = Number.parseFloat(cfSaldo.slice(1));
          if (Number.isFinite(n) && (part.saldo === null || part.saldo >= n)) continue;
        } else if (!String(part.saldo ?? '').includes(cfSaldo) && !part.saldoRaw.toLowerCase().includes(cfSaldo)) {
          continue;
        }
      }
      if (cfLokasi) {
        const locRaw = `${part.lokasi} ${part.relocationNote || ''}`.trim();
        const locNorm = normalizeDashes(locRaw).toLowerCase();
        if (cfLokasiHasCell && cfLokasiParsed?.area) {
          const partParsed = parseRackLocation(part.lokasi, part.relocationNote || '');
          const areaMatch = partParsed.area?.toUpperCase() === cfLokasiParsed.area.toUpperCase();
          const boxMatch = cfLokasiParsed.box === null || partParsed.box === cfLokasiParsed.box;
          const tierMatch = cfLokasiParsed.tier === null || partParsed.tier === cfLokasiParsed.tier;
          if (!(areaMatch && boxMatch && tierMatch)) {
            const locCompact = locNorm.replace(/[\s._-]+/g, '');
            if (!locNorm.includes(normalizeDashes(cfLokasi)) && !locCompact.includes(cfLokasiCompact)) {
              continue;
            }
          }
        } else {
          const locCompact = locNorm.replace(/[\s._-]+/g, '');
          if (!locNorm.includes(normalizeDashes(cfLokasi)) && !locCompact.includes(cfLokasiCompact)) {
            continue;
          }
        }
      }
      if (cfKat && !part.kategori.toLowerCase().includes(cfKat)) continue;
      if (cfColor && part.colorKey !== cfColor) continue;
      if (cfTag) {
        const allTags = includeHashtags ? [...part.hashtags, ...(machine?.hashtags || [])] : part.hashtags;
        if (!allTags.some((t) => t.toLowerCase().includes(cfTag))) continue;
      }
    }

    // 2. Global search query
    if (hasGlobalQ) {
      const rawBlob = buildPartSearchBlob(part, machine, includeHashtags, includeNotes);
      const canBlob = canonicalizeDimensions(rawBlob);

      if (engineMode === 'defined') {
        // STRICT ORDER: dimension tuple positions MUST match identically!
        if (qDimTuples.length > 0) {
          const dimPieces = [part.namaBarang, part.kode, part.kategori];
          if (includeHashtags) {
            dimPieces.push(...part.hashtags, ...(machine?.hashtags || []));
          }
          if (includeNotes) {
            dimPieces.push(...part.notes.map((n) => n.text));
          }
          const partTuples = extractDimensionTuples(dimPieces.join(' '));
          const allDimsExact = qDimTuples.every((qt) => partTuples.includes(qt));
          if (!allDimsExact) continue;
        }
        // Any remaining words must also match strictly
        if (qTextWithoutDims.length > 0) {
          const allWordsMatch = qTextWithoutDims.every((w) => {
            const cleaned = w.replace(/^#/, '');
            return rawBlob.includes(cleaned) || canBlob.includes(cleaned);
          });
          if (!allWordsMatch) continue;
        }
        if (qDimTuples.length === 0 && qTextWithoutDims.length === 0) {
          if (!rawBlob.includes(qNorm) && !canBlob.includes(qCanonical)) continue;
        }
      } else {
        // SMART SEARCH: flexible order, spelling-variant expansion, dimension normalization, selectable match mode
        if (matchMode === 'exact') {
          const exactHit = rawBlob.includes(qNorm) || canBlob.includes(qCanonical);
          if (!exactHit) continue;
        } else {
          let hitCount = 0;
          for (let t = 0; t < smartTokenGroups.length; t++) {
            const group = smartTokenGroups[t];
            if (group.variants.some((v) => canBlob.includes(v) || rawBlob.includes(v))) {
              hitCount++;
            }
          }
          const totalGroups = smartTokenGroups.length;
          if (totalGroups === 0) continue;
          if (matchMode === 'and' && hitCount !== totalGroups) continue;
          if (matchMode === 'or' && hitCount === 0) continue;
          if (matchMode === 'min2' && hitCount < Math.min(2, totalGroups)) continue;
          if (matchMode === 'min3' && hitCount < Math.min(3, totalGroups)) continue;
        }
      }
    }

    matched.push(part);
  }

  // 3. Sorting
  const mult = sortDir === 'asc' ? 1 : -1;
  matched.sort((a, b) => {
    switch (sortField) {
      case 'saldo': {
        const av = a.saldo ?? -1;
        const bv = b.saldo ?? -1;
        return (av - bv) * mult;
      }
      case 'machineLocation': {
        const al = machineMap.get(a.machineCode)?.location || '';
        const bl = machineMap.get(b.machineCode)?.location || '';
        return al.localeCompare(bl, 'id', { numeric: true }) * mult;
      }
      case 'kode':
        return a.kode.localeCompare(b.kode, 'id', { numeric: true }) * mult;
      case 'machineCode':
        return a.machineCode.localeCompare(b.machineCode, 'id', { numeric: true }) * mult;
      case 'namaBarang':
        return a.namaBarang.localeCompare(b.namaBarang, 'id', { numeric: true }) * mult;
      case 'satuan':
        return a.satuan.localeCompare(b.satuan, 'id') * mult;
      case 'lokasi':
        return a.lokasi.localeCompare(b.lokasi, 'id', { numeric: true }) * mult;
      case 'kategori':
        return a.kategori.localeCompare(b.kategori, 'id') * mult;
      case 'colorKey':
        return a.colorKey.localeCompare(b.colorKey, 'id') * mult;
      case 'updatedAt':
        return a.updatedAt.localeCompare(b.updatedAt) * mult;
      default:
        return 0;
    }
  });

  return matched;
}
