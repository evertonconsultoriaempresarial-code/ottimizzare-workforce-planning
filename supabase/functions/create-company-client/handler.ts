// create-company-client — lógica da Edge Function (docs/FUNCTIONS.md, PRS RS-02/RS-03).
// Módulo puro: recebe as operações privilegiadas por injeção (deps.ts no
// Supabase, implementações em memória nos testes).

import { corsHeaders, fail, json } from '../_shared/http.ts'

export type ClientType = 'b2b' | 'b2c'

export type Input = {
  name: string
  client_type: ClientType
  manager_email: string
  manager_password: string
  manager_full_name: string
}

export type Caller = { userId: string; isMaster: boolean }
export type CreatedCompany = { id: string; name: string; client_type: ClientType; active: boolean }
export type CreatedProfile = { id: string; email: string; role: 'company_manager' }
export type CreateUserResult = { id: string } | { error: 'email_exists' | 'weak_password' | 'unknown'; message?: string }

export interface Deps {
  /** Valida o JWT do chamador e diz se ele é Master (is_master()). null = token inválido. */
  getCaller(authorization: string): Promise<Caller | null>
  createAuthUser(input: { email: string; password: string; fullName: string }): Promise<CreateUserResult>
  deleteAuthUser(id: string): Promise<void>
  insertCompany(input: { name: string; client_type: ClientType; created_by: string }): Promise<CreatedCompany>
  deleteCompany(id: string): Promise<void>
  insertProfile(input: { id: string; company_id: string; email: string; full_name: string }): Promise<CreatedProfile>
  log?(message: string, error?: unknown): void
}

export const MIN_PASSWORD = 8
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Valida e normaliza o body. Retorna os erros por campo, se houver. */
export function validateInput(raw: unknown): { value: Input } | { fields: Record<string, string> } {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string) : '')
  const fields: Record<string, string> = {}

  const name = str('name').trim()
  const client_type = str('client_type')
  const manager_email = str('manager_email').trim().toLowerCase()
  const manager_password = str('manager_password')
  const manager_full_name = str('manager_full_name').trim()

  if (!name) fields.name = 'Informe o nome da empresa'
  else if (name.length > 200) fields.name = 'Nome muito longo (máx. 200 caracteres)'
  if (client_type !== 'b2b' && client_type !== 'b2c') fields.client_type = 'Tipo de cliente deve ser b2b ou b2c'
  if (!manager_full_name) fields.manager_full_name = 'Informe o nome do gestor'
  if (!EMAIL_RE.test(manager_email)) fields.manager_email = 'E-mail inválido'
  if (manager_password.length < MIN_PASSWORD) fields.manager_password = `A senha deve ter pelo menos ${MIN_PASSWORD} caracteres`

  if (Object.keys(fields).length) return { fields }
  return { value: { name, client_type: client_type as ClientType, manager_email, manager_password, manager_full_name } }
}

export function createHandler(deps: Deps) {
  const log = deps.log ?? (() => {})

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
    if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST')

    // 1. Autorização: só Master (RS-03)
    const authorization = req.headers.get('Authorization') ?? ''
    if (!authorization.startsWith('Bearer ')) return fail(401, 'unauthorized', 'Faça login para continuar')
    const caller = await deps.getCaller(authorization)
    if (!caller) return fail(401, 'unauthorized', 'Sessão inválida ou expirada')
    if (!caller.isMaster) return fail(403, 'forbidden', 'Apenas o Master OTTIMIZZARE pode cadastrar empresas')

    // 2. Validação
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return fail(400, 'invalid_json', 'Corpo da requisição inválido')
    }
    const parsed = validateInput(body)
    if ('fields' in parsed) return fail(400, 'invalid_input', 'Verifique os campos destacados', { fields: parsed.fields })
    const input = parsed.value

    // 3. Usuário no Auth primeiro: a checagem de e-mail duplicado (409) acontece
    //    antes de qualquer escrita no banco.
    const user = await deps.createAuthUser({
      email: input.manager_email,
      password: input.manager_password,
      fullName: input.manager_full_name,
    })
    if ('error' in user) {
      if (user.error === 'email_exists') return fail(409, 'email_in_use', 'Este e-mail já está em uso')
      if (user.error === 'weak_password')
        return fail(400, 'invalid_input', 'Senha recusada pelo Auth', { fields: { manager_password: user.message ?? 'Senha fraca' } })
      log('createAuthUser falhou', user.message)
      return fail(500, 'auth_failed', 'Falha ao criar o acesso do gestor')
    }

    // 4. Empresa (compensa: remove o usuário criado)
    let company: CreatedCompany
    try {
      company = await deps.insertCompany({ name: input.name, client_type: input.client_type, created_by: caller.userId })
    } catch (e) {
      log('insertCompany falhou', e)
      await compensate(log, [() => deps.deleteAuthUser(user.id)])
      return fail(500, 'company_failed', 'Falha ao cadastrar a empresa')
    }

    // 5. Profile do gestor (compensa: remove empresa e usuário) — RS-02
    let profile: CreatedProfile
    try {
      profile = await deps.insertProfile({
        id: user.id,
        company_id: company.id,
        email: input.manager_email,
        full_name: input.manager_full_name,
      })
    } catch (e) {
      log('insertProfile falhou', e)
      await compensate(log, [() => deps.deleteAuthUser(user.id), () => deps.deleteCompany(company.id)])
      return fail(500, 'profile_failed', 'Falha ao criar o acesso do gestor')
    }

    return json(201, { company, manager_profile: profile })
  }
}

/** Executa todas as compensações, mesmo que alguma falhe. */
async function compensate(log: (m: string, e?: unknown) => void, steps: Array<() => Promise<void>>) {
  for (const step of steps) {
    try {
      await step()
    } catch (e) {
      log('compensação falhou — verificar registros órfãos', e)
    }
  }
}
