// E2E: /company-profile, /sectors, /employees e /conveniadas (Gestor e Master),
// incluindo validações, estados de erro, cadastro em lote e isolamento.
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const OUT = process.argv[2] ?? require('node:os').tmpdir()
const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const INATIVA = 'd0000000-0000-0000-0000-00000000000d'
const INATIVA_SECTOR = '5d000000-0000-0000-0000-00000000000d'

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const state = () => fetch(API + '/__state').then((r) => r.json())
const flags = (f) => fetch(API + '/__flags', { method: 'POST', body: JSON.stringify(f) })
const col = (p, i) => p.locator(`tbody tr td:nth-child(${i})`).allInnerTexts()
const rowOf = (p, text) => p.locator('tbody tr', { has: p.locator(`td:text-is("${text}")`) })
const dialog = (p) => p.locator('[role=dialog]')
const card = (p, label) => p.locator(`div:has(> p:text-is("${label}")) p.text-2xl`).innerText()
async function login(p, email) {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', 'Senha#123'); await p.click('button[type=submit]')
}
const TITLES = { '/company-profile': 'Perfil da empresa', '/sectors': 'Setores', '/employees': 'Colaboradores', '/conveniadas': 'Conveniadas' }
async function go(p, label, path) {
  await p.click(`aside >> text=${label}`); await p.waitForURL('**' + path)
  await p.waitForSelector(`main h1:text-is("${TITLES[path]}")`) // garante que a tela anterior saiu
}
/** fetch com o token do usuário logado (simula chamadas diretas à API, fora da tela) */
const api = (p, method, path, body) =>
  p.evaluate(async ({ api, anon, method, path, body }) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
    const token = JSON.parse(localStorage.getItem(key)).access_token
    const r = await fetch(api + path, { method, headers: { Authorization: 'Bearer ' + token, apikey: anon, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body && JSON.stringify(body) })
    return { status: r.status, body: await r.json().catch(() => null) }
  }, { api: API, anon: process.env.E2E_ANON, method, path, body })

