// Supabase simulado (Auth e-mail/senha + REST de profiles/companies) para o teste E2E.
// Usuários: master@ott.test, gestor@promed.test, inativa@x.test, semperfil@x.test — senha Senha#123.
// O RLS real é testado em db/tests/*.sql; aqui só espelhamos o resultado dele.
import http from 'node:http'
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = (p) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(p)}.sig`
const ANON = jwt({ role: 'anon' })
const companies = {
  ott: { id: 'a0000000-0000-0000-0000-00000000000a', name: 'OTTIMIZZARE', active: true },
  promed: { id: 'b0000000-0000-0000-0000-00000000000b', name: 'Promed', active: true },
  inativa: { id: 'd0000000-0000-0000-0000-00000000000d', name: 'Empresa Inativa', active: false },
}
const users = {
  'master@ott.test':   { id: 'aaaaaaaa-0000-0000-0000-000000000000', profile: { company: 'ott', role: 'master', full_name: 'Ana Master' } },
  'gestor@promed.test':{ id: 'bbbbbbbb-0000-0000-0000-000000000000', profile: { company: 'promed', role: 'company_manager', full_name: 'Bruno Gestor' } },
  'inativa@x.test':    { id: 'dddddddd-0000-0000-0000-000000000000', profile: { company: 'inativa', role: 'company_manager', full_name: 'Dora' } },
  'semperfil@x.test':  { id: 'eeeeeeee-0000-0000-0000-000000000000', profile: null },
}
const PASSWORD = 'Senha#123'
const byId = Object.fromEntries(Object.entries(users).map(([email, u]) => [u.id, { email, ...u }]))
export const log = []
const userObj = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' })
const session = (u) => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  return { access_token: jwt({ sub: u.id, role: 'authenticated', aud: 'authenticated', exp, email: u.email }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r-' + u.id, user: userObj(u) }
}
const callerOf = (req) => {
  const t = (req.headers.authorization || '').replace('Bearer ', '')
  try { return byId[JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).sub] ?? null } catch { return null }
}
// RLS simplificado, espelhando o db/schemas.sql
const visibleCompany = (caller, id) => {
  if (!caller?.profile) return null
  const own = companies[caller.profile.company]
  if (!own.active) return null
  const target = Object.values(companies).find((c) => c.id === id)
  if (!target) return null
  return caller.profile.role === 'master' || target.id === own.id ? target : null
}
http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  let body = ''; for await (const c of req) body += c
  const u = new URL(req.url, 'http://x')
  log.push(`${req.method} ${u.pathname}${u.search}`)
  const send = (s, b) => { res.writeHead(s, { ...cors, 'Content-Type': 'application/json' }); res.end(b === undefined ? '' : JSON.stringify(b)) }
  if (req.headers.apikey !== ANON) return send(401, { message: 'Invalid API key' })
  if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
    const { email, password } = JSON.parse(body || '{}')
    const usr = users[email]
    if (!usr || password !== PASSWORD) return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
    return send(200, session({ email, ...usr }))
  }
  if (u.pathname === '/auth/v1/user') { const c = callerOf(req); return c ? send(200, userObj(c)) : send(401, { msg: 'invalid' }) }
  if (u.pathname === '/auth/v1/logout') return send(204)
  if (u.pathname === '/rest/v1/profiles') {
    const c = callerOf(req); const id = (u.searchParams.get('id') || '').replace('eq.', '')
    // regra: o usuário sempre lê o próprio profile
    if (!c || !c.profile || id !== c.id) return send(200, [])
    const p = c.profile
    return send(200, [{ id: c.id, company_id: companies[p.company].id, role: p.role, full_name: p.full_name, email: c.email }])
  }
  if (u.pathname === '/rest/v1/companies') {
    const id = (u.searchParams.get('id') || '').replace('eq.', '')
    const c = visibleCompany(callerOf(req), id)
    return send(200, c ? [c] : [])
  }
  send(404, { msg: 'not found ' + u.pathname })
}).listen(54321, () => console.log('mock-auth up'))
