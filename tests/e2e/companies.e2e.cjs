// E2E: Master lista empresas, cadastra uma nova via create-company-client e o
// gestor recém-criado loga e cai no /dashboard. Rode com: npm run test:e2e
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const PW = 'Senha#123'
const OUT = process.argv[2] ?? require('node:os').tmpdir()

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const state = () => fetch(API + '/__state').then((r) => r.json())
const flags = (f) => fetch(API + '/__flags', { method: 'POST', body: JSON.stringify(f) })
const rowNames = (p) => p.locator('tbody tr td:first-child').allInnerTexts().then((a) => a.map((t) => t.replace(/\s*sobrecarga$/, '').trim()))
const card = (p, label) => p.locator(`div:has(> p:text-is("${label}")) p.text-2xl`).innerText()
async function login(p, email, pw = PW) {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', pw); await p.click('button[type=submit]')
}
async function fillForm(p, d) {
  await p.fill('#name', d.name)
  await p.check(`input[name=client_type][value=${d.type}]`)
  await p.fill('#manager_full_name', d.manager)
  await p.fill('#manager_email', d.email)
  await p.fill('#manager_password', d.password)
}

;(async () => {
  const b = await chromium.launch()
  const p = await (await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 })).newPage()

  // 1. lista
  await login(p, 'master@ott.test'); await p.waitForURL('**/master/companies')
  await p.waitForSelector('tbody tr td >> text=Promed')
  const names = await rowNames(p)
  check(names.join('|') === 'Promed|Empresa Inativa', 'lista mostra as empresas-clientes (sem a própria OTTIMIZZARE), mais recentes primeiro', names.join('|'))
  check((await card(p, 'Total de empresas')) === '2' && (await card(p, 'Empresas ativas')) === '1', 'cards: total 2, ativas 1')
  check((await p.locator('tbody').innerText()).includes('Inativa') && (await p.locator('tbody').innerText()).includes('B2C'), 'colunas de status e tipo de cliente')
  await p.fill('input[type=search]', 'PRO')
  check((await rowNames(p)).join('|') === 'Promed', 'busca por nome (sem diferenciar maiúsculas)')
  await p.fill('input[type=search]', '')
  await p.selectOption('select', 'inactive')
  check((await rowNames(p)).join('|') === 'Empresa Inativa', 'filtro: inativas')
  await p.selectOption('select', 'active')
  check((await rowNames(p)).join('|') === 'Promed', 'filtro: ativas')
  await p.selectOption('select', 'all')
  await p.fill('input[type=search]', 'zzz')
  check((await p.locator('tbody').innerText()).includes('Nenhuma empresa encontrada'), 'filtro sem resultado mostra aviso')
  await p.fill('input[type=search]', '')
  await p.screenshot({ path: OUT + '/companies-list.png' })

  // 2. erro de carregamento + tentar novamente
  await flags({ failCompaniesList: true })
  await p.reload(); await p.waitForSelector('[role=alert]')
  check((await p.locator('[role=alert]').innerText()).includes('Não foi possível carregar as empresas'), 'erro: banner "Não foi possível carregar as empresas"')
  await flags({ failCompaniesList: false })
  await p.click('text=Tentar novamente'); await p.waitForSelector('tbody tr td >> text=Promed')
  check(true, 'erro: "Tentar novamente" recarrega a lista')

  // 3. formulário
  await p.click('main >> text=Cadastrar empresa'); await p.waitForURL('**/master/companies/new')
  const submit = p.locator('button[type=submit]')
  check(await submit.isDisabled(), 'form: "Criar empresa" desabilitado em branco')
  await p.fill('#name', 'Acme Saúde'); await p.fill('#manager_full_name', 'Carla Gestora')
  check(await submit.isDisabled(), 'form: desabilitado com campos obrigatórios faltando')
  await p.check('input[name=client_type][value=b2c]')
  await p.fill('#manager_email', 'carla@'); await p.fill('#manager_password', '123')
  check((await p.locator('main').innerText()).includes('E-mail inválido') && (await p.locator('main').innerText()).includes('Mínimo de 8 caracteres'), 'form: validação de e-mail e senha')
  check(await submit.isDisabled(), 'form: desabilitado com dados inválidos')

  // 4. e-mail duplicado → 409, dados mantidos
  await p.fill('#manager_email', 'gestor@promed.test'); await p.fill('#manager_password', 'SenhaForte#1')
  await submit.click(); await p.waitForSelector('[role=alert]')
  check((await p.locator('[role=alert]').innerText()) === 'Este e-mail já está em uso', 'e-mail já usado: "Este e-mail já está em uso"')
  check((await p.inputValue('#name')) === 'Acme Saúde' && (await p.inputValue('#manager_password')) === 'SenhaForte#1', 'e-mail já usado: formulário mantém os dados')
  check(!(await state()).companies.includes('Acme Saúde'), 'e-mail já usado: nenhuma empresa criada')

  // 5. falha ao criar profile → compensação, sem órfãos
  await flags({ failProfileFor: 'falha@acme.test' })
  await p.fill('#manager_email', 'falha@acme.test'); await submit.click()
  await p.waitForFunction(() => document.querySelector('[role=alert]')?.textContent === 'Falha ao criar o acesso do gestor')
  const st = await state()
  check(!st.companies.includes('Acme Saúde') && !st.users.includes('falha@acme.test'), 'falha no profile: "Falha ao criar o acesso do gestor" e nada órfão (empresa e usuário removidos)')
  await flags({ failProfileFor: '' })

  // 6. sucesso
  await p.fill('#manager_email', 'Carla@Acme.test')
  await p.screenshot({ path: OUT + '/company-new.png' })
  await submit.click(); await p.waitForURL('**/master/companies')
  await p.waitForSelector('[role=status]')
  check((await p.locator('[role=status]').innerText()).includes('Acme Saúde') && (await p.locator('[role=status]').innerText()).includes('carla@acme.test'), 'sucesso: volta à lista com aviso (e-mail normalizado)')
  await p.waitForSelector('tbody tr td >> text=Acme Saúde')
  check((await rowNames(p))[0] === 'Acme Saúde', 'sucesso: nova empresa no topo da lista')
  check((await card(p, 'Total de empresas')) === '3', 'sucesso: total passa a 3')
  await p.screenshot({ path: OUT + '/companies-created.png' })
  await p.reload(); await p.waitForSelector('tbody tr')
  check((await p.locator('[role=status]').count()) === 0, 'aviso de sucesso não reaparece ao recarregar')

  // 7. o gestor recém-criado loga e cai no /dashboard
  await p.click('text=Sair'); await p.waitForURL('**/login')
  await login(p, 'carla@acme.test', 'SenhaForte#1'); await p.waitForURL('**/dashboard')
  check(true, 'novo gestor: login e redirecionamento para /dashboard')
  check((await p.locator('header').innerText()).includes('Acme Saúde'), 'novo gestor: cabeçalho mostra a empresa dele')
  check((await p.locator('aside nav ul li').allInnerTexts())[0] === 'Painel', 'novo gestor: menu do Gestor')
  await p.goto(BASE + '/master/companies'); await p.waitForURL('**/dashboard')
  check(true, 'novo gestor: não acessa /master/companies')
  // chamar a Edge Function direto com o token do gestor → 403 (RS-03)
  const status = await p.evaluate(async ({ api, anon }) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
    const token = JSON.parse(localStorage.getItem(key)).access_token
    const r = await fetch(api + '/functions/v1/create-company-client', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, apikey: anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'X', client_type: 'b2b', manager_email: 'x@x.test', manager_password: '12345678', manager_full_name: 'X' }),
    })
    return r.status
  }, { api: API, anon: process.env.E2E_ANON })
  check(status === 403, `novo gestor: chamada direta à create-company-client → 403 (RS-03)`, `HTTP ${status}`)
  await p.screenshot({ path: OUT + '/new-manager-dashboard.png' })

  // 8. celular: lista sem rolagem horizontal da página
  const m = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await login(m, 'master@ott.test'); await m.waitForURL('**/master/companies'); await m.waitForSelector('tbody tr td >> text=Promed')
  const sw = await m.evaluate(() => document.documentElement.scrollWidth)
  check(sw <= 390, 'celular: página sem rolagem horizontal (tabela rola dentro do quadro)', String(sw))
  await m.screenshot({ path: OUT + '/companies-mobile.png', fullPage: true })

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
