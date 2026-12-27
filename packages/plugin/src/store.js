/**
 * Store abstraction over the durable storage domain with an in-process Map
 * fallback. Tools report `storage: 'memory' | 'durable'` from `kind`.
 * @module
 */

/** In-process fallback store; lost on restart. */
export function createMemoryStore() {
  const tables = new Map([
    ['taste', new Map()],
    ['shows', new Map()],
  ])
  return {
    kind: 'memory',
    get(table, key) {
      return tables.get(table)?.get(key)
    },
    async put(table, key, value) {
      tables.get(table)?.set(key, structuredClone(value))
    },
    async entries(table) {
      return [...(tables.get(table)?.entries() ?? [])]
    },
    async size(table) {
      return tables.get(table)?.size ?? 0
    },
    async close() {},
  }
}

/** Durable store backed by an opened storage domain. */
export function createDomainStore(domain) {
  return {
    kind: 'durable',
    get(table, key) {
      return domain.table(table).get(key)
    },
    async put(table, key, value) {
      await domain.table(table).put(key, value)
    },
    async entries(table) {
      return [...domain.table(table).entries()]
    },
    async size(table) {
      return domain.table(table).size
    },
    async close() {
      await domain.close()
    },
  }
}

/**
 * Mutable reference to the active store. Writes wait for the domain-open
 * attempt to settle so a slow open cannot interleave with a memory write.
 */
export function createStoreRef() {
  let store = createMemoryStore()
  let ready = Promise.resolve()
  return {
    get kind() {
      return store.kind
    },
    swap(next) {
      store = next
    },
    setReady(promise) {
      ready = promise
    },
    async get(table, key) {
      await ready
      return store.get(table, key)
    },
    async put(table, key, value) {
      await ready
      await store.put(table, key, value)
    },
    async entries(table) {
      await ready
      return store.entries(table)
    },
    async size(table) {
      await ready
      return store.size(table)
    },
  }
}
