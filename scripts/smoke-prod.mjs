#!/usr/bin/env node
// Teste de fumaça em PRODUÇÃO — valida de ponta a ponta, como um usuário real
// (só chave anon + login do Master; nunca a service role):
//   site no ar e rotas da SPA · login do Master · create-company-client · login
//   do gestor · cadastros sob RLS · upload-pop · cálculo dos indicadores (valores
//   conferidos) · generate-ai-analysis com o Claude · isolamento · deactivate-company
// Cria a empresa "Teste de implantação <data>" e a DESATIVA no fim (fica inativa).
//
// Uso:
//   APP_URL=https://... SUPABASE_URL=https://xxx.supabase.co SUPABASE_ANON_KEY=... \
//   MASTER_EMAIL=... MASTER_PASSWORD=... node scripts/smoke-prod.mjs
// Opcional: SMOKE_EMAIL_DOMAIN (padrão example.com), SKIP_AI=1 (não chama o Claude).
import { createClient } from '@supabase/supabase-js'

const env = (k, def) => process.env[k] ?? def
const URL_ = env('SUPABASE_URL'), ANON = env('SUPABASE_ANON_KEY'), APP = env('APP_URL')
const MASTER_EMAIL = env('MASTER_EMAIL'), MASTER_PASSWORD = env('MASTER_PASSWORD')
for (const [k, v] of Object.entries({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: ANON, MASTER_EMAIL, MASTER_PASSWORD }))
  if (!v) { console.error(`Defina ${k}`); process.exit(2) }

