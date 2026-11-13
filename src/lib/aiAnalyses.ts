import { FunctionsHttpError } from '@supabase/supabase-js'
import { db } from './db'
import { TimeoutError } from './fetchWithTimeout'

/** Sugestão estruturada de realocação (docs/FUNCTIONS.md, generate-ai-analysis). */
export type Suggestion = { from_sector_id: string; to_sector_id: string; employees: number; reason?: string }
export type AiAnalysis = {
  id: string
  summary: string
  redistribution_suggestions: Suggestion[] | null
  model_used: string | null
  created_at: string
}

/** Última análise da IA da empresa (ou null se ainda não houver). */
export async function getLatestAnalysis(companyId: string): Promise<AiAnalysis | null> {
  const { data, error } = await db()
    .from('ai_analyses')
    .select('id, summary, redistribution_suggestions, model_used, created_at')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const raw = data.redistribution_suggestions
  return { ...(data as AiAnalysis), redistribution_suggestions: Array.isArray(raw) ? (raw as Suggestion[]) : null }
}

/** Resumo curto para o destaque do painel (primeiro parágrafo, até ~280 caracteres). */
export function shortSummary(text: string, max = 280): string {
  const first = text.trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ')
  return first.length <= max ? first : first.slice(0, max).replace(/\s+\S*$/, '') + '…'
}

/** Histórico de análises da empresa (mais recentes primeiro). */
export async function listAnalyses(companyId: string, limit = 50): Promise<AiAnalysis[]> {
  const { data, error } = await db()
    .from('ai_analyses')
    .select('id, summary, redistribution_suggestions, model_used, created_at')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data.map((a) => ({ ...(a as AiAnalysis), redistribution_suggestions: Array.isArray(a.redistribution_suggestions) ? (a.redistribution_suggestions as Suggestion[]) : null }))
}

/** A IA só roda depois do cálculo dos indicadores (RS-14). */
export async function hasIndicators(companyId: string): Promise<boolean> {
  const { count, error } = await db().from('sector_indicators').select('id', { count: 'exact', head: true }).eq('company_id', companyId)
  if (error) throw error
  return (count ?? 0) > 0
}

export const AI_MESSAGES = {
  precondition: 'Calcule os indicadores antes de solicitar a análise da IA.',
  forbidden: 'Você não tem permissão para solicitar análises desta empresa.',
  notDeployed: 'A análise da IA ainda não está disponível neste ambiente (a função generate-ai-analysis não foi publicada). Contate a OTTIMIZZARE.',
  busy: 'O serviço de IA está sobrecarregado no momento. Aguarde alguns minutos e tente novamente.',
  badGateway: 'O serviço de IA (Claude) não respondeu corretamente. Tente novamente.',
  timeout: 'A análise demorou mais que o esperado e foi interrompida. Tente novamente em instantes.',
  network: 'Sem conexão com o servidor. Verifique sua internet e tente novamente.',
  generic: 'Não foi possível gerar a análise da IA. Tente novamente.',
}

/** Traduz o status HTTP da Edge Function para uma mensagem ao usuário. */
export function aiErrorMessage(status: number | null, serverMessage?: string): string {
  switch (status) {
    case 412:
      return AI_MESSAGES.precondition
    case 401:
    case 403:
      return AI_MESSAGES.forbidden
    case 404:
      return AI_MESSAGES.notDeployed
    case 429:
    case 503:
    case 529:
      return AI_MESSAGES.busy
    case 502:
      return AI_MESSAGES.badGateway
    case 504:
      return AI_MESSAGES.timeout
    default:
      return serverMessage || AI_MESSAGES.generic
  }
}

export type RequestResult = { ok: true; analysis: AiAnalysis } | { ok: false; message: string; status: number | null }

/** Chama a Edge Function generate-ai-analysis (docs/FUNCTIONS.md). Pode levar dezenas de segundos. */
export async function requestAnalysis(companyId: string): Promise<RequestResult> {
  const { data, error } = await db().functions.invoke('generate-ai-analysis', { body: { company_id: companyId } })
  if (!error) return { ok: true, analysis: (data as { analysis: AiAnalysis }).analysis }
  if (error instanceof FunctionsHttpError) {
    const res = error.context as Response
    let serverMessage: string | undefined
    try {
      serverMessage = ((await res.json()) as { message?: string }).message
    } catch {
      /* corpo não-JSON */
    }
    return { ok: false, status: res.status, message: aiErrorMessage(res.status, serverMessage) }
  }
  // FunctionsFetchError: rede ou tempo esgotado (fetchWithTimeout)
  const cause = (error as { context?: unknown }).context
  const timedOut = cause instanceof TimeoutError || /não respondeu em|timeout/i.test(String((cause as Error)?.message ?? error.message))
  return { ok: false, status: null, message: timedOut ? AI_MESSAGES.timeout : AI_MESSAGES.network }
}
