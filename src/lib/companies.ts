import { FunctionsHttpError } from '@supabase/supabase-js'
import { requireSupabase } from './supabase'
import { ensureAffected } from './db'

export type ClientType = 'b2b' | 'b2c'

export type CompanyRow = {
  id: string
  name: string
  client_type: ClientType
  active: boolean
  created_at: string
  /** true se algum setor está em sobrecarga no snapshot de indicadores mais recente */
  hasOverload: boolean
}

export const clientTypeLabel: Record<ClientType, string> = { b2b: 'B2B', b2c: 'B2C' }

/** Empresas-clientes (sem a própria OTTIMIZZARE). O RLS garante que só o Master vê todas. */
export async function listClientCompanies(): Promise<CompanyRow[]> {
  const supabase = requireSupabase()
  const [companies, indicators] = await Promise.all([
    supabase
      .from('companies')
      .select('id, name, client_type, active, created_at')
      .eq('is_master', false)
      .order('created_at', { ascending: false }),
    supabase
      .from('sector_indicators')
      .select('company_id, sector_id, status, calculated_at')
      .order('calculated_at', { ascending: false }),
  ])
  if (companies.error) throw companies.error
  if (indicators.error) throw indicators.error

  // último snapshot de cada setor → empresas com algum setor em sobrecarga
  const seenSector = new Set<string>()
  const overloaded = new Set<string>()
  for (const s of indicators.data) {
    if (seenSector.has(s.sector_id)) continue
    seenSector.add(s.sector_id)
    if (s.status === 'overload') overloaded.add(s.company_id)
  }
  return companies.data.map((c) => ({ ...(c as Omit<CompanyRow, 'hasOverload'>), hasOverload: overloaded.has(c.id) }))
}

export type NewCompanyInput = {
  name: string
  client_type: ClientType
  manager_full_name: string
  manager_email: string
  manager_password: string
}

export type CreateCompanyResult =
  | { ok: true; company: { id: string; name: string }; manager_profile: { email: string } }
  | { ok: false; message: string; fields?: Record<string, string> }

/** Chama a Edge Function create-company-client (docs/FUNCTIONS.md). */
export async function createCompanyClient(input: NewCompanyInput): Promise<CreateCompanyResult> {
  const supabase = requireSupabase()
  const { data, error } = await supabase.functions.invoke('create-company-client', { body: input })
  if (!error) return { ok: true, ...data }
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { message?: string; fields?: Record<string, string> }
      return { ok: false, message: body.message ?? 'Falha ao criar o acesso do gestor', fields: body.fields }
    } catch {
      /* corpo não-JSON */
    }
  }
  return { ok: false, message: 'Não foi possível falar com o servidor. Tente novamente.' }
}

export type CompanyProfile = { id: string; name: string; client_type: ClientType; active: boolean }

export async function getCompanyProfile(companyId: string): Promise<CompanyProfile> {
  const { data, error } = await requireSupabase().from('companies').select('id, name, client_type, active').eq('id', companyId).single()
  if (error) throw error
  return data as CompanyProfile
}

/** Gestor só altera client_type (o trigger protect_company_columns barra is_master/active). */
export async function updateClientType(companyId: string, clientType: ClientType): Promise<void> {
  const { data, error } = await requireSupabase().from('companies').update({ client_type: clientType }).eq('id', companyId).select('id')
  if (error) throw error
  ensureAffected(data)
}

/** Em erro parcial a função informa o estado real da empresa (active), que a tela deve refletir. */
export type ActivationResult = { ok: true; active: boolean } | { ok: false; message: string; active?: boolean }

/**
 * Desativa (active=false) ou reativa uma empresa-cliente pela Edge Function
 * deactivate-company — que também bloqueia/libera o login dos usuários no Auth.
 */
export async function setCompanyActive(companyId: string, active: boolean): Promise<ActivationResult> {
  const { data, error } = await requireSupabase().functions.invoke('deactivate-company', { body: { company_id: companyId, active } })
  if (!error) return { ok: true, active: (data as { company: { active: boolean } }).company.active }
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { message?: string; company?: { active: boolean } }
      if (body.message) return { ok: false, message: body.message, active: body.company?.active }
    } catch {
      /* corpo não-JSON */
    }
    if ((error.context as Response).status === 404) return { ok: false, message: 'Função deactivate-company não publicada neste ambiente. Contate a OTTIMIZZARE.' }
  }
  return { ok: false, message: `Não foi possível ${active ? 'reativar' : 'desativar'} a empresa. Verifique sua conexão e tente novamente.` }
}
