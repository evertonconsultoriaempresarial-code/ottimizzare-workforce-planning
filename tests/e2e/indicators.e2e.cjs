// E2E: /indicators — cálculo por setor e da empresa, valores, status, histórico,
// pré-condições, erros, visão do Master e isolamento.
// Dados iniciais (mock): Promed tem 2 conveniadas ativas; Medicina do Trabalho (8 h,
// Ana 10 + Bruno 12 tarefas, 1 POP) e Administrativo (8 h, Carla 8 tarefas, sem POP).
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const OUT = process.argv[2] ?? require('node:os').tmpdir()
const INATIVA_SECTOR = '5d000000-0000-0000-0000-00000000000d'
const ADMIN_SECTOR = '5b000000-0000-0000-0000-0000000000b2'

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const flags = (f) => fetch(API + '/__flags', { method: 'POST', body: JSON.stringify(f) })
const row = (p, name) => p.locator('tbody tr', { has: p.locator(`td:first-child p:text-is("${name}")`) })
const cells = async (p, name) => (await row(p, name).locator('td').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
const card = (p, label) => p.locator(`div:has(> p:text-is("${label}")) p.text-2xl`).innerText()
async function login(p, email) {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', 'Senha#123'); await p.click('button[type=submit]')
}
const api = (p, method, path, body) =>
  p.evaluate(async ({ api, anon, method, path, body }) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
    const token = JSON.parse(localStorage.getItem(key)).access_token
    const r = await fetch(api + path, { method, headers: { Authorization: 'Bearer ' + token, apikey: anon, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body && JSON.stringify(body) })
    return { status: r.status, body: await r.json().catch(() => null) }
  }, { api: API, anon: process.env.E2E_ANON, method, path, body })

;(async () => {
  const b = await chromium.launch()
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 })).newPage()
  await login(p, 'gestor@promed.test'); await p.waitForURL('**/dashboard')
  await p.click('aside >> text=Indicadores OTZ'); await p.waitForURL('**/indicators')
  await p.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')

  // 1. estado inicial: nunca calculado
  check((await p.locator('main').innerText()).includes('Os indicadores ainda não foram calculados'), 'nunca calculado: aviso e CTA "Calcular indicadores"')
  const main = p.locator('header + main button, main button').filter({ hasText: /^Calcular indicadores$/ })
  check((await main.count()) === 1, 'botão principal se chama "Calcular indicadores" antes do primeiro cálculo')
  check((await cells(p, 'Medicina do Trabalho'))[0].includes('Ainda não calculado'), 'setor ainda sem snapshot')
  const adm = (await cells(p, 'Administrativo'))[0]
  check(adm.includes('Complete os cadastros do setor antes de calcular: falta POPs'), 'setor incompleto: avisa o que falta (POPs)', adm)
  check(await row(p, 'Administrativo').locator('button:text-is("Calcular")').isDisabled(), 'setor incompleto: "Calcular" desabilitado')
  check((await card(p, 'Conveniadas ativas')) === '2', 'card: conveniadas ativas = 2 (inativas não contam)')

  // 2. calcular a empresa: Medicina calcula, Administrativo é pulado
  await main.click()
  await p.waitForSelector('[role=status]')
  const note = await p.locator('[role=status]').innerText()
  check(note.includes('1 setor calculado') && note.includes('Administrativo (falta POPs)'), 'empresa: informa calculados e pulados', note)
  await p.waitForSelector('text=Último cálculo:')
  const med = await cells(p, 'Medicina do Trabalho')
  // 2 conveniadas ÷ 2 colab = 1; 10+12 = 22 tarefas; 1 POP; 8 h; 22 × 0,5 = 11 h ÷ 8 h = 137,5%
  check(med[1] === '1' && med[2] === '22' && med[3] === '1', 'Medicina: clientes/colab 1 · carga 22 · complexidade 1', med.join(' | '))
  check(med[4] === '8 h déficit de 3 h', 'Medicina: 8 h com déficit de 3 h (demanda 11 h)', med[4])
  check(med[5] === '137,5%' && med[6] === 'Sobrecarga', 'Medicina: ocupação 137,5% → Sobrecarga', `${med[5]} / ${med[6]}`)
  check(med[0].includes('1 cálculo'), 'Medicina: histórico "1 cálculo"')
  check((await card(p, 'Em sobrecarga')) === '1', 'card: 1 setor em sobrecarga')
  check((await p.locator('button').filter({ hasText: /^Recalcular empresa$/ }).count()) === 1, 'após o primeiro cálculo o botão vira "Recalcular empresa"')

  // 3. completar Administrativo (envia um POP) e calcular só o setor
  await p.evaluate(async ({ api, anon, sector }) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
    const token = JSON.parse(localStorage.getItem(key)).access_token
    const form = new FormData(); form.set('sector_id', sector); form.set('title', 'POP Admin'); form.set('file', new File(['x'], 'admin.pdf'))
    await fetch(api + '/functions/v1/upload-pop', { method: 'POST', headers: { Authorization: 'Bearer ' + token, apikey: anon }, body: form })
  }, { api: API, anon: process.env.E2E_ANON, sector: ADMIN_SECTOR })
  await p.reload(); await p.waitForSelector('tbody tr td p:text-is("Administrativo")')
  check(!(await cells(p, 'Administrativo'))[0].includes('Complete os cadastros'), 'com o POP enviado, Administrativo fica pronto para calcular')
  await row(p, 'Administrativo').locator('button:text-is("Calcular")').click()
  await p.waitForSelector('[role=status]:has-text("Indicadores de \\"Administrativo\\" calculados")')
  await p.waitForFunction(() => [...document.querySelectorAll('tbody tr')].some((tr) => tr.textContent.includes('Administrativo') && tr.textContent.includes('Ociosidade')))
  const admRow = await cells(p, 'Administrativo')
  // 2 ÷ 1 = 2; 8 tarefas → 4 h ÷ 8 h = 50%
  check(admRow[1] === '2' && admRow[2] === '8' && admRow[4] === '8 h folga de 4 h' && admRow[5] === '50%' && admRow[6] === 'Ociosidade', 'Administrativo: 50% → Ociosidade, folga de 4 h', admRow.join(' | '))
  check((await cells(p, 'Medicina do Trabalho'))[0].includes('1 cálculo'), 'calcular um setor não gera snapshot dos outros')

  // 4. mudar os dados e recalcular a empresa: novo snapshot, histórico preservado
  const carla = (await api(p, 'GET', '/rest/v1/employees?select=id,full_name')).body.find((e) => e.full_name === 'Carla Dias')
  await api(p, 'PATCH', `/rest/v1/employees?id=eq.${carla.id}`, { tasks_per_employee: 14 })
  await p.locator('button').filter({ hasText: /^Recalcular empresa$/ }).click()
  await p.waitForSelector('[role=status]:has-text("2 setores calculados")')
  await p.waitForFunction(() => [...document.querySelectorAll('tbody tr')].some((tr) => tr.textContent.includes('Administrativo') && tr.textContent.includes('Equilíbrio')))
  const adm2 = await cells(p, 'Administrativo')
  check(adm2[5] === '87,5%' && adm2[6] === 'Equilíbrio' && adm2[0].includes('2 cálculos'), 'Administrativo com 14 tarefas: 87,5% → Equilíbrio, 2 cálculos no histórico', adm2.join(' | '))
  check((await cells(p, 'Medicina do Trabalho'))[0].includes('2 cálculos'), 'Medicina: 2 cálculos no histórico')
  const snaps = (await api(p, 'GET', '/rest/v1/sector_indicators?select=id')).body.length
  check(snaps === 4, 'snapshots preservados: 4 registros no total', String(snaps))
  await p.click('summary:text-is("Como os indicadores são calculados")')
  const legend = await p.locator('details').innerText()
  check(legend.includes('0,5 h por tarefa') && legend.includes('acima de 100%') && legend.includes('abaixo de 70%'), 'legenda explica fórmulas e faixas')
  await p.screenshot({ path: OUT + '/indicators.png', fullPage: true })

  // 5. erro no cálculo → banner + tentar novamente
  await flags({ failRpc: true })
  await p.locator('button').filter({ hasText: /^Recalcular empresa$/ }).click()
  await p.waitForSelector('[role=alert]:has-text("Não foi possível calcular os indicadores")')
  check(true, 'erro: banner "Não foi possível calcular os indicadores"')
  await flags({ failRpc: false })
  await p.locator('[role=alert] button:text-is("Tentar novamente")').click()
  await p.waitForSelector('[role=status]:has-text("2 setores calculados")')
  check((await p.locator('[role=alert]').count()) === 0, 'erro: "Tentar novamente" refaz o cálculo')

  // 6. isolamento: setor de outra empresa
  const other = await api(p, 'POST', '/rest/v1/rpc/calculate_sector_indicators', { p_sector_id: INATIVA_SECTOR })
  check(other.status === 403, 'gestor não calcula setor de outra empresa (403)', `HTTP ${other.status}`)
  const otherSnaps = (await api(p, 'GET', '/rest/v1/sector_indicators?select=company_id')).body
  check(otherSnaps.every((x) => x.company_id === 'b0000000-0000-0000-0000-00000000000b'), 'gestor só lê snapshots da própria empresa')

  // 7. Master: escolhe a empresa e vê os mesmos indicadores; card do painel reflete a sobrecarga
  await p.click('text=Sair'); await p.waitForURL('**/login')
  await login(p, 'master@ott.test'); await p.waitForURL('**/master/companies')
  await p.waitForSelector('tbody tr td >> text=Promed')
  check((await card(p, 'Com setor em sobrecarga')) === '1' && (await p.locator('tbody tr', { hasText: 'Promed' }).innerText()).includes('sobrecarga'), 'painel do Master: Promed marcada com sobrecarga')
  await p.goto(BASE + '/indicators'); await p.selectOption('#working-company', { label: 'Promed' })
  await p.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')
  check((await cells(p, 'Medicina do Trabalho'))[6] === 'Sobrecarga', 'Master: vê os indicadores da empresa acompanhada')
  await p.locator('button').filter({ hasText: /^Recalcular empresa$/ }).click()
  await p.waitForSelector('[role=status]:has-text("2 setores calculados")')
  check(true, 'Master: recalcula a empresa acompanhada')

  // 8. celular
  const m = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await login(m, 'gestor@promed.test'); await m.waitForURL('**/dashboard')
  await m.goto(BASE + '/indicators'); await m.waitForSelector('tbody tr td p:text-is("Medicina do Trabalho")')
  const sw = await m.evaluate(() => document.documentElement.scrollWidth)
  check(sw <= 390, 'celular: sem rolagem horizontal da página (tabela rola no quadro)', String(sw))

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
