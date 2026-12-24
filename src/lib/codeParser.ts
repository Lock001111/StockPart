import type { ParsedLocation } from '../types';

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

/**
 * Parse warehouse rack location strings such as:
 * - "A.1 - 5"       -> area: A, box: 1, tier: 5
 * - "E.1 - 3.1 Bawah" -> area: E, box: 1, tier: 3, subSlot: 1, suffix: "Bawah"
 * - "III - B.2"     -> area: III, box: 2, tier: null, suffix: "B.2"
 */
export function parseRackLocation(rawLoc: string, relocationNote = ''): ParsedLocation {
  const norm = normalizeDashes(rawLoc || '').trim();
  const base: ParsedLocation = {
    raw: norm,
    area: null,
    box: null,
    tier: null,
    subSlot: null,
    suffix: '',
    relocationNote,
  };
  if (!norm) return base;

  // Pattern 1: Area letter or Roman numeral + optional ".box" + "-" + tier(.sub) + optional suffix
  const m1 = norm.match(/^([IVX]{1,4}|[A-Z])(?:\.(\d+))?\s*-\s*(\d+)(?:\.(\d+))?\s*(.*)$/i);
  if (m1) {
    return {
      raw: norm,
      area: m1[1].toUpperCase(),
      box: m1[2] ? Number.parseInt(m1[2], 10) : null,
      tier: Number.parseInt(m1[3], 10),
      subSlot: m1[4] ? Number.parseInt(m1[4], 10) : null,
      suffix: (m1[5] || '').trim(),
      relocationNote,
    };
  }

  // Pattern 2: Roman rack like "III - B.2"
  const m2 = norm.match(/^([IVX]{1,4}|[A-Z])\s*-\s*([A-Z])\.(\d+)\s*(.*)$/i);
  if (m2) {
    return {
      raw: norm,
      area: m2[1].toUpperCase(),
      box: Number.parseInt(m2[3], 10),
      tier: null,
      subSlot: null,
      suffix: `${m2[2].toUpperCase()}.${m2[3]} ${(m2[4] || '').trim()}`.trim(),
      relocationNote,
    };
  }

  // Pattern 3: Prefix only like "A.1" or "C"
  const m3 = norm.match(/^([IVX]{1,4}|[A-Z])(?:\.(\d+))?/i);
  if (m3) {
    return {
      raw: norm,
      area: m3[1].toUpperCase(),
      box: m3[2] ? Number.parseInt(m3[2], 10) : null,
      tier: null,
      subSlot: null,
      suffix: norm.slice(m3[0].length).trim(),
      relocationNote,
    };
  }

  return base;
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
