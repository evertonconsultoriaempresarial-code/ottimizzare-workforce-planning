// E2E: desativar/reativar empresa (deactivate-company) e bloqueio do gestor
// de empresa inativa em todas as portas: sessão aberta, novo login, API REST,
// RPC, Edge Functions e Storage.
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const ANON = process.env.E2E_ANON
const OUT = process.argv[2] ?? require('node:os').tmpdir()
const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const OTT = 'a0000000-0000-0000-0000-00000000000a'
const INATIVA = 'd0000000-0000-0000-0000-00000000000d'
const MED = '5b000000-0000-0000-0000-00000000000b'

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const state = () => fetch(API + '/__state').then((r) => r.json())
const flags = (f) => fetch(API + '/__flags', { method: 'POST', body: JSON.stringify(f) })
const call = (token, method, path, body, json = true) =>
  fetch(API + path, {
    method,
    headers: { apikey: ANON, Authorization: 'Bearer ' + token, ...(json ? { 'Content-Type': 'application/json' } : {}) },
    body: body && (json ? JSON.stringify(body) : body),
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))
const tokenOf = (p) => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('-auth-token')))).access_token)
const row = (p, name) => p.locator('tbody tr', { has: p.locator(`td:first-child a:text-is("${name}")`) })
const card = (p, label) => p.locator(`div:has(> p:text-is("${label}")) p.text-2xl`).innerText()
async function login(p, email) {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', 'Senha#123'); await p.click('button[type=submit]')
}

