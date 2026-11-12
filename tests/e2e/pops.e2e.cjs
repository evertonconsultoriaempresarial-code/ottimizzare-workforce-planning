// E2E: /pops — listagem por setor, upload via upload-pop (com progresso),
// download pelo link assinado, exclusão, estados e isolamento entre empresas.
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const API = process.env.E2E_API ?? 'http://127.0.0.1:54321'
const OUT = process.argv[2] ?? require('node:os').tmpdir()
const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const ADMIN_SECTOR = '5b000000-0000-0000-0000-0000000000b2'
const INATIVA_SECTOR = '5d000000-0000-0000-0000-00000000000d'

let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const state = () => fetch(API + '/__state').then((r) => r.json())
const flags = (f) => fetch(API + '/__flags', { method: 'POST', body: JSON.stringify(f) })
const titles = (p) => p.locator('tbody tr td:first-child').allInnerTexts()
async function login(p, email) {
  await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', 'Senha#123'); await p.click('button[type=submit]')
}
const pdf = (name, text = '%PDF-1.4 POP de teste') => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(text) })

;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, acceptDownloads: true })
  const p = await ctx.newPage()

  // 1. listagem do gestor da Promed
  await login(p, 'gestor@promed.test'); await p.waitForURL('**/dashboard')
  await p.click('aside >> text=POPs'); await p.waitForURL('**/pops')
  await p.waitForSelector('tbody tr td >> text=POP - Emissão de ASO')
  check((await titles(p)).join('|') === 'POP - Emissão de ASO', 'gestor vê só os POPs da própria empresa')
  const row = await p.locator('tbody tr').first().innerText()
  check(row.includes('Medicina do Trabalho') && row.includes('pop-aso.pdf'), 'linha mostra setor e nome do arquivo (sem prefixo interno)', row)
  const opts = await p.locator('select[aria-label="Filtrar por setor"] option').allInnerTexts()
  check(opts.join('|') === 'Todos os setores (1)|Administrativo (0)|Medicina do Trabalho (1)', 'filtro por setor com contagem', opts.join('|'))
  await p.selectOption('select[aria-label="Filtrar por setor"]', ADMIN_SECTOR)
  check((await p.locator('tbody').innerText()).includes('Nenhum POP enviado para este setor'), 'filtro: setor sem POPs')

  // 2. janela de upload: validações no cliente
  await p.click('button:text-is("Enviar POP")'); await p.waitForSelector('[role=dialog]')
  const send = p.locator('[role=dialog] button[type=submit]')
  check(await send.isDisabled(), 'upload: "Enviar" desabilitado sem dados')
  check((await p.inputValue('#pop-sector')) === ADMIN_SECTOR, 'upload: setor pré-selecionado pelo filtro')
  await p.fill('#pop-title', 'POP - Faturamento de convênios')
  await p.setInputFiles('#pop-file', { name: 'malware.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ') })
  check((await p.locator('[role=dialog]').innerText()).includes('Tipo de arquivo não permitido') && (await send.isDisabled()), 'upload: tipo não permitido bloqueado no cliente')
  const big = require('node:path').join(require('node:os').tmpdir(), 'pop-grande-e2e.pdf')
  require('node:fs').writeFileSync(big, Buffer.alloc(50 * 1024 * 1024 + 1))
  await p.setInputFiles('#pop-file', big)
  require('node:fs').unlinkSync(big)
  check((await p.locator('[role=dialog]').innerText()).includes('Arquivo acima do tamanho permitido') && (await send.isDisabled()), 'upload: arquivo acima de 50 MB bloqueado no cliente')

  // 3. falha no Storage → mensagem específica, formulário mantido
  await flags({ failUpload: true })
  await p.setInputFiles('#pop-file', pdf('POP Faturamento Convênios.pdf'))
  await send.click()
  await p.waitForSelector('[role=dialog] [role=alert]')
  check((await p.locator('[role=dialog] [role=alert]').innerText()) === 'Falha no upload do arquivo', 'falha no Storage: "Falha no upload do arquivo"')
  check((await p.inputValue('#pop-title')) === 'POP - Faturamento de convênios' && (await p.inputValue('#pop-sector')) === ADMIN_SECTOR &&
    (await p.locator('#pop-file').evaluate((el) => el.files[0]?.name)) === 'POP Faturamento Convênios.pdf', 'falha no Storage: formulário continua preenchido')
  check((await state()).pops.length === 2, 'falha no Storage: nenhuma linha criada em pops')
  await flags({ failUpload: false })

  // 4. sucesso
  await send.click()
  await p.waitForSelector('[role=status]')
  check((await p.locator('[role=status]').innerText()).includes('enviado para Administrativo'), 'upload: aviso de sucesso com o setor')
  check((await p.locator('[role=dialog]').count()) === 0, 'upload: janela fecha após o envio')
  const st = await state()
  const created = st.pops.find((x) => x.title === 'POP - Faturamento de convênios')
  check(Boolean(created) && new RegExp(`^${PROMED}/${ADMIN_SECTOR}/[0-9a-f]{8}-pop-faturamento-convenios\\.pdf$`).test(created.storage_path),
    'Storage: caminho company_id/sector_id/<prefixo>-<nome seguro>', created?.storage_path)
  check(st.objects.includes(created?.storage_path), 'Storage: arquivo gravado no bucket pops')
  await p.selectOption('select[aria-label="Filtrar por setor"]', '')
  check((await titles(p))[0] === 'POP - Faturamento de convênios', 'novo POP aparece no topo da lista')
  await p.screenshot({ path: OUT + '/pops-list.png' })

  // 5. download pelo link assinado
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('tbody tr').first().locator('button:text-is("Baixar")').click()])
  const content = require('node:fs').readFileSync(await dl.path(), 'utf8')
  check(dl.suggestedFilename() === 'pop-faturamento-convenios.pdf' && content === '%PDF-1.4 POP de teste', 'Baixar: baixa o arquivo enviado', `${dl.suggestedFilename()} / ${content}`)

  // 6. isolamento: chamar upload-pop direto para setor de outra empresa → 404
  const status = await p.evaluate(async ({ api, anon, sector }) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))
    const token = JSON.parse(localStorage.getItem(key)).access_token
    const form = new FormData()
    form.set('sector_id', sector); form.set('title', 'invasão'); form.set('file', new File(['x'], 'x.pdf'))
    const r = await fetch(api + '/functions/v1/upload-pop', { method: 'POST', headers: { Authorization: 'Bearer ' + token, apikey: anon }, body: form })
    return r.status
  }, { api: API, anon: process.env.E2E_ANON, sector: INATIVA_SECTOR })
  check(status === 404, 'upload-pop direto para setor de outra empresa → 404', `HTTP ${status}`)
  check((await state()).pops.length === 3, 'isolamento: nada gravado pela tentativa')

  // 7. exclusão (com confirmação) até a lista ficar vazia
  for (let i = 0; i < 2; i++) {
    const first = p.locator('tbody tr').first()
    const t = await first.locator('td').first().innerText()
    await first.locator('button:text-is("Excluir")').click()
    await first.locator('button:text-is("Sim")').click()
    await p.waitForFunction((title) => ![...document.querySelectorAll('tbody tr td:first-child')].some((td) => td.textContent === title), t)
  }
  const after = await state()
  check(!after.pops.some((x) => x.storage_path.startsWith(PROMED)) && !after.objects.some((o) => o.startsWith(PROMED)), 'Excluir: remove a linha em pops e o arquivo do Storage')
  check(after.objects.some((o) => o.startsWith('d0000000')), 'Excluir: não toca em arquivos de outra empresa')
  await p.waitForSelector('text=Nenhum POP enviado')
  check(true, 'estado vazio: "Nenhum POP enviado" com botão de envio')

  // 8. sem setores
  await flags({ noSectors: true })
  await p.reload(); await p.waitForSelector('text=Nenhum setor cadastrado')
  check(await p.locator('button:text-is("Enviar POP")').first().isDisabled(), 'sem setores: orienta cadastrar setores e desabilita o envio')
  await flags({ noSectors: false })

  // 9. Master: escolhe a empresa em acompanhamento e vê só os POPs dela
  await p.click('text=Sair'); await p.waitForURL('**/login')
  await login(p, 'master@ott.test'); await p.waitForURL('**/master/companies')
  await p.goto(BASE + '/pops'); await p.waitForSelector('text=Selecione a empresa-cliente que deseja acompanhar')
  check((await p.locator('table').count()) === 0, 'Master sem empresa escolhida: pede a seleção e não mistura empresas')
  await p.selectOption('#working-company', { label: 'Empresa Inativa (inativa)' })
  await p.waitForSelector('tbody tr td >> text=POP da empresa inativa')
  const masterRows = await p.locator('tbody tr').allInnerTexts()
  check(masterRows.length === 1 && masterRows[0].includes('Atendimento'), 'Master: vê os POPs da empresa escolhida', masterRows.join(' / '))
  await p.reload(); await p.waitForSelector('tbody tr td >> text=POP da empresa inativa')
  check((await p.locator('#working-company option:checked').innerText()) === 'Empresa Inativa (inativa)', 'Master: escolha mantida ao recarregar a página')

  // 10. celular
  const m = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage()
  await login(m, 'master@ott.test'); await m.waitForURL('**/master/companies')
  await m.goto(BASE + '/pops'); await m.selectOption('#working-company', { label: 'Promed' }); await m.waitForSelector('text=Nenhum POP enviado')
  await m.locator('button:text-is("Enviar POP")').first().click(); await m.waitForSelector('[role=dialog]')
  const sw = await m.evaluate(() => document.documentElement.scrollWidth)
  check(sw <= 390, 'celular: sem rolagem horizontal, janela de envio cabe na tela', String(sw))
  await m.screenshot({ path: OUT + '/pops-mobile-dialog.png' })

  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
