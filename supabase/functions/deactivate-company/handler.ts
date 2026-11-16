// deactivate-company — lógica da Edge Function (docs/FUNCTIONS.md, PRS RS-18).
// Master desativa (soft-delete: active=false) ou reativa uma empresa-cliente.
// Bloqueio em camadas: (1) active=false faz o RLS negar tudo aos usuários da
// empresa; (2) os usuários são banidos no Supabase Auth, então nem conseguem
// obter um token novo; (3) o app mostra "Acesso desativado" no login.
// Extensão: { active: true } reativa e desbloqueia (PLANO, Fase 3: desativar/reativar).

import { corsHeaders, fail, json } from '../_shared/http.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Company = { id: string; name: string; is_master: boolean; active: boolean }

export interface Deps {
  /** Valida o JWT e diz se o chamador é Master (is_master()). null = token inválido. */
  getCaller(authorization: string): Promise<{ userId: string; isMaster: boolean } | null>
  getCompany(id: string): Promise<Company | null>
  setActive(id: string, active: boolean): Promise<void>
  listUserIds(companyId: string): Promise<string[]>
  /** banned=true bloqueia o login no Auth; false desbloqueia. */
  setBanned(userId: string, banned: boolean): Promise<void>
  log?(message: string, detail?: unknown): void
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
    if (!caller.isMaster) return fail(403, 'forbidden', 'Apenas o Master OTTIMIZZARE pode ativar ou desativar empresas')

    let body: { company_id?: unknown; active?: unknown }
    try {
      body = await req.json()
    } catch {
      return fail(400, 'invalid_json', 'Corpo da requisição inválido')
    }
    const companyId = typeof body?.company_id === 'string' ? body.company_id : ''
    if (!UUID_RE.test(companyId)) return fail(400, 'invalid_input', 'company_id inválido')
    if (body.active !== undefined && typeof body.active !== 'boolean') return fail(400, 'invalid_input', 'active deve ser true ou false')
    const active = body.active === true // padrão do FUNCTIONS.md: desativar

    const company = await deps.getCompany(companyId)
    if (!company) return fail(404, 'not_found', 'Empresa não encontrada')
    if (company.is_master) return fail(400, 'master_company', 'A empresa OTTIMIZZARE não pode ser desativada')

    // 1) status da empresa primeiro: ao desativar, o RLS já bloqueia tudo
    //    mesmo que o passo 2 falhe (falha no sentido seguro)
    try {
      if (company.active !== active) await deps.setActive(companyId, active)
    } catch (e) {
      log('setActive falhou', e)
      return fail(500, 'update_failed', `Não foi possível ${active ? 'reativar' : 'desativar'} a empresa`)
    }

    // 2) login no Auth: bane (desativar) ou libera (reativar) todos os usuários da empresa
    let userIds: string[] = []
    const failed: string[] = []
    try {
      userIds = await deps.listUserIds(companyId)
      for (const id of userIds) {
        try {
          await deps.setBanned(id, !active)
        } catch (e) {
          log(`setBanned(${id}) falhou`, e)
          failed.push(id)
        }
      }
    } catch (e) {
      log('listUserIds falhou', e)
      failed.push('*')
    }
    if (failed.length) {
      return fail(
        500,
        'auth_sync_failed',
        active
          ? 'A empresa foi reativada, mas não foi possível liberar o login de todos os usuários. Tente reativar novamente.'
          : 'A empresa foi desativada e seus dados já estão bloqueados, mas não foi possível bloquear o login de todos os usuários. Tente desativar novamente.',
        { company: { id: companyId, active } },
      )
    }

    return json(200, { company: { id: companyId, active }, users_updated: userIds.length })
  }
}
