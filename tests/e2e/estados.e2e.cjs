// E2E: auditoria dos estados de carregando / vazio / erro em TODAS as listas e
// dos botões demorados (cálculo de indicadores, análise da IA, salvar, upload).
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const OUT = process.argv[2] ?? require('node:os').tmpdir()

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const flags = (f) => fetch(API + '/__flags', { method: 'POST', body: JSON.stringify(f) })
const state = () => fetch(API + '/__state').then((r) => r.json())
async function login(p, email, pw = 'Senha#123') {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', pw); await p.click('button[type=submit]')
}
async function logout(p) { await p.click('header >> text=Sair'); await p.waitForURL('**/login') }
const visible = (p, sel) => p.locator(sel).first().isVisible().catch(() => false)

// Cada lista: rota, tabela que falha, texto que prova que os dados chegaram e a mensagem de vazio
const LISTS = [
  { path: '/sectors', table: 'sectors', loaded: 'Medicina do Trabalho', empty: 'Nenhum setor cadastrado', error: 'Não foi possível carregar os setores' },
  { path: '/employees', table: 'employees', loaded: 'Ana Souza', empty: 'Nenhum setor cadastrado', error: 'Não foi possível carregar os colaboradores' },
  { path: '/conveniadas', table: 'conveniadas', loaded: 'Construtora Alfa', empty: 'Nenhuma conveniada cadastrada', error: 'Não foi possível carregar as conveniadas' },
  { path: '/pops', table: 'pops', loaded: 'POP - Emissão de ASO', empty: 'Nenhum setor cadastrado', error: 'Não foi possível carregar os POPs' },
  { path: '/indicators', table: 'sector_indicators', loaded: 'Medicina do Trabalho', empty: 'A empresa ainda não tem setores', error: 'Não foi possível carregar os indicadores' },
  { path: '/ai-analysis', table: 'ai_analyses', loaded: 'Medicina do Trabalho opera acima', empty: 'Nenhuma análise da IA ainda', error: 'Não foi possível carregar as análises da IA' },
  { path: '/dashboard', table: 'sectors', loaded: 'Primeiros passos', empty: 'Primeiros passos', error: 'Não foi possível carregar o painel' },
]

