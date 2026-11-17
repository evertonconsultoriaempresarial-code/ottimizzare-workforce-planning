// Tipos e erros comuns aos provedores de IA (OpenAI / Anthropic).

export type AiErrorKind = 'not_configured' | 'rate_limited' | 'overloaded' | 'timeout' | 'refused' | 'bad_output' | 'upstream'

export class AiServiceError extends Error {
  kind: AiErrorKind
  constructor(kind: AiErrorKind, message: string) {
    super(message)
    this.kind = kind
    this.name = 'AiServiceError'
  }
}

export type AiResult = { output: unknown; model: string; usage: { input_tokens: number; output_tokens: number } }

export type AiConfig = {
  apiKey: string
  model: string
  baseURL?: string
  /** por tentativa; com 1 retry o total fica abaixo dos 120 s que o app espera */
  timeoutMs?: number
  maxRetries?: number
}

export type AiProvider = 'openai' | 'anthropic'
export const DEFAULT_MODELS: Record<AiProvider, string> = { openai: 'gpt-5.4-mini', anthropic: 'claude-sonnet-5-5' }
