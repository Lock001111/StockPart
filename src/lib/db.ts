import type {
  ActivityLogEntry,
  AppMeta,
  BackupSnapshot,
  ImportLogEntry,
  LocationSpaceUndoBatch,
  Machine,
  PartOverride,
  SavedDimensionRef,
  SparePart,
} from '../types';

const DB_NAME = 'gudangpart_offline_db';
const DB_VERSION = 5;

const STORE_PARTS = 'parts';
const STORE_MACHINES = 'machines';
const STORE_DIM_REFS = 'dimensionRefs';
const STORE_META = 'meta';
const STORE_OVERRIDES = 'partOverrides';
const STORE_BACKUPS = 'autoBackups';
const STORE_LOGS = 'activityLogs';
const STORE_IMPORT_LOGS = 'importLogs';
const STORE_LOC_UNDO = 'locationSpaceUndo';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PARTS)) {
        const s = db.createObjectStore(STORE_PARTS, { keyPath: 'id' });
        s.createIndex('machineCode', 'machineCode', { unique: false });
        s.createIndex('kode', 'kode', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MACHINES)) {
        db.createObjectStore(STORE_MACHINES, { keyPath: 'code' });
      }
      if (!db.objectStoreNames.contains(STORE_DIM_REFS)) {
        db.createObjectStore(STORE_DIM_REFS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_OVERRIDES)) {
        db.createObjectStore(STORE_OVERRIDES, { keyPath: 'originalKode' });
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LOGS)) {
        const s = db.createObjectStore(STORE_LOGS, { keyPath: 'id' });
        s.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_IMPORT_LOGS)) {
        const s = db.createObjectStore(STORE_IMPORT_LOGS, { keyPath: 'id' });
        s.createIndex('timestamp', 'timestamp', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_LOC_UNDO)) {
        const s = db.createObjectStore(STORE_LOC_UNDO, { keyPath: 'id' });
        s.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(
        new Error(
          'Penyimpanan lokal sedang digunakan tab lain. Tutup tab GudangPart lain lalu muat ulang halaman.',
        ),
      );
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('Gagal membuka IndexedDB'));
    };
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Operasi IndexedDB gagal.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Transaksi IndexedDB gagal.'));
    tx.onabort = () => reject(tx.error || new Error('Transaksi IndexedDB dibatalkan.'));
  });
}

export async function loadAllParts(): Promise<SparePart[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PARTS, 'readonly');
  return reqToPromise(tx.objectStore(STORE_PARTS).getAll());
}

export async function loadAllMachines(): Promise<Machine[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_MACHINES, 'readonly');
  return reqToPromise(tx.objectStore(STORE_MACHINES).getAll());
}

export async function loadAllDimensionRefs(): Promise<SavedDimensionRef[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_DIM_REFS, 'readonly');
  return reqToPromise(tx.objectStore(STORE_DIM_REFS).getAll());
}

export async function loadAllPartOverrides(): Promise<PartOverride[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_OVERRIDES, 'readonly');
  return reqToPromise(tx.objectStore(STORE_OVERRIDES).getAll());
}

export async function upsertPartOverride(ov: PartOverride): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_OVERRIDES, 'readwrite');
  tx.objectStore(STORE_OVERRIDES).put(ov);
  await txDone(tx);
}

export async function deletePartOverride(originalKode: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_OVERRIDES, 'readwrite');
  tx.objectStore(STORE_OVERRIDES).delete(originalKode);
  await txDone(tx);
}

export async function bulkUpsertPartsAndOverrides(
  updatedParts: SparePart[],
  overrides: PartOverride[],
): Promise<void> {
  if (updatedParts.length === 0 && overrides.length === 0) return;
  const db = await openDb();
  const tx = db.transaction([STORE_PARTS, STORE_OVERRIDES], 'readwrite');
  const pStore = tx.objectStore(STORE_PARTS);
  const oStore = tx.objectStore(STORE_OVERRIDES);
  for (const p of updatedParts) pStore.put(p);
  for (const o of overrides) oStore.put(o);
  await txDone(tx);
}