;(async () => {
  const b = await chromium.launch()
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })).newPage()

  // ------------------------------------------------------------ listas do Gestor
  await login(p, 'gestor@promed.test'); await p.waitForURL('**/dashboard')
  for (const l of LISTS) {
    // carregando: com o servidor lento, aparece skeleton antes dos dados
    await flags({ delayMs: 1500 })
    await p.goto(BASE + l.path)
    await p.waitForSelector('main h1')
    const skeleton = await p.waitForSelector('main .animate-pulse, main [aria-busy=true]', { timeout: 1200 }).then(() => true, () => false)
    const notYet = !(await p.locator('main').innerText()).includes(l.loaded)
    await flags({ delayMs: 0 })
    await p.waitForSelector(`main >> text=${l.loaded}`, { timeout: 10_000 })
    check(skeleton && notYet, `${l.path}: skeleton enquanto carrega`)

    // erro: banner claro + dica + "Tentar novamente" que recupera
    await flags({ failGet: l.table }); await p.reload()
    const banner = p.locator('[role=alert]', { hasText: l.error })
    const shown = await banner.waitFor({ timeout: 10_000 }).then(() => true, () => false)
    const txt = shown ? await banner.innerText() : ''
    await flags({ failGet: '' })
    if (shown) await banner.locator('button:text-is("Tentar novamente")').click()
    const recovered = await p.waitForSelector(`main >> text=${l.loaded}`, { timeout: 10_000 }).then(() => true, () => false)
    check(shown && txt.includes('Verifique sua conexão') && recovered, `${l.path}: erro "${l.error}" com dica e "Tentar novamente"`, txt)
  }

  // ------------------------------------------------------------ botões demorados: indicadores
  await p.goto(BASE + '/indicators'); await p.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')
  await flags({ delayMs: 1200 })
  const calcBtn = p.locator('main button').filter({ hasText: /^(Calcular indicadores|Recalcular empresa)$/ })
  await calcBtn.click()
  const calculating = p.locator('main button:has-text("Calculando…")')
  await calculating.waitFor({ timeout: 1000 })
  check((await calculating.isDisabled()) && (await calculating.locator('svg.animate-spin').count()) === 1, 'cálculo: botão "Calculando…" com spinner e desabilitado')
  check(await p.locator('tbody button:text-is("Calcular")').first().isDisabled(), 'cálculo: botões por setor travados durante o cálculo')
  await p.waitForSelector('[role=status]:has-text("setor calculado")', { timeout: 10_000 })
  await flags({ delayMs: 0 })
  check(true, 'cálculo: termina com aviso do resultado')

  // ------------------------------------------------------------ análise da IA (espera longa)
  await p.click('aside >> text=Análise da IA'); await p.waitForURL('**/ai-analysis')
  await p.waitForSelector('main >> text=Medicina do Trabalho opera acima')
  const before = (await state()).aiCount
  await flags({ aiDelayMs: 2600 })
  const aiBtn = p.locator('main button:has-text("Solicitar análise da IA")')
  await aiBtn.click()
  const analyzing = p.locator('main button:has-text("Analisando…")')
  await analyzing.waitFor({ timeout: 1000 })
  await analyzing.click({ force: true }).catch(() => {}) // tentativa de clique duplo
  const progress = p.locator('[role=status]:has-text("Gerando a análise da IA…")')
  await progress.waitFor({ timeout: 1000 })
  await p.waitForFunction(() => /Gerando a análise da IA… [12] s/.test(document.body.innerText), null, { timeout: 4000 })
  check(await analyzing.isDisabled(), 'IA: botão "Analisando…" desabilitado durante a chamada')
  check((await progress.innerText()).includes('Não feche esta página'), 'IA: painel de progresso com tempo decorrido e orientação')
  await p.screenshot({ path: OUT + '/ai-progress.png' })
  await p.waitForSelector('[role=status]:has-text("Análise da IA gerada")', { timeout: 10_000 })
  check((await p.locator('[aria-labelledby=ai-card-title]').first().innerText()).includes('Diagnóstico gerado agora'), 'IA: nova análise aparece no topo')
  check((await state()).aiCount === before + 1, 'IA: clique duplo não gera análise duplicada', `${before} → ${(await state()).aiCount}`)
  check((await p.locator('#history-title').innerText()).includes('2 análises anteriores'), 'IA: histórico com as análises anteriores')

  const AI_ERRORS = [
    [{ aiStatus: 429 }, 'sobrecarregado no momento'],
    [{ aiStatus: 502 }, 'não respondeu corretamente'],
    [{ aiStatus: 504 }, 'demorou mais que o esperado'],
    [{ aiNotDeployed: true }, 'ainda não está disponível neste ambiente'],
  ]
  for (const [f, msg] of AI_ERRORS) {
    await flags({ aiDelayMs: 100, aiStatus: 0, aiNotDeployed: false, ...f })
    await aiBtn.click()
    const alert = p.locator('[role=alert]', { hasText: 'Não foi possível gerar a análise da IA' })
    await alert.waitFor({ timeout: 5000 })
    check((await alert.innerText()).includes(msg), `IA: erro ${JSON.stringify(f)} → "${msg}"`, await alert.innerText())
  }
  await flags({ aiStatus: 0, aiNotDeployed: false, aiDelayMs: 100 })
  await p.locator('[role=alert] button:text-is("Tentar novamente")').click()
  await p.waitForSelector('[role=status]:has-text("Análise da IA gerada")')
  check((await p.locator('[role=alert]').count()) === 0, 'IA: "Tentar novamente" após erro gera a análise e limpa o erro')

  // ------------------------------------------------------------ salvar e upload
  await flags({ delayMs: 1200 })
  await p.goto(BASE + '/sectors'); await p.waitForSelector('tbody tr td >> text=Medicina do Trabalho', { timeout: 10_000 })
  await p.click('button:text-is("Novo setor")'); await p.fill('#sector-name', 'Qualidade'); await p.fill('#sector-hours', '6')
  await p.locator('[role=dialog] button[type=submit]').click()
  const saving = p.locator('[role=dialog] button:has-text("Salvando…")')
  await saving.waitFor({ timeout: 1000 })
  check(await saving.isDisabled() && (await p.locator('[role=dialog] button:text-is("Cancelar")').isDisabled()), 'salvar: "Salvando…" com spinner; Cancelar travado')
  await p.waitForSelector('[role=status]:has-text("Qualidade")', { timeout: 10_000 })
  await p.goto(BASE + '/pops'); await p.waitForSelector('tbody tr', { timeout: 10_000 })
  await p.locator('button:text-is("Enviar POP")').first().click()
  await p.fill('#pop-title', 'POP lento'); await p.selectOption('#pop-sector', { label: 'Qualidade' })
  await p.setInputFiles('#pop-file', { name: 'lento.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') })
  await p.locator('[role=dialog] button[type=submit]').click()
  const up = await p.waitForSelector('[role=progressbar], [role=dialog] button:has-text("Enviando…")', { timeout: 1000 }).then(() => true, () => false)
  check(up, 'upload de POP: barra de progresso / "Enviando…"')
  await p.waitForSelector('[role=status]:has-text("POP lento")', { timeout: 10_000 })
  await flags({ delayMs: 0 })

  // ------------------------------------------------------------ estados vazios (empresa nova)
  await logout(p); await login(p, 'master@ott.test'); await p.waitForURL('**/master/companies')
  await p.evaluate(async ({ api, anon }) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
    const token = JSON.parse(localStorage.getItem(key)).access_token
    await fetch(api + '/functions/v1/create-company-client', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, apikey: anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Clínica Vazia', client_type: 'b2b', manager_email: 'vazia@clinica.test', manager_password: 'SenhaVazia#1', manager_full_name: 'Vera' }),
    })
  }, { api: API, anon: process.env.E2E_ANON })

  // seletor de empresa do Master: erro com "Tentar novamente"
  await flags({ failCompaniesList: true })
  await p.goto(BASE + '/sectors')
  const selErr = await p.waitForSelector('[role=alert]:has-text("Não foi possível carregar as empresas")', { timeout: 5000 }).then(() => true, () => false)
  await flags({ failCompaniesList: false })
  if (selErr) await p.click('[role=alert] button:text-is("Tentar novamente")')
  const recovered = await p.waitForFunction(() => document.querySelectorAll('#working-company option').length > 2, null, { timeout: 5000 }).then(() => true, () => false)
  check(selErr && recovered, 'seletor de empresa (Master): erro com "Tentar novamente" que recupera')

  // painel do Master: análise com espera longa também
  await p.goto(BASE + '/master/companies'); await p.waitForSelector('tbody tr td >> text=Promed')
  await p.locator('tbody tr', { hasText: 'Promed' }).locator('a:text-is("Abrir")').click()
  await p.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')
  await flags({ aiDelayMs: 1500 })
  await p.click('button:has-text("Solicitar análise da IA")')
  await p.waitForSelector('[role=status]:has-text("Gerando a análise da IA…")', { timeout: 1000 })
  await p.waitForSelector('[role=status]:has-text("Análise da IA gerada")', { timeout: 10_000 })
  check((await p.locator('[aria-labelledby=ai-card-title]').innerText()).includes('Diagnóstico gerado agora'), 'painel do Master: "Solicitar análise da IA" com progresso e resultado')

  // lista de empresas: carregando e erro
  await flags({ delayMs: 1500 }); await p.goto(BASE + '/master/companies')
  await p.waitForSelector('main h1', { timeout: 10_000 }) // antes vem "Verificando acesso…"
  const compSkel = await p.waitForSelector('main [aria-busy=true]', { timeout: 1200 }).then(() => true, () => false)
  await flags({ delayMs: 0 }); await p.waitForSelector('tbody tr td >> text=Promed', { timeout: 10_000 })
  check(compSkel, '/master/companies: skeleton enquanto carrega')
  await flags({ failCompaniesList: true }); await p.reload()
  const compErr = p.locator('[role=alert]', { hasText: 'Não foi possível carregar as empresas' }).first()
  await compErr.waitFor({ timeout: 10_000 })
  const compErrTxt = await compErr.innerText()
  await flags({ failCompaniesList: false }); await compErr.locator('button:text-is("Tentar novamente")').click()
  await p.waitForSelector('tbody tr td >> text=Promed', { timeout: 10_000 })
  check(compErrTxt.includes('Verifique sua conexão'), '/master/companies: erro com dica e "Tentar novamente"', compErrTxt)

  await logout(p); await login(p, 'vazia@clinica.test', 'SenhaVazia#1'); await p.waitForURL('**/dashboard')
  for (const l of LISTS) {
    await p.goto(BASE + l.path)
    const ok = await p.waitForSelector(`main >> text=${l.empty}`, { timeout: 10_000 }).then(() => true, () => false)
    check(ok, `${l.path}: estado vazio "${l.empty}"`)
  }
  await p.goto(BASE + '/ai-analysis'); await p.waitForSelector('main >> text=Nenhuma análise da IA ainda')
  check((await p.locator('main button:has-text("Solicitar análise da IA")').isDisabled()) && (await visible(p, 'text=Calcule os indicadores antes de solicitar a análise')), 'IA sem indicadores: botão desabilitado + orientação para calcular')
  await p.screenshot({ path: OUT + '/ai-empty.png' })

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
