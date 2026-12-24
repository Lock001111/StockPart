import type { AppMeta, Machine, SavedDimensionRef, SparePart } from '../types';

const DB_NAME = 'gudangpart_offline_db';
const DB_VERSION = 1;

const STORE_PARTS = 'parts';
const STORE_MACHINES = 'machines';
const STORE_DIM_REFS = 'dimensionRefs';
const STORE_META = 'meta';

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
    };
    req.onsuccess = () => resolve(req.result);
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
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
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
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_PARTS, STORE_MACHINES, STORE_DIM_REFS, STORE_META], 'readwrite');

  const pStore = tx.objectStore(STORE_PARTS);
  const mStore = tx.objectStore(STORE_MACHINES);
  const dStore = tx.objectStore(STORE_DIM_REFS);
  const metaStore = tx.objectStore(STORE_META);

  pStore.clear();
  for (let i = 0; i < parts.length; i++) {
    pStore.put(parts[i]);
  }
  mStore.clear();
  for (let i = 0; i < machines.length; i++) {
    mStore.put(machines[i]);
  }
  dStore.clear();
  for (let i = 0; i < dimensionRefs.length; i++) {
    dStore.put(dimensionRefs[i]);
  }
  metaStore.put({ key: 'app_meta', value: meta });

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

export async function deleteDimensionRef(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DIM_REFS, 'readwrite');
  tx.objectStore(STORE_DIM_REFS).delete(id);
  await txDone(tx);
}
