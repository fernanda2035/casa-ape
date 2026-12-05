import type { EntryInput } from './casa-types';

const DB_NAME = 'casa-ape-offline';
const STORE = 'pending-entries';
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE, { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  });
}
export async function queueEntry(entry: EntryInput) { await run('readwrite', (store) => store.put(entry)); }
export async function pendingEntries() { return run('readonly', (store) => store.getAll() as IDBRequest<EntryInput[]>); }
export async function removeQueuedEntry(id: string) { await run('readwrite', (store) => store.delete(id)); }
export async function clearOfflineQueue() {
  if (typeof indexedDB === 'undefined') return;
  await run('readwrite', (store) => store.clear());
}
