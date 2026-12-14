/** Vitest stub for @deepseek-ai/dsh-tools: defineTool passes the definition through unchanged. */
export function defineTool(definition) {
  return definition
}

export class ToolArgsError extends Error {
  constructor(violations = []) {
    super(`invalid arguments: ${violations.join('; ')}`)
    this.name = 'ToolArgsError'
    this.violations = violations
  }
}

export class ToolContextUnavailableError extends Error {}

export const TOOL_ABORTED = 'ABORTED'
export const TOOL_CONTEXT_UNAVAILABLE = 'TOOL_CONTEXT_UNAVAILABLE'
