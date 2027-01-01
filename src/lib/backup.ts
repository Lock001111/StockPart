import { isPlainObject, MAX_SYNC_BUNDLE_BYTES, safeJsonParse } from './safeData';
import type {
  AppMeta,
  AppSettings,
  BackupSnapshot,
  Machine,
  PartOverride,
  SavedDimensionRef,
  SparePart,
  SyncBundle,
} from '../types';

export function buildBackupBundle(params: {
  sourceLabel: string;
  parts: SparePart[];
  machines: Machine[];
  dimensionRefs: SavedDimensionRef[];
  partOverrides: PartOverride[];
  settings?: Partial<AppSettings>;
  meta: AppMeta;
}): SyncBundle {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    sourceLabel: params.sourceLabel,
    parts: params.parts,
    machines: params.machines,
    dimensionRefs: params.dimensionRefs,
    partOverrides: params.partOverrides,
    settings: params.settings,
    meta: params.meta,
  };
}

export function createBackupSnapshot(
  bundle: SyncBundle,
  reason: BackupSnapshot['reason'],
  label?: string,
): BackupSnapshot {
  const json = JSON.stringify(bundle);
  const now = bundle.exportedAt || new Date().toISOString();
  return {
    id: `bak_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label:
      label ||
      (reason === 'auto-import'
        ? 'Backup otomatis sebelum impor'
        : reason === 'auto-interval'
          ? 'Backup otomatis terjadwal'
          : 'Backup manual'),
    createdAt: now,
    reason,
    partsCount: bundle.parts.length,
    machinesCount: bundle.machines.length,
    sizeBytes: new Blob([json]).size,
    bundle,
  };
}

export function downloadBackupBundle(bundle: SyncBundle, customName?: string): void {
  const json = JSON.stringify(bundle);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const filename = customName || `GudangPart_Backup_${stamp}.gudangpart.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 400);
}

export async function parseBackupFile(file: File): Promise<SyncBundle> {
  if (file.size > MAX_SYNC_BUNDLE_BYTES) {
    throw new Error('Ukuran file backup melebihi batas aman (maks. 50 MB).');
  }
  const text = await file.text();
  const parsed = safeJsonParse<Partial<SyncBundle>>(text);
  if (
    !isPlainObject(parsed) ||
    !Array.isArray(parsed.parts) ||
    !Array.isArray(parsed.machines) ||
    !parsed.parts.every(isPlainObject) ||
    !parsed.machines.every(isPlainObject)
  ) {
    throw new Error('Format file backup tidak valid. Pilih file .gudangpart.json atau .json hasil backup aplikasi ini.');
  }
  return {
    version: parsed.version || 2,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    sourceLabel: parsed.sourceLabel || file.name,
    parts: parsed.parts,
    machines: parsed.machines,
    dimensionRefs: Array.isArray(parsed.dimensionRefs) ? parsed.dimensionRefs : [],
    partOverrides: Array.isArray(parsed.partOverrides) ? parsed.partOverrides : [],
    settings: parsed.settings,
    meta: parsed.meta,
  };
}

export function formatBytesId(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
