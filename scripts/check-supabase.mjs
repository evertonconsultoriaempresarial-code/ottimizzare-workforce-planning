#!/usr/bin/env node
// Valida a conexão com o Supabase usando as três variáveis do .env:
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
// Uso: npm run check:supabase   (sai com código 1 se algo falhar)

const TABLES = [
  'companies', 'profiles', 'sectors', 'employees',
  'conveniadas', 'pops', 'sector_indicators', 'ai_analyses',
]

const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
const anon = (process.env.SUPABASE_ANON_KEY ?? '').trim()
const service = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()

let failed = false
const log = (status, label, detail = '') => {
  const icon = { ok: '✔', warn: '!', fail: '✖' }[status]
  if (status === 'fail') failed = true
  console.log(`${icon} ${label}${detail ? ` — ${detail}` : ''}`)
}

function jwtRole(key) {
  const p = key.split('.')
  if (p.length !== 3) return null
  try { return JSON.parse(Buffer.from(p[1], 'base64url').toString()).role ?? null } catch { return null }
}
const isServiceKey = (k) => k.startsWith('sb_secret_') || jwtRole(k) === 'service_role'
const headersFor = (k) => ({ apikey: k, ...(k.startsWith('eyJ') ? { Authorization: `Bearer ${k}` } : {}) })

async function get(path, key) {
  try {
    const res = await fetch(`${url}${path}`, { headers: headersFor(key) })
    let body = null
    try { body = await res.json() } catch { /* corpo vazio */ }
    return { status: res.status, body }
  } catch (e) {
    return { status: 0, body: { message: e.cause?.code ?? e.message } }
  }
}

// 1. Variáveis
console.log('\n1) Variáveis de ambiente')
if (!url) log('fail', 'SUPABASE_URL ausente')
else if (url.includes('SEU-PROJECT-REF')) log('fail', 'SUPABASE_URL ainda é o valor de exemplo do .env.example')
else if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) log('fail', 'SUPABASE_URL deve usar https://', url)
else log('ok', 'SUPABASE_URL', url)
if (!anon) log('fail', 'SUPABASE_ANON_KEY ausente')
else if (isServiceKey(anon)) log('fail', 'SUPABASE_ANON_KEY contém uma chave service role/secret')
else log('ok', 'SUPABASE_ANON_KEY presente')
if (!service) log('fail', 'SUPABASE_SERVICE_ROLE_KEY ausente')
else if (!isServiceKey(service)) log('fail', 'SUPABASE_SERVICE_ROLE_KEY não parece ser service role', 'esperado JWT role=service_role ou sb_secret_…')
else log('ok', 'SUPABASE_SERVICE_ROLE_KEY presente')
if (failed) {
  console.log('\nPreencha o .env (veja .env.example) e rode de novo.')
  process.exit(1)
}

// 2. Anon key
console.log('\n2) Chave anon (frontend)')
const settings = await get('/auth/v1/settings', anon)
if (settings.status === 200) {
  log('ok', 'Auth respondeu')
  if (settings.body?.external?.email) log('ok', 'Login por e-mail/senha habilitado')
  else log('warn', 'Provedor e-mail/senha desabilitado', 'Authentication > Providers > Email')
  if (settings.body?.disable_signup === false)
    log('warn', 'Auto-cadastro aberto', 'o PROCESSO prevê acessos criados só pelo Master; desligue "Allow new users to sign up"')
} else if (settings.status === 0) log('fail', 'Sem resposta do Supabase', settings.body?.message)
else log('fail', 'Auth recusou a chave anon', `HTTP ${settings.status}`)

// 3. Service role
console.log('\n3) Chave service role (somente servidor)')
const admin = await get('/auth/v1/admin/users?per_page=1', service)
if (admin.status === 200) log('ok', 'Acesso administrativo ao Auth confirmado')
else log('fail', 'Service role recusada pelo Auth admin', `HTTP ${admin.status}`)
const anonAdmin = await get('/auth/v1/admin/users?per_page=1', anon)
if (anonAdmin.status === 200) log('fail', 'A chave anon tem acesso administrativo!', 'verifique se as chaves não foram trocadas')
else log('ok', 'Chave anon sem acesso administrativo', `HTTP ${anonAdmin.status}`)

// 4. Schema (informativo: db/schemas.sql é a tarefa seguinte da Fase 1)
console.log('\n4) Tabelas do db/schemas.sql')
const missing = []
for (const t of TABLES) {
  const r = await get(`/rest/v1/${t}?select=*&limit=0`, service)
  if (r.status === 200) log('ok', t)
  else if (r.status === 404 || r.body?.code === 'PGRST205' || r.body?.code === '42P01') missing.push(t)
  else log('fail', t, `HTTP ${r.status} ${r.body?.message ?? ''}`.trim())
}
if (missing.length) log('warn', `Ainda não criadas: ${missing.join(', ')}`, 'rode db/schemas.sql no SQL Editor')

console.log(failed ? '\nResultado: FALHOU\n' : '\nResultado: conexão com o Supabase validada\n')
process.exit(failed ? 1 : 0)
