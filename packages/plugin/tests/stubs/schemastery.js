/** Minimal schemastery stand-in: chained defaults plus a parse that merges them. */
function make(kind, defaultValue) {
  const schema = {
    kind,
    default(value) {
      return make(kind, value)
    },
    parse(input) {
      return input === undefined ? defaultValue : input
    },
  }
  Object.defineProperty(schema, '_default', { value: defaultValue, enumerable: false })
  return schema
}

const z = {
  number: () => make('number', undefined),
  boolean: () => make('boolean', undefined),
  string: () => make('string', undefined),
  object: (shape) => ({
    parse(input = {}) {
      const out = { ...input }
      for (const [key, schema] of Object.entries(shape)) {
        if (out[key] === undefined && schema._default !== undefined) out[key] = schema._default
      }
      return out
    },
  }),
}

export default z
