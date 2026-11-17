/**
 * fetch com tempo limite: sem isso, uma requisição que nunca responde deixa o
 * spinner girando para sempre. A análise da IA (OpenAI ou Claude) e o upload de
 * POPs ganham um limite maior.
 */
export const TIMEOUTS = {
  default: 20_000,
  aiAnalysis: 120_000,
  functions: 60_000,
}

export class TimeoutError extends Error {
  code = 'timeout'
  constructor(ms: number) {
    super(`O servidor não respondeu em ${Math.round(ms / 1000)} s`)
    this.name = 'TimeoutError'
  }
}

export function timeoutFor(url: string, t = TIMEOUTS): number {
  if (url.includes('/functions/v1/generate-ai-analysis')) return t.aiAnalysis
  if (url.includes('/functions/v1/')) return t.functions
  return t.default
}

export function createFetchWithTimeout(t = TIMEOUTS, baseFetch: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const ms = timeoutFor(url, t)
  const controller = new AbortController()
  const outer = init?.signal
  if (outer) outer.addEventListener('abort', () => controller.abort(outer.reason), { once: true })
  const timer = setTimeout(() => controller.abort(new TimeoutError(ms)), ms)
  try {
    return await baseFetch(input, { ...init, signal: controller.signal })
  } catch (e) {
    if (controller.signal.aborted && controller.signal.reason instanceof TimeoutError) throw controller.signal.reason
    throw e
  } finally {
    clearTimeout(timer)
  }
  }
}

export const fetchWithTimeout = createFetchWithTimeout()
