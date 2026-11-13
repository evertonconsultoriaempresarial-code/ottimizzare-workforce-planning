// Chamada à API do Claude (Anthropic) com o SDK oficial.
// No Deno o import "@anthropic-ai/sdk" é resolvido pelo deno.json desta função;
// nos testes (Node) vem de node_modules — o mesmo código roda nos dois.

import Anthropic from '@anthropic-ai/sdk'
import { ANALYSIS_SCHEMA } from './prompt.ts'

export type ClaudeConfig = {
  apiKey: string
  model: string
  baseURL?: string
  /** por tentativa; com 1 retry o total fica abaixo dos 120 s que o app espera */
  timeoutMs?: number
  maxRetries?: number
}

export type AiErrorKind = 'not_configured' | 'rate_limited' | 'overloaded' | 'timeout' | 'refused' | 'bad_output' | 'upstream'

export class AiServiceError extends Error {
  kind: AiErrorKind
  constructor(kind: AiErrorKind, message: string) {
    super(message)
    this.kind = kind
    this.name = 'AiServiceError'
  }
}

export type ClaudeResult = { output: unknown; model: string; usage: { input_tokens: number; output_tokens: number } }

export async function generateWithClaude(cfg: ClaudeConfig, system: string, user: string): Promise<ClaudeResult> {
  if (!cfg.apiKey) throw new AiServiceError('not_configured', 'ANTHROPIC_API_KEY não configurada')
  const client = new Anthropic({ apiKey: cfg.apiKey, baseURL: cfg.baseURL, timeout: cfg.timeoutMs ?? 55_000, maxRetries: cfg.maxRetries ?? 1 })

  let response: Anthropic.Beta.BetaMessage
  try {
    response = await client.beta.messages.create({
      model: cfg.model,
      max_tokens: 16000,
      // fallback de recusa no servidor: se o modelo recusar, a API refaz no modelo indicado para a categoria
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      // análise interpretativa de poucos números: 'medium' mantém o tempo de resposta baixo (PRD: até 30 s)
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANALYSIS_SCHEMA } },
      system,
      messages: [{ role: 'user', content: user }],
    })
  } catch (e) {
    throw toAiError(e)
  }

  if (response.stop_reason === 'refusal') throw new AiServiceError('refused', 'O modelo recusou gerar a análise')
  if (response.stop_reason === 'max_tokens') throw new AiServiceError('bad_output', 'Resposta da IA interrompida (max_tokens)')
  const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  let output: unknown
  try {
    output = JSON.parse(text)
  } catch {
    throw new AiServiceError('bad_output', 'Resposta da IA não é um JSON válido')
  }
  return { output, model: response.model, usage: { input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens } }
}

/** Erros do SDK → categoria (do mais específico ao mais genérico). */
function toAiError(e: unknown): AiServiceError {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return new AiServiceError('not_configured', `Chave da Anthropic recusada (${e.status})`)
  if (e instanceof Anthropic.RateLimitError) return new AiServiceError('rate_limited', 'Limite de requisições da Anthropic atingido')
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new AiServiceError('timeout', 'A API da Anthropic não respondeu a tempo')
  if (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 503))
    return new AiServiceError('overloaded', `API da Anthropic sobrecarregada (${e.status})`)
  if (e instanceof Anthropic.APIConnectionError) return new AiServiceError('upstream', 'Falha de conexão com a API da Anthropic')
  if (e instanceof Anthropic.APIError) return new AiServiceError('upstream', `Erro da API da Anthropic (${e.status}): ${e.message}`)
  return new AiServiceError('upstream', String((e as Error)?.message ?? e))
}
