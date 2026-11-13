// E2E: auditoria de responsividade — todas as páginas, Gestor e Master, em 5
// larguras: sem rolagem horizontal da página, nada vazando da tela, tabelas que
// viram cartões no celular, alvos de toque >= 32 px e texto >= 12 px.
const { chromium } = require('playwright')
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174'
const OUT = process.argv[2] ?? require('node:os').tmpdir()
let pass = 0, fail = 0
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`) }
const WIDTHS = [360, 390, 768, 1024, 1440]
const GESTOR = ['/dashboard', '/company-profile', '/sectors', '/employees', '/conveniadas', '/pops', '/indicators', '/ai-analysis']
const MASTER = ['/master/companies', '/master/companies/new', '/master/companies/b0000000-0000-0000-0000-00000000000b']
async function login(p, email) { await p.goto(BASE + '/login'); await p.fill('#email', email); await p.fill('#password', 'Senha#123'); await p.click('button[type=submit]'); await p.waitForSelector('main h1') }
async function audit(p, path, w) {
  await p.goto(BASE + path); await p.waitForSelector('main h1'); await p.waitForTimeout(600)
  return p.evaluate((w) => {
    const issues = []
    if (document.documentElement.scrollWidth > w) issues.push(`rolagem horizontal da página (${document.documentElement.scrollWidth}px)`)
    const inScroller = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowX)) return true } return false }
    for (const el of document.querySelectorAll('main *')) {
      const r = el.getBoundingClientRect(); if (!r.width) continue
      if (r.right > w + 1 && !inScroller(el)) { issues.push(`vaza da tela: <${el.tagName.toLowerCase()}> "${(el.textContent || '').trim().slice(0, 30)}" (${Math.round(r.right)}px)`); break }
    }
    if (w < 640) {
      const small = [...document.querySelectorAll('main button, main a, main select, main input:not([type=radio]):not([type=checkbox]), header button')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.height && r.height < 32 && getComputedStyle(el).visibility !== 'hidden' && !inScroller(el) })
        .map((el) => `"${(el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 20)}"(${Math.round(el.getBoundingClientRect().height)}px)`)
      if (small.length) issues.push(`alvos de toque < 32px: ${[...new Set(small)].slice(0, 6).join(', ')}`)
      const tables = [...document.querySelectorAll('main table')].filter((t) => t.getBoundingClientRect().width > w)
      if (tables.length) issues.push(`${tables.length} tabela(s) mais larga(s) que a tela`)
      const theads = [...document.querySelectorAll('main table thead')].filter((t) => getComputedStyle(t).display !== 'none')
      if (theads.length) issues.push('tabela sem modo cartão (cabeçalho visível)')
      const unlabeled = [...document.querySelectorAll('main table tbody td:not(.rt-title):not(.rt-actions):not(.rt-full)')].filter((td) => !td.dataset.label && !td.closest('[aria-busy=true]'))
      if (unlabeled.length) issues.push(`${unlabeled.length} célula(s) sem rótulo no cartão`)
    }
    const tiny = [...document.querySelectorAll('main p, main td, main li, main label')].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12 && el.textContent.trim())
    if (tiny.length) issues.push(`${tiny.length} texto(s) < 12px`)
    return issues
  }, w)
}
;(async () => {
  const b = await chromium.launch()
  for (const [email, pages] of [['gestor@promed.test', GESTOR], ['master@ott.test', MASTER]]) {
    for (const w of WIDTHS) {
      const p = await (await b.newContext({ viewport: { width: w, height: 800 } })).newPage()
      await login(p, email)
      for (const path of pages) {
        const issues = await audit(p, path, w)
        check(issues.length === 0, `${w}px ${email.split('@')[0]} ${path}`, issues.join(' | '))
        if (w === 360 && issues.length === 0) await p.screenshot({ path: `${OUT}/resp-360${path.replace(/\//g, '-').slice(0, 40)}.png`, fullPage: true })
      }
      await p.context().close()
    }
  }
  // diálogos de formulário cabem na tela pequena (folha de baixo com rolagem)
  const d = await (await b.newContext({ viewport: { width: 360, height: 640 } })).newPage()
  await login(d, 'gestor@promed.test')
  for (const [path, button] of [['/sectors', 'Novo setor'], ['/employees', 'Novo colaborador'], ['/conveniadas', 'Adicionar em lote'], ['/pops', 'Enviar POP']]) {
    await d.goto(BASE + path); await d.waitForSelector('main h1'); await d.waitForTimeout(500)
    await d.locator(`main button:text-is("${button}")`).first().click()
    const box = await d.locator('[role=dialog]').boundingBox()
    const submitVisible = await d.locator('[role=dialog] button[type=submit]').evaluate((el) => { el.scrollIntoView(); const r = el.getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth })
    check(box && box.x >= 0 && box.x + box.width <= 360 && box.height <= 640 && submitVisible, `360x640: diálogo "${button}" cabe na tela e o botão de enviar é alcançável`)
    await d.keyboard.press('Escape')
  }
  await b.close()
  console.log(`\n${pass} ok, ${fail} falhas`)
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
