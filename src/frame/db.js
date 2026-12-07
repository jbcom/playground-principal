// IndexedDB in the gamegen origin: asset snapshots (the development record),
// batch runs, and unsaved dashboard drafts. Nothing leaves the browser.

const DB_NAME = 'playground-principal';
const VERSION = 1;
let opening;

function open() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of ['snapshots', 'runs']) {
          const store = db.createObjectStore(name, { keyPath: 'key', autoIncrement: true });
          store.createIndex('gameId', 'gameId');
        }
        db.createObjectStore('drafts', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return opening;
}

async function run(storeName, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const result = work(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
  });
}

async function allFor(storeName, gameId) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).index('gameId').getAll(gameId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const db = {
  addSnapshot: (snapshot) => run('snapshots', 'readwrite', (store) => store.add(snapshot)),
  snapshots: (gameId) => allFor('snapshots', gameId),
  putRun: (record) => run('runs', 'readwrite', (store) => store.put(record)),
  runs: (gameId) => allFor('runs', gameId),
  async drafts(gameId) {
    const all = await run('drafts', 'readonly', (store) => store.getAll());
    return (all || []).filter((draft) => draft.gameId === gameId);
  },
  putDraft: (draft) => run('drafts', 'readwrite', (store) => store.put(draft)),
  deleteDraft: (key) => run('drafts', 'readwrite', (store) => store.delete(key)),
};
