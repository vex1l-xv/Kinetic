/* Tiny IndexedDB key-value wrapper. Falls back to memory if storage is blocked. */
const memory = new Map();
let opening;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('kinetic', 1);
    req.onupgradeneeded = () => ['profiles', 'feeds', 'explain'].forEach(s => req.result.createObjectStore(s));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opening;
}

async function run(store, mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const get = (store, key) => run(store, 'readonly', s => s.get(key)).catch(() => memory.get(store + key));
export const set = (store, key, value) => {
  memory.set(store + key, value);
  return run(store, 'readwrite', s => s.put(value, key)).catch(() => {});
};
export const clear = store => {
  for (const k of memory.keys()) if (k.startsWith(store)) memory.delete(k);
  return run(store, 'readwrite', s => s.clear()).catch(() => {});
};
