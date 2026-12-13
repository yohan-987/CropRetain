// Tiny key/value store on IndexedDB for saved API responses.
// Every operation fails soft: a broken store must never break the app.
const DB_NAME = 'cropretain-offline'
const STORE = 'responses'
let dbPromise = null

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => { dbPromise = null; reject(req.error) }
    })
  }
  return dbPromise
}

async function run(mode, action) {
  try {
    const db = await open()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = action(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } catch (e) {
    return undefined
  }
}

export const readCache = (key) => run('readonly', (s) => s.get(key))
export const writeCache = (key, data) => run('readwrite', (s) => s.put({ data, savedAt: Date.now() }, key))
export const clearCache = () => run('readwrite', (s) => s.clear())
