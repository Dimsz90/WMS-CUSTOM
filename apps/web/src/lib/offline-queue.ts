import { apiRequest } from './api-client';

export interface OfflineMutationItem {
  id: string;
  idempotencyKey: string;
  method: 'POST' | 'PUT' | 'PATCH';
  path: string;
  body: unknown;
  label: string;
  createdAt: string;
  lastError?: string | null;
}

const DB_NAME = 'wms_mti_offline_db';
const STORE_NAME = 'mutation_queue';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB tidak tersedia.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka IndexedDB.'));
  });
}

function generateKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `off-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function enqueueOfflineMutation(input: {
  method: 'POST' | 'PUT' | 'PATCH';
  path: string;
  body: unknown;
  label: string;
}): Promise<OfflineMutationItem> {
  const db = await openDb();
  const id = generateKey();
  const item: OfflineMutationItem = {
    id,
    idempotencyKey: id,
    method: input.method,
    path: input.path,
    body: input.body,
    label: input.label,
    createdAt: new Date().toISOString(),
    lastError: null,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => {
      db.close();
      resolve(item);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menyimpan antrean offline.'));
    };
  });
}

export async function listOfflineMutations(): Promise<OfflineMutationItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const rows = (req.result as OfflineMutationItem[]) ?? [];
      rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      resolve(rows);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Gagal membaca antrean offline.'));
    };
  });
}

export async function removeOfflineMutation(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menghapus item antrean.'));
    };
  });
}

async function updateOfflineMutationError(item: OfflineMutationItem, errMsg: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ ...item, lastError: errMsg });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      resolve();
    };
  });
}

/**
 * Replays queued mutations sequentially with `Idempotency-Key` header.
 */
export async function flushOfflineQueue(): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const queue = await listOfflineMutations();
  let synced = 0;
  let failed = 0;

  for (const item of queue) {
    try {
      await apiRequest(item.path, {
        method: item.method,
        body: item.body,
        headers: { 'Idempotency-Key': item.idempotencyKey },
      });
      await removeOfflineMutation(item.id);
      synced += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi';
      await updateOfflineMutationError(item, msg);
      failed += 1;
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
    }
  }

  return { synced, failed };
}
