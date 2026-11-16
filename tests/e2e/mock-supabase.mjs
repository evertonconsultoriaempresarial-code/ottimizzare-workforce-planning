// Supabase simulado para o teste E2E: Auth (e-mail/senha), REST de profiles/
// companies/sector_indicators e a Edge Function create-company-client.
// A Edge Function roda o MESMO handler.ts do deploy, com deps que gravam neste
// estado em memória — então o gestor criado por ela consegue logar de verdade.
// O RLS real é testado em db/tests/*.sql; aqui só espelhamos o resultado dele.
//
// Usuários iniciais (senha Senha#123): master@ott.test, gestor@promed.test,
// inativa@x.test, semperfil@x.test

import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { createHandler } from '../../supabase/functions/create-company-client/handler.ts'
import { createHandler as createUploadPopHandler } from '../../supabase/functions/upload-pop/handler.ts'
import { createHandler as createAiHandler } from '../../supabase/functions/generate-ai-analysis/handler.ts'
import { AiServiceError } from '../../supabase/functions/generate-ai-analysis/claude.ts'
import { createHandler as createDeactivateHandler } from '../../supabase/functions/deactivate-company/handler.ts'

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (p) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(p)}.sig`
export const ANON = jwt({ role: 'anon' })
const PASSWORD = 'Senha#123'
const PORT = Number(process.env.MOCK_PORT ?? 54321)

// ---------------------------------------------------------------- estado
// falhas simuladas, ligadas pelo teste via POST /__flags
const flags = { failProfileFor: '', failCompaniesList: false, failUpload: false, noSectors: false, failWrites: false, failRpc: false, failGet: '', delayMs: 0, aiDelayMs: 1500, aiStatus: 0, aiNotDeployed: false, failBan: false }
const companies = new Map() // id -> { id, name, client_type, is_master, active, created_at }
const users = new Map() // id -> { id, email, password }
const profiles = new Map() // id -> { id, company_id, role, full_name, email }

function addCompany(id, name, opts = {}) {
  companies.set(id, { id, name, client_type: 'b2b', is_master: false, active: true, created_at: '2026-10-01T12:00:00Z', ...opts })
}
function addUser(id, email, profile) {
  users.set(id, { id, email, password: PASSWORD })
  if (profile) profiles.set(id, { id, email, ...profile })
}
addCompany('a0000000-0000-0000-0000-00000000000a', 'OTTIMIZZARE', { is_master: true })
addCompany('b0000000-0000-0000-0000-00000000000b', 'Promed', { created_at: '2026-10-15T12:00:00Z' })
addCompany('d0000000-0000-0000-0000-00000000000d', 'Empresa Inativa', { active: false, client_type: 'b2c' })
addUser('aaaaaaaa-0000-0000-0000-000000000000', 'master@ott.test', { company_id: 'a0000000-0000-0000-0000-00000000000a', role: 'master', full_name: 'Ana Master' })
addUser('bbbbbbbb-0000-0000-0000-000000000000', 'gestor@promed.test', { company_id: 'b0000000-0000-0000-0000-00000000000b', role: 'company_manager', full_name: 'Bruno Gestor' })
addUser('dddddddd-0000-0000-0000-000000000000', 'inativa@x.test', { company_id: 'd0000000-0000-0000-0000-00000000000d', role: 'company_manager', full_name: 'Dora' })
addUser('eeeeeeee-0000-0000-0000-000000000000', 'semperfil@x.test', null)

const sectors = new Map() // id -> { id, company_id, name }
const pops = new Map() // id -> { id, company_id, sector_id, title, storage_path, created_at }
const objects = new Map() // "pops/<path>" -> { data: Buffer, contentType }
const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const INATIVA = 'd0000000-0000-0000-0000-00000000000d'
for (const [id, company_id, name] of [
  ['5b000000-0000-0000-0000-00000000000b', PROMED, 'Medicina do Trabalho'],
  ['5b000000-0000-0000-0000-0000000000b2', PROMED, 'Administrativo'],
  ['5d000000-0000-0000-0000-00000000000d', INATIVA, 'Atendimento'],
]) sectors.set(id, { id, company_id, name, daily_productive_hours: 8, created_at: '2026-10-20T00:00:00Z' })
function addPop(sector_id, title, file, created_at) {
  const sec = sectors.get(sector_id)
  const storage_path = `${sec.company_id}/${sector_id}/0000aaaa-${file}`
  const id = randomUUID()
  pops.set(id, { id, company_id: sec.company_id, sector_id, title, storage_path, created_at })
  objects.set(storage_path, { data: Buffer.from(`conteudo de ${file}`), contentType: 'application/pdf' })
}
addPop('5b000000-0000-0000-0000-00000000000b', 'POP - Emissão de ASO', 'pop-aso.pdf', '2026-11-01T13:00:00Z')
addPop('5d000000-0000-0000-0000-00000000000d', 'POP da empresa inativa', 'pop-inativa.pdf', '2026-11-02T13:00:00Z')

const employees = new Map() // id -> { id, company_id, sector_id, full_name, tasks_per_employee, created_at }
const conveniadas = new Map() // id -> { id, company_id, name, active, notes, created_at }
for (const [sector_id, full_name, tasks] of [
  ['5b000000-0000-0000-0000-00000000000b', 'Ana Souza', 10],
  ['5b000000-0000-0000-0000-00000000000b', 'Bruno Lima', 12],
  ['5b000000-0000-0000-0000-0000000000b2', 'Carla Dias', 8],
  ['5d000000-0000-0000-0000-00000000000d', 'Colaborador da Inativa', 5],
]) {
  const id = randomUUID()
  employees.set(id, { id, company_id: sectors.get(sector_id).company_id, sector_id, full_name, tasks_per_employee: tasks, created_at: '2026-11-01T00:00:00Z' })
}
for (const [company_id, name, active, notes] of [
  [PROMED, 'Construtora Alfa', true, 'ASO e PCMSO'],
  [PROMED, 'Indústria Beta', true, null],
  [PROMED, 'Comércio Gama', false, 'contrato encerrado'],
  [INATIVA, 'Conveniada da Inativa', true, null],
]) {
  const id = randomUUID()
  conveniadas.set(id, { id, company_id, name, active, notes, created_at: '2026-11-01T00:00:00Z' })
}

// ---------------------------------------------------------------- "RLS"
const ownCompany = (caller) => (caller && profiles.get(caller.id) ? companies.get(profiles.get(caller.id).company_id) : null)
const isMaster = (caller) => {
  const p = caller && profiles.get(caller.id)
  return Boolean(p && p.role === 'master' && ownCompany(caller)?.active)
}
const canSeeCompany = (caller, c) => {
  const own = ownCompany(caller)
  if (!own || !own.active) return false
  return isMaster(caller) || c.id === own.id
}

const canSeeCompanyId = (caller, id) => Boolean(companies.get(id) && canSeeCompany(caller, companies.get(id)))
const visibleSectors = (caller) => (flags.noSectors ? [] : [...sectors.values()].filter((x) => canSeeCompanyId(caller, x.company_id)))
// policy do bucket: <company_id>/<sector_id>/<arquivo>, setor da mesma empresa
const canWriteObject = (caller, path) => {
  const parts = path.split('/')
  if (parts.length !== 3 || !canSeeCompanyId(caller, parts[0])) return false
  return sectors.get(parts[1])?.company_id === parts[0]
}
const canReadObject = (caller, path) => canSeeCompanyId(caller, path.split('/')[0])

// ---------------------------------------------------------------- Auth
const userObj = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' })
const session = (u) => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return { access_token: jwt({ sub: u.id, role: 'authenticated', aud: 'authenticated', exp, email: u.email }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r-' + u.id, user: userObj(u) }
}
const callerFromAuth = (authorization) => {
  const t = (authorization || '').replace(/^Bearer\s+/i, '')
  try {
    return users.get(JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).sub) ?? null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- Edge Function
export const fnLog = []
const createCompanyClient = createHandler({
  async getCaller(authorization) {
    const c = callerFromAuth(authorization)
    return c ? { userId: c.id, isMaster: isMaster(c) } : null
  },
  async createAuthUser({ email, password }) {
    if ([...users.values()].some((u) => u.email === email)) return { error: 'email_exists' }
    const id = randomUUID()
    users.set(id, { id, email, password })
    return { id }
  },
  async deleteAuthUser(id) {
    users.delete(id)
    profiles.delete(id)
  },
  async insertCompany({ name, client_type }) {
    const id = randomUUID()
    addCompany(id, name, { client_type, created_at: new Date().toISOString() })
    const { is_master: _, created_at: __, ...c } = companies.get(id)
    return c
  },
  async deleteCompany(id) {
    companies.delete(id)
  },
  async insertProfile({ id, company_id, email, full_name }) {
    if (flags.failProfileFor === email) throw new Error('falha simulada no insert de profiles')
    profiles.set(id, { id, company_id, role: 'company_manager', email, full_name })
    return { id, email, role: 'company_manager' }
  },
  log: (m, e) => fnLog.push(`${m} ${e ?? ''}`),
})

const uploadPop = createUploadPopHandler({
  async getCaller(authorization) {
    const c = callerFromAuth(authorization)
    return c ? { userId: c.id } : null
  },
  async findSector(authorization, id) {
    const sec = visibleSectors(callerFromAuth(authorization)).find((x) => x.id === id)
    return sec ? { id: sec.id, company_id: sec.company_id } : null
  },
  async uploadObject(authorization, path, data, contentType) {
    if (flags.failUpload) throw new Error('falha simulada no Storage')
    if (!canWriteObject(callerFromAuth(authorization), path)) throw new Error('new row violates row-level security policy')
    objects.set(path, { data: Buffer.from(data), contentType })
  },
  async removeObject(_a, path) {
    objects.delete(path)
  },
  async insertPop(authorization, row) {
    if (!canSeeCompanyId(callerFromAuth(authorization), row.company_id)) throw new Error('rls')
    const pop = { id: randomUUID(), created_at: new Date().toISOString(), ...row }
    pops.set(pop.id, pop)
    const { company_id: _, ...out } = pop
    return out
  },
  log: (m, e) => fnLog.push(`upload-pop: ${m} ${e ?? ''}`),
})

// ---------------------------------------------------------------- REST genérico
// Espelha o db/schemas.sql: RLS (empresa do usuário ou Master), CHECKs, FKs
// compostas (setor da mesma empresa), FK restrict em sectors e o trigger
// protect_company_columns. Erros no formato do PostgREST ({ code, message }).
const indicators = new Map() // sector_indicators
const aiAnalyses = new Map() // ai_analyses
for (const [created_at, summary, suggestions] of [
  ['2026-11-05T10:00:00Z', 'Análise antiga da Promed.', null],
  [
    '2026-11-10T10:00:00Z',
    'Medicina do Trabalho opera acima da capacidade instalada, com déficit diário de horas, enquanto o Administrativo tem folga. ' +
      'Recomenda-se realocar parte da equipe do Administrativo para a Medicina do Trabalho, sem aumentar o quadro total.\n\n' +
      'Segundo parágrafo com detalhes que não aparecem no resumo do painel.',
    [{ from_sector_id: '5b000000-0000-0000-0000-0000000000b2', to_sector_id: '5b000000-0000-0000-0000-00000000000b', employees: 1, reason: 'Administrativo ocioso; Medicina em sobrecarga.' }],
  ],
]) {
  const id = randomUUID()
  aiAnalyses.set(id, { id, company_id: PROMED, summary, redistribution_suggestions: suggestions, model_used: 'claude-sonnet-4.6', requested_by: null, created_at })
}
const TABLES = { companies, sectors, employees, conveniadas, pops, sector_indicators: indicators, ai_analyses: aiAnalyses }
const pgError = (status, code, message) => ({ status, body: { code, message, details: null, hint: null } })
const companyOf = (table, row) => (table === 'companies' ? row.id : row.company_id)
const sameCompanySector = (row) => sectors.get(row.sector_id)?.company_id === row.company_id

function checkRow(table, row) {
  if (table === 'companies' && !['b2b', 'b2c'].includes(row.client_type)) return pgError(400, '23514', 'violates check constraint "companies_client_type_check"')
  if (table === 'sectors' && (!row.name || !(Number(row.daily_productive_hours) >= 0))) return pgError(400, '23514', 'violates check constraint "sectors_daily_productive_hours_check"')
  if (table === 'employees') {
    if (!row.full_name || !Number.isInteger(row.tasks_per_employee) || row.tasks_per_employee < 0) return pgError(400, '23514', 'violates check constraint "employees_tasks_per_employee_check"')
    if (!sameCompanySector(row)) return pgError(409, '23503', 'violates foreign key constraint "employees_sector_same_company_fkey"')
  }
  if (table === 'pops' && !sameCompanySector(row)) return pgError(409, '23503', 'violates foreign key constraint "pops_sector_same_company_fkey"')
  if (table === 'conveniadas' && !row.name) return pgError(400, '23502', 'null value in column "name"')
  return null
}

/** Como o PostgREST: com Accept vnd.pgrst.object (.single()), devolve 1 objeto ou 406. */
function shaped(req, status, rows) {
  if ((req.headers.accept || '').includes('vnd.pgrst.object'))
    return rows.length === 1 ? { status, body: rows[0] } : pgError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned')
  return { status, body: rows }
}

function restTable(table, req, u, caller, body) {
  const store = TABLES[table]
  const master = isMaster(caller)
  const visible = (row) =>
    table === 'companies' ? canSeeCompany(caller, row) : canSeeCompanyId(caller, row.company_id) && !(table === 'sectors' && flags.noSectors)
  // filtros col=eq.valor
  const reserved = new Set(['select', 'order', 'limit', 'offset', 'columns'])
  const matches = (row) => [...u.searchParams].every(([k, v]) => reserved.has(k) || !v.startsWith('eq.') || String(row[k]) === v.slice(3))
  const project = (row) => {
    const cols = (u.searchParams.get('select') || '*').split(',').map((c) => c.trim())
    return cols.includes('*') ? { ...row } : Object.fromEntries(cols.map((c) => [c, row[c]]))
  }
  const wantsRows = (req.headers.prefer || '').includes('return=representation')
  if (flags.failWrites && req.method !== 'GET' && req.method !== 'HEAD') return pgError(500, 'XX000', 'falha simulada')

  if (req.method === 'HEAD') {
    // select(..., { count: 'exact', head: true }) → só o total no Content-Range
    const n = [...store.values()].filter(visible).filter(matches).length
    return { status: 200, headers: { 'Content-Range': `*/${n}` } }
  }

  if (req.method === 'GET') {
    if (flags.failGet === table) return { status: 500, body: { message: 'falha simulada' } }
    if (table === 'companies' && flags.failCompaniesList && !u.searchParams.has('id')) return { status: 500, body: { message: 'falha simulada' } }
    let rows = [...store.values()].filter(visible).filter(matches)
    const order = (u.searchParams.get('order') || '').split(',')[0]
    if (order) {
      const [col, dir] = order.split('.')
      rows.sort((a, b) => String(a[col]).localeCompare(String(b[col]), 'pt-BR') * (dir === 'desc' ? -1 : 1))
    }
    const range = /^(\d+)-(\d+)$/.exec(req.headers.range || '')
    if (range) rows = rows.slice(Number(range[1]), Number(range[2]) + 1)
    const offset = Number(u.searchParams.get('offset') ?? 0)
    if (u.searchParams.has('limit')) rows = rows.slice(offset, offset + Number(u.searchParams.get('limit')))
    // .single(): o PostgREST devolve um objeto (ou 406 se não houver exatamente 1 linha)
    if ((req.headers.accept || '').includes('vnd.pgrst.object')) {
      return rows.length === 1 ? { status: 200, body: project(rows[0]) } : pgError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned')
    }
    return { status: 200, body: rows.map(project) }
  }

  if (req.method === 'POST') {
    const input = JSON.parse(body || '[]')
    const list = Array.isArray(input) ? input : [input]
    const created = []
    for (const item of list) {
      const row = { id: randomUUID(), created_at: new Date().toISOString(), ...(table === 'conveniadas' ? { active: true, notes: null } : {}), ...item }
      if (table === 'companies' ? !master : !canSeeCompanyId(caller, row.company_id))
        return pgError(403, '42501', `new row violates row-level security policy for table "${table}"`)
      const err = checkRow(table, row)
      if (err) return err
      created.push(row)
    }
    for (const row of created) store.set(row.id, row) // tudo ou nada, como numa transação
    return wantsRows ? shaped(req, 201, created.map(project)) : { status: 201 }
  }

  if (req.method === 'PATCH') {
    const patch = JSON.parse(body || '{}')
    const targets = [...store.values()].filter(visible).filter(matches)
    const updated = []
    for (const row of targets) {
      const next = { ...row, ...patch }
      if (table === 'companies' && !master && ['is_master', 'active', 'created_by'].some((k) => k in patch && patch[k] !== row[k]))
        return pgError(403, '42501', 'Somente o Master pode alterar is_master/active')
      if (!(table === 'companies' ? canSeeCompany(caller, next) : canSeeCompanyId(caller, next.company_id)))
        return pgError(403, '42501', `new row violates row-level security policy for table "${table}"`)
      const err = checkRow(table, next)
      if (err) return err
      updated.push(next)
    }
    for (const row of updated) store.set(row.id, row)
    return wantsRows ? shaped(req, 200, updated.map(project)) : { status: 204 }
  }

  if (req.method === 'DELETE') {
    const targets = [...store.values()].filter(visible).filter(matches)
    if (table === 'companies' && !master) return wantsRows ? { status: 200, body: [] } : { status: 204 }
    if (table === 'sectors') {
      const inUse = targets.find((sec) => [...employees.values(), ...pops.values()].some((x) => x.sector_id === sec.id))
      if (inUse) return pgError(409, '23503', 'update or delete on table "sectors" violates foreign key constraint')
    }
    for (const row of targets) store.delete(row.id)
    return wantsRows ? { status: 200, body: targets.map(project) } : { status: 204 }
  }
  return { status: 405, body: { message: 'method not allowed' } }
}

// ---------------------------------------------------------------- RPCs OTZ
// Espelho em JS de calculate_sector_indicators / calculate_company_indicators
// (db/schemas.sql §7). A fonte de verdade é o SQL, testado em db/tests/indicators_test.sql.
const OTZ = { hoursPerTask: 0.5, overloadAbove: 1.0, idleBelow: 0.7 }
const activeCompanyIdOf = (caller) => (ownCompany(caller)?.active ? ownCompany(caller).id : null)
class RpcError extends Error {
  constructor(status, code, message, details = null) {
    super(message)
    Object.assign(this, { status, code, details })
  }
}
function calcSector(caller, sectorId) {
  const sec = sectors.get(sectorId)
  if (!sec) throw new RpcError(400, 'P0002', 'Setor não encontrado')
  if (!(isMaster(caller) || activeCompanyIdOf(caller) === sec.company_id)) throw new RpcError(403, '42501', 'Sem permissão para calcular indicadores deste setor')
  const emps = [...employees.values()].filter((e) => e.sector_id === sectorId)
  const tasks = emps.reduce((t, e) => t + e.tasks_per_employee, 0)
  const nPops = [...pops.values()].filter((x) => x.sector_id === sectorId).length
  const clients = [...conveniadas.values()].filter((c) => c.company_id === sec.company_id && c.active).length
  const missing = []
  if (clients === 0) missing.push('conveniadas ativas')
  if (emps.length === 0) missing.push('colaboradores')
  if (emps.length > 0 && tasks === 0) missing.push('tarefas dos colaboradores')
  if (nPops === 0) missing.push('POPs')
  if (!(Number(sec.daily_productive_hours) > 0)) missing.push('horas produtivas')
  if (missing.length) throw new RpcError(400, 'OTZ01', `Complete os cadastros do setor antes de calcular: ${missing.join(', ')}`, missing.join(','))
  const occ = (tasks * OTZ.hoursPerTask) / Number(sec.daily_productive_hours)
  const row = {
    id: randomUUID(), company_id: sec.company_id, sector_id: sec.id,
    clients_per_employee: Math.round((clients / emps.length) * 100) / 100,
    operational_load: tasks, documental_complexity: nPops,
    available_productive_hours: Number(sec.daily_productive_hours),
    occupancy_index: Math.round(occ * 10000) / 10000,
    status: occ > OTZ.overloadAbove ? 'overload' : occ < OTZ.idleBelow ? 'idle' : 'balanced',
    // garante ordem estável mesmo com cálculos no mesmo milissegundo
    calculated_at: new Date(Date.now() + indicators.size).toISOString(),
  }
  indicators.set(row.id, row)
  return row
}
function rpc(name, caller, args) {
  if (flags.failRpc) throw new RpcError(500, 'XX000', 'falha simulada')
  if (!caller) throw new RpcError(401, '42501', 'permission denied')
  if (name === 'calculate_sector_indicators') return calcSector(caller, args.p_sector_id)
  if (name === 'calculate_company_indicators') {
    if (!(isMaster(caller) || activeCompanyIdOf(caller) === args.p_company_id)) throw new RpcError(403, '42501', 'Sem permissão para calcular indicadores desta empresa')
    let calculated = 0
    const skipped = []
    for (const sec of [...sectors.values()].filter((x) => x.company_id === args.p_company_id).sort((a, b) => a.name.localeCompare(b.name))) {
      try {
        calcSector(caller, sec.id)
        calculated++
      } catch (e) {
        if (e.code !== 'OTZ01') throw e
        skipped.push({ sector_id: sec.id, name: sec.name, missing: e.details.split(',') })
      }
    }
    return { calculated, skipped }
  }
  throw new RpcError(404, 'PGRST202', 'function not found')
}

// ---------------------------------------------------------------- generate-ai-analysis
// Roda o handler.ts REAL (autorização, 412, prompt, checagem das sugestões,
// gravação). Só a chamada ao Claude é simulada: lê os dados do próprio prompt.
let lastAiPrompt = null
const AI_KIND = { 429: 'rate_limited', 529: 'overloaded', 504: 'timeout', 502: 'upstream', 500: 'not_configured' }
const generateAiAnalysis = createAiHandler({
  async getCaller(authorization) {
    const c = callerFromAuth(authorization)
    return c ? { userId: c.id } : null
  },
  async loadContext(authorization, companyId) {
    const caller = callerFromAuth(authorization)
    const company = companies.get(companyId)
    if (!company || !canSeeCompany(caller, company)) return null
    const latest = new Map()
    for (const x of [...indicators.values()].filter((i) => i.company_id === companyId).sort((a, b) => b.calculated_at.localeCompare(a.calculated_at)))
      if (!latest.has(x.sector_id)) latest.set(x.sector_id, x)
    return {
      company: { name: company.name, client_type: company.client_type },
      activeConveniadas: [...conveniadas.values()].filter((c) => c.company_id === companyId && c.active).length,
      sectors: [...sectors.values()].filter((x) => x.company_id === companyId).map((sec) => {
        const l = latest.get(sec.id)
        return {
          id: sec.id, name: sec.name, employees: [...employees.values()].filter((e) => e.sector_id === sec.id).length,
          clients_per_employee: l?.clients_per_employee ?? null, operational_load: l?.operational_load ?? null,
          documental_complexity: l?.documental_complexity ?? null, available_productive_hours: l?.available_productive_hours ?? null,
          occupancy_index: l?.occupancy_index ?? null, status: l?.status ?? null, calculated_at: l?.calculated_at ?? '',
        }
      }),
    }
  },
  async callClaude(system, user) {
    lastAiPrompt = { system, user }
    await new Promise((r) => setTimeout(r, flags.aiDelayMs))
    if (flags.aiStatus) throw new AiServiceError(AI_KIND[flags.aiStatus] ?? 'upstream', 'falha simulada')
    const data = JSON.parse(user.slice(user.indexOf('<dados_empresa>') + 15, user.indexOf('</dados_empresa>')))
    const over = data.setores.find((x) => x.status === 'sobrecarga')
    const donor = data.setores.find((x) => x.status !== 'sobrecarga' && x.colaboradores >= 2)
    return {
      model: 'claude-sonnet-5-5',
      usage: { input_tokens: 1000, output_tokens: 200 },
      output: {
        summary: `Diagnóstico gerado agora. ${data.setores.map((x) => `${x.nome}: ${x.status} (${x.indice_ocupacao_percentual}%)`).join('; ')}.`,
        redistribution_suggestions: over && donor ? [{ from_sector_id: donor.id, to_sector_id: over.id, employees: 1, reason: 'Equilibrar a carga sem aumentar o quadro.' }] : [],
      },
    }
  },
  async insertAnalysis(row) {
    const saved = { id: randomUUID(), created_at: new Date().toISOString(), ...row }
    aiAnalyses.set(saved.id, saved)
    const { company_id: _, requested_by: __, ...analysis } = saved
    return analysis
  },
  log: (m, e) => fnLog.push(`generate-ai-analysis: ${m} ${e ?? ''}`),
})

// ---------------------------------------------------------------- deactivate-company (handler real)
const deactivateCompany = createDeactivateHandler({
  async getCaller(authorization) {
    const c = callerFromAuth(authorization)
    return c ? { userId: c.id, isMaster: isMaster(c) } : null
  },
  async getCompany(id) {
    const c = companies.get(id)
    return c ? { id: c.id, name: c.name, is_master: c.is_master, active: c.active } : null
  },
  async setActive(id, active) {
    companies.get(id).active = active
  },
  async listUserIds(companyId) {
    return [...profiles.values()].filter((p) => p.company_id === companyId).map((p) => p.id)
  },
  async setBanned(userId, banned) {
    if (flags.failBan) throw new Error('Auth fora do ar (simulado)')
    users.get(userId).banned = banned
  },
  log: (m, e) => fnLog.push(`deactivate-company: ${m} ${e ?? ''}`),
})

// ---------------------------------------------------------------- HTTP
const eq = (u, k) => (u.searchParams.get(k) || '').replace(/^eq\./, '')

http
  .createServer(async (req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      return res.end()
    }
    const chunks = []
    for await (const c of req) chunks.push(c)
    const rawBody = Buffer.concat(chunks)
    const body = rawBody.toString('utf8')
    const u = new URL(req.url, 'http://x')
    const send = (s, b) => {
      res.writeHead(s, { ...cors, 'Content-Type': 'application/json' })
      res.end(b === undefined ? '' : JSON.stringify(b))
    }
    // inspeção/controle para o teste E2E (não existem no Supabase)
    if (u.pathname === '/__state')
      return send(200, {
        companies: [...companies.values()].map((c) => c.name),
        users: [...users.values()].map((x) => x.email),
        profiles: profiles.size,
        pops: [...pops.values()].map((x) => ({ title: x.title, storage_path: x.storage_path })),
        sectors: [...sectors.values()].map((x) => ({ name: x.name, company_id: x.company_id, daily_productive_hours: x.daily_productive_hours })),
        employees: [...employees.values()].map((x) => ({ full_name: x.full_name, company_id: x.company_id, sector_id: x.sector_id, tasks_per_employee: x.tasks_per_employee })),
        conveniadas: [...conveniadas.values()].map((x) => ({ name: x.name, company_id: x.company_id, active: x.active })),
        aiCount: aiAnalyses.size,
        lastAiPrompt,
        banned: [...users.values()].filter((x) => x.banned).map((x) => x.email),
        active: Object.fromEntries([...companies.values()].map((c) => [c.name, c.active])),
        companyTypes: Object.fromEntries([...companies.values()].map((c) => [c.name, c.client_type])),
        objects: [...objects.keys()],
        fnLog,
      })
    // zera tudo, menos a OTTIMIZZARE e o Master (cenário ponta a ponta do zero)
    if (u.pathname === '/__reset' && req.method === 'POST') {
      const OTT_ID = 'a0000000-0000-0000-0000-00000000000a'
      const MASTER_ID = 'aaaaaaaa-0000-0000-0000-000000000000'
      for (const id of [...companies.keys()]) if (id !== OTT_ID) companies.delete(id)
      for (const id of [...users.keys()]) if (id !== MASTER_ID) users.delete(id)
      for (const id of [...profiles.keys()]) if (id !== MASTER_ID) profiles.delete(id)
      for (const m of [sectors, employees, conveniadas, pops, objects, indicators, aiAnalyses]) m.clear()
      return send(200, { ok: true })
    }
    if (u.pathname === '/__company' && req.method === 'POST') {
      const { id, active } = JSON.parse(body || '{}')
      Object.assign(companies.get(id), { active })
      return send(200, companies.get(id))
    }
    if (u.pathname === '/__profile' && req.method === 'POST') {
      const { id, role } = JSON.parse(body || '{}')
      Object.assign(profiles.get(id), { role })
      return send(200, profiles.get(id))
    }
    if (u.pathname === '/__flags' && req.method === 'POST') {
      Object.assign(flags, JSON.parse(body || '{}'))
      return send(200, flags)
    }

    // Link assinado (GET): como no Supabase, o token da URL é a autorização — sem apikey
    if (req.method === 'GET' && u.pathname.startsWith('/storage/v1/object/sign/pops/') && u.searchParams.get('token')?.startsWith('tok-')) {
      const path = decodeURIComponent(u.pathname.slice('/storage/v1/object/sign/pops/'.length))
      const obj = objects.get(path)
      if (!obj) return send(404, { message: 'not found' })
      const download = u.searchParams.get('download')
      res.writeHead(200, { ...cors, 'Content-Type': obj.contentType, ...(download !== null ? { 'Content-Disposition': `attachment; filename="${download || path.split('/').pop()}"` } : {}) })
      return res.end(obj.data)
    }

    if (req.headers.apikey !== ANON) return send(401, { message: 'Invalid API key' })
    // atraso simulado (deixa skeletons e spinners observáveis nos testes); não atrasa o login
    if (flags.delayMs && !u.pathname.startsWith('/auth/')) await new Promise((r) => setTimeout(r, flags.delayMs))
    const caller = callerFromAuth(req.headers.authorization)

    // Auth
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
      const { email, password } = JSON.parse(body || '{}')
      const usr = [...users.values()].find((x) => x.email === String(email).toLowerCase())
      if (!usr || usr.password !== password) return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      if (usr.banned) return send(400, { code: 400, error_code: 'user_banned', msg: 'User is banned' })
      return send(200, session(usr))
    }
    if (u.pathname === '/auth/v1/user') return caller ? send(200, userObj(caller)) : send(401, { msg: 'invalid' })
    if (u.pathname === '/auth/v1/logout') return send(204)

    // REST
    if (u.pathname === '/rest/v1/profiles') {
      const p = caller && profiles.get(caller.id)
      // regra: o usuário sempre lê o próprio profile
      const rows = p && eq(u, 'id') === caller.id ? [p] : []
      const r = shaped(req, 200, rows)
      return send(r.status, r.body)
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      try {
        return send(200, rpc(u.pathname.slice('/rest/v1/rpc/'.length), caller, JSON.parse(body || '{}')))
      } catch (e) {
        return send(e.status ?? 500, { code: e.code, message: e.message, details: e.details ?? null, hint: null })
      }
    }
    if (u.pathname.startsWith('/rest/v1/') && TABLES[u.pathname.slice(9)]) {
      const r = restTable(u.pathname.slice(9), req, u, caller, body)
      if (r.headers) res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json', ...r.headers })
      else res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' })
      return res.end(r.body === undefined ? '' : JSON.stringify(r.body))
    }

    // Storage
    if (u.pathname.startsWith('/storage/v1/object/sign/pops/')) {
      const path = decodeURIComponent(u.pathname.slice('/storage/v1/object/sign/pops/'.length))
      if (req.method === 'POST') {
        if (!canReadObject(caller, path) || !objects.has(path)) return send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' })
        return send(200, { signedURL: `/object/sign/pops/${encodeURI(path)}?token=tok-${caller.id}` })
      }
    }
    // download autenticado (storage.from('pops').download): policy de leitura por pasta
    const dl = /^\/storage\/v1\/object\/(?:authenticated\/)?pops\/(.+)$/.exec(u.pathname)
    if (dl && req.method === 'GET') {
      const path = decodeURIComponent(dl[1])
      if (!canReadObject(caller, path) || !objects.has(path)) return send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' })
      const obj = objects.get(path)
      res.writeHead(200, { ...cors, 'Content-Type': obj.contentType })
      return res.end(obj.data)
    }
    if (u.pathname === '/storage/v1/object/pops' && req.method === 'DELETE') {
      const { prefixes = [] } = JSON.parse(body || '{}')
      const removed = prefixes.filter((pth) => canReadObject(caller, pth) && objects.delete(pth))
      return send(200, removed.map((name) => ({ name })))
    }

    // Edge Functions
    if (u.pathname === '/functions/v1/generate-ai-analysis') {
      if (flags.aiNotDeployed) return send(404, { code: 'NOT_FOUND', message: 'Requested function was not found' })
      const r = await generateAiAnalysis(new Request('http://fn/generate-ai-analysis', { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined }))
      res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' })
      return res.end(await r.text())
    }
    if (u.pathname === '/functions/v1/deactivate-company') {
      const r = await deactivateCompany(new Request('http://fn/deactivate-company', { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined }))
      res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' })
      return res.end(await r.text())
    }
    if (u.pathname === '/functions/v1/upload-pop') {
      const r = await uploadPop(new Request('http://fn/upload-pop', { method: req.method, headers: req.headers, body: req.method === 'POST' ? rawBody : undefined }))
      res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' })
      return res.end(await r.text())
    }
    if (u.pathname === '/functions/v1/create-company-client') {
      const r = await createCompanyClient(
        new Request('http://fn/create-company-client', { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined }),
      )
      res.writeHead(r.status, { ...cors, 'Content-Type': 'application/json' })
      return res.end(await r.text())
    }

    send(404, { msg: 'not found ' + u.pathname })
  })
  .listen(PORT, () => console.log(`mock-supabase em http://127.0.0.1:${PORT}`))
