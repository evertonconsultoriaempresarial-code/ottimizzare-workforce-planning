// Chamada à API da OpenAI (ChatGPT) com o SDK oficial, Chat Completions com
// Structured Outputs (json_schema strict). No Deno o import "openai" vem do
// deno.json desta função; nos testes (Node) de node_modules.

import OpenAI from 'openai'
import { AiServiceError, type AiConfig, type AiResult } from './ai.ts'
import { ANALYSIS_SCHEMA } from './prompt.ts'

export async function generateWithOpenAI(cfg: AiConfig, system: string, user: string): Promise<AiResult> {
  if (!cfg.apiKey) throw new AiServiceError('not_configured', 'OPENAI_API_KEY não configurada')
  const client = new OpenAI({ apiKey: cfg.apiKey, baseURL: cfg.baseURL, timeout: cfg.timeoutMs ?? 55_000, maxRetries: cfg.maxRetries ?? 1 })

  let completion: OpenAI.Chat.Completions.ChatCompletion
  try {
    completion = await client.chat.completions.create({
      model: cfg.model,
      max_completion_tokens: 16000, // modelos de raciocínio não aceitam max_tokens nem temperature
      messages: [
        { role: 'developer', content: system },
        { role: 'user', content: user },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'analise_dimensionamento', strict: true, schema: ANALYSIS_SCHEMA as unknown as Record<string, unknown> },
      },
    })
  } catch (e) {
    throw toAiError(e)
  }

  const choice = completion.choices[0]
  if (!choice) throw new AiServiceError('bad_output', 'Resposta da IA sem conteúdo')
  if (choice.message.refusal) throw new AiServiceError('refused', 'O modelo recusou gerar a análise')
  if (choice.finish_reason === 'content_filter') throw new AiServiceError('refused', 'Resposta bloqueada pelo filtro de conteúdo')
  if (choice.finish_reason === 'length') throw new AiServiceError('bad_output', 'Resposta da IA interrompida (limite de tokens)')
  let output: unknown
  try {
    output = JSON.parse(choice.message.content ?? '')
  } catch {
    throw new AiServiceError('bad_output', 'Resposta da IA não é um JSON válido')
  }
  return {
    output,
    model: completion.model,
    usage: { input_tokens: completion.usage?.prompt_tokens ?? 0, output_tokens: completion.usage?.completion_tokens ?? 0 },
  }
}

/** Erros do SDK → categoria (do mais específico ao mais genérico). */
function toAiError(e: unknown): AiServiceError {
  if (e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError)
    return new AiServiceError('not_configured', `Chave da OpenAI recusada (${e.status})`)
  if (e instanceof OpenAI.RateLimitError) return new AiServiceError('rate_limited', 'Limite de requisições ou de crédito da OpenAI atingido')
  if (e instanceof OpenAI.APIConnectionTimeoutError) return new AiServiceError('timeout', 'A API da OpenAI não respondeu a tempo')
  if (e instanceof OpenAI.APIError && e.status === 503) return new AiServiceError('overloaded', 'API da OpenAI sobrecarregada (503)')
  if (e instanceof OpenAI.APIConnectionError) return new AiServiceError('upstream', 'Falha de conexão com a API da OpenAI')
  if (e instanceof OpenAI.APIError) return new AiServiceError('upstream', `Erro da API da OpenAI (${e.status}): ${e.message}`)
  return new AiServiceError('upstream', String((e as Error)?.message ?? e))
}
