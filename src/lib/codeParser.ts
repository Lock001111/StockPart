import type {
  CustomLocationRule,
  CustomLocationSegment,
  ParsedLocation,
  SparePart,
} from '../types';

export function normalizeDashes(input: string): string {
  return (input || '').replace(/[\u2012\u2013\u2014\u2015\u2212]/g, '-');
}

export function normalizeKode(raw: string): string {
  return normalizeDashes(raw).replace(/\s+/g, ' ').trim();
}

export interface CodeFormatValidation {
  valid: boolean;
  reason?: string;
}

/**
 * Validates sparepart code formats strictly:
 * - Standard numeric: "100 -100101" (3 digits - 6 digits)
 * - Letter-prefixed subkode: "E-401.001" (1-3 letters - 3 digits . 3 digits)
 */
export function isValidPartCodeFormat(kodeRaw: string): CodeFormatValidation {
  const cleaned = normalizeDashes(kodeRaw || '').trim();
  if (!cleaned) {
    return { valid: false, reason: 'Kode kosong' };
  }
  // Valid standard numeric format: 3 digits + optional spaces + '-' + optional spaces + 6 digits
  if (/^\d{3}\s*-\s*\d{6}$/.test(cleaned)) {
    return { valid: true };
  }
  // Valid letter-prefixed subkode format: 1-3 letters + '-' + 3 digits + '.' + 3 digits
  if (/^[A-Za-z]{1,3}\s*-\s*\d{3}\.\d{3}$/.test(cleaned)) {
    return { valid: true };
  }

  // Provide clear human-readable reason in Indonesian
  if (/^[A-Za-z]{1,3}\s*-\s*\d{3}\.\d+$/.test(cleaned)) {
    return { valid: false, reason: 'Subkode huruf harus memiliki 3 digit di belakang titik (contoh: E-401.001)' };
  }
  if (/^\d{3}\s*-\s*\d{7,}$/.test(cleaned)) {
    return { valid: false, reason: 'Lebih dari 6 digit setelah tanda "-"' };
  }
  if (/^\d{3}\s*-\s*\d{1,5}\.?$/.test(cleaned)) {
    return { valid: false, reason: 'Kurang dari 6 digit setelah tanda "-"' };
  }
  if (/^\d{3}\s+\d{6}$/.test(cleaned)) {
    return { valid: false, reason: 'Tidak ada tanda "-" pemisah kode mesin & sparepart' };
  }
  if (/^\d{3}\s*\.\s*-\s*\d+/.test(cleaned)) {
    return { valid: false, reason: 'Terdapat titik berlebih sebelum tanda "-"' };
  }
  if (/^-\d+/.test(cleaned)) {
    return { valid: false, reason: 'Kode mesin depan tidak ada' };
  }
  if (/\.$/.test(cleaned)) {
    return { valid: false, reason: 'Terdapat titik di akhir kode' };
  }
  if (/^[A-Za-z\s]+$/.test(cleaned)) {
    return { valid: false, reason: 'Bukan format kode (teks pemisah / nama bagian)' };
  }
  return { valid: false, reason: 'Format tidak sesuai pola 3 digit - 6 digit atau E-401.001' };
}

/**
 * Strips the machine code prefix for display inside the "Kode" column (always 6 digits when valid):
 * - "100 -100101" -> "100101" (6 digits)
 * - "E-401.002"   -> "401002" (6 digits, dot removed)
 */
export function extractDisplayPartCode(kodeRaw: string): string {
  const cleaned = normalizeDashes(kodeRaw || '').trim();
  const mNum = cleaned.match(/^\d{3}\s*-\s*(\d{6})$/);
  if (mNum) return mNum[1];
  const mLetter = cleaned.match(/^[A-Za-z]{1,3}\s*-\s*(\d{3})\.(\d{3})$/);
  if (mLetter) return `${mLetter[1]}${mLetter[2]}`;
  // Best-effort strip if slightly malformed
  const mPartialNum = cleaned.match(/^\d{3}\s*-\s*(.+)$/);
  if (mPartialNum) return mPartialNum[1].trim();
  const mPartialLetter = cleaned.match(/^[A-Za-z]{1,3}\s*-\s*(\d+)\.(\d+)$/);
  if (mPartialLetter) return `${mPartialLetter[1]}${mPartialLetter[2]}`;
  return cleaned;
}

/**
 * Reconstructs canonical full kode from machineCode + 6-digit part code:
 * - ("100", "100101") -> "100 -100101"
 * - ("E", "401002")   -> "E-401.002"
 */
export function composeFullKode(machineCodeRaw: string, sixDigitRaw: string): string {
  const mc = normalizeDashes(machineCodeRaw || '').trim().toUpperCase();
  const digits = normalizeDashes(sixDigitRaw || '').replace(/\s+/g, '').trim();
  // If user typed a full valid code directly into the box, normalize & keep it
  if (isValidPartCodeFormat(digits).valid) {
    return normalizeKode(digits);
  }
  if (/^[A-Za-z]{1,3}$/.test(mc) && /^\d{6}$/.test(digits)) {
    return `${mc}-${digits.slice(0, 3)}.${digits.slice(3)}`;
  }
  if (/^\d{3}$/.test(mc) && /^\d{6}$/.test(digits)) {
    return `${mc} -${digits}`;
  }
  if (/^[A-Za-z]{1,3}-\d{3}$/.test(mc) && /^\d{3}$/.test(digits)) {
    return `${mc}.${digits}`;
  }
  if (/^[A-Za-z]{1,3}-\d{3}$/.test(mc) && /^\d{6}$/.test(digits)) {
    return `${mc.split('-')[0]}-${digits.slice(0, 3)}.${digits.slice(3)}`;
  }
  if (mc && digits) {
    return /^[A-Za-z]/.test(mc) ? `${mc}-${digits}` : `${mc} -${digits}`;
  }
  return digits || mc;
}

/** Returns optional sub-machine numeric prefix for letter codes, e.g. "E-401.002" -> "401" */
export function extractSubPrefix(kodeRaw: string): string | null {
  const m = normalizeDashes(kodeRaw || '').trim().match(/^[A-Za-z]{1,3}\s*-\s*(\d{3})\./);
  return m ? m[1] : null;
}

export interface ParsedMachineLink {
  machineCode: string;
  isLetterPrefixed: boolean;
  prefixLetter?: string;
}

/**
 * Links spare part codes strictly to their machine codes:
 * - Numeric format: "100 -100101" -> machineCode: "100"
 * - Letter format: "E-401.002" -> machineCode: "E" (letter only, while part code displays 401002!)
 */
export function extractMachineCode(kodeRaw: string, section?: 'SPAREPART' | 'SUBKODE'): ParsedMachineLink {
  const cleaned = normalizeDashes(kodeRaw).trim();

  // Letter-prefixed code e.g. E-401.001 -> machineCode: "E"
  const mLetter = cleaned.match(/^([A-Za-z]{1,3})\s*-\s*(\d{1,5})(?:[.\s-]|$)/);
  if (mLetter) {
    const letter = mLetter[1].toUpperCase();
    return {
      machineCode: letter,
      isLetterPrefixed: true,
      prefixLetter: letter,
    };
  }

  // Standard numeric code e.g. "100 -100101", "277 .-277224", "519 -519436"
  const mNum = cleaned.match(/^(\d{2,4})(?:\s*[.\s-]|$)/);
  if (mNum) {
    return {
      machineCode: mNum[1],
      isLetterPrefixed: false,
    };
  }

  // Fallback for malformed entries like "-242" or "HOMOMIXER"
  const mSub = cleaned.match(/^-(\d{2,4})/);
  if (mSub) {
    return {
      machineCode: mSub[1],
      isLetterPrefixed: false,
    };
  }

  if (section === 'SUBKODE' && cleaned) {
    const firstPart = cleaned.split(/[.\s/-]+/)[0];
    return {
      machineCode: firstPart.toUpperCase() || 'UMUM',
      isLetterPrefixed: /^[A-Za-z]/.test(firstPart),
      prefixLetter: /^[A-Za-z]+/.exec(firstPart)?.[0]?.toUpperCase(),
    };
  }

  return {
    machineCode: 'UMUM',
    isLetterPrefixed: false,
  };
}

/**
 * Parse Indonesian or mixed decimal stock strings ("36,63" -> 36.63, "1.230" -> 1230 or 1.23, "61\\" -> 61)
 */
