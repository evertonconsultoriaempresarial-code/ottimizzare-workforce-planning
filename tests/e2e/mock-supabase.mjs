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

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (p) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(p)}.sig`
export const ANON = jwt({ role: 'anon' })
const PASSWORD = 'Senha#123'
const PORT = Number(process.env.MOCK_PORT ?? 54321)

// ---------------------------------------------------------------- estado
// falhas simuladas, ligadas pelo teste via POST /__flags
const flags = { failProfileFor: '', failCompaniesList: false }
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

// ---------------------------------------------------------------- HTTP
const eq = (u, k) => (u.searchParams.get(k) || '').replace(/^eq\./, '')

http
  .createServer(async (req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors)
      return res.end()
    }
    let body = ''
    for await (const c of req) body += c
    const u = new URL(req.url, 'http://x')
    const send = (s, b) => {
      res.writeHead(s, { ...cors, 'Content-Type': 'application/json' })
      res.end(b === undefined ? '' : JSON.stringify(b))
    }
    // inspeção/controle para o teste E2E (não existem no Supabase)
    if (u.pathname === '/__state')
      return send(200, { companies: [...companies.values()].map((c) => c.name), users: [...users.values()].map((x) => x.email), profiles: profiles.size, fnLog })
    if (u.pathname === '/__flags' && req.method === 'POST') {
      Object.assign(flags, JSON.parse(body || '{}'))
      return send(200, flags)
    }

    if (req.headers.apikey !== ANON) return send(401, { message: 'Invalid API key' })
    const caller = callerFromAuth(req.headers.authorization)

    // Auth
    if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
      const { email, password } = JSON.parse(body || '{}')
      const usr = [...users.values()].find((x) => x.email === String(email).toLowerCase())
      if (!usr || usr.password !== password) return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      return send(200, session(usr))
    }
    if (u.pathname === '/auth/v1/user') return caller ? send(200, userObj(caller)) : send(401, { msg: 'invalid' })
    if (u.pathname === '/auth/v1/logout') return send(204)

    // REST
    if (u.pathname === '/rest/v1/profiles') {
      const p = caller && profiles.get(caller.id)
      // regra: o usuário sempre lê o próprio profile
      return send(200, p && eq(u, 'id') === caller.id ? [p] : [])
    }
    if (u.pathname === '/rest/v1/companies') {
      let rows = [...companies.values()].filter((c) => canSeeCompany(caller, c))
      if (u.searchParams.has('id')) rows = rows.filter((c) => c.id === eq(u, 'id'))
      if (u.searchParams.has('is_master')) rows = rows.filter((c) => String(c.is_master) === eq(u, 'is_master'))
      if ((u.searchParams.get('order') || '').startsWith('created_at.desc')) rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
      if (flags.failCompaniesList && !u.searchParams.has('id')) return send(500, { message: 'falha simulada' })
      return send(200, rows)
    }
    if (u.pathname === '/rest/v1/sector_indicators') return send(200, [])

    // Edge Functions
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