export async function loadAllBackups(): Promise<BackupSnapshot[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_BACKUPS, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_BACKUPS).getAll())) as BackupSnapshot[];
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function pruneByTimestampIndex(
  store: IDBObjectStore,
  maxKeep: number,
): Promise<void> {
  const limit = Math.max(1, maxKeep);
  return new Promise((resolve, reject) => {
    const countReq = store.count();
    countReq.onerror = () => reject(countReq.error);
    countReq.onsuccess = () => {
      let toDelete = countReq.result - limit;
      if (toDelete <= 0) {
        resolve();
        return;
      }
      const idx = store.index('timestamp');
      const curReq = idx.openKeyCursor(null, 'next');
      curReq.onerror = () => reject(curReq.error);
      curReq.onsuccess = () => {
        const cursor = curReq.result;
        if (!cursor || toDelete <= 0) {
          resolve();
          return;
        }
        store.delete(cursor.primaryKey);
        toDelete--;
        cursor.continue();
      };
    };
  });
}

function pruneBackupsByCreatedAt(
  store: IDBObjectStore,
  maxKeep: number,
): Promise<void> {
  const limit = Math.max(1, maxKeep);
  return new Promise((resolve, reject) => {
    const countReq = store.count();
    countReq.onerror = () => reject(countReq.error);
    countReq.onsuccess = () => {
      if (countReq.result <= limit) {
        resolve();
        return;
      }
      // Stream one snapshot at a time to extract only lightweight metadata before deleting oldest
      const headers: { id: string; createdAt: string }[] = [];
      const curReq = store.openCursor();
      curReq.onerror = () => reject(curReq.error);
      curReq.onsuccess = () => {
        const cursor = curReq.result;
        if (cursor) {
          const val = cursor.value as BackupSnapshot;
          headers.push({ id: val.id, createdAt: val.createdAt || '' });
          cursor.continue();
          return;
        }
        headers.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        for (let i = limit; i < headers.length; i++) {
          store.delete(headers[i].id);
        }
        resolve();
      };
    };
  });
}

export async function saveBackupSnapshot(snapshot: BackupSnapshot, maxKeep = 5): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BACKUPS, 'readwrite');
  const store = tx.objectStore(STORE_BACKUPS);
  store.put(snapshot);
  await pruneBackupsByCreatedAt(store, maxKeep);
  await txDone(tx);
}

export async function deleteBackupSnapshot(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BACKUPS, 'readwrite');
  tx.objectStore(STORE_BACKUPS).delete(id);
  await txDone(tx);
}

export async function loadMeta(): Promise<AppMeta | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const rec = (await reqToPromise(tx.objectStore(STORE_META).get('app_meta'))) as
    | { key: string; value: AppMeta }
    | undefined;
  return rec ? rec.value : null;
}

export async function saveMeta(meta: AppMeta): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  tx.objectStore(STORE_META).put({ key: 'app_meta', value: meta });
  await txDone(tx);
}

export async function replaceFullDataset(
  parts: SparePart[],
  machines: Machine[],
  dimensionRefs: SavedDimensionRef[],
  meta: AppMeta,
  overrides?: PartOverride[],
): Promise<void> {
  const stores = overrides
    ? [STORE_PARTS, STORE_MACHINES, STORE_DIM_REFS, STORE_META, STORE_OVERRIDES]
    : [STORE_PARTS, STORE_MACHINES, STORE_DIM_REFS, STORE_META];
  const db = await openDb();
  const tx = db.transaction(stores, 'readwrite');

  const pStore = tx.objectStore(STORE_PARTS);
  const mStore = tx.objectStore(STORE_MACHINES);
  const dStore = tx.objectStore(STORE_DIM_REFS);
  const metaStore = tx.objectStore(STORE_META);

  pStore.clear();
  for (let i = 0; i < parts.length; i++) pStore.put(parts[i]);
  mStore.clear();
  for (let i = 0; i < machines.length; i++) mStore.put(machines[i]);
  dStore.clear();
  for (let i = 0; i < dimensionRefs.length; i++) dStore.put(dimensionRefs[i]);
  metaStore.put({ key: 'app_meta', value: meta });

  if (overrides) {
    const oStore = tx.objectStore(STORE_OVERRIDES);
    oStore.clear();
    for (let i = 0; i < overrides.length; i++) oStore.put(overrides[i]);
  }

  await txDone(tx);
}

