/**
 * Remembers which file on disk each document was opened from or saved to.
 *
 * A `FileSystemFileHandle` can be stored in IndexedDB and used again in a
 * later session (the browser re-asks for write permission on first use). It
 * cannot go into the desktop SQLite store, so both builds keep handles here,
 * in a small database of their own, keyed by document id.
 *
 * Everything is best effort: without a remembered handle, Save simply asks
 * where to write, as it did before.
 */

const DB_NAME = "pickpdf-handles";
const STORE = "handles";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      let result: T;
      req.onsuccess = () => {
        result = req.result;
      };
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Remember the file a document lives in. */
export async function rememberFileHandle(id: string, handle: unknown): Promise<void> {
  if (!handle) return;
  try {
    await tx("readwrite", (store) => store.put(handle, id));
  } catch {
    /* not storable here (older browser, private mode) — Save will ask again */
  }
}

/** The file a document was last opened from or saved to, if remembered. */
export async function recallFileHandle(id: string): Promise<unknown | null> {
  try {
    return (await tx<unknown>("readonly", (store) => store.get(id))) ?? null;
  } catch {
    return null;
  }
}

/** Forget handles for documents that no longer have a stored record. */
export async function pruneFileHandles(keepIds: Iterable<string>): Promise<void> {
  try {
    const keep = new Set(keepIds);
    const ids = await tx<IDBValidKey[]>("readonly", (store) => store.getAllKeys());
    for (const id of ids) {
      if (!keep.has(String(id))) {
        await tx("readwrite", (store) => store.delete(id));
      }
    }
  } catch {
    /* best effort */
  }
}
