import { RULE_CATALOG } from '@/data/rules/catalog'
import { catchUpCollege } from '@/engine/world/college'
import { SAVE_VERSION, type GameState } from '@/types/game'

// One IndexedDB store holding the save as a JSON string. A string rather than the object
// itself because game state comes out of Pinia full of reactive proxies, which IndexedDB
// can't clone; JSON also keeps the load/migration path simple.

// Unique on purpose: databases are shared by everything on the same origin (localhost:5173
// in dev). The first-draft project used 'football-owner-game'; its saves don't load here.
const DB_NAME = 'football-owner-v2'
const STORE = 'saves'
const KEY = 'current'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    }).then((db) => {
      // Let a future version upgrade (e.g. in another tab) proceed.
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      // Ask the browser not to evict our data under storage pressure. Best effort.
      void navigator.storage?.persist?.()
      return db
    })
    dbPromise.catch(() => {
      dbPromise = null // allow a retry
    })
  }
  return dbPromise
}

/** Resolves when the transaction commits, so a resolved save is really written. */
function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = op(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      }),
  )
}

/** Local football interest from the colleges is added once (Dec 31). Changes waiting on rules that no longer exist (trading players and picks, Dec 30) are dropped. */
function tidyOldSave(old: GameState): GameState {
  const s = old.world.college ? old : { ...old, world: catchUpCollege(old.world, old.franchises.map((f) => f.cityId)) }
  const known = new Set(RULE_CATALOG.map((d) => d.id))
  return s.rules.pending.every((p) => known.has(p.ruleId)) ? s : { ...s, rules: { ...s.rules, pending: s.rules.pending.filter((p) => known.has(p.ruleId)) } }
}

function parse(raw: unknown): GameState | null {
  if (typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw) as GameState
    // Migrations go here when the format changes. Until then, other versions don't load.
    return parsed.version === SAVE_VERSION ? tidyOldSave(parsed) : null
  } catch {
    return null
  }
}

// Async on purpose: this can be swapped for Capacitor's filesystem storage on native
// later without touching the store.
export const saveStorage = {
  /** True only for a save this version can load, so Continue is never offered for a dead one. */
  async exists(): Promise<boolean> {
    return parse(await run<unknown>('readonly', (s) => s.get(KEY))) !== null
  },

  async load(): Promise<GameState | null> {
    return parse(await run<unknown>('readonly', (s) => s.get(KEY)))
  },

  async save(state: GameState): Promise<void> {
    const raw = JSON.stringify(state)
    await run('readwrite', (s) => s.put(raw, KEY))
  },

  async clear(): Promise<void> {
    await run('readwrite', (s) => s.delete(KEY))
  },
}
