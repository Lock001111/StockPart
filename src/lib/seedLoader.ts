import { SEED_VERSION } from '../constants/defaults';
import type { AppMeta, Machine, SparePart } from '../types';
import {
  decodeBytesSmart,
  extractMachineCode,
  extractRelocationNote,
  normalizeKode,
  parseCsvLine,
  parseSaldo,
} from './codeParser';

export interface ParsedSeedResult {
  parts: SparePart[];
  machines: Machine[];
  meta: AppMeta;
}

/**
 * Load & parse the trimmed offline-precached seed CSV (`./data/seed-stock.csv`)
 * and auto-derive the linked `daftar mesin` table preserving letter prefixes.
 */
export async function loadSeedFromCsv(): Promise<ParsedSeedResult> {
  const res = await fetch('./data/seed-stock.csv');
  if (!res.ok) {
    throw new Error(`Gagal memuat data awal CSV (${res.status})`);
  }
  const buf = await res.arrayBuffer();
  const text = decodeBytesSmart(buf);
  const nowIso = new Date().toISOString();

  const lines = text.split(/\r?\n/);
  const parts: SparePart[] = [];
  const machineMap = new Map<string, Machine>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.startsWith('__SEC__')) continue;

    const cols = parseCsvLine(line, 6);
    const section = cols[0] === 'SUBKODE' ? 'SUBKODE' : 'SPAREPART';
    const rawKode = (cols[1] || '').trim();
    const namaBarang = (cols[2] || '').trim();
    const satuan = (cols[3] || '').trim();
    const saldoRaw = (cols[4] || '').trim();
    const rawLoc = (cols[5] || '').trim();

    if (!rawKode && !namaBarang && !rawLoc) continue;

    const kode = normalizeKode(rawKode);
    const link = extractMachineCode(kode, section);
    const saldo = parseSaldo(saldoRaw);
    const { lokasi, relocationNote } = extractRelocationNote(rawLoc);

    if (!machineMap.has(link.machineCode)) {
      machineMap.set(link.machineCode, {
        code: link.machineCode,
        isLetterPrefixed: link.isLetterPrefixed,
        prefixLetter: link.prefixLetter,
        name: link.isLetterPrefixed
          ? `Unit Subkode ${link.machineCode}`
          : link.machineCode === 'UMUM'
            ? 'Umum / Tanpa Kode Mesin'
            : `Mesin ${link.machineCode}`,
        location: '',
        category: section === 'SUBKODE' ? 'Subkode' : 'Umum',
        hashtags: [],
        notes: '',
        updatedAt: nowIso,
      });
    }

    const colorKey = saldo !== null && saldo > 0 ? 'available' : 'empty';
    const id = `${kode || 'ROW'}_${i}`;

    parts.push({
      id,
      kode: kode || `TANPA-KODE-${i}`,
      section,
      machineCode: link.machineCode,
      isLetterPrefixed: link.isLetterPrefixed,
      namaBarang,
      satuan,
      saldo,
      saldoRaw,
      lokasi,
      relocationNote: relocationNote || undefined,
      kategori: section === 'SUBKODE' ? 'Subkode' : 'Sparepart',
      colorKey,
      hashtags: [],
      notes: [],
      updatedAt: nowIso,
    });
  }

  const machines = Array.from(machineMap.values()).sort((a, b) =>
    a.code.localeCompare(b.code, 'id', { numeric: true }),
  );

  return {
    parts,
    machines,
    meta: {
      lastBulkUpdateAt: nowIso,
      lastSyncAt: null,
      lastSourceFile: 'STOCK BARANG edit.csv',
      totalRowsAtLastUpdate: parts.length,
      seedVersion: SEED_VERSION,
    },
  };
}
