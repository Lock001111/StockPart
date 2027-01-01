import { deflate } from 'pako';
import { inflateWithLimit, isPlainObject, MAX_SYNC_BUNDLE_BYTES, safeJsonParse } from './safeData';
import type { SyncBundle } from '../types';

export const QR_FRAME_PREFIX = 'GPQ1:';
export const TEXT_CODE_PREFIX = 'GPB1:';
const MAX_QR_FRAMES = 4096;

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let part = '';
    for (let j = 0; j < sub.length; j++) {
      part += String.fromCharCode(sub[j]);
    }
    binary += part;
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function compressBundleToBase64(bundle: SyncBundle): string {
  const json = JSON.stringify(bundle);
  const encoder = new TextEncoder();
  const rawBytes = encoder.encode(json);
  const compressed = deflate(rawBytes, { level: 6 });
  return uint8ToBase64(compressed);
}

function decompressBase64ToBundle(b64: string): SyncBundle {
  const bytes = base64ToUint8(b64);
  const inflated = inflateWithLimit(bytes, MAX_SYNC_BUNDLE_BYTES);
  const decoder = new TextDecoder();
  const parsed = safeJsonParse<Partial<SyncBundle> | null>(decoder.decode(inflated));
  if (
    !isPlainObject(parsed) ||
    !Array.isArray(parsed.parts) ||
    !Array.isArray(parsed.machines) ||
    !parsed.parts.every(isPlainObject) ||
    !parsed.machines.every(isPlainObject)
  ) {
    throw new Error('Struktur paket sinkronisasi tidak valid.');
  }
  return {
    version: typeof parsed.version === 'number' ? parsed.version : 2,
    exportedAt:
      typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    sourceLabel: typeof parsed.sourceLabel === 'string' ? parsed.sourceLabel : 'Sinkronisasi QR',
    parts: parsed.parts,
    machines: parsed.machines,
    dimensionRefs: Array.isArray(parsed.dimensionRefs) ? parsed.dimensionRefs : [],
    partOverrides: Array.isArray(parsed.partOverrides) ? parsed.partOverrides : [],
    settings: parsed.settings,
    meta: parsed.meta,
  };
}

/** Encode SyncBundle into a single copy/pasteable compressed text code (GPB1:...). */
export function encodeBundleToTextCode(bundle: SyncBundle): string {
  return `${TEXT_CODE_PREFIX}${compressBundleToBase64(bundle)}`;
}

/** Decode a pasted GPB1:... text code back into a SyncBundle. */
export function decodeTextCodeToBundle(raw: string): SyncBundle {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(TEXT_CODE_PREFIX)) {
    throw new Error(`Kode paket harus diawali "${TEXT_CODE_PREFIX}".`);
  }
  return decompressBase64ToBundle(trimmed.slice(TEXT_CODE_PREFIX.length));
}

export interface QrStreamEncoded {
  sessionId: string;
  frames: string[];
  compressedBytes: number;
  base64Length: number;
}

/**
 * Split a compressed SyncBundle into ordered QR frames:
 *   GPQ1:<index1based>/<total>:<sessionId>:<chunk>
 */
export function encodeBundleToQrFrames(
  bundle: SyncBundle,
  chunkSize = 700,
): QrStreamEncoded {
  const safeChunk = Math.max(250, Math.min(1800, Math.floor(chunkSize)));
  const b64 = compressBundleToBase64(bundle);
  const sessionId = Math.random().toString(36).slice(2, 6).toUpperCase();
  const total = Math.max(1, Math.ceil(b64.length / safeChunk));
  const frames: string[] = [];

  for (let i = 0; i < total; i++) {
    const start = i * safeChunk;
    const chunk = b64.slice(start, start + safeChunk);
    frames.push(`${QR_FRAME_PREFIX}${i + 1}/${total}:${sessionId}:${chunk}`);
  }

  return {
    sessionId,
    frames,
    compressedBytes: Math.floor((b64.length * 3) / 4),
    base64Length: b64.length,
  };
}

export interface QrFrameStatus {
  accepted: boolean;
  isNew: boolean;
  sessionChanged: boolean;
  sessionId: string | null;
  received: number;
  total: number;
  missingIndices: number[];
  percent: number;
  complete: boolean;
  bundle?: SyncBundle;
  error?: string;
}

/**
 * Out-of-order assembler for GPQ1 QR frame streams.
 * Resets automatically when frames from a new sessionId are scanned.
 */
export class QrFrameAssembler {
  private sessionId: string | null = null;
  private total = 0;
  private chunks = new Map<number, string>();

  reset(): void {
    this.sessionId = null;
    this.total = 0;
    this.chunks.clear();
  }

  getStatus(): QrFrameStatus {
    const received = this.chunks.size;
    const missingIndices: number[] = [];
    for (let i = 1; i <= this.total; i++) {
      if (!this.chunks.has(i)) missingIndices.push(i);
    }
    const percent = this.total > 0 ? Math.round((received / this.total) * 100) : 0;
    return {
      accepted: false,
      isNew: false,
      sessionChanged: false,
      sessionId: this.sessionId,
      received,
      total: this.total,
      missingIndices,
      percent,
      complete: this.total > 0 && received === this.total,
    };
  }

  addFrame(raw: string): QrFrameStatus {
    const trimmed = raw.trim();
    const match = /^GPQ1:(\d+)\/(\d+):([A-Z0-9_-]+):([\s\S]+)$/.exec(trimmed);
    if (!match) {
      return {
        ...this.getStatus(),
        accepted: false,
        error: 'Format frame QR tidak dikenali.',
      };
    }

    const index = Number(match[1]);
    const total = Number(match[2]);
    const sessionId = match[3];
    const chunk = match[4];

    if (
      !Number.isInteger(index) ||
      !Number.isInteger(total) ||
      total < 1 ||
      total > MAX_QR_FRAMES ||
      index < 1 ||
      index > total
    ) {
      return {
        ...this.getStatus(),
        accepted: false,
        error: 'Nomor atau jumlah frame QR tidak valid.',
      };
    }

    let sessionChanged = false;
    if (this.sessionId !== sessionId || this.total !== total) {
      this.sessionId = sessionId;
      this.total = total;
      this.chunks.clear();
      sessionChanged = true;
    }

    const isNew = !this.chunks.has(index);
    if (isNew) {
      this.chunks.set(index, chunk);
    }

    const base = this.getStatus();
    if (!base.complete) {
      return {
        ...base,
        accepted: true,
        isNew,
        sessionChanged,
      };
    }

    // Reassemble in exact order
    let fullB64 = '';
    for (let i = 1; i <= this.total; i++) {
      fullB64 += this.chunks.get(i) || '';
    }
    try {
      const bundle = decompressBase64ToBundle(fullB64);
      return {
        ...base,
        accepted: true,
        isNew,
        sessionChanged,
        bundle,
      };
    } catch (e) {
      this.reset();
      return {
        ...this.getStatus(),
        accepted: false,
        isNew,
        sessionChanged,
        complete: false,
        error: e instanceof Error ? e.message : 'Gagal menggabungkan data QR.',
      };
    }
  }
}
