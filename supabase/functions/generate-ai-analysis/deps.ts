// Implementação real: leitura com o JWT do chamador (RLS), gravação com service
// role (ai_analyses só aceita INSERT pelo backend — RS-19) e chamada à IA (OpenAI ou Claude).
// Variáveis: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (injetadas
// pelo Supabase) e a chave do provedor de IA (secret: npx supabase secrets set ...):
//   AI_PROVIDER=openai (padrão)  → OPENAI_API_KEY      · AI_MODEL padrão gpt-5.4-mini
//   AI_PROVIDER=anthropic        → ANTHROPIC_API_KEY   · AI_MODEL padrão claude-sonnet-5-5

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { bearerToken } from '../_shared/http.ts'
import { generateWithClaude } from './claude.ts'
import { generateWithOpenAI } from './openai.ts'
import { DEFAULT_MODELS, type AiProvider } from './ai.ts'
import type { Deps, SavedAnalysis } from './handler.ts'
import type { SectorContext } from './prompt.ts'


export function makeDeps(): Deps {
  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const asCaller = (authorization: string): SupabaseClient =>
    createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })

  return {
    async getCaller(authorization) {
      const { data, error } = await asCaller(authorization).auth.getUser(bearerToken(authorization))
      return error || !data.user ? null : { userId: data.user.id }
    },

    async loadContext(authorization, companyId) {
      const db = asCaller(authorization)
      const { data: company, error } = await db.from('companies').select('name, client_type').eq('id', companyId).maybeSingle()
      if (error) throw error
      if (!company) return null
      const [sectors, employees, snapshots, conv] = await Promise.all([
        db.from('sectors').select('id, name').eq('company_id', companyId).order('name'),
        db.from('employees').select('sector_id').eq('company_id', companyId).range(0, 9999),
        db
          .from('sector_indicators')
          .select('sector_id, clients_per_employee, operational_load, documental_complexity, available_productive_hours, occupancy_index, status, calculated_at')
          .eq('company_id', companyId)
          .order('calculated_at', { ascending: false })
          .range(0, 9999),
        db.from('conveniadas').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('active', true),
      ])
      for (const r of [sectors, employees, snapshots, conv]) if (r.error) throw r.error
      const headcount = new Map<string, number>()
      for (const e of employees.data ?? []) headcount.set(e.sector_id, (headcount.get(e.sector_id) ?? 0) + 1)
      const latest = new Map<string, Record<string, unknown>>()
      for (const s of snapshots.data ?? []) if (!latest.has(s.sector_id)) latest.set(s.sector_id, s)
      const num = (v: unknown) => (v == null ? null : Number(v))
      return {
        company: company as { name: string; client_type: 'b2b' | 'b2c' },
        activeConveniadas: conv.count ?? 0,
        sectors: (sectors.data ?? []).map((s): SectorContext => {
          const l = latest.get(s.id)
          return {
            id: s.id,
            name: s.name,
            employees: headcount.get(s.id) ?? 0,
            clients_per_employee: num(l?.clients_per_employee),
            operational_load: num(l?.operational_load),
            documental_complexity: num(l?.documental_complexity),
            available_productive_hours: num(l?.available_productive_hours),
            occupancy_index: num(l?.occupancy_index),
            status: (l?.status as SectorContext['status']) ?? null,
            calculated_at: (l?.calculated_at as string) ?? '',
          }
        }),
      }
    },

    callAi(system, user) {
      const provider: AiProvider = Deno.env.get('AI_PROVIDER') === 'anthropic' ? 'anthropic' : 'openai'
      const model = Deno.env.get('AI_MODEL') || DEFAULT_MODELS[provider]
      return provider === 'anthropic'
        ? generateWithClaude({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') ?? '', model }, system, user)
        : generateWithOpenAI({ apiKey: Deno.env.get('OPENAI_API_KEY') ?? '', model }, system, user)
    },

    async insertAnalysis(row) {
      const { data, error } = await admin
        .from('ai_analyses')
        .insert(row)
        .select('id, summary, redistribution_suggestions, model_used, created_at')
        .single()
      if (error) throw error
      return data as SavedAnalysis
    },

    log(message, detail) {
      console.error(`[generate-ai-analysis] ${message}`, detail ?? '')
    },
  }
}
