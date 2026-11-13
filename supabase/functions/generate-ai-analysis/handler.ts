// generate-ai-analysis — lógica da Edge Function (docs/FUNCTIONS.md, PRS RS-14/RS-15/RS-16).
// 1. valida o chamador e o acesso à empresa (RLS, com o JWT dele)
// 2. exige indicadores calculados (412)
// 3. monta o prompt com o último snapshot de cada setor e chama o Claude
// 4. confere a saída contra os dados reais e grava em ai_analyses (service role)

import { corsHeaders, fail, json } from '../_shared/http.ts'
import { AiServiceError, type ClaudeResult } from './claude.ts'
import { SYSTEM_PROMPT, buildUserPrompt, sanitizeOutput, type AnalysisContext, type Suggestion } from './prompt.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type SavedAnalysis = {
  id: string
  summary: string
  redistribution_suggestions: Suggestion[]
  model_used: string
  created_at: string
}

export interface Deps {
  getCaller(authorization: string): Promise<{ userId: string } | null>
  /** Contexto com o RLS do chamador; null se a empresa não é acessível a ele. */
  loadContext(authorization: string, companyId: string): Promise<AnalysisContext | null>
  callClaude(system: string, user: string): Promise<ClaudeResult>
  insertAnalysis(row: { company_id: string; summary: string; redistribution_suggestions: Suggestion[]; model_used: string; requested_by: string }): Promise<SavedAnalysis>
  log?(message: string, detail?: unknown): void
}

const AI_HTTP: Record<AiServiceError['kind'], [number, string, string]> = {
  not_configured: [500, 'ai_not_configured', 'A análise da IA não está configurada neste ambiente (chave da Anthropic ausente ou inválida). Contate a OTTIMIZZARE.'],
  rate_limited: [429, 'ai_rate_limited', 'O serviço de IA está sobrecarregado no momento. Aguarde alguns minutos e tente novamente.'],
  overloaded: [529, 'ai_overloaded', 'O serviço de IA está sobrecarregado no momento. Aguarde alguns minutos e tente novamente.'],
  timeout: [504, 'ai_timeout', 'A análise demorou mais que o esperado e foi interrompida. Tente novamente em instantes.'],
  refused: [502, 'ai_refused', 'A IA não conseguiu gerar esta análise. Tente novamente; se persistir, contate a OTTIMIZZARE.'],
  bad_output: [502, 'ai_bad_output', 'O serviço de IA (Claude) não respondeu corretamente. Tente novamente.'],
  upstream: [502, 'ai_upstream', 'O serviço de IA (Claude) não respondeu corretamente. Tente novamente.'],
}

export function createHandler(deps: Deps) {
  const log = deps.log ?? (() => {})

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
    if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST')

    const authorization = req.headers.get('Authorization') ?? ''
    if (!authorization.startsWith('Bearer ')) return fail(401, 'unauthorized', 'Faça login para continuar')
    const caller = await deps.getCaller(authorization)
    if (!caller) return fail(401, 'unauthorized', 'Sessão inválida ou expirada')

    let body: { company_id?: unknown }
    try {
      body = await req.json()
    } catch {
      return fail(400, 'invalid_json', 'Corpo da requisição inválido')
    }
    const companyId = typeof body?.company_id === 'string' ? body.company_id : ''
    if (!UUID_RE.test(companyId)) return fail(400, 'invalid_input', 'company_id inválido')

    // Empresa do chamador ou Master (o RLS decide; empresa alheia ou inativa = null)
    let ctx: AnalysisContext | null
    try {
      ctx = await deps.loadContext(authorization, companyId)
    } catch (e) {
      log('loadContext falhou', e)
      return fail(500, 'context_failed', 'Não foi possível ler os indicadores da empresa')
    }
    if (!ctx) return fail(403, 'forbidden', 'Você não tem permissão para solicitar análises desta empresa')

    // RS-14: só depois do cálculo dos indicadores; analisa só setores calculados
    const calculated = { ...ctx, sectors: ctx.sectors.filter((s) => s.status !== null) }
    if (calculated.sectors.length === 0)
      return fail(412, 'indicators_required', 'Calcule os indicadores antes de solicitar a análise da IA')

    let result: ClaudeResult
    try {
      result = await deps.callClaude(SYSTEM_PROMPT, buildUserPrompt(calculated))
    } catch (e) {
      if (e instanceof AiServiceError) {
        log(`Claude: ${e.kind}`, e.message)
        const [status, code, message] = AI_HTTP[e.kind]
        return fail(status, code, message)
      }
      log('callClaude falhou', e)
      return fail(502, 'ai_upstream', AI_HTTP.upstream[2])
    }

    const checked = sanitizeOutput(result.output, calculated)
    if (!checked) {
      log('saída fora do schema', result.output)
      return fail(502, 'ai_bad_output', AI_HTTP.bad_output[2])
    }
    if (checked.dropped) log(`${checked.dropped} sugestão(ões) descartada(s) por não baterem com os setores`)

    try {
      const analysis = await deps.insertAnalysis({
        company_id: companyId,
        summary: checked.output.summary,
        redistribution_suggestions: checked.output.redistribution_suggestions,
        model_used: result.model,
        requested_by: caller.userId,
      })
      log(`análise gerada: ${result.usage.input_tokens} tokens de entrada, ${result.usage.output_tokens} de saída`)
      return json(200, { analysis })
    } catch (e) {
      log('insertAnalysis falhou', e)
      return fail(500, 'save_failed', 'A análise foi gerada, mas não foi possível salvá-la. Tente novamente.')
    }
  }
}