export async function upsertPart(part: SparePart): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PARTS, 'readwrite');
  tx.objectStore(STORE_PARTS).put(part);
  await txDone(tx);
}

export async function deletePartById(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PARTS, 'readwrite');
  tx.objectStore(STORE_PARTS).delete(id);
  await txDone(tx);
}

export async function upsertMachine(machine: Machine): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MACHINES, 'readwrite');
  tx.objectStore(STORE_MACHINES).put(machine);
  await txDone(tx);
}

export async function deleteMachineByCode(code: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_MACHINES, 'readwrite');
  tx.objectStore(STORE_MACHINES).delete(code);
  await txDone(tx);
}

export async function upsertDimensionRef(ref: SavedDimensionRef): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DIM_REFS, 'readwrite');
  tx.objectStore(STORE_DIM_REFS).put(ref);
  await txDone(tx);
}

export async function upsertDimensionRefs(refs: SavedDimensionRef[]): Promise<void> {
  if (refs.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_DIM_REFS, 'readwrite');
  const store = tx.objectStore(STORE_DIM_REFS);
  for (let i = 0; i < refs.length; i++) {
    store.put(refs[i]);
  }
  await txDone(tx);
}

export async function deleteDimensionRef(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DIM_REFS, 'readwrite');
  tx.objectStore(STORE_DIM_REFS).delete(id);
  await txDone(tx);
}

export async function clearDimensionRefs(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DIM_REFS, 'readwrite');
  tx.objectStore(STORE_DIM_REFS).clear();
  await txDone(tx);
}

export async function loadAllActivityLogs(): Promise<ActivityLogEntry[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_LOGS, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_LOGS).getAll())) as ActivityLogEntry[];
  return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function appendActivityLog(
  entry: ActivityLogEntry,
  maxKeep = 2000,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_LOGS, 'readwrite');
  const store = tx.objectStore(STORE_LOGS);
  store.put(entry);
  await pruneByTimestampIndex(store, maxKeep);
  await txDone(tx);
}

export async function clearActivityLogs(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_LOGS, 'readwrite');
  tx.objectStore(STORE_LOGS).clear();
  await txDone(tx);
}

export async function loadAllImportLogs(): Promise<ImportLogEntry[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_IMPORT_LOGS, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_IMPORT_LOGS).getAll())) as ImportLogEntry[];
  return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function appendImportLog(
  entry: ImportLogEntry,
  maxKeep = 20,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_IMPORT_LOGS, 'readwrite');
  const store = tx.objectStore(STORE_IMPORT_LOGS);
  store.put(entry);
  await pruneByTimestampIndex(store, maxKeep);
  await txDone(tx);
}

export async function deleteImportLog(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_IMPORT_LOGS, 'readwrite');
  tx.objectStore(STORE_IMPORT_LOGS).delete(id);
  await txDone(tx);
}

export async function clearImportLogs(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_IMPORT_LOGS, 'readwrite');
  tx.objectStore(STORE_IMPORT_LOGS).clear();
  await txDone(tx);
}

export async function loadAllLocationSpaceUndo(): Promise<LocationSpaceUndoBatch[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_LOC_UNDO, 'readonly');
  const all = (await reqToPromise(tx.objectStore(STORE_LOC_UNDO).getAll())) as LocationSpaceUndoBatch[];
  return all.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function saveLocationSpaceUndoBatch(
  batch: LocationSpaceUndoBatch,
  maxKeep = 30,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_LOC_UNDO, 'readwrite');
  const store = tx.objectStore(STORE_LOC_UNDO);
  store.put(batch);
  await pruneByTimestampIndex(store, maxKeep);
  await txDone(tx);
}

export async function deleteLocationSpaceUndoBatch(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_LOC_UNDO, 'readwrite');
  tx.objectStore(STORE_LOC_UNDO).delete(id);
  await txDone(tx);
}

