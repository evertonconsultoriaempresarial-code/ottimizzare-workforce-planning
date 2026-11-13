import { db } from './db'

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
