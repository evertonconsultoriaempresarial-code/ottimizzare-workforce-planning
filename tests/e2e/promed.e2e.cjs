// E2E ponta a ponta pela interface, do zero: o Master cria duas empresas-clientes
// (Promed e Clínica Vida); cada gestor cadastra tudo pelas telas — setores,
// colaboradores, as 555 conveniadas da Promed, POPs —, calcula os indicadores,
// confere os 5 indicadores e os status com os valores esperados (calculados à
// parte em tests/scenario/promed.mjs) e pede a análise da IA. Depois: isolamento
// entre as empresas e visão do Master.
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const ANON = process.env.E2E_ANON
const OUT = process.argv[2] ?? require('node:os').tmpdir()

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const state = () => fetch(API + '/__state').then((r) => r.json())
const n2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const STATUS = { overload: 'Sobrecarga', balanced: 'Equilíbrio', idle: 'Ociosidade' }
const dialog = (p) => p.locator('[role=dialog]')
async function submitDialog(p) {
  await dialog(p).locator('button[type=submit]').click()
  await dialog(p).waitFor({ state: 'detached', timeout: 10_000 })
}
async function login(p, email, pw) {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', pw); await p.click('button[type=submit]')
}
const tokenOf = (p) => p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('-auth-token')))).access_token)
const api = (token, method, path, body) =>
  fetch(API + path, { method, headers: { apikey: ANON, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))

/** O gestor cadastra a empresa inteira pelas telas. */
async function registerEverything(p, c) {
  await p.goto(BASE + '/sectors'); await p.waitForSelector('main h1:text-is("Setores")')
  for (const s of c.sectors) {
    await p.locator('main button:text-is("Novo setor")').first().click()
    await p.fill('#sector-name', s.name); await p.fill('#sector-hours', String(s.hours))
    await submitDialog(p)
  }
  await p.goto(BASE + '/employees'); await p.waitForSelector('main h1:text-is("Colaboradores")')
  for (const s of c.sectors)
    for (const [i, t] of s.tasks.entries()) {
      await p.locator('main button:text-is("Novo colaborador")').first().click()
      await p.fill('#emp-name', `${s.name} — colaborador ${i + 1}`)
      await p.selectOption('#emp-sector', { label: s.name }); await p.fill('#emp-tasks', String(t))
      await submitDialog(p)
    }
  await p.goto(BASE + '/conveniadas'); await p.waitForSelector('main h1:text-is("Conveniadas")')
  const active = Array.from({ length: c.activeConveniadas }, (_, i) => `${c.name} — conveniada ${String(i + 1).padStart(3, '0')}`)
  const closed = Array.from({ length: c.inactiveConveniadas }, (_, i) => `Contrato encerrado ${i + 1}`)
  await p.locator('main button:text-is("Adicionar em lote")').first().click()
  await p.fill('#bulk-names', [...active, ...closed].join('\n'))
  await submitDialog(p)
  if (closed.length) {
    await p.fill('input[aria-label="Buscar conveniada"]', 'encerrado')
    for (let i = 0; i < closed.length; i++) {
      await p.locator('tbody tr button:text-is("Desativar")').first().click()
      await p.waitForFunction((n) => document.querySelectorAll('tbody tr button').length && [...document.querySelectorAll('tbody tr')].filter((tr) => tr.textContent.includes('Reativar')).length === n, i + 1)
    }
    await p.fill('input[aria-label="Buscar conveniada"]', '')
  }
  await p.goto(BASE + '/pops'); await p.waitForSelector('main h1:text-is("POPs")'); await p.waitForTimeout(300)
  for (const s of c.sectors)
    for (let i = 1; i <= s.pops; i++) {
      await p.locator('main button:text-is("Enviar POP")').first().click()
      await p.fill('#pop-title', `POP ${s.name} ${i}`); await p.selectOption('#pop-sector', { label: s.name })
      await p.setInputFiles('#pop-file', { name: `pop-${i}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(`POP ${i}`) })
      await submitDialog(p)
    }
}

/** Confere a tabela de /indicators com os valores esperados. */
async function checkIndicators(p, c, expected) {
  for (const e of expected) {
    const row = p.locator('tbody tr', { has: p.locator(`td:first-child p:text-is("${e.name}")`) })
    const cells = (await row.locator('td').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
    if (e.missing.length) {
      check(cells[0].includes(`falta ${e.missing.join(', ')}`) && (await row.locator('button:text-is("Calcular")').isDisabled()),
        `${c.name} / ${e.name}: não calculado, avisa que falta ${e.missing.join(', ')}`, cells[0])
      continue
    }
    const slack = e.slack_hours < 0 ? `déficit de ${n2.format(-e.slack_hours)} h` : `folga de ${n2.format(e.slack_hours)} h`
    const want = [n2.format(e.clients_per_employee), String(e.operational_load), String(e.documental_complexity), `${n2.format(e.available_productive_hours)} h ${slack}`, pct.format(e.occupancy_index), STATUS[e.status]]
    const got = cells.slice(1, 7)
    check(JSON.stringify(got) === JSON.stringify(want), `${c.name} / ${e.name}: ${want.join(' · ')}`, `obtido: ${got.join(' · ')}`)
  }
}

;(async () => {
  const { PROMED, VIDA, expected } = await import('../scenario/promed.mjs')
  await fetch(API + '/__reset', { method: 'POST' })
  const b = await chromium.launch()

  // ------------------------------------------------------------ 1. Master cria as duas empresas pela tela
  const m = await (await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })).newPage()
  await login(m, 'master@ott.test', 'Senha#123'); await m.waitForURL('**/master/companies')
  await m.waitForSelector('text=Nenhuma empresa-cliente cadastrada ainda')
  for (const c of [PROMED, VIDA]) {
    await m.goto(BASE + '/master/companies/new'); await m.waitForSelector('#name')
    await m.fill('#name', c.name); await m.check(`input[name=client_type][value=${c.client_type}]`)
    await m.fill('#manager_full_name', c.manager.full_name); await m.fill('#manager_email', c.manager.email); await m.fill('#manager_password', c.manager.password)
    await m.click('button:text-is("Criar empresa")'); await m.waitForSelector(`[role=status]:has-text("${c.name}")`)
  }
  await m.waitForSelector('tbody tr td >> text=Clínica Vida'); await m.waitForSelector('tbody:not([aria-busy]) tr td >> text=Promed')
  const names = await m.locator('tbody tr td:first-child').allInnerTexts()
  check(names.length === 2 && names.some((n) => n.startsWith('Promed')) && names.some((n) => n.startsWith('Clínica Vida')), 'Master cadastrou as duas empresas-clientes pela tela', names.join(' | '))

  // ------------------------------------------------------------ 2. cada gestor cadastra tudo e calcula
  const pages = {}
  for (const c of [PROMED, VIDA]) {
    const p = await (await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })).newPage()
    pages[c.name] = p
    await login(p, c.manager.email, c.manager.password); await p.waitForURL('**/dashboard')
    await registerEverything(p, c)
    await p.goto(BASE + '/indicators'); await p.waitForSelector(`tbody tr td p:text-is("${c.sectors[0].name}")`)
    await p.locator('main button').filter({ hasText: /^Calcular indicadores$/ }).click()
    await p.waitForSelector('[role=status]:has-text("calculado")')
    const exp = expected(c)
    const okCount = exp.filter((e) => !e.missing.length).length
    const note = await p.locator('[role=status]').innerText()
    const skipped = exp.filter((e) => e.missing.length).map((e) => `${e.name} (falta ${e.missing.join(', ')})`)
    check(note.startsWith(`${okCount} setores calculados`) && skipped.every((s) => note.includes(s)), `${c.name}: "${note}"`)
    await p.waitForFunction((name) => [...document.querySelectorAll('tbody tr')].some((tr) => tr.textContent.includes(name) && /Sobrecarga|Equilíbrio|Ociosidade/.test(tr.textContent)), c.sectors[0].name)
    await checkIndicators(p, c, exp)
    check((await p.locator(`div:has(> p:text-is("Conveniadas ativas")) p.text-2xl`).innerText()) === n2.format(c.activeConveniadas),
      `${c.name}: card de conveniadas ativas = ${c.activeConveniadas} (inativas não contam)`)
    await p.screenshot({ path: `${OUT}/e2e-${c.client_type}-indicators.png`, fullPage: true })

    // painel do gestor
    await p.goto(BASE + '/dashboard'); await p.waitForSelector('[aria-label="Setores por status"]')
    const count = (st) => exp.filter((e) => e.status === st).length
    const pending = exp.filter((e) => e.missing.length).length
    const wantDist = `${count('overload')} Sobrecarga ${count('balanced')} Equilíbrio ${count('idle')} Ociosidade` + (pending ? ` ${pending} Não calculado` : '')
    const dist = (await p.locator('[aria-label="Setores por status"]').innerText()).replace(/\s+/g, ' ').trim()
    check(dist === wantDist, `${c.name}: painel mostra ${wantDist}`, dist)
    const cards = await Promise.all(['Setores', 'Colaboradores', 'Conveniadas ativas', 'POPs'].map((l) => p.locator(`div:has(> p:text-is("${l}")) p.text-2xl`).innerText()))
    const wantCards = [c.sectors.length, c.sectors.reduce((a, s) => a + s.tasks.length, 0), c.activeConveniadas, c.sectors.reduce((a, s) => a + s.pops, 0)].map((x) => n2.format(x))
    check(JSON.stringify(cards) === JSON.stringify(wantCards), `${c.name}: cards do painel ${wantCards.join(' / ')}`, cards.join(' / '))
  }

  // ------------------------------------------------------------ 3. análise da IA (Promed)
  const pp = pages[PROMED.name]
  await pp.goto(BASE + '/ai-analysis'); await pp.waitForSelector('text=Nenhuma análise da IA ainda')
  await pp.click('main button:has-text("Solicitar análise da IA")')
  await pp.waitForSelector('[role=status]:has-text("Gerando a análise da IA…")')
  await pp.waitForSelector('[role=status]:has-text("Análise da IA gerada")', { timeout: 15_000 })
  const { lastAiPrompt } = await state()
  const data = JSON.parse(lastAiPrompt.user.slice(lastAiPrompt.user.indexOf('<dados_empresa>') + 15, lastAiPrompt.user.indexOf('</dados_empresa>')))
  const calc = expected(PROMED).filter((e) => !e.missing.length)
  check(data.empresa === 'Promed' && data.tipo_de_cliente === 'B2B' && data.conveniadas_ativas === 555, 'IA recebe: Promed, B2B, 555 conveniadas ativas')
  check(data.setores.length === calc.length && !data.setores.some((s) => s.nome === 'Laudos'), 'IA recebe só os setores calculados (Laudos fica de fora)')
  const promptOk = calc.every((e) => {
    const s = data.setores.find((x) => x.nome === e.name)
    return s && s.clientes_por_colaborador === e.clients_per_employee && s.carga_operacional_tarefas === e.operational_load &&
      s.complexidade_documental_pops === e.documental_complexity && s.horas_produtivas_dia === e.available_productive_hours &&
      Math.abs(s.indice_ocupacao_percentual - e.occupancy_index * 100) < 0.01 &&
      Math.abs(s.demanda_estimada_horas_dia - (e.available_productive_hours - e.slack_hours)) < 0.01 &&
      s.status === { overload: 'sobrecarga', balanced: 'equilíbrio', idle: 'ociosidade' }[e.status] &&
      s.colaboradores === PROMED.sectors.find((x) => x.name === e.name).tasks.length
  })
  check(promptOk, 'IA recebe os 5 indicadores de cada setor, a demanda em horas, o nº de colaboradores e o status — iguais aos calculados', JSON.stringify(data.setores))
  check(/Use exatamente os números recebidos/.test(lastAiPrompt.system) && /sem aumentar o quadro/.test(lastAiPrompt.system), 'instruções: não recalcular e redistribuir sem aumentar o quadro')
  const card = (await pp.locator('[aria-labelledby=ai-card-title]').first().innerText()).replace(/\s+/g, ' ')
  check(card.includes('1 colaborador: Administrativo → Medicina do Trabalho'), 'sugestão exibida com nomes de setores: Administrativo (ocioso) → Medicina do Trabalho (sobrecarga)', card)
  await pp.screenshot({ path: `${OUT}/e2e-promed-ai.png`, fullPage: true })

  // ------------------------------------------------------------ 4. isolamento entre as empresas
  for (const [viewer, other] of [[PROMED, VIDA], [VIDA, PROMED]]) {
    const p = pages[viewer.name]
    for (const path of ['/sectors', '/employees', '/conveniadas', '/pops', '/indicators', '/ai-analysis', '/dashboard']) {
      await p.goto(BASE + path); await p.waitForSelector('main h1'); await p.waitForTimeout(400)
      const text = await p.locator('main').innerText()
      const leaks = other.sectors.map((s) => s.name).filter((n) => !viewer.sectors.some((s) => s.name === n) && text.includes(n))
      check(!leaks.length && !text.includes(other.name), `${viewer.name} em ${path}: nada de ${other.name}`, leaks.join(', '))
    }
    const t = await tokenOf(p)
    const conv = await api(t, 'GET', '/rest/v1/conveniadas?select=id')
    check(conv.body.length === viewer.activeConveniadas + viewer.inactiveConveniadas, `${viewer.name} pela API: só as próprias ${viewer.activeConveniadas + viewer.inactiveConveniadas} conveniadas`, String(conv.body.length))
    const otherSectors = await api(t, 'GET', '/rest/v1/sectors?select=name')
    check(otherSectors.body.every((s) => viewer.sectors.some((x) => x.name === s.name)), `${viewer.name} pela API: só os próprios setores`)
  }
  // tentativa de escrita cruzada pela API
  const vidaToken = await tokenOf(pages[VIDA.name])
  const promedCompany = (await api(await tokenOf(pages[PROMED.name]), 'GET', '/rest/v1/companies?select=id,name')).body[0]
  const cross = await api(vidaToken, 'POST', '/rest/v1/sectors', { company_id: promedCompany.id, name: 'invasão', daily_productive_hours: 1 })
  check(cross.status === 403, 'gestor da Clínica Vida não grava na Promed pela API', `HTTP ${cross.status}`)
  const crossCalc = await api(vidaToken, 'POST', '/rest/v1/rpc/calculate_company_indicators', { p_company_id: promedCompany.id })
  check(crossCalc.status === 403, 'gestor da Clínica Vida não calcula indicadores da Promed', `HTTP ${crossCalc.status}`)
  const crossAi = await api(vidaToken, 'POST', '/functions/v1/generate-ai-analysis', { company_id: promedCompany.id })
  check(crossAi.status === 403, 'gestor da Clínica Vida não pede análise da IA da Promed', `HTTP ${crossAi.status}`)

  // ------------------------------------------------------------ 5. Master vê as duas
  await m.goto(BASE + '/master/companies'); await m.waitForSelector('tbody tr td >> text=Promed')
  const list = await m.locator('tbody').innerText()
  check(list.includes('Promed') && list.includes('Clínica Vida') && (await m.locator('tbody tr', { hasText: 'Promed' }).innerText()).includes('sobrecarga'),
    'Master: lista com as duas empresas, Promed marcada com sobrecarga')
  check((await m.locator(`div:has(> p:text-is("Com setor em sobrecarga")) p.text-2xl`).innerText()) === '1', 'Master: 1 empresa com setor em sobrecarga')
  for (const c of [PROMED, VIDA]) {
    await m.locator('tbody tr', { has: m.locator(`td:first-child a:text-is("${c.name}")`) }).locator('a:text-is("Abrir")').click()
    await m.waitForSelector(`tbody tr td p:text-is("${c.sectors[0].name}")`)
    await checkIndicators(m, c, expected(c))
    await m.goto(BASE + '/master/companies'); await m.waitForSelector('tbody tr td >> text=Promed')
  }
  await m.locator('tbody tr', { has: m.locator('td:first-child a:text-is("Promed")') }).locator('a:text-is("Abrir")').click()
  await m.waitForSelector('[aria-labelledby=ai-card-title] >> text=1 colaborador: Administrativo → Medicina do Trabalho')
  check(true, 'Master: vê a análise da IA da Promed no painel da empresa')
  await m.screenshot({ path: `${OUT}/e2e-master-promed.png`, fullPage: true })

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