;(async () => {
  const b = await chromium.launch()
  // gestor da Promed com a sessão aberta numa tela de cadastro
  const g = await (await b.newContext()).newPage()
  await login(g, 'gestor@promed.test'); await g.waitForURL('**/dashboard')
  await g.goto(BASE + '/sectors'); await g.waitForSelector('tbody tr td >> text=Medicina do Trabalho')
  const gestorToken = await tokenOf(g)

  // ------------------------------------------------------------ Master desativa pela lista
  const m = await (await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })).newPage()
  await login(m, 'master@ott.test'); await m.waitForURL('**/master/companies')
  await m.waitForSelector('tbody tr td >> text=Promed')
  check((await card(m, 'Empresas ativas')) === '1', 'antes: 1 empresa ativa')
  // o gestor não pode chamar a função
  const byGestor = await call(gestorToken, 'POST', '/functions/v1/deactivate-company', { company_id: INATIVA, active: true })
  check(byGestor.status === 403, 'gestor chamando deactivate-company → 403 (só o Master)', `HTTP ${byGestor.status}`)
  const ott = await call(await tokenOf(m), 'POST', '/functions/v1/deactivate-company', { company_id: OTT })
  check(ott.status === 400 && /OTTIMIZZARE não pode ser desativada/.test(ott.body.message), 'a própria OTTIMIZZARE não pode ser desativada (400)')

  await row(m, 'Promed').locator('button:text-is("Desativar")').click()
  check((await row(m, 'Promed').innerText()).includes('Desativar Promed? O gestor perde o acesso.'), 'desativar pede confirmação explicando o efeito')
  await row(m, 'Promed').locator('button:text-is("Cancelar")').click()
  check((await state()).active.Promed === true, 'Cancelar não desativa')

  await flags({ delayMs: 800 })
  await row(m, 'Promed').locator('button:text-is("Desativar")').click()
  await row(m, 'Promed').locator('button:text-is("Sim, desativar")').click()
  await m.waitForSelector('[role=status]:has-text("Desativando…")', { timeout: 1000 })
  check(true, 'durante a chamada: "Desativando…" com spinner')
  await m.waitForSelector('[role=status]:has-text("desativada")', { timeout: 10_000 })
  await flags({ delayMs: 0 })
  const promedRow = await row(m, 'Promed').innerText()
  check(promedRow.includes('Inativa') && promedRow.includes('Reativar'), 'linha passa a "Inativa" com ação "Reativar"', promedRow)
  check((await card(m, 'Empresas ativas')) === '0', 'card de ativas atualizado (0)')
  const st = await state()
  check(st.active.Promed === false && st.banned.includes('gestor@promed.test'), 'banco: active=false; Auth: gestor da Promed bloqueado')
  await m.screenshot({ path: OUT + '/deactivated-list.png' })

  // ------------------------------------------------------------ o gestor perde o acesso por todas as portas
  await g.evaluate(() => window.dispatchEvent(new Event('focus')))
  const kicked = await g.waitForURL('**/login', { timeout: 10_000 }).then(() => true, () => false)
  check(kicked && (await g.locator('[role=alert]').innerText()) === 'Acesso desativado — contate a OTTIMIZZARE', 'sessão aberta: gestor é desconectado com "Acesso desativado"')
  await g.fill('#email', 'gestor@promed.test'); await g.fill('#password', 'Senha#123'); await g.click('button[type=submit]')
  await g.waitForSelector('[role=alert]')
  check((await g.locator('[role=alert]').innerText()) === 'Acesso desativado — contate a OTTIMIZZARE' && g.url().endsWith('/login'), 'novo login: recusado pelo Auth (user_banned) com "Acesso desativado"')
  await g.fill('#password', 'errada'); await g.click('button[type=submit]'); await g.waitForTimeout(300)
  check((await g.locator('[role=alert]').innerText()) === 'E-mail ou senha inválidos', 'senha errada continua com a mensagem genérica (não revela a situação da conta)')
  // token antigo (emitido antes da desativação) não serve para nada
  const rest = await call(gestorToken, 'GET', '/rest/v1/sectors?select=id')
  check(rest.status === 200 && rest.body.length === 0, 'token antigo: REST não devolve dados (RLS)', JSON.stringify(rest.body))
  const ins = await call(gestorToken, 'POST', '/rest/v1/sectors', { company_id: PROMED, name: 'x', daily_productive_hours: 1 })
  check(ins.status === 403, 'token antigo: não grava dados (RLS)', `HTTP ${ins.status}`)
  const rpc = await call(gestorToken, 'POST', '/rest/v1/rpc/calculate_company_indicators', { p_company_id: PROMED })
  check(rpc.status === 403, 'token antigo: não calcula indicadores', `HTTP ${rpc.status}`)
  const ai = await call(gestorToken, 'POST', '/functions/v1/generate-ai-analysis', { company_id: PROMED })
  check(ai.status === 403, 'token antigo: não solicita análise da IA', `HTTP ${ai.status}`)
  const form = new FormData(); form.set('sector_id', MED); form.set('title', 'x'); form.set('file', new Blob(['x']), 'x.pdf')
  const up = await fetch(API + '/functions/v1/upload-pop', { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + gestorToken }, body: form })
  check(up.status === 404, 'token antigo: não envia POP', `HTTP ${up.status}`)
  const sign = await call(gestorToken, 'POST', `/storage/v1/object/sign/pops/${PROMED}/${MED}/0000aaaa-pop-aso.pdf`, { expiresIn: 60 })
  check(sign.status >= 400, 'token antigo: não baixa arquivos do Storage', `HTTP ${sign.status}`)

  // ------------------------------------------------------------ dados preservados e reativação pelo painel da empresa
  await m.goto(BASE + `/master/companies/${PROMED}`); await m.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')
  check((await m.locator('main').innerText()).includes('Inativa'), 'empresa inativa: Master ainda vê os dados (soft-delete)')
  await m.click('button:text-is("Reativar empresa")')
  await m.click('button:text-is("Sim, reativar")')
  await m.waitForSelector('[role=status]:has-text("reativada")', { timeout: 10_000 })
  check((await m.locator('main').innerText()).includes('Ativa') && (await m.locator('button:text-is("Desativar empresa")').count()) === 1, 'painel: reativada, botão vira "Desativar empresa"')
  const st2 = await state()
  check(st2.active.Promed === true && !st2.banned.includes('gestor@promed.test'), 'banco: active=true; Auth: login liberado')
  // na mesma aba ele volta à tela em que estava quando foi desconectado
  await g.fill('#email', 'gestor@promed.test'); await g.fill('#password', 'Senha#123'); await g.click('button[type=submit]')
  await g.waitForURL('**/sectors'); await g.waitForSelector('tbody tr td >> text=Medicina do Trabalho')
  check(true, 'após reativar, o gestor entra de novo e volta à tela em que estava (/sectors)')
  const g2 = await (await b.newContext()).newPage()
  await login(g2, 'gestor@promed.test'); await g2.waitForURL('**/dashboard')
  check(true, 'após reativar, login numa aba nova cai no /dashboard')

  // ------------------------------------------------------------ falha parcial no Auth
  await flags({ failBan: true })
  await m.click('button:text-is("Desativar empresa")'); await m.click('button:text-is("Sim, desativar")')
  await m.waitForSelector('[role=alert]:has-text("dados já estão bloqueados")', { timeout: 10_000 })
  check((await m.locator('main').innerText()).includes('Inativa') && (await m.locator('button:text-is("Reativar empresa")').count()) === 1,
    'falha ao bloquear no Auth: aviso claro e a tela mostra o estado real (Inativa)')
  await flags({ failBan: false })
  await m.click('button:text-is("Reativar empresa")'); await m.click('button:text-is("Sim, reativar")')
  await m.waitForSelector('[role=status]:has-text("reativada")', { timeout: 10_000 })

  // ------------------------------------------------------------ celular
  const mob = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await login(mob, 'master@ott.test'); await mob.waitForURL('**/master/companies'); await mob.waitForSelector('tbody tr td >> text=Promed')
  const btn = row(mob, 'Promed').locator('button:text-is("Desativar")')
  const h = (await btn.boundingBox())?.height ?? 0
  check(h >= 32 && (await mob.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'celular: ação no cartão, alvo de toque adequado e sem rolagem lateral', `altura ${h}`)

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
