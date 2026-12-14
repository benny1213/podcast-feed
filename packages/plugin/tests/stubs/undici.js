/** Test stub for undici: agent is a no-op; fetch falls back to the (stubbed) global fetch. */
export class ProxyAgent {
  constructor(options = {}) {
    this.uri = options.uri
  }
}

export const fetch = (...args) => globalThis.fetch(...args)