let failures = 0
const step = async (name, fn) => {
  const t0 = Date.now()
  try {
    const detail = await fn()
    console.log(`ok   ${name}${detail ? ` — ${detail}` : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
    return true
  } catch (e) {
    failures++
    console.log(`FAIL ${name} — ${e.message}`)
    return false
  }
}
const must = (cond, msg) => { if (!cond) throw new Error(msg) }
const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } })
const fnError = async (error) => (error?.context?.json ? (await error.context.json().catch(() => ({}))).message ?? error.message : error?.message)

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
const tag = Date.now().toString(36)
const gestor = { email: `implantacao+${tag}@${env('SMOKE_EMAIL_DOMAIN', 'example.com')}`, password: `Smoke#${tag}A1` }
const companyName = `Teste de implantação ${stamp}`
let company, master, g

// 1. frontend
if (APP) {
  await step('site no ar (/login) com o app React', async () => {
    const r = await fetch(new URL('/login', APP)); const html = await r.text()
    must(r.ok && html.includes('<div id="root">'), `HTTP ${r.status}`)
    return `HTTP ${r.status}`
  })
  await step('rota interna (/dashboard) servida pela SPA, sem 404', async () => {
    const r = await fetch(new URL('/dashboard', APP)); must(r.ok, `HTTP ${r.status} — falta a regra de SPA (vercel.json / _redirects)`)
  })
  await step('bundle aponta para este Supabase e não expõe a service role', async () => {
    const html = await (await fetch(APP)).text()
    const js = [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => m[1])
    const code = (await Promise.all(js.map((s) => fetch(new URL(s, APP)).then((r) => r.text())))).join('\n')
    must(code.includes(new URL(URL_).host), 'o bundle não contém a SUPABASE_URL de produção')
    for (const jwt of code.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) ?? [])
      must(JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')).role !== 'service_role', 'service role exposta no bundle!')
  })
}

// 2. Master
await step('login do Master', async () => {
  master = client()
  const { data, error } = await master.auth.signInWithPassword({ email: MASTER_EMAIL, password: MASTER_PASSWORD })
  must(!error, error?.message)
  const { data: p } = await master.from('profiles').select('role').eq('id', data.user.id).single()
  must(p?.role === 'master', `role = ${p?.role} (rode db/seed_first_master.sql)`)
})
await step('create-company-client: Master cria a empresa de teste e o gestor', async () => {
  const { data, error } = await master.functions.invoke('create-company-client', {
    body: { name: companyName, client_type: 'b2b', manager_full_name: 'Gestor de implantação', manager_email: gestor.email, manager_password: gestor.password },
  })
  must(!error, await fnError(error))
  company = data.company
  return company.name
})

// 3. gestor
await step('login do gestor recém-criado (role company_manager)', async () => {
  must(company, 'empresa não criada')
  g = client()
  const { data, error } = await g.auth.signInWithPassword(gestor)
  must(!error, error?.message)
  const { data: p } = await g.from('profiles').select('role, company_id').eq('id', data.user.id).single()
  must(p.role === 'company_manager' && p.company_id === company.id, JSON.stringify(p))
})
let sectorId
await step('cadastros do gestor sob o RLS (setor, 2 colaboradores, 3 conveniadas)', async () => {
  const s = await g.from('sectors').insert({ company_id: company.id, name: 'Setor de teste', daily_productive_hours: 14 }).select('id').single()
  must(!s.error, s.error?.message); sectorId = s.data.id
  const e = await g.from('employees').insert([10, 12].map((t, i) => ({ company_id: company.id, sector_id: sectorId, full_name: `Colaborador ${i + 1}`, tasks_per_employee: t })))
  must(!e.error, e.error?.message)
  const c = await g.from('conveniadas').insert([1, 2, 3].map((i) => ({ company_id: company.id, name: `Conveniada ${i}`, active: true })))
  must(!c.error, c.error?.message)
})
await step('upload-pop: POP no bucket privado em company_id/sector_id/', async () => {
  const form = new FormData()
  form.set('sector_id', sectorId); form.set('title', 'POP de teste'); form.set('file', new Blob(['%PDF-1.4 teste'], { type: 'application/pdf' }), 'pop-teste.pdf')
  const { data, error } = await g.functions.invoke('upload-pop', { body: form })
  must(!error, await fnError(error))
  must(data.pop.storage_path.startsWith(`${company.id}/${sectorId}/`), data.pop.storage_path)
  const dl = await g.storage.from('pops').download(data.pop.storage_path)
  must(!dl.error && (await dl.data.text()).includes('teste'), 'download do arquivo falhou')
})
await step('calculate_company_indicators: 5 indicadores e status corretos', async () => {
  const { data, error } = await g.rpc('calculate_company_indicators', { p_company_id: company.id })
  must(!error, error?.message); must(data.calculated === 1, JSON.stringify(data))
  const { data: r } = await g.from('sector_indicators').select('*').eq('sector_id', sectorId).order('calculated_at', { ascending: false }).limit(1).single()
  // 3 conveniadas ÷ 2 = 1,5 · carga 22 · 1 POP · 14 h · 22 × 0,5 h ÷ 14 h = 0,7857 → equilíbrio
  const got = [Number(r.clients_per_employee), r.operational_load, r.documental_complexity, Number(r.available_productive_hours), Number(r.occupancy_index), r.status]
  must(JSON.stringify(got) === JSON.stringify([1.5, 22, 1, 14, 0.7857, 'balanced']), JSON.stringify(got))
  return got.join(' · ')
})
if (env('SKIP_AI') !== '1')
  await step('generate-ai-analysis: diagnóstico do Claude gravado em ai_analyses', async () => {
    const { data, error } = await g.functions.invoke('generate-ai-analysis', { body: { company_id: company.id } })
    must(!error, await fnError(error))
    must(data.analysis.summary.length > 50, 'diagnóstico vazio')
    const { count } = await g.from('ai_analyses').select('id', { count: 'exact', head: true }).eq('company_id', company.id)
    must(count === 1, `ai_analyses = ${count}`)
    console.log(`\n     modelo: ${data.analysis.model_used}\n     diagnóstico: ${data.analysis.summary.slice(0, 400).replace(/\n+/g, ' ')}…\n`)
    return data.analysis.model_used
  })
await step('isolamento: o gestor só enxerga a própria empresa', async () => {
  const { data } = await g.from('companies').select('id')
  must(data.length === 1 && data[0].id === company.id, `vê ${data.length} empresas`)
})

// 4. limpeza: desativa a empresa de teste (e confirma o bloqueio)
await step('deactivate-company: desativa a empresa de teste', async () => {
  must(company, 'empresa não criada')
  const { error } = await master.functions.invoke('deactivate-company', { body: { company_id: company.id } })
  must(!error, await fnError(error))
})
await step('gestor de empresa desativada não consegue entrar', async () => {
  must(company, 'empresa não criada')
  const { error } = await client().auth.signInWithPassword(gestor)
  must(error?.code === 'user_banned', `esperado user_banned, veio ${error?.code ?? 'login aceito'}`)
})

console.log(failures ? `\n${failures} etapa(s) falharam` : `\nprodução validada de ponta a ponta ("${companyName}" ficou desativada)`)
process.exit(failures ? 1 : 0)
