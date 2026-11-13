// E2E: /dashboard (Gestor) e /master/companies/:companyId (Master).
// Dados iniciais (mock): Promed com Medicina (1 POP) e Administrativo (sem POP),
// 3 colaboradores, 2 conveniadas ativas e 2 análises da IA (a mais recente com sugestão).
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const OUT = process.argv[2] ?? require('node:os').tmpdir()
const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const OTT = 'a0000000-0000-0000-0000-00000000000a'

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const flags = (f) => fetch(API + '/__flags', { method: 'POST', body: JSON.stringify(f) })
const card = (p, label) => p.locator(`div:has(> p:text-is("${label}")) p.text-2xl`).innerText()
const text = (loc) => loc.innerText().then((t) => t.replace(/\s+/g, ' ').trim())
async function login(p, email, pw = 'Senha#123') {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', pw); await p.click('button[type=submit]')
}
async function logout(p) { await p.click('header >> text=Sair'); await p.waitForURL('**/login') }

;(async () => {
  const b = await chromium.launch()
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })).newPage()

  // ------------------------------------------------------------ Gestor, antes do 1º cálculo
  await login(p, 'gestor@promed.test'); await p.waitForURL('**/dashboard')
  await p.waitForSelector('text=Primeiros passos')
  check((await p.locator('main').innerText()).includes('Olá, Bruno') && (await p.locator('main h1').innerText()) === 'Promed', 'saudação com o nome do gestor e da empresa')
  check((await card(p, 'Setores')) === '2' && (await card(p, 'Colaboradores')) === '3' && (await card(p, 'Conveniadas ativas')) === '2' && (await card(p, 'POPs')) === '1',
    'cards: 2 setores, 3 colaboradores, 2 conveniadas ativas, 1 POP')
  const steps = p.locator('[aria-labelledby=checklist-title] ol li')
  check((await steps.count()) === 6 && (await p.locator('main').innerText()).includes('5 de 6 concluídos'), 'checklist de 6 passos com progresso (5 de 6)')
  check((await p.locator('[aria-current=step]').innerText()).includes('Calcule os indicadores'), 'próximo passo destacado: calcular os indicadores')
  check((await p.locator('[aria-label="Status por setor"]').count()) === 0, 'sem cálculo ainda: painel de status oculto')
  const ai = await text(p.locator('[aria-labelledby=ai-card-title]'))
  check(ai.includes('Medicina do Trabalho opera acima') && !ai.includes('Segundo parágrafo') && !ai.includes('Análise antiga'), 'IA: mostra só o resumo curto da análise mais recente', ai)
  check((await p.locator('a:text-is("Ver análise completa →")').getAttribute('href')) === '/ai-analysis', 'IA: link para /ai-analysis')
  const shortcuts = await p.locator('nav[aria-label=Atalhos] a').evaluateAll((as) => as.map((a) => `${a.textContent}=${a.getAttribute('href')}`))
  check(shortcuts.join('|') === 'Gerenciar setores=/sectors|Colaboradores=/employees|Conveniadas=/conveniadas|POPs=/pops|Calcular indicadores=/indicators', 'atalhos rápidos', shortcuts.join('|'))
  await p.screenshot({ path: OUT + '/dashboard-onboarding.png' })

  // ------------------------------------------------------------ Gestor, depois do cálculo
  await p.click('nav[aria-label=Atalhos] >> text=Calcular indicadores'); await p.waitForURL('**/indicators')
  await p.locator('button').filter({ hasText: /^Calcular indicadores$/ }).click()
  await p.waitForSelector('[role=status]:has-text("1 setor calculado")')
  await p.click('aside >> text=Painel'); await p.waitForURL('**/dashboard')
  await p.waitForSelector('[aria-label="Status por setor"]')
  const dist = await text(p.locator('[aria-label="Setores por status"]'))
  check(dist === '1 Sobrecarga 0 Equilíbrio 0 Ociosidade 1 Não calculado', 'distribuição por status (status reaproveitado de /indicators)', dist)
  const items = await p.locator('[aria-label="Status por setor"] li').evaluateAll((li) => li.map((x) => x.textContent.replace(/\s+/g, ' ').trim()))
  check(items[0].startsWith('Medicina do Trabalho') && items[0].includes('Ocupação 137,5%') && items[0].includes('Sobrecarga'), 'setor em sobrecarga aparece primeiro, com a ocupação', items[0])
  check(items[1].includes('Administrativo') && items[1].includes('Falta POPs') && items[1].includes('Não calculado'), 'setor não calculado mostra o que falta', items[1])
  check((await p.locator('text=Primeiros passos').count()) === 0, 'após o primeiro cálculo, o checklist dá lugar ao painel de status')
  await p.screenshot({ path: OUT + '/dashboard.png' })

  // erros por bloco
  await flags({ failGet: 'ai_analyses' }); await p.reload()
  await p.waitForSelector('[aria-labelledby=ai-card-title] [role=alert]')
  check((await p.locator('[aria-label="Status por setor"]').count()) === 1, 'falha só na IA: o resto do painel continua visível')
  await flags({ failGet: '' }); await p.click('[aria-labelledby=ai-card-title] button:text-is("Tentar novamente")')
  await p.waitForSelector('[aria-labelledby=ai-card-title] >> text=Medicina do Trabalho opera acima')
  check(true, 'IA: "Tentar novamente" recarrega a análise')
  await flags({ failGet: 'sectors' }); await p.reload()
  await p.waitForSelector('[role=alert]:has-text("Não foi possível carregar o painel")')
  await flags({ failGet: '' }); await p.click('button:text-is("Tentar novamente")')
  await p.waitForSelector('[aria-label="Status por setor"]')
  check(true, 'erro geral: banner "Não foi possível carregar o painel" com retry')

  // gestor não entra no painel do Master
  await p.goto(BASE + `/master/companies/${PROMED}`); await p.waitForURL('**/dashboard')
  check(true, 'gestor em /master/companies/:id volta para /dashboard')

  // ------------------------------------------------------------ Master: empresa nova (vazia)
  await logout(p); await login(p, 'master@ott.test'); await p.waitForURL('**/master/companies')
  const created = await p.evaluate(async ({ api, anon }) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
    const token = JSON.parse(localStorage.getItem(key)).access_token
    const r = await fetch(api + '/functions/v1/create-company-client', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, apikey: anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Clínica Nova', client_type: 'b2c', manager_email: 'nova@clinica.test', manager_password: 'SenhaNova#1', manager_full_name: 'Nina Nova' }),
    })
    return r.json()
  }, { api: API, anon: process.env.E2E_ANON })
  await p.goto(BASE + `/master/companies/${created.company.id}`)
  await p.waitForSelector('text=Esta empresa ainda não cadastrou dados operacionais')
  check((await p.locator('main h1').innerText()) === 'Clínica Nova' && (await text(p.locator('main'))).includes('B2C · Ativa'), 'empresa sem dados: cabeçalho com tipo e status + estado vazio')
  check(await p.locator('button:text-is("Recalcular empresa")').isDisabled(), 'empresa sem setores: "Recalcular empresa" desabilitado')

  // ------------------------------------------------------------ Master: Promed
  await p.click('text=← Empresas-clientes'); await p.waitForURL('**/master/companies')
  await p.locator('tbody tr', { hasText: 'Promed' }).locator('a:text-is("Abrir")').click()
  await p.waitForURL(`**/master/companies/${PROMED}`)
  await p.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')
  check((await p.locator('main h1').innerText()) === 'Promed', 'detalhe: nome da empresa')
  const activeNav = await p.locator('aside a').evaluateAll((as) => as.filter((a) => a.className.includes('bg-white/15')).map((a) => a.textContent))
  check(activeNav.join('|') === 'Empresas-clientes', 'detalhe: menu realça "Empresas-clientes"', activeNav.join('|'))
  check((await card(p, 'Setores')) === '2' && (await card(p, 'Conveniadas ativas')) === '2', 'detalhe: cards de resumo')
  const medRow = await text(p.locator('tbody tr', { has: p.locator('td:first-child p:text-is("Medicina do Trabalho")') }))
  check(medRow.includes('137,5%') && medRow.includes('Sobrecarga'), 'detalhe: tabela de indicadores reaproveitada de /indicators', medRow)
  check((await text(p.locator('[aria-label="Setores por status"]'))).startsWith('1 Sobrecarga'), 'detalhe: distribuição por status')
  const full = await text(p.locator('[aria-labelledby=ai-card-title]'))
  check(full.includes('Segundo parágrafo') && full.includes('1 colaborador: Administrativo → Medicina do Trabalho') && full.includes('Administrativo ocioso'),
    'detalhe: diagnóstico completo + sugestão de redistribuição com nomes dos setores', full)
  check(!(await p.locator('button:text-is("Solicitar análise da IA")').isDisabled()), 'detalhe: "Solicitar análise da IA" habilitado quando há indicadores calculados')
  await p.locator('button:text-is("Recalcular empresa")').click()
  await p.waitForSelector('[role=status]:has-text("1 setor calculado")')
  check((await text(p.locator('tbody tr', { has: p.locator('td:first-child p:text-is("Medicina do Trabalho")') }))).includes('2 cálculos'), 'detalhe: Master recalcula a empresa')
  await p.screenshot({ path: OUT + '/company-detail.png', fullPage: true })

  // erro por bloco no detalhe
  await flags({ failGet: 'sector_indicators' }); await p.reload()
  await p.waitForSelector('[role=alert]:has-text("Não foi possível carregar os indicadores desta empresa")')
  check((await p.locator('main h1').innerText()) === 'Promed' && (await text(p.locator('[aria-labelledby=ai-card-title]'))).includes('Medicina do Trabalho opera'), 'detalhe: erro só no bloco de indicadores, cabeçalho e IA continuam')
  await flags({ failGet: '' })

  // "Abrir cadastros" leva às telas de operação já na empresa
  await p.click('button:text-is("Abrir cadastros")'); await p.waitForURL('**/sectors')
  await p.waitForSelector('tbody tr td >> text=Medicina do Trabalho')
  check((await p.locator('#working-company option:checked').innerText()) === 'Promed', '"Abrir cadastros" seleciona a empresa nas telas de operação')
  await p.goto(BASE + '/dashboard'); await p.waitForURL(`**/master/companies/${PROMED}`)
  check(true, 'Master em /dashboard vai para o painel da empresa que acompanha')

  // não encontrada
  await p.goto(BASE + '/master/companies/00000000-0000-0000-0000-000000000000'); await p.waitForSelector('text=Empresa não encontrada')
  await p.goto(BASE + `/master/companies/${OTT}`); await p.waitForSelector('text=Empresa não encontrada')
  check(true, 'id inexistente ou da própria OTTIMIZZARE: "Empresa não encontrada"')

  // ------------------------------------------------------------ gestor da empresa nova
  await logout(p); await login(p, 'nova@clinica.test', 'SenhaNova#1'); await p.waitForURL('**/dashboard')
  await p.waitForSelector('text=Primeiros passos')
  check((await p.locator('main').innerText()).includes('1 de 6 concluídos') && (await p.locator('[aria-current=step]').innerText()).includes('Cadastre os setores'), 'empresa recém-criada: checklist começa em "Cadastre os setores"')
  check((await card(p, 'Setores')) === '0' && (await text(p.locator('[aria-labelledby=ai-card-title]'))).includes('Nenhuma análise da IA ainda'), 'empresa recém-criada: contadores zerados e sem análise')

  // ------------------------------------------------------------ celular
  const m = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await login(m, 'gestor@promed.test'); await m.waitForURL('**/dashboard'); await m.waitForSelector('[aria-label="Status por setor"]')
  const sw1 = await m.evaluate(() => document.documentElement.scrollWidth)
  await m.screenshot({ path: OUT + '/dashboard-mobile.png', fullPage: true })
  await logout(m); await login(m, 'master@ott.test'); await m.waitForURL('**/master/companies')
  await m.goto(BASE + `/master/companies/${PROMED}`); await m.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')
  const sw2 = await m.evaluate(() => document.documentElement.scrollWidth)
  check(sw1 <= 390 && sw2 <= 390, 'celular: painel e detalhe sem rolagem horizontal', `${sw1} / ${sw2}`)

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
