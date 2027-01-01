import { Inflate } from 'pako';

export const MAX_SYNC_BUNDLE_BYTES = 50 * 1024 * 1024;
export const MAX_SIGNAL_SDP_BYTES = 256 * 1024;

const UNSAFE_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Inflate zlib-compressed bytes with a strict decompressed size ceiling
 * to protect browser memory against malformed or oversized payloads.
 */
export function inflateWithLimit(bytes: Uint8Array, maxBytes: number): Uint8Array {
  const inflator = new Inflate();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  inflator.onData = (chunk: Uint8Array) => {
    totalBytes += chunk.byteLength;
    if (totalBytes > maxBytes) {
      throw new Error('Ukuran data setelah ekstraksi melebihi batas aman.');
    }
    chunks.push(chunk.slice());
  };

  inflator.push(bytes, true);

  if (inflator.err) {
    throw new Error(inflator.msg || 'Data terkompresi tidak valid atau rusak.');
  }

  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Parse JSON while stripping prototype-pollution keys (__proto__, constructor, prototype).
 */
export function safeJsonParse<T>(raw: string): T {
  return JSON.parse(raw, (key, value) => {
    if (UNSAFE_JSON_KEYS.has(key)) return undefined;
    return value;
  }) as T;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR) in exported CSV cells.
 */
export function sanitizeCsvCell(raw: string): string {
  const str = raw || '';
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded.replace(/"/g, '""')}"`;
}
