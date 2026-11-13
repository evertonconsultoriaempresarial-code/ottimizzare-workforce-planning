// E2E: matriz de acesso — cada rota × visitante / Gestor / Master — e casos de
// sessão: empresa desativada com o gestor logado, mudança de papel, logout em
// outra aba, links diretos e redirecionamento pós-login por papel.
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const GESTOR_ID = 'bbbbbbbb-0000-0000-0000-000000000000'

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const post = (path, body) => fetch(API + path, { method: 'POST', body: JSON.stringify(body) })
async function login(p, email) {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', 'Senha#123'); await p.click('button[type=submit]')
  await p.waitForSelector('main h1')
}
/** abre a rota e devolve onde o usuário terminou (caminho + título) */
async function land(p, path) {
  await p.goto(BASE + path)
  await p.waitForSelector('main h1, form h2:text-is("Entrar")', { timeout: 10_000 })
  await p.waitForTimeout(250) // deixa redirecionamentos encadeados terminarem
  return { path: new URL(p.url()).pathname, title: await p.locator('main h1, form h2').first().innerText() }
}

const OPS = ['/dashboard', '/company-profile', '/sectors', '/employees', '/conveniadas', '/pops', '/indicators', '/ai-analysis']
const MASTER = ['/master/companies', '/master/companies/new', `/master/companies/${PROMED}`]