export function parseSaldo(raw: string): number | null {
  const s = normalizeDashes(raw || '').replace(/[^\d.,-]/g, '').trim();
  if (!s) return null;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  let normalized = s;
  if (hasComma && hasDot) {
    // e.g. "1.234,56" -> Indonesian thousands dot, decimal comma
    normalized = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (hasComma) {
    normalized = s.replace(',', '.');
  } else if (hasDot) {
    // Check if dot is decimal ("1.00") vs thousands ("1.230")
    const parts = s.split('.');
    if (parts.length === 2 && parts[1].length === 3 && parts[0].length >= 1) {
      normalized = s.replace('.', '');
    }
  }

  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

/** Extract relocation / alias notes like "PINDAH KODE 263 -263105" or "sama dengan kode 504.053" */
export function extractRelocationNote(lokasiRaw: string): { lokasi: string; relocationNote: string } {
  const norm = normalizeDashes(lokasiRaw || '').trim();
  if (!norm) return { lokasi: '', relocationNote: '' };

  const relocRegex = /(pindah\s*kode[^/;]*|sama\s*dengan[^/;]*|ganti\s*kode[^/;]*)/i;
  const match = norm.match(relocRegex);
  if (match) {
    const relocationNote = match[0].trim();
    const cleanedLoc = norm
      .replace(relocRegex, '')
      .replace(/^[\s/|,-]+|[\s/|,-]+$/g, '')
      .trim();
    return {
      lokasi: cleanedLoc || norm,
      relocationNote,
    };
  }
  return { lokasi: norm, relocationNote: '' };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractTierFromToken(tok: string): { tier: number; label: string } | null {
  const clean = tok.trim().toUpperCase();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) {
    const n = Number.parseInt(clean, 10);
    return Number.isFinite(n) && n > 0 ? { tier: n, label: clean } : null;
  }
  if (/^[A-Z]$/.test(clean)) {
    const n = clean.charCodeAt(0) - 64;
    return n > 0 ? { tier: n, label: clean } : null;
  }
  return null;
}

interface CustomRuleMatchResult {
  rule: CustomLocationRule;
  parsed: ParsedLocation;
}

function normalizeTokenText(s: string): string {
  return normalizeDashes(s || '').replace(/\s+/g, ' ').trim();
}

function escapeLiteralWithFlexibleSpace(raw: string): string {
  const clean = normalizeTokenText(raw);
  if (!clean) return '';
  const hasTrailingDot = clean.endsWith('.');
  const core = hasTrailingDot ? clean.slice(0, -1).trim() : clean;
  const escaped = escapeRegExp(core).replace(/\s+/g, '\\s+');
  return hasTrailingDot ? `${escaped}\\.?` : escaped;
}

function getActiveTemplateSegments(segments: CustomLocationSegment[] = []): CustomLocationSegment[] {
  return segments.filter((seg) => {
    if (seg.kind === 'text') return normalizeTokenText(seg.value || '').length > 0;
    if (seg.kind === 'choice') {
      return (seg.options || []).some((o) => normalizeTokenText(o).length > 0);
    }
    return true; // number segment is always active
  });
}

function separatorPatternBetween(
  prev: CustomLocationSegment,
  curr: CustomLocationSegment,
): string {
  if (prev.kind === 'text' && /[.\-/:]$/.test(normalizeTokenText(prev.value || ''))) {
    return '[\\s.,/-]*';
  }
  if (prev.kind === 'number' && curr.kind === 'number') {
    return '[\\s.,/-]+';
  }
  if (prev.kind === 'number' || curr.kind === 'number') {
    return '[\\s.,/-]*';
  }
  return '[\\s.,/-]+';
}

function compileSegmentPattern(seg: CustomLocationSegment): string | null {
  if (seg.kind === 'text') {
    const lit = escapeLiteralWithFlexibleSpace(seg.value || '');
    return lit ? `(${lit})` : null;
  }
  if (seg.kind === 'number') {
    return '(\\d+)';
  }
  if (seg.kind === 'choice') {
    const opts = Array.from(
      new Set(
        (seg.options || [])
          .map((o) => normalizeTokenText(o))
          .filter(Boolean),
      ),
    ).sort((a, b) => b.length - a.length);
    if (opts.length === 0) return null;
    const alt = opts.map((o) => escapeLiteralWithFlexibleSpace(o)).join('|');
    return `((?:${alt}))`;
  }
  return null;
}

function findChoiceOptionIndex(options: string[], matchedRaw: string): number {
  const normMatch = normalizeTokenText(matchedRaw).replace(/\.$/, '').toLowerCase();
  for (let i = 0; i < options.length; i++) {
    const normOpt = normalizeTokenText(options[i]).replace(/\.$/, '').toLowerCase();
    if (normOpt === normMatch) return i;
  }
  return -1;
}

/**
 * Produces a human-readable syntax label from template segments, e.g.:
 * "Rak Dalam Saft + [Angka≥1 (Tingkat)] + No. + [Angka≥1 (Box)]"
 */
export function formatTemplateSyntax(segments: CustomLocationSegment[] = []): string {
  const active = getActiveTemplateSegments(segments);
  if (active.length === 0) return '(Belum ada susunan)';
  return active
    .map((seg) => {
      const optSuffix = seg.optional ? '?' : '';
      const roleLabel =
        seg.role === 'tier'
          ? 'Tingkat'
          : seg.role === 'box'
            ? 'Box'
            : seg.role === 'stack'
              ? 'Tumpuk'
              : '';
      if (seg.kind === 'text') {
        return `${normalizeTokenText(seg.value || '')}${optSuffix}`;
      }
      if (seg.kind === 'number') {
        const start = Number.isFinite(seg.startFrom) && (seg.startFrom ?? 1) >= 0 ? Math.floor(seg.startFrom!) : 1;
        const max = Number.isFinite(seg.maxValue) && (seg.maxValue ?? 0) >= start ? `-${Math.floor(seg.maxValue!)}` : '+';
        const inner = roleLabel ? `No ${start}${max} · ${roleLabel}` : `No ${start}${max}`;
        return `[${inner}]${optSuffix}`;
      }
      const opts = (seg.options || []).map((o) => normalizeTokenText(o)).filter(Boolean);
      const preview = opts.length > 3 ? `${opts.slice(0, 3).join('|')}|…` : opts.join('|');
      const inner = roleLabel ? `${preview} · ${roleLabel}` : preview;
      return `{${inner}}${optSuffix}`;
    })
    .join(' + ');
}

/**
 * Generates up to 3 realistic example location strings from template segments.
 */
export function buildTemplateSamples(segments: CustomLocationSegment[] = []): string[] {
  const active = getActiveTemplateSegments(segments);
  if (active.length === 0) return [];

  const renderVariant = (variantIdx: number, includeOptional: boolean): string => {
    const parts: string[] = [];
    for (const seg of active) {
      if (seg.optional && !includeOptional) continue;
      if (seg.kind === 'text') {
        parts.push(normalizeTokenText(seg.value || ''));
      } else if (seg.kind === 'number') {
        const start = Number.isFinite(seg.startFrom) && (seg.startFrom ?? 1) >= 0 ? Math.floor(seg.startFrom!) : 1;
        const max = Number.isFinite(seg.maxValue) && (seg.maxValue ?? 0) >= start ? Math.floor(seg.maxValue!) : start + 10;
        parts.push(String(Math.min(max, start + variantIdx)));
      } else if (seg.kind === 'choice') {
        const opts = (seg.options || []).map((o) => normalizeTokenText(o)).filter(Boolean);
        if (opts.length > 0) {
          parts.push(opts[variantIdx % opts.length]);
        }
      }
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };

  const out: string[] = [];
  const pushUnique = (s: string) => {
    if (s && !out.includes(s)) out.push(s);
  };
  pushUnique(renderVariant(0, true));
  pushUnique(renderVariant(1, true));
  if (active.some((s) => s.optional)) {
    pushUnique(renderVariant(0, false));
  } else {
    pushUnique(renderVariant(2, true));
  }
  return out.slice(0, 3);
}

/**
 * Finds the best enabled CustomLocationRule registered for a given map rackArea code.
 * Prefers template rules over legacy simple rules.
 */
export function getCustomRuleForArea(
  areaRaw: string,
  customRules: CustomLocationRule[] = [],
): CustomLocationRule | null {
  const target = (areaRaw || '').trim().toUpperCase();
  if (!target || !customRules || customRules.length === 0) return null;
  const matching = customRules.filter(
    (r) => r.enabled && r.rackArea.trim().toUpperCase() === target,
  );
  if (matching.length === 0) return null;
  const templateOne = matching.find((r) => r.mode === 'template' && (r.segments?.length || 0) > 0);
  return templateOne || matching[0];
}

/**
 * Reconstructs a human-readable location search string from a CustomLocationRule's
 * Susunan (segments) or legacy pattern, matching the original stock format rather than
 * the internal map rackArea code.
 */
export function formatCustomRuleLocationText(
  rule: CustomLocationRule,
  tier: number | null,
  box: number | null,
  stackPos?: 'atas' | 'bawah' | null,
): string | null {
  if (rule.mode === 'template') {
    const active = getActiveTemplateSegments(rule.segments || []);
    if (active.length === 0) return null;

    // First determine which segments will be emitted vs skipped
    const emitted: (string | null)[] = active.map((seg) => {
      if (seg.kind === 'text') {
        return normalizeTokenText(seg.value || '') || null;
      }
      if (seg.kind === 'number') {
        if (seg.role === 'tier') {
          return tier !== null && tier >= 0 ? String(tier) : null;
        }
        if (seg.role === 'box') {
          return box !== null && box >= 0 ? String(box) : null;
        }
        if (seg.optional) return null;
        const start =
          Number.isFinite(seg.startFrom) && (seg.startFrom ?? 1) >= 0
            ? Math.floor(seg.startFrom!)
            : 1;
        return String(start);
      }
      // choice
      const opts = (seg.options || []).map((o) => normalizeTokenText(o)).filter(Boolean);
      if (opts.length === 0) return null;
      if (seg.role === 'tier') {
        if (tier !== null && tier >= 1 && tier <= opts.length) return opts[tier - 1];
        return null;
      }
      if (seg.role === 'box') {
        if (box !== null && box >= 1 && box <= opts.length) return opts[box - 1];
        return null;
      }
      if (seg.role === 'stack') {
        if (stackPos === 'bawah') {
          return opts.find((o) => /\bbawah\b/i.test(o)) || null;
        }
        if (stackPos === 'atas') {
          return opts.find((o) => /\batas\b/i.test(o)) || null;
        }
        return null;
      }
      if (seg.optional) return null;
      return opts.length === 1 ? opts[0] : null;
    });

    // Drop connector text immediately preceding a skipped dynamic segment (e.g. "No." when box is null)
    const parts: string[] = [];
    for (let i = 0; i < active.length; i++) {
      const seg = active[i];
      const val = emitted[i];
      if (!val) continue;
      if (seg.kind === 'text' && i > 0 && i + 1 < active.length) {
        const nextSeg = active[i + 1];
        if (nextSeg.kind !== 'text' && emitted[i + 1] === null) {
          continue;
        }
      }
      // Also drop trailing connector text if every following dynamic segment was skipped
      if (seg.kind === 'text' && i > 0) {
        const hasLaterNonTextEmitted = active
          .slice(i + 1)
          .some((s, off) => s.kind !== 'text' && emitted[i + 1 + off] !== null);
        const hasLaterNonTextSkipped = active
          .slice(i + 1)
          .some((s, off) => s.kind !== 'text' && emitted[i + 1 + off] === null);
        if (!hasLaterNonTextEmitted && hasLaterNonTextSkipped) {
          continue;
        }
      }
      parts.push(val);
    }

    const joined = parts.join(' ').replace(/\s+/g, ' ').trim();
    return joined || null;
  }

  // Legacy simple rule: use first registered pattern instead of rackArea code
  const prefix = normalizeTokenText(rule.patterns?.[0] || '');
  if (!prefix) return null;
  if (tier !== null && box !== null) {
    if (rule.parseOrder === 'box-tier') {
      return `${prefix} ${box}.${tier}`;
    }
    return `${prefix} ${tier}.${box}`;
  }
  if (tier !== null) return `${prefix} ${tier}`;
  if (box !== null) return `${prefix} ${box}`;
  return prefix;
}

const VERTICAL_LABEL_RX = /^(?:atas|tengah|bawah|top|mid|middle|bottom|saft|shaf|saf|tingkat|lantai|lt)\b/i;

function isVerticalHintLabel(label: string): boolean {
  return VERTICAL_LABEL_RX.test(normalizeTokenText(label));
}

function compareMapAxisLabels(a: string, b: string): number {
  const rankVertical = (s: string) => {
    const low = s.toLowerCase();
    if (/\batas\b|\btop\b/.test(low)) return 1;
    if (/\btengah\b|\bmid\b|\bmiddle\b/.test(low)) return 2;
    if (/\bbawah\b|\bbottom\b/.test(low)) return 3;
    return 0;
  };
  const ra = rankVertical(a);
  const rb = rankVertical(b);
  if (ra > 0 && rb > 0 && ra !== rb) return rb - ra; // Bawah=1 (bottom row), Tengah=2, Atas=3 (top row)
  return a.localeCompare(b, 'id', { numeric: true });
}

export interface AreaMapAxes {
  area: string;
  tierLabels: string[];
  boxLabels: string[];
  hasTextTier: boolean;
  hasTextBox: boolean;
  /** True when the area relies on fallback text labels for tier or box */
  usesFallbackAxes: boolean;
  /** Maps a raw lokasi string to resolved 1-based tier/box coordinates for map display */
  resolveCoord: (
    rawLokasi: string,
    relocationNote?: string,
  ) => {
    tier: number | null;
    box: number | null;
    tierLabel?: string;
    boxLabel?: string;
    stackPos?: 'atas' | 'bawah' | null;
    suffix: string;
  };
}

/**
 * Derives text-based tier/box axes for a warehouse area when parts cannot be fully parsed
 * into numeric tier and box coordinates (e.g. choice labels with role='none', cabinet numbers
 * stored as label text like "Almari 5 - 5", or descriptive simple-rule suffixes).
 */
export function deriveAreaMapAxes(
  areaRaw: string,
  partsInArea: Array<{ lokasi: string; relocationNote?: string; parsed?: ParsedLocation }>,
  customRules: CustomLocationRule[] = [],
): AreaMapAxes {
  const area = (areaRaw || '').trim().toUpperCase();
  const rule = getCustomRuleForArea(area, customRules);
  const isTemplate = rule?.mode === 'template' && (rule.segments?.length || 0) > 0;

  // Check if template rule has explicit choice options for tier/box
  const explicitTierChoice = isTemplate
    ? (rule?.segments || []).find((s) => s.kind === 'choice' && s.role === 'tier')
    : undefined;
  const explicitBoxChoice = isTemplate
    ? (rule?.segments || []).find((s) => s.kind === 'choice' && s.role === 'box')
    : undefined;

  const parsedByKey = new Map<string, ParsedLocation>();
  const getParsed = (rawLokasi: string, relocationNote = '', preParsed?: ParsedLocation): ParsedLocation => {
    if (preParsed) return preParsed;
    const k = `${rawLokasi}\u0000${relocationNote}`;
    const cached = parsedByKey.get(k);
    if (cached) return cached;
    const p = parseRackLocation(rawLokasi, relocationNote, customRules);
    parsedByKey.set(k, p);
    return p;
  };

  const parsedList = partsInArea.map((p) => {
    const note = p.relocationNote || '';
    const parsed = getParsed(p.lokasi, note, p.parsed);
    return {
      raw: p.lokasi,
      note,
      parsed,
    };
  });

  const hasNumericTier =
    (isTemplate && (rule?.segments || []).some((s) => s.role === 'tier')) ||
    parsedList.some((x) => x.parsed.tier !== null);
  const hasNumericBox =
    (isTemplate && (rule?.segments || []).some((s) => s.role === 'box')) ||
    parsedList.some((x) => x.parsed.box !== null);

  // Filter out stack-only words from standard racks if this is NOT a custom rule
  if (!rule) {
    const nonStackExplicit =
      explicitTierChoice ||
      explicitBoxChoice ||
      parsedList.some((x) => x.parsed.tier === null && x.parsed.box === null);
    if (!nonStackExplicit) {
      return {
        area,
        tierLabels: [],
        boxLabels: [],
        hasTextTier: false,
        hasTextBox: false,
        usesFallbackAxes: false,
        resolveCoord: (rawLokasi, relocationNote = '') => {
          const p = getParsed(rawLokasi, relocationNote);
          return {
            tier: p.tier,
            box: p.box,
            tierLabel: p.tierLabel,
            stackPos: p.stackPos,
            suffix: p.suffix,
          };
        },
      };
    }
  }

  // Determine explicit choice labels first
  let tierLabels: string[] = explicitTierChoice
    ? (explicitTierChoice.options || []).map((o) => normalizeTokenText(o)).filter(Boolean)
    : [];
  let boxLabels: string[] = explicitBoxChoice
    ? (explicitBoxChoice.options || []).map((o) => normalizeTokenText(o)).filter(Boolean)
    : [];
  let hasTextTier = tierLabels.length > 0;
  let hasTextBox = boxLabels.length > 0;

  let tierSuffixIdx: number | null = null;
  let boxSuffixIdx: number | null = null;
  let usesFallbackAxes = false;

  const needsTierText = !hasNumericTier && !hasTextTier;
  const needsBoxText = !hasNumericBox && !hasTextBox;

  // Exclude already-captured explicit choice/tier labels from unassigned suffix tuples when template rule
  const getUnassignedTokensFromParsed = (p: ParsedLocation): string[] => {
    const s = normalizeTokenText(p.suffix);
    if (!s) return [];
    const allToks = s.split(/\s*·\s*/).map((t) => t.trim()).filter(Boolean);
    if (!isTemplate) return allToks;
    const explicitSet = new Set<string>();
    if (p.tierLabel && hasTextTier) explicitSet.add(p.tierLabel.toLowerCase());
    if (p.box !== null && hasTextBox && boxLabels[p.box - 1]) {
      explicitSet.add(boxLabels[p.box - 1].toLowerCase());
    }
    return allToks.filter((t) => !explicitSet.has(t.toLowerCase()));
  };

  const unassignedTuples = parsedList
    .map((item) => getUnassignedTokensFromParsed(item.parsed))
    .filter((toks) => toks.length > 0);

  if ((needsTierText || needsBoxText) && unassignedTuples.length > 0) {
    const maxLen = Math.max(...unassignedTuples.map((t) => t.length));
    const uniqueByIdx = (idx: number) =>
      Array.from(
        new Set(
          unassignedTuples
            .map((t) => t[idx])
            .filter((v): v is string => !!v),
        ),
      ).sort(compareMapAxisLabels);

    if (needsTierText && needsBoxText) {
      if (maxLen >= 2) {
        const col0 = uniqueByIdx(0);
        const col1 = uniqueByIdx(1);
        const col0Vert = col0.some(isVerticalHintLabel);
        const col1Vert = col1.some(isVerticalHintLabel);
        if (col0Vert && !col1Vert) {
          tierSuffixIdx = 0;
          boxSuffixIdx = 1;
        } else {
          boxSuffixIdx = 0;
          tierSuffixIdx = 1;
        }
        tierLabels = uniqueByIdx(tierSuffixIdx);
        boxLabels = uniqueByIdx(boxSuffixIdx);
        hasTextTier = tierLabels.length > 0;
        hasTextBox = boxLabels.length > 0;
        usesFallbackAxes = hasTextTier || hasTextBox;
      } else {
        const single = uniqueByIdx(0);
        const vert = single.some(isVerticalHintLabel);
        if (vert || single.length > 5) {
          tierSuffixIdx = 0;
          tierLabels = single;
          hasTextTier = tierLabels.length > 0;
        } else {
          boxSuffixIdx = 0;
          boxLabels = single;
          hasTextBox = boxLabels.length > 0;
        }
        usesFallbackAxes = hasTextTier || hasTextBox;
      }
    } else if (needsBoxText) {
      const col0 = uniqueByIdx(0);
      if (col0.length > 0) {
        boxSuffixIdx = 0;
        boxLabels = col0;
        hasTextBox = true;
        usesFallbackAxes = true;
      }
    } else if (needsTierText) {
      const col0 = uniqueByIdx(0);
      if (col0.length > 0) {
        tierSuffixIdx = 0;
        tierLabels = col0;
        hasTextTier = true;
        usesFallbackAxes = true;
      }
    }
  }

  // If a custom area still has box values (e.g. Laci Baut 4) but no tier labels at all,
  // place them on a single virtual tier row so every item appears on the map grid.
  const forceSingleTierRow =
    !!rule && !hasNumericTier && !hasTextTier && (hasNumericBox || hasTextBox);
  if (forceSingleTierRow) {
    tierLabels = ['1'];
    usesFallbackAxes = true;
  }

  // Lookup maps (case-insensitive)
  const tierIdxMap = new Map<string, number>();
  tierLabels.forEach((lbl, i) => tierIdxMap.set(lbl.toLowerCase(), i + 1));
  const boxIdxMap = new Map<string, number>();
  boxLabels.forEach((lbl, i) => boxIdxMap.set(lbl.toLowerCase(), i + 1));

  return {
    area,
    tierLabels,
    boxLabels,
    hasTextTier,
    hasTextBox,
    usesFallbackAxes,
    resolveCoord: (rawLokasi, relocationNote = '') => {
      const p = getParsed(rawLokasi, relocationNote);
      let tier = p.tier;
      let box = p.box;
      let tierLabel = p.tierLabel;
      let boxLabel: string | undefined =
        box !== null && hasTextBox && box >= 1 && box <= boxLabels.length
          ? boxLabels[box - 1]
          : undefined;

      const toks =
        (tier === null && tierSuffixIdx !== null) || (box === null && boxSuffixIdx !== null)
          ? getUnassignedTokensFromParsed(p)
          : [];

      if (tier === null && tierSuffixIdx !== null && toks[tierSuffixIdx]) {
        const idx = tierIdxMap.get(toks[tierSuffixIdx].toLowerCase());
        if (idx) {
          tier = idx;
          tierLabel = tierLabels[idx - 1];
        }
      }
      if (box === null && boxSuffixIdx !== null && toks[boxSuffixIdx]) {
        const idx = boxIdxMap.get(toks[boxSuffixIdx].toLowerCase());
        if (idx) {
          box = idx;
          boxLabel = boxLabels[idx - 1];
        }
      }
      if (tier === null && forceSingleTierRow && (box !== null || !hasNumericBox)) {
        tier = 1;
        tierLabel = tierLabels[0];
      }
      if (box === null && !hasNumericBox && !hasTextBox && tier !== null && rule) {
        // Keep full-tier behavior for custom tier-only racks unless box text was found
      }

      return {
        tier,
        box,
        tierLabel,
        boxLabel,
        stackPos: p.stackPos,
        suffix: p.suffix,
      };
    },
  };
}

interface CompiledTemplateRule {
  rule: CustomLocationRule;
  rx: RegExp;
  groupSegs: Array<{
    seg: CustomLocationSegment;
    cleanOpts: string[];
    minVal: number;
    maxVal: number | null;
  }>;
}

interface CompiledSimpleCandidate {
  rule: CustomLocationRule;
  pat: string;
  lowerPat: string;
  rxPrefix: RegExp | null;
  rxBoundary: RegExp | null;
  rxRemove: RegExp | null;
}

interface CompiledRulesCache {
  signature: string;
  templateRules: CompiledTemplateRule[];
  simpleCandidates: CompiledSimpleCandidate[];
  parseCache: Map<string, ParsedLocation>;
}

const CUSTOM_RULES_CACHE = new WeakMap<CustomLocationRule[], CompiledRulesCache>();
const EMPTY_RULES_FALLBACK_CACHE: CompiledRulesCache = {
  signature: '',
  templateRules: [],
  simpleCandidates: [],
  parseCache: new Map<string, ParsedLocation>(),
};
const MAX_PARSE_CACHE_SIZE = 25000;

function computeRulesSignature(customRules: CustomLocationRule[]): string {
  if (customRules.length === 0) return '';
  let sig = String(customRules.length);
  for (let i = 0; i < customRules.length; i++) {
    const r = customRules[i];
    sig += `|${r.id}:${r.enabled ? 1 : 0}:${r.mode || 'simple'}:${r.rackArea}:${r.matchType}:${r.parseOrder || ''}:${r.defaultBox || ''}:${r.defaultTier || ''}:${(r.patterns || []).join(',')}`;
    if (r.segments && r.segments.length > 0) {
      sig += `#${r.segments
        .map((s) => `${s.kind}:${s.value || ''}:${s.startFrom ?? ''}:${s.maxValue ?? ''}:${(s.options || []).join('/')}:${s.role || ''}:${s.optional ? 1 : 0}`)
        .join(';')}`;
    }
  }
  return sig;
}

function compileTemplateRule(rule: CustomLocationRule): CompiledTemplateRule | null {
  if (!rule.enabled || rule.mode !== 'template') return null;
  const active = getActiveTemplateSegments(rule.segments || []);
  if (active.length === 0) return null;

  let pattern = '^';
  const groupSegs: CompiledTemplateRule['groupSegs'] = [];

  for (let i = 0; i < active.length; i++) {
    const seg = active[i];
    const compiled = compileSegmentPattern(seg);
    if (!compiled) continue;

    if (i === 0) {
      if (seg.optional) {
        pattern += `(?:${compiled}[\\s.,/-]*)?`;
      } else {
        pattern += compiled;
      }
    } else {
      const prev = active[i - 1];
      const sep = separatorPatternBetween(prev, seg);
      if (seg.optional) {
        pattern += `(?:${sep}${compiled})?`;
      } else {
        pattern += `${sep}${compiled}`;
      }
    }
    const minVal =
      Number.isFinite(seg.startFrom) && (seg.startFrom ?? 1) >= 0
        ? Math.floor(seg.startFrom!)
        : 1;
    const maxVal =
      Number.isFinite(seg.maxValue) && (seg.maxValue ?? 0) >= minVal
        ? Math.floor(seg.maxValue!)
        : null;
    const cleanOpts =
      seg.kind === 'choice'
        ? (seg.options || []).map((o) => normalizeTokenText(o)).filter(Boolean)
        : [];
    groupSegs.push({ seg, cleanOpts, minVal, maxVal });
  }
  pattern += '$';

  try {
    return { rule, rx: new RegExp(pattern, 'i'), groupSegs };
  } catch {
    return null;
  }
}

function getCompiledRulesCache(customRules: CustomLocationRule[] = []): CompiledRulesCache {
  if (!customRules || customRules.length === 0) {
    return EMPTY_RULES_FALLBACK_CACHE;
  }
  const existing = CUSTOM_RULES_CACHE.get(customRules);
  const sig = computeRulesSignature(customRules);
  if (existing && existing.signature === sig) {
    return existing;
  }

  const templateRules: CompiledTemplateRule[] = customRules
    .filter((r) => r.enabled && r.mode === 'template')
    .sort((a, b) => {
      const sa = getTemplateSpecificityScore(a);
      const sb = getTemplateSpecificityScore(b);
      return sb[0] - sa[0] || sb[1] - sa[1] || sb[2] - sa[2];
    })
    .map(compileTemplateRule)
    .filter((x): x is CompiledTemplateRule => x !== null);

  const rawCandidates: { rule: CustomLocationRule; pat: string }[] = [];
  for (const r of customRules) {
    if (!r.enabled || r.mode === 'template') continue;
    for (const p of r.patterns || []) {
      const cp = normalizeDashes(p || '').replace(/\s+/g, ' ').trim();
      if (cp) rawCandidates.push({ rule: r, pat: cp });
    }
  }
  rawCandidates.sort((a, b) => b.pat.length - a.pat.length);

  const simpleCandidates: CompiledSimpleCandidate[] = rawCandidates.map(({ rule, pat }) => {
    const lowerPat = pat.toLowerCase();
    if (rule.matchType === 'prefix') {
      const patCleanDot = pat.replace(/\.$/, '');
      const rxPrefix = pat.endsWith('.')
        ? new RegExp(`^${escapeRegExp(patCleanDot)}\\.?\\s*(.*)$`, 'i')
        : new RegExp(`^${escapeRegExp(pat)}(?=$|[\\s.\\-/])(.*)$`, 'i');
      return { rule, pat, lowerPat, rxPrefix, rxBoundary: null, rxRemove: null };
    }
    const rxBoundary = new RegExp(
      `(?:^|[\\s./-])${escapeRegExp(pat)}(?=$|[\\s./,-])`,
      'i',
    );
    const rxRemove = new RegExp(escapeRegExp(pat), 'i');
    return { rule, pat, lowerPat, rxPrefix: null, rxBoundary, rxRemove };
  });

  const built: CompiledRulesCache = {
    signature: sig,
    templateRules,
    simpleCandidates,
    parseCache: new Map<string, ParsedLocation>(),
  };
  CUSTOM_RULES_CACHE.set(customRules, built);
  return built;
}

function execCompiledTemplateRule(
  norm: string,
  compiled: CompiledTemplateRule,
  relocationNote = '',
): CustomRuleMatchResult | null {
  const { rule, rx, groupSegs } = compiled;
  const m = norm.match(rx);
  if (!m) return null;

  let box: number | null = null;
  let tier: number | null = null;
  let tierLabel: string | undefined;
  let stackPos: 'atas' | 'bawah' | null = null;
  const extraLabels: string[] = [];
  let hasTierRole = false;
  let hasBoxRole = false;

  for (let i = 0; i < groupSegs.length; i++) {
    const { seg, cleanOpts, minVal, maxVal } = groupSegs[i];
    const captured = m[i + 1];
    if (captured === undefined || captured === '') continue;

    if (seg.role === 'tier') hasTierRole = true;
    if (seg.role === 'box') hasBoxRole = true;

    if (seg.kind === 'number') {
      const n = Number.parseInt(captured, 10);
      if (!Number.isFinite(n)) return null;
      if (n < minVal) return null;
      if (maxVal !== null && n > maxVal) return null;
      if (seg.role === 'tier') {
        tier = n;
        tierLabel = String(n);
      } else if (seg.role === 'box') {
        box = n;
      } else {
        extraLabels.push(String(n));
      }
    } else if (seg.kind === 'choice') {
      const idx = findChoiceOptionIndex(cleanOpts, captured);
      if (idx < 0) return null;
      const displayLabel = cleanOpts[idx];
      if (seg.role === 'tier') {
        tier = idx + 1;
        tierLabel = displayLabel;
        extraLabels.push(displayLabel);
      } else if (seg.role === 'box') {
        box = idx + 1;
        extraLabels.push(displayLabel);
      } else if (seg.role === 'stack') {
        if (/\bbawah\b/i.test(displayLabel)) stackPos = 'bawah';
        else if (/\batas\b/i.test(displayLabel)) stackPos = 'atas';
        extraLabels.push(displayLabel);
      } else {
        extraLabels.push(displayLabel);
      }
    }
  }

  if (box === null && !hasBoxRole && rule.defaultBox && rule.defaultBox > 0) {
    box = rule.defaultBox;
  }
  if (tier === null && !hasTierRole && rule.defaultTier && rule.defaultTier > 0) {
    tier = rule.defaultTier;
    tierLabel = String(rule.defaultTier);
  }
  // If user marked a box/tier role as optional and it was omitted, allow fallback default only if explicitly set
  if (box === null && hasBoxRole && rule.defaultBox && rule.defaultBox > 0) {
    box = rule.defaultBox;
  }
  if (tier === null && hasTierRole && rule.defaultTier && rule.defaultTier > 0) {
    tier = rule.defaultTier;
    tierLabel = String(rule.defaultTier);
  }

  return {
    rule,
    parsed: {
      raw: norm,
      area: rule.rackArea.trim().toUpperCase(),
      box,
      tier,
      tierLabel,
      isFullTier: box === null && tier !== null,
      stackPos,
      subSlot: null,
      suffix: extraLabels.join(' · '),
      relocationNote,
    },
  };
}

/**
 * Matches a normalized location string against a single template-mode CustomLocationRule.
 */
export function matchTemplateLocationRule(
  rawLoc: string,
  rule: CustomLocationRule,
  relocationNote = '',
): CustomRuleMatchResult | null {
  if (!rule.enabled || rule.mode !== 'template') return null;
  const norm = normalizeTokenText(rawLoc);
  if (!norm) return null;
  const compiled = compileTemplateRule(rule);
  if (!compiled) return null;
  return execCompiledTemplateRule(norm, compiled, relocationNote);
}

function getTemplateSpecificityScore(rule: CustomLocationRule): [number, number, number] {
  const active = getActiveTemplateSegments(rule.segments || []);
  const reqCount = active.filter((s) => !s.optional).length;
  const textLen = active
    .filter((s) => s.kind === 'text')
    .reduce((sum, s) => sum + normalizeTokenText(s.value || '').length, 0);
  return [reqCount, active.length, textLen];
}

/**
 * Matches a normalized location string against enabled CustomLocationRule entries.
 * Template rules (flexible token sequence builder) are checked first by specificity,
 * followed by legacy simple pattern rules (longest pattern wins).
 * Uses pre-compiled regexes cached per rules list for fast large-inventory scans.
 */
export function matchCustomLocationRule(
  rawLoc: string,
  customRules: CustomLocationRule[] = [],
  relocationNote = '',
  modeFilter?: 'all' | 'template' | 'simple',
): CustomRuleMatchResult | null {
  const norm = normalizeTokenText(rawLoc);
  if (!norm || !customRules || customRules.length === 0) return null;

  const cache = getCompiledRulesCache(customRules);

  // 1. Template rules (pre-sorted by specificity)
  if (modeFilter !== 'simple') {
    for (let i = 0; i < cache.templateRules.length; i++) {
      const hit = execCompiledTemplateRule(norm, cache.templateRules[i], relocationNote);
      if (hit) return hit;
    }
  }

  if (modeFilter === 'template') return null;

  // 2. Legacy simple (rule, pattern) candidates (pre-sorted by descending pattern length)
  const lowerNorm = norm.toLowerCase();
  for (let i = 0; i < cache.simpleCandidates.length; i++) {
    const { rule, lowerPat, rxPrefix, rxBoundary, rxRemove } = cache.simpleCandidates[i];
    let matched = false;
    let remainder = '';

    if (rxPrefix) {
      const m = norm.match(rxPrefix);
      if (m) {
        matched = true;
        remainder = (m[1] || '').trim();
      }
    } else if (rxBoundary) {
      const m = norm.match(rxBoundary);
      if (m) {
        matched = true;
        remainder = norm.replace(rxBoundary, ' ').replace(/\s+/g, ' ').trim();
      } else if (lowerPat.length >= 4 && lowerNorm.includes(lowerPat) && rxRemove) {
        matched = true;
        remainder = norm.replace(rxRemove, ' ').replace(/\s+/g, ' ').trim();
      }
    }

    if (!matched) continue;

    let box: number | null = null;
    let tier: number | null = null;
    let tierLabel: string | undefined;
    let subSlot: number | null = null;
    let work = remainder;

    // 1. Named explicit tokens: Saft / Saf / Tingkat -> tier; Kotak / Kardus / No -> box
    const saftMatch = work.match(/\b(?:saft|shaf|saf|tingkat)\s*[:.]?\s*([A-Z]|\d+)\b/i);
    if (saftMatch) {
      const t = extractTierFromToken(saftMatch[1]);
      if (t) {
        tier = t.tier;
        tierLabel = t.label;
      }
      work = work.replace(saftMatch[0], ' ').trim();
    }

    const boxKwMatch = work.match(/\b(?:kotak|kardus|no\.?)\s*[:.]?\s*(\d+)\b/i);
    if (boxKwMatch) {
      const b = Number.parseInt(boxKwMatch[1], 10);
      if (Number.isFinite(b) && b > 0) box = b;
      work = work.replace(boxKwMatch[0], ' ').trim();
    }

    // 2. Dotted or hyphenated numeric coordinates in remainder
    const order = rule.parseOrder || 'auto';
    // e.g. ".2 - 5" or ".2 - 5.1"
    const mDotDash = work.match(/^\.?\s*(\d+)\s*-\s*(\d+)(?:\.(\d+))?(.*)$/);
    // e.g. "- B.1" or "- 1.5" or "- C"
    const mDashDot = work.match(/^-\s*([A-Z]|\d+)(?:\s*\.\s*(\d+))?(.*)$/i);
    // e.g. "2.3"
    const mPlainDot = work.match(/^(\d+|[A-Z])\s*\.\s*(\d+)(.*)$/i);
    // e.g. single leading/standalone number "2"
    const mSingleNum = work.match(/^[-.]?\s*(\d+)\b(.*)$/);

    if (mDotDash && work.startsWith('.')) {
      const n1 = Number.parseInt(mDotDash[1], 10);
      const n2 = Number.parseInt(mDotDash[2], 10);
      if (order === 'tier-box') {
        tier = tier ?? n1;
        tierLabel = tierLabel ?? String(n1);
        box = box ?? n2;
      } else {
        box = box ?? n1;
        tier = tier ?? n2;
        tierLabel = tierLabel ?? String(n2);
      }
      if (mDotDash[3]) subSlot = Number.parseInt(mDotDash[3], 10);
      work = (mDotDash[4] || '').trim();
    } else if (mDashDot) {
      const tok1 = extractTierFromToken(mDashDot[1]);
      const tok2 = mDashDot[2] ? Number.parseInt(mDashDot[2], 10) : null;
      if (tok1 && tok2 !== null) {
        if (order === 'box-tier' && /^\d+$/.test(mDashDot[1])) {
          box = box ?? tok1.tier;
          tier = tier ?? tok2;
          tierLabel = tierLabel ?? String(tok2);
        } else {
          tier = tier ?? tok1.tier;
          tierLabel = tierLabel ?? tok1.label;
          box = box ?? tok2;
        }
      } else if (tok1) {
        tier = tier ?? tok1.tier;
        tierLabel = tierLabel ?? tok1.label;
      }
      work = (mDashDot[3] || '').trim();
    } else if (mDotDash) {
      const n1 = Number.parseInt(mDotDash[1], 10);
      const n2 = Number.parseInt(mDotDash[2], 10);
      if (order === 'tier-box') {
        tier = tier ?? n1;
        tierLabel = tierLabel ?? String(n1);
        box = box ?? n2;
      } else {
        box = box ?? n1;
        tier = tier ?? n2;
        tierLabel = tierLabel ?? String(n2);
      }
      if (mDotDash[3]) subSlot = Number.parseInt(mDotDash[3], 10);
      work = (mDotDash[4] || '').trim();
    } else if (mPlainDot) {
      const tok1 = extractTierFromToken(mPlainDot[1]);
      const n2 = Number.parseInt(mPlainDot[2], 10);
      if (tok1) {
        if (order === 'box-tier' && /^\d+$/.test(mPlainDot[1])) {
          box = box ?? tok1.tier;
          tier = tier ?? n2;
          tierLabel = tierLabel ?? String(n2);
        } else {
          tier = tier ?? tok1.tier;
          tierLabel = tierLabel ?? tok1.label;
          box = box ?? n2;
        }
      }
      work = (mPlainDot[3] || '').trim();
    } else if (mSingleNum) {
      const n = Number.parseInt(mSingleNum[1], 10);
      if (Number.isFinite(n) && n > 0) {
        if (tier === null) {
          tier = n;
          tierLabel = String(n);
        } else if (box === null) {
          box = n;
        }
      }
      work = (mSingleNum[2] || '').trim();
    }

    if (box === null && rule.defaultBox && rule.defaultBox > 0) {
      box = rule.defaultBox;
    }
    if (tier === null && rule.defaultTier && rule.defaultTier > 0) {
      tier = rule.defaultTier;
      tierLabel = String(rule.defaultTier);
    }

    const suffix = work.replace(/^[\s.,/-]+|[\s.,/-]+$/g, '').trim();
    return {
      rule,
      parsed: {
        raw: norm,
        area: rule.rackArea.trim().toUpperCase(),
        box,
        tier,
        tierLabel,
        subSlot,
        suffix,
        relocationNote,
      },
    };
  }

  return null;
}

const ROMAN_OR_LETTER_AREA = '(X{1,2}I{0,2}|IX|VIII|VII|VI|IV|V|III|II|I|[A-Z])';
const P1_RACK_REGEX = new RegExp(
  `^(?:RAK\\s+)?${ROMAN_OR_LETTER_AREA}(?:\\.\\s*|\\s*(?=\\d))(\\d+)\\s*-\\s*(\\d+)(?:\\s*\\.\\s*(\\d+))?\\.?\\s*(.*)$`,
  'i',
);
const P2_RACK_REGEX = new RegExp(
  `^(?:RAK\\s+)?${ROMAN_OR_LETTER_AREA}\\s*-\\s*([A-Z]|\\d+)(?=$|[\\s.])(?:(?:\\s*\\.\\s*|\\s+)(\\d+))?\\.?\\s*(.*)$`,
  'i',
);
const P3_RACK_REGEX = new RegExp(
  `^(?:RAK\\s+)?${ROMAN_OR_LETTER_AREA}(?:\\.(\\d+))?(?=$|[\\s.\\-])(.*)$`,
  'i',
);

function extractStackPos(suffix: string): 'atas' | 'bawah' | null {
  if (!suffix) return null;
  if (/\bbawah\b/i.test(suffix)) return 'bawah';
  if (/\batas\b/i.test(suffix)) return 'atas';
  return null;
}

/**
 * Parse warehouse rack location strings accurately:
 * - "A.1 - 3.4"       -> area: "A.1" (group A, rack 1), tier: 3, box: 4, isFullTier: false
 * - "A.1 - 5"         -> area: "A.1" (group A, rack 1), tier: 5, box: null, isFullTier: true (spans full tier row)
 * - "E.1 - 3.1 Bawah" -> area: "E.1" (group E, rack 1), tier: 3, box: 1, stackPos: 'bawah' (2 stacked boxes in same tier)
 * - "VIII - B.1"      -> area: "VIII", tier: 2 (B), box: 1, isFullTier: false
 * - "IX - 2.2"        -> area: "IX", tier: 2, box: 2, isFullTier: false
 * Plus any registered user CustomLocationRule entries.
 * Memoized per customRules list for fast map & settings rendering.
 */
export function parseRackLocation(
  rawLoc: string,
  relocationNote = '',
  customRules: CustomLocationRule[] = [],
): ParsedLocation {
  const norm = normalizeDashes(rawLoc || '').trim();
  const base: ParsedLocation = {
    raw: norm,
    area: null,
    group: null,
    rackNumber: null,
    box: null,
    tier: null,
    isFullTier: false,
    stackPos: null,
    subSlot: null,
    suffix: '',
    relocationNote,
  };
  if (!norm) return base;

  const cache = getCompiledRulesCache(customRules);
  const cacheKey = `${norm}\u0000${relocationNote}`;
  const cached = cache.parseCache.get(cacheKey);
  if (cached) return cached;

  const store = (res: ParsedLocation): ParsedLocation => {
    if (cache.parseCache.size >= MAX_PARSE_CACHE_SIZE) {
      cache.parseCache.clear();
    }
    cache.parseCache.set(cacheKey, res);
    return res;
  };

  // Explicit user-defined template format rules take priority over generic built-in regexes
  if (cache.templateRules.length > 0) {
    const templateHit = matchCustomLocationRule(norm, customRules, relocationNote, 'template');
    if (templateHit) {
      return store(templateHit.parsed);
    }
  }

  // Pattern 1: GROUP.RACK - TIER(.BOX)?( Suffix)?
  const m1 = norm.match(P1_RACK_REGEX);
  if (m1) {
    const grp = m1[1].toUpperCase();
    const rackNum = Number.parseInt(m1[2], 10);
    const tierNum = Number.parseInt(m1[3], 10);
    const boxNum = m1[4] ? Number.parseInt(m1[4], 10) : null;
    const suf = (m1[5] || '').trim();
    return store({
      raw: norm,
      area: `${grp}.${rackNum}`,
      group: grp,
      rackNumber: rackNum,
      box: boxNum,
      tier: tierNum,
      tierLabel: m1[3],
      isFullTier: boxNum === null && Number.isFinite(tierNum),
      stackPos: extractStackPos(suf),
      subSlot: null,
      suffix: suf,
      relocationNote,
    });
  }

  // Pattern 2: Hyphen-first rack format "AREA - TIER(.BOX)?" (Roman or single-letter rack, e.g. "VIII - B.1", "IX - 2.2", "VI - D")
  const m2 = norm.match(P2_RACK_REGEX);
  if (m2) {
    const rawTier = m2[2].toUpperCase();
    const tierNum = /^\d+$/.test(rawTier)
      ? Number.parseInt(rawTier, 10)
      : rawTier.charCodeAt(0) - 64; // A=1, B=2, C=3, ...
    const boxNum = m2[3] ? Number.parseInt(m2[3], 10) : null;
    const extraSuffix = (m2[4] || '').trim();
    const areaCode = m2[1].toUpperCase();
    return store({
      raw: norm,
      area: areaCode,
      group: areaCode,
      rackNumber: null,
      box: boxNum,
      tier: Number.isFinite(tierNum) && tierNum > 0 ? tierNum : null,
      tierLabel: rawTier,
      isFullTier: boxNum === null && Number.isFinite(tierNum) && tierNum > 0,
      stackPos: extractStackPos(extraSuffix),
      subSlot: null,
      suffix: extraSuffix,
      relocationNote,
    });
  }

  // Registered legacy simple Custom Location Formats (e.g. "Almari Coklat", "Almari Kaca", "AL - 1.5", "Almari 7 - 2")
  if (cache.simpleCandidates.length > 0) {
    const customHit = matchCustomLocationRule(norm, customRules, relocationNote, 'simple');
    if (customHit) {
      return store({
        ...customHit.parsed,
        isFullTier: customHit.parsed.box === null && customHit.parsed.tier !== null,
        stackPos: extractStackPos(customHit.parsed.suffix),
      });
    }
  }

  // Pattern 3: Prefix only like "A.1" (Kelompok A Rak 1), "C", or "VIII" (with strict boundary)
  const m3 = norm.match(P3_RACK_REGEX);
  if (m3) {
    const grp = m3[1].toUpperCase();
    const rackNum = m3[2] ? Number.parseInt(m3[2], 10) : null;
    const suf = (m3[3] || '').replace(/^\s*-\s*/, '').trim();
    return store({
      raw: norm,
      area: rackNum !== null ? `${grp}.${rackNum}` : grp,
      group: grp,
      rackNumber: rackNum,
      box: null,
      tier: null,
      isFullTier: false,
      stackPos: extractStackPos(suf),
      subSlot: null,
      suffix: suf,
      relocationNote,
    });
  }

  return store(base);
}

export interface LocationFormatValidation {
  valid: boolean;
  isEmpty?: boolean;
  reason?: string;
  suggested?: string;
  matchedRuleName?: string;
}

/**
 * Validates whether a warehouse location follows standard rack formats:
 * - Format 1: GROUP.RACK - TIER(.BOX)?( Suffix)?  (e.g. "A.1 - 3.4", "A.1 - 5" tanpa box, "E.1 - 3.1 Bawah")
 * - Format 2: AREA - TIER.BOX( Suffix)?           (e.g. "VIII - B.1", "IX - 2.2", "IV - D.1 Bawah")
 * Or matches any registered CustomLocationRule.
 */
export function isValidLocationFormat(
  lokasiRaw: string,
  customRules: CustomLocationRule[] = [],
): LocationFormatValidation {
  const { lokasi } = extractRelocationNote(lokasiRaw || '');
  const cleaned = normalizeDashes(lokasi).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { valid: false, isEmpty: true, reason: 'Lokasi kosong' };
  }

  // Exact valid Pattern 1: GROUP.RACK - TIER(.BOX)?( Suffix)? (or GROUP.RACK-TIER(.BOX)?)
  const validP1 = new RegExp(
    `^${ROMAN_OR_LETTER_AREA}\\.\\d+(?:\\s-\\s|-)\\d+(?:\\.\\d+)?(?:\\s+.+)?$`,
    'i',
  );
  if (validP1.test(cleaned)) {
    return { valid: true };
  }

  // Exact valid Pattern 2: AREA - TIER.BOX( Suffix)? (or AREA-TIER.BOX)
  const validP2 = new RegExp(
    `^${ROMAN_OR_LETTER_AREA}(?:\\s-\\s|-)(?:[A-Z]|\\d+)\\.\\d+(?:\\s+.+)?$`,
    'i',
  );
  if (validP2.test(cleaned)) {
    return { valid: true };
  }

  // Registered Custom Location Rules
  if (customRules && customRules.length > 0) {
    const customHit = matchCustomLocationRule(cleaned, customRules);
    if (customHit) {
      return { valid: true, matchedRuleName: customHit.rule.name };
    }
  }

  // 1. Starts with redundant "RAK " prefix + valid/recoverable pattern (e.g. "RAK VIII - C.2", "RAK A.1 - 3.4")
  const hasRakPrefix = /^RAK\s+/i.test(cleaned);
  const withoutRak = cleaned.replace(/^RAK\s+/i, '').trim();

  // Check recoverable Pattern 1 (missing dot after group, stray space around '.' or '-', or redundant RAK prefix)
  const recP1 = new RegExp(
    `^${ROMAN_OR_LETTER_AREA}(?:\\.\\s*|\\s*(?=\\d))(\\d+)\\s*-\\s*(\\d+)(?:\\s*\\.\\s*(\\d+))?(?:\\s+(.*))?$`,
    'i',
  );
  const mRec1 = withoutRak.match(recP1);
  if (mRec1) {
    const grp = mRec1[1].toUpperCase();
    const rackNum = mRec1[2];
    const tier = mRec1[3];
    const box = mRec1[4];
    const suf = (mRec1[5] || '').trim();
    const tierPart = box ? `${tier}.${box}` : tier;
    const suggested = `${grp}.${rackNum} - ${tierPart}${suf ? ` ${suf}` : ''}`;
    if (hasRakPrefix) {
      return {
        valid: false,
        reason: 'Diawali kata "RAK " yang tidak diperlukan — cukup tulis kode rak langsung',
        suggested,
      };
    }
    if (!new RegExp(`^${ROMAN_OR_LETTER_AREA}\\.`, 'i').test(withoutRak)) {
      return {
        valid: false,
        reason: 'Kurang tanda titik "." antara kelompok rak dan nomor rak (contoh: A.1 - 3.4)',
        suggested,
      };
    }
    return {
      valid: false,
      reason: 'Spasi di sekitar tanda "-" atau "." tidak konsisten',
      suggested,
    };
  }

  // Check recoverable Pattern 2 (missing dot / stray space between tier and box, or redundant RAK prefix)
  const recP2 = new RegExp(
    `^${ROMAN_OR_LETTER_AREA}\\s*-\\s*([A-Z]|\\d+)(?:\\s*\\.\\s*|\\s+)(\\d+)\\.?\\s*(.*)$`,
    'i',
  );
  const mRec2 = withoutRak.match(recP2);
  if (mRec2) {
    const area = mRec2[1].toUpperCase();
    const tierTok = mRec2[2].toUpperCase();
    const box = mRec2[3];
    const suf = (mRec2[4] || '').trim();
    const suggested = `${area} - ${tierTok}.${box}${suf ? ` ${suf}` : ''}`;
    if (hasRakPrefix) {
      return {
        valid: false,
        reason: 'Diawali kata "RAK " yang tidak diperlukan — cukup tulis kode rak langsung',
        suggested,
      };
    }
    return {
      valid: false,
      reason: 'Pemisah tingkat dan box harus memakai titik "." tanpa spasi (contoh: VIII - B.1)',
      suggested,
    };
  }

  // Check hyphen-first inconsistent dash spacing even with dot present (e.g. "VIII -B.1")
  const recP2Dash = new RegExp(
    `^${ROMAN_OR_LETTER_AREA}\\s*-\\s*([A-Z]|\\d+)\\.(\\d+)\\s*(.*)$`,
    'i',
  );
  const mRec2Dash = withoutRak.match(recP2Dash);
  if (mRec2Dash) {
    const suggested = `${mRec2Dash[1].toUpperCase()} - ${mRec2Dash[2].toUpperCase()}.${mRec2Dash[3]}${mRec2Dash[4]?.trim() ? ` ${mRec2Dash[4].trim()}` : ''}`;
    return {
      valid: false,
      reason: hasRakPrefix
        ? 'Diawali kata "RAK " yang tidak diperlukan — cukup tulis kode rak langsung'
        : 'Spasi di sekitar tanda "-" tidak konsisten',
      suggested,
    };
  }

  // Check incomplete AREA - TIER missing box (e.g. "VI - D", "IX - 2")
  const incompleteP2 = new RegExp(
    `^${ROMAN_OR_LETTER_AREA}\\s*-\\s*([A-Z]|\\d+)$`,
    'i',
  );
  if (incompleteP2.test(withoutRak)) {
    return {
      valid: false,
      reason: 'Nomor box belum dicantumkan setelah tingkat (contoh: VI - D.1)',
    };
  }

  // Check incomplete GROUP.RACK missing tier (e.g. "A.1", "C.3")
  const incompleteRackOnly = new RegExp(`^${ROMAN_OR_LETTER_AREA}\\.\\d+$`, 'i');
  if (incompleteRackOnly.test(withoutRak)) {
    return {
      valid: false,
      reason: 'Nomor tingkat belum dicantumkan setelah nomor rak (contoh: A.1 - 3.4 atau A.1 - 5)',
    };
  }

  // Check single rack code only (e.g. "A", "VIII")
  const singleArea = new RegExp(`^${ROMAN_OR_LETTER_AREA}$`, 'i');
  if (singleArea.test(withoutRak)) {
    return {
      valid: false,
      reason: 'Hanya kode kelompok rak tanpa nomor rak, tingkat, dan box',
    };
  }

  return {
    valid: false,
    reason: 'Penulisan deskriptif / tidak sesuai format standar (KELOMPOK.RAK - TINGKAT.BOX atau AREA - TINGKAT.BOX)',
  };
}

export interface SmartLocationGroup {
  id: string;
  label: string;
  kindLabel: string;
  totalParts: number;
  variants: { text: string; count: number }[];
  parts: SparePart[];
  fixableCount: number;
  suggestedRule: {
    name: string;
    matchType: 'contains' | 'prefix';
    patterns: string[];
    rackArea: string;
    parseOrder: 'auto' | 'box-tier' | 'tier-box';
  };
}

function titleCaseId(s: string): string {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length <= 2 && /^[a-z0-9]+$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

function sanitizeRackArea(raw: string): string {
  const clean = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 12);
  return clean || 'KUSTOM';
}

const NOISE_DIR_WORDS = new Set([
  'atas',
  'diatas',
  'di',
  'bawah',
  'dibawah',
  'kiri',
  'kanan',
  'tengah',
  'dalam',
  'belakang',
  'depan',
  'pojok',
  'samping',
  'luar',
  'masuk',
  'dan',
  'atau',
]);

/**
 * Clusters invalid / non-standard warehouse location strings into smart similarity groups
 * (e.g. "Almari Coklat", "Almari Kaca", "Almari 7", "Rak Selatan", "Prefix AL", "Prefix 1", etc.)
 * and generates ready-to-register CustomLocationRule proposals for each group.
 */
export function groupInvalidLocations(
  items: { part: SparePart; reason: string; suggested?: string; isEmpty?: boolean }[],
): SmartLocationGroup[] {
  const nonEmpty = items.filter((x) => !x.isEmpty && x.part.lokasi.trim() !== '');
  if (nonEmpty.length === 0) return [];

  interface Bucket {
    id: string;
    label: string;
    kindLabel: string;
    variantCounts: Map<string, number>;
    parts: SparePart[];
    fixableCount: number;
    suggestedRule: SmartLocationGroup['suggestedRule'];
  }

  const buckets = new Map<string, Bucket>();

  const extractSignature = (
    rawLoc: string,
    suggested?: string,
  ): {
    key: string;
    label: string;
    kindLabel: string;
    rule: SmartLocationGroup['suggestedRule'];
  } => {
    const { lokasi } = extractRelocationNote(rawLoc);
    let norm = normalizeDashes(lokasi || rawLoc)
      .replace(/\.{2,}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    // Normalize common Indonesian warehouse spelling variants
    const lower = norm
      .toLowerCase()
      .replace(/\blemari\b/g, 'almari')
      .replace(/\bcompresor\b/g, 'kompresor')
      .replace(/\bcompressor\b/g, 'kompresor')
      .replace(/\bgd\./g, 'gudang ');

    // 1. Pure relocation/alias strings
    if (/^(?:sama\s*dengan|pindah|ganti|diganti)\b/i.test(lower)) {
      return {
        key: 'reloc:note',
        label: 'Catatan Pindah / Sama Dengan Kode',
        kindLabel: 'Catatan Relokasi',
        rule: {
          name: 'Catatan Relokasi',
          matchType: 'contains',
          patterns: ['sama dengan', 'pindah kode'],
          rackArea: 'RELOKASI',
          parseOrder: 'auto',
        },
      };
    }

    // 2. Almari / Lemari patterns
    const mAlmariNum = lower.match(/\balmari\s+(\d+)\b/);
    if (mAlmariNum) {
      const num = mAlmariNum[1];
      return {
        key: `almari-num:${num}`,
        label: `Almari ${num}`,
        kindLabel: 'Almari Bernomor',
        rule: {
          name: `Almari ${num}`,
          matchType: 'prefix',
          patterns: [`Almari ${num}`, `Lemari ${num}`],
          rackArea: `ALM${num}`,
          parseOrder: 'auto',
        },
      };
    }

    const mAlmariDesc = lower.match(/\balmari\s+([a-z]{3,})\b/);
    if (mAlmariDesc) {
      const desc = mAlmariDesc[1];
      // e.g. "almari coklat", "almari kaca", "almari hijau", "almari lion", "almari baut"
      const title = `Almari ${titleCaseId(desc)}`;
      return {
        key: `almari-desc:${desc}`,
        label: title,
        kindLabel: 'Almari Deskriptif',
        rule: {
          name: title,
          matchType: 'contains',
          patterns: [`almari ${desc}`, `lemari ${desc}`],
          rackArea: sanitizeRackArea(desc),
          parseOrder: 'auto',
        },
      };
    }

    // 3. KARDUS ... RAK E / RAK <AREA>
    const mKardusRak = lower.match(/\bkardus\b.*\brak\s+([a-z0-9]+)\b/i);
    if (mKardusRak) {
      const area = mKardusRak[1].toUpperCase();
      return {
        key: `kardus-rak:${area}`,
        label: `Kardus / Rak ${area}`,
        kindLabel: 'Kardus & Rak',
        rule: {
          name: `Kardus Rak ${area}`,
          matchType: 'contains',
          patterns: [`rak ${area.toLowerCase()}`],
          rackArea: area,
          parseOrder: 'auto',
        },
      };
    }

    // 4. RAK <Descriptor> (e.g. RAK SELATAN, RAK KOMPRESOR, RAK DALAM)
    const mRakWord = lower.match(/\brak\s+([a-z]{3,})\b/);
    if (mRakWord) {
      const w = mRakWord[1];
      const title = `Rak ${titleCaseId(w)}`;
      return {
        key: `rak-word:${w}`,
        label: title,
        kindLabel: 'Rak Deskriptif',
        rule: {
          name: title,
          matchType: 'contains',
          patterns: w === 'kompresor' ? ['rak kompresor', 'rak compresor'] : [`rak ${w}`],
          rackArea: sanitizeRackArea(w),
          parseOrder: 'auto',
        },
      };
    }

    // 5. NO. <num>
    if (/^no\.?\s*\d+/i.test(lower)) {
      return {
        key: 'prefix:NO',
        label: 'Nomor Kotak (NO. ...)',
        kindLabel: 'Prefix Nomor',
        rule: {
          name: 'Nomor (NO.)',
          matchType: 'prefix',
          patterns: ['NO.', 'NO'],
          rackArea: 'NO',
          parseOrder: 'auto',
        },
      };
    }

    // 6. Standard typo with deterministic suggestion -> group by rack area (e.g. C1-, B3-, VI - D. 4)
    if (suggested) {
      const sugArea = (suggested.match(/^([A-Z]+)/i)?.[1] || 'STANDAR').toUpperCase();
      const rawPrefix = norm.split(/[\s.\-/]/)[0].toUpperCase();
      return {
        key: `typo:${sugArea}`,
        label: `Koreksi Format Rak ${sugArea}`,
        kindLabel: 'Typo Format Standar',
        rule: {
          name: `Rak ${rawPrefix || sugArea}`,
          matchType: 'prefix',
          patterns: [rawPrefix || sugArea],
          rackArea: sugArea,
          parseOrder: 'auto',
        },
      };
    }

    // 7. Custom Prefix + separator (e.g. "AL - 1.5", "AL.2 - 5", "1 - C.3")
    const mPref = norm.match(/^([A-Z0-9]{1,8})(?:\s*[-.]\s*|\s+)(\d+|[A-Z])(?:[.\s-]|$)/i);
    if (mPref) {
      const pref = mPref[1].toUpperCase();
      const rackArea = /^\d+$/.test(pref) ? `R${pref}` : pref;
      return {
        key: `prefix:${pref}`,
        label: `Prefix "${pref}"`,
        kindLabel: 'Kode Rak Kustom',
        rule: {
          name: `Rak ${pref}`,
          matchType: 'prefix',
          patterns: [pref],
          rackArea,
          parseOrder: 'auto',
        },
      };
    }

    // 8. Keyword / phrase normalization (e.g. "GUDANG SELATAN", "DEPAN GUDANG", "POJOK RUANGAN")
    const tokens = lower
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !NOISE_DIR_WORDS.has(t) && !/^\d+$/.test(t));
    const coreTokens = tokens.slice(0, 2);
    if (coreTokens.length > 0) {
      const phrase = coreTokens.join(' ');
      const title = titleCaseId(phrase);
      return {
        key: `phrase:${phrase}`,
        label: title,
        kindLabel: 'Lokasi Deskriptif',
        rule: {
          name: title,
          matchType: 'contains',
          patterns: [phrase],
          rackArea: sanitizeRackArea(coreTokens[0]),
          parseOrder: 'auto',
        },
      };
    }

    const fallback = norm.slice(0, 24);
    return {
      key: `raw:${fallback.toLowerCase()}`,
      label: fallback,
      kindLabel: 'Lainnya',
      rule: {
        name: titleCaseId(fallback),
        matchType: 'contains',
        patterns: [fallback.toLowerCase()],
        rackArea: sanitizeRackArea(fallback),
        parseOrder: 'auto',
      },
    };
  };

  for (const item of nonEmpty) {
    const rawText = item.part.lokasi.trim();
    const sig = extractSignature(rawText, item.suggested);
    let bucket = buckets.get(sig.key);
    if (!bucket) {
      bucket = {
        id: sig.key,
        label: sig.label,
        kindLabel: sig.kindLabel,
        variantCounts: new Map<string, number>(),
        parts: [],
        fixableCount: 0,
        suggestedRule: sig.rule,
      };
      buckets.set(sig.key, bucket);
    }
    bucket.parts.push(item.part);
    bucket.variantCounts.set(rawText, (bucket.variantCounts.get(rawText) || 0) + 1);
    if (item.suggested) bucket.fixableCount += 1;
  }

  return Array.from(buckets.values())
    .map((b) => ({
      id: b.id,
      label: b.label,
      kindLabel: b.kindLabel,
      totalParts: b.parts.length,
      variants: Array.from(b.variantCounts.entries())
        .map(([text, count]) => ({ text, count }))
        .sort((a, b2) => b2.count - a.count),
      parts: b.parts,
      fixableCount: b.fixableCount,
      suggestedRule: b.suggestedRule,
    }))
    .sort((a, b) => b.totalParts - a.totalParts || a.label.localeCompare(b.label, 'id'));
}


/** Robust single-line CSV parser honoring quotes */
export function parseCsvLine(line: string, maxCols = 10): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
      if (out.length >= maxCols) break;
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** Decode bytes trying UTF-8 first (fatal), falling back to Windows-1252 for Excel Indonesian CSVs */
export function decodeBytesSmart(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

/** Normalize dashes and strip all whitespace + lowercase for whitespace-only equality checks */
export function stripAllSpacesLower(value: string): string {
  return normalizeDashes(value || '').replace(/\s+/g, '').toLowerCase();
}

/** True when two location strings differ strictly by whitespace (and/or dash width) */
export function isWhitespaceOnlyDiff(a: string, b: string): boolean {
  const ta = (a || '').trim();
  const tb = (b || '').trim();
  if (!ta || !tb || ta === tb) return false;
  return stripAllSpacesLower(ta) === stripAllSpacesLower(tb);
}

/** Normalize dashes and strip all spaces and dots + lowercase for space/dot equality checks */
export function stripSpacesAndDotsLower(value: string): string {
  return normalizeDashes(value || '').replace(/[\s.]+/g, '').toLowerCase();
}

/** True when two location strings differ strictly by spaces, dots (.), and/or dash width */
export function isSpaceOrDotOnlyDiff(a: string, b: string): boolean {
  const ta = (a || '').trim();
  const tb = (b || '').trim();
  if (!ta || !tb || ta === tb) return false;
  return stripSpacesAndDotsLower(ta) === stripSpacesAndDotsLower(tb);
}


