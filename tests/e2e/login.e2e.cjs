// Teste de ponta a ponta do /login, guards e menu por papel contra um Supabase simulado
// (tests/e2e/mock-supabase.mjs). Rode com: npm run test:e2e
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE ?? 'http://localhost:5174', PW = 'Senha#123', OUT = process.argv[2] ?? require('node:os').tmpdir();
let pass = 0, fail = 0;
const check = (ok, msg, extra = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`); };
async function login(page, email, pw = PW) {
  await page.fill('#email', email); await page.fill('#password', pw);
  await page.click('button[type=submit]');
}
const menu = (page) => page.locator('aside nav ul li').allInnerTexts();
(async () => {
  const b = await chromium.launch();
  const ctx = async (opts = {}) => (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, ...opts })).newPage();

  // 1. sem login → /login
  let p = await ctx();
  await p.goto(BASE + '/sectors'); await p.waitForURL('**/login');
  check(true, 'sem login: /sectors redireciona para /login');
  check(await p.locator('button[type=submit]').isDisabled(), 'botão Entrar desabilitado com campos vazios');
  await p.fill('#email', 'x@y.z');
  check(await p.locator('button[type=submit]').isDisabled(), 'botão Entrar desabilitado só com e-mail');
  check((await p.locator('text=/google|magic|link mágico|cadastre-se/i').count()) === 0, 'sem OAuth, magic link ou auto-cadastro na tela');
  await p.screenshot({ path: OUT + '/login.png' });

  // 2. senha errada
  await login(p, 'gestor@promed.test', 'errada');
  await p.waitForSelector('[role=alert]');
  check((await p.locator('[role=alert]').innerText()) === 'E-mail ou senha inválidos', 'senha errada: mensagem genérica');
  await login(p, 'naoexiste@x.test');
  await p.waitForSelector('[role=alert]');
  check((await p.locator('[role=alert]').innerText()) === 'E-mail ou senha inválidos', 'e-mail inexistente: mesma mensagem (não revela o campo)');

  // 3. gestor → /dashboard (abre /login limpo, sem rota pendente)
  await p.goto('about:blank'); await p.goto(BASE + '/login');
  await login(p, 'gestor@promed.test');
  await p.waitForURL('**/dashboard'); check(true, 'gestor: redirecionado para /dashboard');
  const gm = await menu(p);
  check(gm.join('|') === 'Painel|Perfil da empresa|Setores|Colaboradores|Conveniadas|POPs|Indicadores OTZ|Análise da IA', 'gestor: menu com as 8 rotas de operação', gm.join('|'));
  check((await p.locator('header').innerText()).includes('Promed'), 'gestor: cabeçalho mostra a empresa');
  await p.screenshot({ path: OUT + '/gestor.png' });
  await p.goto(BASE + '/master/companies'); await p.waitForURL('**/dashboard');
  check(true, 'gestor: /master/companies volta para /dashboard');
  await p.goto(BASE + '/master/companies/123'); await p.waitForURL('**/dashboard');
  check(true, 'gestor: /master/companies/:id volta para /dashboard');
  await p.goto(BASE + '/login'); await p.waitForURL('**/dashboard');
  check(true, 'gestor já logado: /login vai direto ao painel');
  await p.goto(BASE + '/'); await p.waitForURL('**/dashboard');
  check(true, 'gestor: / leva ao painel');
  await p.click('aside >> text=Setores'); await p.waitForURL('**/sectors');
  await p.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Setores');
  check(true, 'gestor: navega pelo menu');
  await p.reload(); await p.waitForSelector('main h1');
  check(p.url().endsWith('/sectors'), 'gestor: sessão persiste após recarregar a página');
  await p.click('text=Sair'); await p.waitForURL('**/login');
  check(true, 'Sair volta para /login');
  await p.goto(BASE + '/dashboard'); await p.waitForURL('**/login');
  check(true, 'após Sair, rota protegida exige login de novo');

  // 4. master → /master/companies, mesmo com /dashboard pendente do gestor anterior
  await login(p, 'master@ott.test');
  await p.waitForURL('**/master/companies'); check(true, 'master: redirecionado para /master/companies (ignora rota pendente do gestor)');
  const mm = await menu(p);
  check(mm.join('|') === 'Empresas-clientes|Cadastrar empresa', 'master: menu do Master', mm.join('|'));
  await p.screenshot({ path: OUT + '/master.png' });
  await p.goto(BASE + '/master/companies/new'); await p.waitForSelector('main h1');
  check((await p.locator('main h1').innerText()) === 'Cadastrar empresa', 'master: acessa /master/companies/new');
  await p.click('text=Sair'); await p.waitForURL('**/login');

  // 5. deep link preservado
  await p.goto(BASE + '/pops'); await p.waitForURL('**/login');
  await login(p, 'gestor@promed.test'); await p.waitForURL('**/pops');
  check(true, 'deep link: após login volta para /pops');
  await p.click('text=Sair'); await p.waitForURL('**/login');
  await p.goto(BASE + '/master/companies'); await p.waitForURL('**/login');
  await login(p, 'gestor@promed.test'); await p.waitForURL('**/dashboard');
  check(true, 'deep link de /master/* com gestor: vai para /dashboard');
  await p.click('text=Sair'); await p.waitForURL('**/login');

  // 6. empresa desativada / sem perfil
  await login(p, 'inativa@x.test');
  await p.waitForSelector('[role=alert]');
  check((await p.locator('[role=alert]').innerText()) === 'Acesso desativado — contate a OTTIMIZZARE', 'empresa inativa: "Acesso desativado"');
  check(p.url().endsWith('/login'), 'empresa inativa: continua no /login');
  await p.goto(BASE + '/dashboard'); await p.waitForURL('**/login');
  check(true, 'empresa inativa: sessão encerrada (sem acesso às rotas)');
  await login(p, 'semperfil@x.test');
  await p.waitForSelector('[role=alert]');
  check((await p.locator('[role=alert]').innerText()).includes('não está vinculado'), 'usuário sem perfil: mensagem própria');

  // 7. celular: menu em gaveta
  const m = await ctx({ viewport: { width: 390, height: 780 } });
  await m.goto(BASE + '/login'); await login(m, 'gestor@promed.test'); await m.waitForURL('**/dashboard');
  check(!(await m.locator('aside nav').first().isVisible()), 'celular: menu lateral oculto');
  await m.click('[aria-label="Abrir menu"]'); await m.waitForSelector('aside nav >> visible=true');
  await m.screenshot({ path: OUT + '/mobile-menu.png' });
  await m.click('a[href="/conveniadas"] >> visible=true'); await m.waitForURL('**/conveniadas');
  const closed = await m.waitForSelector('[aria-label="Fechar menu"]', { state: 'detached', timeout: 3000 }).then(() => true, () => false);
  check(closed, 'celular: menu abre, navega e fecha');
  const sw = await m.evaluate(() => document.documentElement.scrollWidth);
  check(sw <= 390, 'celular: sem rolagem horizontal', String(sw));

  await b.close();
  console.log(`\n${pass} ok, ${fail} falhas`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
