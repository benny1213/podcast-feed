/** In-memory fake of the ctx.credentials record half. */
export function createFakeCredentials() {
  const records = new Map()
  return {
    async readRecord(key) {
      return records.get(key)
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(records.get(key))
      if (next !== undefined) records.set(key, structuredClone(next))
      return records.get(key)
    },
    async deleteRecord(key) {
      records.delete(key)
    },
    async describeRecord(key) {
      const record = records.get(key)
      return { configured: record !== undefined, kind: record?.kind, writable: true }
    },
    async listRecords() {
      return [...records.keys()].map((key) => ({ key, kind: records.get(key)?.kind }))
    },
  }
}
