import { stableContentsHash } from "@/shared/utils/content-hash";

/**
 * Client-side PDF preview cache backed by IndexedDB.
 *
 * Keyed by `renderVersion::namespace::id::templateId::contentsHash` (or a fixed key for
 * server-fixed documents like archived repository previews), LRU-evicted to
 * keep storage bounded per browser. Concurrent fetches for the same key are
 * deduped. The cache is best-effort: any IndexedDB failure falls back to a
 * plain fetch, so a cache problem can never break a preview.
 */

const DB_NAME = "syllabus-pdf-cache-v2";
// Bump when export formatting changes without changing syllabus contents.
const RENDER_VERSION = "layout-v8";
const STORE_NAME = "pdf-previews";
const MAX_ENTRIES = 60;
const MAX_BYTES = 50 * 1024 * 1024; // ~50MB per browser

type CacheRecord = {
  key: string;
  blob: Blob;
  size: number;
  createdAt: number;
  lastAccessed: number;
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("lastAccessed", "lastAccessed");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function txDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function getAllRecords(db: IDBDatabase): Promise<CacheRecord[]> {
  const transaction = db.transaction(STORE_NAME, "readonly");
  const store = transaction.objectStore(STORE_NAME);
  return requestToPromise(store.getAll() as IDBRequest<CacheRecord[]>);
}

async function getRecord(
  db: IDBDatabase,
  key: string,
): Promise<CacheRecord | undefined> {
  const transaction = db.transaction(STORE_NAME, "readonly");
  const store = transaction.objectStore(STORE_NAME);
  return requestToPromise(
    store.get(key) as IDBRequest<CacheRecord | undefined>,
  );
}

async function putRecord(db: IDBDatabase, record: CacheRecord): Promise<void> {
  const transaction = db.transaction(STORE_NAME, "readwrite");
  transaction.objectStore(STORE_NAME).put(record);
  await txDone(transaction);
}

async function evictIfNeeded(db: IDBDatabase): Promise<void> {
  const records = await getAllRecords(db);
  const sorted = [...records].sort(
    (a, b) => a.lastAccessed - b.lastAccessed,
  );
  let totalBytes = records.reduce((sum, record) => sum + record.size, 0);

  const toDelete: string[] = [];
  let index = 0;
  while (
    (sorted.length - toDelete.length > MAX_ENTRIES ||
      totalBytes > MAX_BYTES) &&
    index < sorted.length
  ) {
    const oldest = sorted[index];
    index += 1;
    toDelete.push(oldest.key);
    totalBytes -= oldest.size;
  }

  if (toDelete.length === 0) return;

  const transaction = db.transaction(STORE_NAME, "readwrite");
  const store = transaction.objectStore(STORE_NAME);
  for (const key of toDelete) store.delete(key);
  await txDone(transaction);
}

/** Builds the canonical cache key for a document. */
export async function createPdfCacheKey(
  parts: Array<string | undefined>,
  contents?: unknown,
): Promise<string> {
  const base = [RENDER_VERSION, ...parts].filter((part) => Boolean(part)).join("::");
  if (contents === undefined) return base;
  return `${base}::${await stableContentsHash(contents)}`;
}

/** Returns the cached PDF blob for a key, or null on miss/failure. */
async function getCachedPdfBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    const record = await getRecord(db, key);
    if (!record) return null;

    record.lastAccessed = Date.now();
    await putRecord(db, record);
    return record.blob;
  } catch {
    return null;
  }
}

/** Stores a PDF blob under a key (best-effort, LRU-capped). */
async function storePdfBlob(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openDb();
    await putRecord(db, {
      key,
      blob,
      size: blob.size,
      createdAt: Date.now(),
      lastAccessed: Date.now(),
    });
    await evictIfNeeded(db);
  } catch {
    // Cache is best-effort; a storage failure must not break previews.
  }
}

const inflight = new Map<string, Promise<Blob>>();

/**
 * Fetches a PDF blob through the cache: returns the cached blob on hit,
 * otherwise fetches via `fetcher`, stores the result, and dedupes
 * concurrent calls for the same key.
 */
export async function fetchPdfBlob(
  key: string,
  fetcher: () => Promise<Response>,
): Promise<Blob> {
  const cached = await getCachedPdfBlob(key);
  if (cached) return cached;

  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const response = await fetcher();
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(
        body?.error ??
          "Unable to generate the document preview. Please try again.",
      );
    }
    const blob = await response.blob();
    if (blob.size === 0) {
      throw new Error("The document preview could not be generated.");
    }
    await storePdfBlob(key, blob);
    return blob;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}
