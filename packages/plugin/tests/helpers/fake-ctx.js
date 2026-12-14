/** Minimal hand-rolled Cordis-style context for exercising the plugin apply(). */
export function createFakeCtx(options = {}) {
  const services = { ...(options.services ?? {}) }
  const tools = []
  const sections = []
  const cleanups = []
  const ctx = {
    get(key) {
      return services[key]
    },
    inject(keys, callback) {
      const satisfied = Array.isArray(keys) && keys.length > 0 && keys.every((key) => key in services)
      if (satisfied) callback(ctx)
      return () => {}
    },
    effect(fn) {
      const disposer = fn()
      cleanups.push(typeof disposer === 'function' ? disposer : () => {})
      return disposer
    },
    tools: {
      register(tool) {
        tools.push(tool)
        return () => {}
      },
    },
    systemPrompt: {
      section(section) {
        sections.push(section)
      },
    },
    logger: options.logger ?? { info() {}, warn() {}, error() {}, debug() {} },
    fiber: { entry: undefined },
    on() {
      return () => {}
    },
  }
  // Expose services as direct properties so `ctx.inject` callbacks can read them.
  for (const [key, value] of Object.entries(services)) ctx[key] = value
  return { ctx, tools, sections, cleanups, services }
}

/** Find one registered tool by name. */
export function getTool(tools, name) {
  const tool = tools.find((entry) => entry.name === name)
  if (tool === undefined) throw new Error(`tool "${name}" was not registered`)
  return tool
}

/** Minimal tool-execution context for direct tool.execute calls. */
export function makeExec() {
  return { agent: undefined, signal: new AbortController().signal }
}