;(async () => {
  const b = await chromium.launch()
  const p = await (await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 })).newPage()
  await login(p, 'gestor@promed.test'); await p.waitForURL('**/dashboard')

  // ------------------------------------------------------------ /company-profile
  await go(p, 'Perfil da empresa', '/company-profile')
  await p.waitForSelector('#company-name')
  check((await p.inputValue('#company-name')) === 'Promed' && (await p.locator('#company-name').getAttribute('readonly')) !== null, 'perfil: nome da empresa somente leitura')
  check(await p.isChecked('input[value=b2b]'), 'perfil: tipo atual (B2B) selecionado')
  const saveBtn = p.locator('button:text-is("Salvar alterações")')
  check(await saveBtn.isDisabled(), 'perfil: "Salvar" desabilitado sem alteração')
  await p.check('input[value=b2c]'); await saveBtn.click()
  await p.waitForSelector('[role=status]:has-text("Perfil salvo")')
  check((await state()).companyTypes.Promed === 'b2c', 'perfil: client_type salvo como b2c')
  await flags({ failWrites: true })
  await p.check('input[value=b2b]'); await saveBtn.click()
  await p.waitForSelector('[role=alert]')
  check((await p.locator('[role=alert]').innerText()).startsWith('Não foi possível salvar o perfil') && (await p.isChecked('input[value=b2b]')), 'perfil: erro "Não foi possível salvar o perfil" mantendo a seleção')
  await flags({ failWrites: false })
  await saveBtn.click(); await p.waitForSelector('[role=status]:has-text("Perfil salvo")')
  check((await state()).companyTypes.Promed === 'b2b', 'perfil: salva de novo após o erro')
  const tamper = await api(p, 'PATCH', `/rest/v1/companies?id=eq.${PROMED}`, { is_master: true })
  check(tamper.status === 403, 'perfil: gestor não consegue alterar is_master pela API', `HTTP ${tamper.status}`)

  // ------------------------------------------------------------ /sectors
  await go(p, 'Setores', '/sectors'); await p.waitForSelector('tbody tr td >> text=Administrativo')
  check((await col(p, 1)).join('|') === 'Administrativo|Medicina do Trabalho', 'setores: só os da Promed, em ordem alfabética', (await col(p, 1)).join('|'))
  const med = await rowOf(p, 'Medicina do Trabalho').innerText()
  check(/8 h\s+2\s+1/.test(med), 'setores: horas, nº de colaboradores e nº de POPs (8 h, 2, 1)', med)
  check(await rowOf(p, 'Medicina do Trabalho').locator('button:text-is("Excluir")').isDisabled(), 'setores: "Excluir" bloqueado em setor com colaboradores')
  await p.click('button:text-is("Novo setor")'); await dialog(p).waitFor()
  const create = dialog(p).locator('button[type=submit]')
  await p.fill('#sector-name', 'administrativo'); await p.fill('#sector-hours', '6')
  check((await dialog(p).innerText()).includes('Já existe um setor com este nome') && (await create.isDisabled()), 'setores: nome repetido bloqueado')
  await p.fill('#sector-name', 'Faturamento'); await p.fill('#sector-hours', '-1')
  check((await dialog(p).innerText()).includes('As horas não podem ser negativas') && (await create.isDisabled()), 'setores: horas negativas bloqueadas (RS-06)')
  await p.fill('#sector-hours', '6.5')
  await flags({ failWrites: true }); await create.click()
  await dialog(p).locator('[role=alert]').waitFor()
  check((await p.inputValue('#sector-name')) === 'Faturamento', 'setores: erro ao salvar mantém o formulário')
  await flags({ failWrites: false }); await create.click()
  await p.waitForSelector('[role=status]:has-text("Setor \\"Faturamento\\" criado")')
  await p.waitForSelector('tbody tr td >> text=Faturamento')
  check((await rowOf(p, 'Faturamento').innerText()).includes('6,5 h'), 'setores: criado com 6,5 h')
  await rowOf(p, 'Faturamento').locator('button:text-is("Editar")').click(); await dialog(p).waitFor()
  check((await p.inputValue('#sector-hours')) === '6.5', 'setores: edição abre com os valores atuais')
  await p.fill('#sector-hours', '7'); await dialog(p).locator('button[type=submit]').click()
  await p.waitForSelector('[role=status]:has-text("atualizado")')
  await p.waitForFunction(() => [...document.querySelectorAll('tbody tr')].some((tr) => tr.textContent.includes('Faturamento') && tr.textContent.includes('7 h')))
  check(true, 'setores: edição salva (7 h)')
  await p.screenshot({ path: OUT + '/sectors.png' })

  // ------------------------------------------------------------ /employees
  await go(p, 'Colaboradores', '/employees'); await p.waitForSelector('tbody tr td >> text=Ana Souza')
  check((await col(p, 1)).join('|') === 'Ana Souza|Bruno Lima|Carla Dias', 'colaboradores: só os da Promed', (await col(p, 1)).join('|'))
  check((await p.locator('main').innerText()).includes('3 colaboradores · 30 tarefas mapeadas'), 'colaboradores: resumo de tarefas')
  await p.selectOption('select[aria-label="Filtrar por setor"]', { label: 'Medicina do Trabalho (2)' })
  check((await col(p, 1)).join('|') === 'Ana Souza|Bruno Lima', 'colaboradores: filtro por setor')
  await p.selectOption('select[aria-label="Filtrar por setor"]', { label: 'Faturamento (0)' })
  check((await p.locator('tbody').innerText()).includes('Nenhum colaborador neste setor'), 'colaboradores: setor sem colaboradores')
  await p.click('button:text-is("Novo colaborador")'); await dialog(p).waitFor()
  check((await p.inputValue('#emp-sector')) !== '', 'colaboradores: setor do filtro pré-selecionado')
  await p.selectOption('#emp-sector', '')
  await p.fill('#emp-name', 'Diego Rocha'); await p.fill('#emp-tasks', '9')
  check((await dialog(p).locator('button[type=submit]').isDisabled()) && (await dialog(p).innerText()).includes('Selecione o setor'), 'colaboradores: não salva sem setor')
  await p.selectOption('#emp-sector', { label: 'Faturamento' }); await p.fill('#emp-tasks', '1.5')
  check((await dialog(p).innerText()).includes('número inteiro'), 'colaboradores: tarefas precisam ser inteiras (RS-07)')
  await p.fill('#emp-tasks', '9'); await dialog(p).locator('button[type=submit]').click()
  await p.waitForSelector('[role=status]:has-text("Diego Rocha")')
  await p.waitForSelector('tbody tr td >> text=Diego Rocha')
  await rowOf(p, 'Diego Rocha').locator('button:text-is("Editar")').click(); await dialog(p).waitFor()
  await p.fill('#emp-tasks', '11'); await dialog(p).locator('button[type=submit]').click()
  await p.waitForFunction(() => [...document.querySelectorAll('tbody tr')].some((tr) => tr.textContent.includes('Diego Rocha') && tr.textContent.includes('11')))
  check((await state()).employees.find((e) => e.full_name === 'Diego Rocha')?.tasks_per_employee === 11, 'colaboradores: cria e edita (11 tarefas)')
  const crossSector = await api(p, 'POST', '/rest/v1/employees', { company_id: PROMED, sector_id: INATIVA_SECTOR, full_name: 'Invasor', tasks_per_employee: 1 })
  check(crossSector.status >= 400, 'colaboradores: API recusa setor de outra empresa (RS-07)', `HTTP ${crossSector.status}`)
  const otherCompany = await api(p, 'POST', '/rest/v1/sectors', { company_id: INATIVA, name: 'Invasão', daily_productive_hours: 1 })
  check(otherCompany.status === 403, 'RLS: gestor não cria setor em outra empresa pela API', `HTTP ${otherCompany.status}`)
  const peek = await api(p, 'GET', '/rest/v1/employees?select=full_name')
  check(!peek.body.some((e) => e.full_name === 'Colaborador da Inativa'), 'RLS: API não devolve colaboradores de outra empresa')

  // setor com colaborador não pode ser excluído; depois de excluir o colaborador, pode
  await go(p, 'Setores', '/sectors'); await p.waitForSelector('tbody tr td >> text=Faturamento')
  check(await rowOf(p, 'Faturamento').locator('button:text-is("Excluir")').isDisabled(), 'setores: Faturamento com 1 colaborador não pode ser excluído', await rowOf(p, 'Faturamento').innerText() + ' | ' + JSON.stringify((await state()).employees.filter((e) => e.full_name === 'Diego Rocha')))
  await go(p, 'Colaboradores', '/employees'); await p.waitForSelector('tbody tr td >> text=Diego Rocha')
  await rowOf(p, 'Diego Rocha').locator('button:text-is("Excluir")').click()
  await rowOf(p, 'Diego Rocha').locator('button:text-is("Sim")').click()
  await p.waitForSelector('[role=status]:has-text("excluído")')
  await go(p, 'Setores', '/sectors'); await p.waitForSelector('tbody tr td >> text=Faturamento')
  await rowOf(p, 'Faturamento').locator('button:text-is("Excluir")').click()
  await rowOf(p, 'Faturamento').locator('button:text-is("Sim")').click()
  await p.waitForSelector('[role=status]:has-text("excluído")')
  check(!(await state()).sectors.some((x) => x.name === 'Faturamento'), 'setores: exclui setor vazio')

  // ------------------------------------------------------------ /conveniadas
  await go(p, 'Conveniadas', '/conveniadas'); await p.waitForSelector('tbody tr td >> text=Construtora Alfa')
  check((await card(p, 'Conveniadas ativas')) === '2', 'conveniadas: card de ativas = 2')
  check(!(await p.locator('main').innerText()).includes('Conveniada da Inativa'), 'conveniadas: não mostra as de outra empresa')
  await p.selectOption('select[aria-label="Filtrar por status"]', 'inactive')
  check((await col(p, 1)).join('|') === 'Comércio Gama', 'conveniadas: filtro inativas')
  await p.selectOption('select[aria-label="Filtrar por status"]', 'all')
  await p.fill('input[aria-label="Buscar conveniada"]', 'pcmso')
  check((await col(p, 1)).join('|') === 'Construtora Alfa', 'conveniadas: busca também nas observações')
  await p.fill('input[aria-label="Buscar conveniada"]', '')
  await rowOf(p, 'Indústria Beta').locator('button:text-is("Desativar")').click()
  await p.waitForSelector('[role=status]:has-text("desativada")')
  check((await card(p, 'Conveniadas ativas')) === '1', 'conveniadas: desativar atualiza o total de ativas')
  await rowOf(p, 'Indústria Beta').locator('button:text-is("Reativar")').click()
  await p.waitForSelector('[role=status]:has-text("reativada")')
  await p.click('button:text-is("Nova conveniada")'); await dialog(p).waitFor()
  await p.fill('#conv-name', 'Hospital Delta'); await p.fill('#conv-notes', 'PCMSO vence em março')
  await dialog(p).locator('button[type=submit]').click()
  await p.waitForSelector('[role=status]:has-text("Hospital Delta")')
  check((await card(p, 'Conveniadas ativas')) === '3', 'conveniadas: nova conveniada ativa')

  // lote: 555 contratos (como os da Promed), com repetidos e uma já cadastrada
  const names = Array.from({ length: 555 }, (_, i) => `Conveniada ${String(i + 1).padStart(3, '0')}`)
  await p.click('button:text-is("Adicionar em lote")'); await dialog(p).waitFor()
  await p.fill('#bulk-names', [...names, 'Conveniada 001', '  ', 'construtora alfa'].join('\n'))
  check((await dialog(p).innerText()).includes('555 nova(s) · 2 repetida(s)'), 'lote: conta 555 novas e ignora 2 repetidas', await dialog(p).locator('[aria-live]').innerText())
  await dialog(p).locator('button:text-is("Cadastrar 555")').click()
  await p.waitForSelector('[role=status]:has-text("555 conveniada(s) cadastrada(s)")')
  await p.waitForFunction(() => document.querySelector('div:has(> p) p.text-2xl')?.textContent === '558')
  check((await card(p, 'Conveniadas ativas')) === '558', 'lote: total de ativas 558')
  check((await p.locator('tbody tr').count()) === 100 && (await p.locator('text=/Mostrar mais \\(459 restantes\\)/').count()) === 1, 'lista grande: mostra 100 por vez com "Mostrar mais"')
  check((await state()).conveniadas.filter((c) => c.company_id === PROMED).length === 559, 'lote: 559 conveniadas da Promed no banco (558 ativas + 1 inativa)')
  await p.screenshot({ path: OUT + '/conveniadas.png' })
  await rowOf(p, 'Comércio Gama').locator('button:text-is("Excluir")').click().catch(async () => {
    await p.selectOption('select[aria-label="Filtrar por status"]', 'inactive'); await rowOf(p, 'Comércio Gama').locator('button:text-is("Excluir")').click()
  })
  await rowOf(p, 'Comércio Gama').locator('button:text-is("Sim")').click()
  await p.waitForSelector('[role=status]:has-text("excluída")')
  check(!(await state()).conveniadas.some((c) => c.name === 'Comércio Gama'), 'conveniadas: excluir com confirmação')

  // ------------------------------------------------------------ Master
  await p.click('text=Sair'); await p.waitForURL('**/login')
  await login(p, 'master@ott.test'); await p.waitForURL('**/master/companies')
  await p.goto(BASE + '/sectors'); await p.waitForSelector('#working-company')
  await p.selectOption('#working-company', { label: 'Promed' })
  await p.waitForSelector('tbody tr td >> text=Medicina do Trabalho')
  check((await col(p, 1)).join('|') === 'Administrativo|Medicina do Trabalho', 'Master: vê os setores da empresa escolhida')
  await p.click('button:text-is("Novo setor")'); await dialog(p).waitFor()
  await p.fill('#sector-name', 'Qualidade'); await p.fill('#sector-hours', '4'); await dialog(p).locator('button[type=submit]').click()
  await p.waitForSelector('tbody tr td >> text=Qualidade')
  check((await state()).sectors.some((x) => x.name === 'Qualidade' && x.company_id === PROMED), 'Master: cria setor na empresa acompanhada')
  await p.goto(BASE + '/company-profile'); await p.waitForSelector('#company-name')
  check((await p.inputValue('#company-name')) === 'Promed', 'Master: escolha da empresa vale para as outras telas')

  // ------------------------------------------------------------ celular
  const m = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await login(m, 'gestor@promed.test'); await m.waitForURL('**/dashboard')
  for (const path of ['/company-profile', '/sectors', '/employees', '/conveniadas']) {
    await m.goto(BASE + path); await m.waitForSelector('main h1')
    await m.waitForTimeout(300)
    const sw = await m.evaluate(() => document.documentElement.scrollWidth)
    check(sw <= 390, `celular: ${path} sem rolagem horizontal`, String(sw))
  }
  await m.screenshot({ path: OUT + '/conveniadas-mobile.png' })

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
