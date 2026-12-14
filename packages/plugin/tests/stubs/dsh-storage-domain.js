/** Vitest stub for @deepseek-ai/dsh-storage-domain. */
export function defineDomain(spec) {
  return spec
}

export function domainTable(schema) {
  return { valueSchema: schema }
}

export class DomainError extends Error {}
