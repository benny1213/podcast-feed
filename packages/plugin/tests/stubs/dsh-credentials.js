/** Vitest stub for @deepseek-ai/dsh-credentials. */
export const credentialKey = (scope, id) => `${scope}/${id}`

export const credentialKeyScope = (key) => key.slice(0, key.indexOf('/'))

export const credentialKeyId = (key) => key.slice(key.indexOf('/') + 1)

export const isCredentialKeySegment = (value) => /^[a-z][a-z0-9-]*$/.test(value)