;(async () => {
  const b = await chromium.launch()

  // ------------------------------------------------------------ visitante
  const anon = await (await b.newContext()).newPage()
  for (const path of [...OPS, ...MASTER, '/', '/rota-inexistente']) {
    const r = await land(anon, path)
    check(r.path === '/login', `visitante em ${path} → /login`, r.path)
  }

  // ------------------------------------------------------------ Gestor
  const g = await (await b.newContext()).newPage()
  await g.goto(BASE + '/login'); await g.fill('#email', 'gestor@promed.test'); await g.fill('#password', 'Senha#123'); await g.click('button[type=submit]')
  await g.waitForURL('**/dashboard'); check(true, 'login do Gestor → /dashboard')
  for (const path of OPS) {
    const r = await land(g, path)
    check(r.path === path, `Gestor acessa ${path}`, r.path)
  }
  for (const path of MASTER) {
    const r = await land(g, path)
    check(r.path === '/dashboard', `Gestor em ${path} → /dashboard (bloqueado)`, r.path)
  }
  check((await land(g, '/')).path === '/dashboard', 'Gestor em / → /dashboard')
  check((await land(g, '/login')).path === '/dashboard', 'Gestor já logado em /login → /dashboard')
  const nf = await land(g, '/rota-inexistente')
  check(nf.title === 'Página não encontrada' && (await g.locator('aside').count()) > 0, 'Gestor em rota inexistente → 404 dentro do layout')
  check((await g.locator('aside nav a[href^="/master"]').count()) === 0, 'menu do Gestor não tem links do Master')

  // ------------------------------------------------------------ Master
  const m = await (await b.newContext()).newPage()
  await m.goto(BASE + '/login'); await m.fill('#email', 'master@ott.test'); await m.fill('#password', 'Senha#123'); await m.click('button[type=submit]')
  await m.waitForURL('**/master/companies'); check(true, 'login do Master → /master/companies')
  for (const path of MASTER) {
    const r = await land(m, path)
    check(r.path === path, `Master acessa ${path}`, r.path)
  }
  check((await land(m, '/')).path === '/master/companies', 'Master em / → /master/companies')
  check((await land(m, '/login')).path === '/master/companies', 'Master já logado em /login → /master/companies')
  const md = await land(m, '/dashboard')
  check(md.path.startsWith('/master/companies'), 'Master em /dashboard → painel do Master', md.path)
  const ms = await land(m, '/sectors')
  check(ms.path === '/sectors' && (await m.locator('#working-company').count()) === 1, 'Master em tela de operação: trabalha com seletor de empresa')
  check((await m.locator('aside nav a').allInnerTexts()).join('|') === 'Empresas-clientes|Cadastrar empresa', 'menu do Master só com itens do Master')

  // links diretos guardados antes do login
  const deep = await (await b.newContext()).newPage()
  await deep.goto(BASE + '/conveniadas'); await deep.waitForURL('**/login')
  await deep.fill('#email', 'gestor@promed.test'); await deep.fill('#password', 'Senha#123'); await deep.click('button[type=submit]')
  await deep.waitForURL('**/conveniadas'); check(true, 'link direto do Gestor é preservado após o login')
  const deepM = await (await b.newContext()).newPage()
  await deepM.goto(BASE + `/master/companies/${PROMED}`); await deepM.waitForURL('**/login')
  await deepM.fill('#email', 'master@ott.test'); await deepM.fill('#password', 'Senha#123'); await deepM.click('button[type=submit]')
  await deepM.waitForURL(`**/master/companies/${PROMED}`); check(true, 'link direto do Master é preservado após o login')

  // ------------------------------------------------------------ sessão
  // logout em outra aba encerra esta também
  const ctx2 = await b.newContext()
  const tabA = await ctx2.newPage(); await login(tabA, 'gestor@promed.test')
  const tabB = await ctx2.newPage(); await tabB.goto(BASE + '/sectors'); await tabB.waitForSelector('main h1')
  await tabA.click('header >> text=Sair'); await tabA.waitForURL('**/login')
  const outB = await tabB.waitForURL('**/login', { timeout: 10_000 }).then(() => true, () => false)
  check(outB, 'logout em uma aba encerra a sessão nas outras abas')

  // empresa desativada pelo Master com o gestor logado (RS-18)
  await g.goto(BASE + '/sectors'); await g.waitForSelector('main h1')
  await post('/__company', { id: PROMED, active: false })
  await g.evaluate(() => window.dispatchEvent(new Event('focus'))) // gestor volta para a aba
  const kicked = await g.waitForURL('**/login', { timeout: 10_000 }).then(() => true, () => false)
  check(kicked && (await g.locator('[role=alert]').innerText()) === 'Acesso desativado — contate a OTTIMIZZARE', 'empresa desativada com o gestor logado: sessão encerrada com "Acesso desativado"')
  await g.fill('#email', 'gestor@promed.test'); await g.fill('#password', 'Senha#123'); await g.click('button[type=submit]')
  await g.waitForSelector('[role=alert]:has-text("Acesso desativado")')
  check(g.url().endsWith('/login'), 'empresa desativada: novo login também é recusado')
  await post('/__company', { id: PROMED, active: true })

  // papel alterado no banco com o usuário logado: ao voltar o foco para a aba
  // o perfil é revalidado e os guards seguem o papel novo — sem recarregar a página
  const r = await (await b.newContext()).newPage(); await login(r, 'gestor@promed.test')
  const spaGo = (path) => r.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')) }, path)
  await spaGo('/master/companies'); await r.waitForURL('**/dashboard')
  check(true, 'gestor navegando internamente para /master/companies é barrado')
  await post('/__profile', { id: GESTOR_ID, role: 'master' })
  await r.evaluate(() => window.dispatchEvent(new Event('focus')))
  await r.waitForFunction(() => document.querySelector('aside')?.textContent.includes('Administrador OTTIMIZZARE'), null, { timeout: 5000 })
  await spaGo('/master/companies'); await r.waitForSelector('main h1:text-is("Empresas-clientes")')
  check(new URL(r.url()).pathname === '/master/companies', 'promovido a Master: após revalidar, acessa /master/* sem novo login')
  await post('/__profile', { id: GESTOR_ID, role: 'company_manager' })
  await r.evaluate(() => window.dispatchEvent(new Event('focus')))
  await r.waitForURL('**/dashboard', { timeout: 5000 })
  check(true, 'rebaixado a Gestor: é retirado de /master/* assim que a aba volta ao foco')

  // senha errada e usuário inexistente não revelam qual campo errou
  const bad = await (await b.newContext()).newPage()
  await bad.goto(BASE + '/login'); await bad.fill('#email', 'gestor@promed.test'); await bad.fill('#password', 'errada'); await bad.click('button[type=submit]')
  const m1 = await bad.locator('[role=alert]').innerText()
  await bad.fill('#email', 'ninguem@x.test'); await bad.fill('#password', 'Senha#123'); await bad.click('button[type=submit]')
  await bad.waitForTimeout(300)
  const m2 = await bad.locator('[role=alert]').innerText()
  check(m1 === m2 && m1 === 'E-mail ou senha inválidos', 'erro de login genérico (não revela se o e-mail existe)')

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
