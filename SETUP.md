# Setup local — OTTIMIZZARE Workforce Planning

Stack: React + Vite + Tailwind (frontend) sobre Supabase (Postgres + Auth + Storage + Edge Functions).
Antes de codar, leia `SKILL.md` → `README.md` → `docs/ESTRUTURA.md`.

## 1. Instalar

```bash
npm install
```

## 2. Variáveis de ambiente

```bash
cp .env.example .env
```

Preencha com Supabase → Project Settings → API:

| Variável | Onde é usada | Pública? |
|---|---|---|
| `SUPABASE_URL` | frontend + scripts | sim |
| `SUPABASE_ANON_KEY` | frontend + scripts (chave anon/publishable) | sim — protegida pelo RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | só scripts locais / Edge Functions | **não** — ignora o RLS |

Só `SUPABASE_URL` e `SUPABASE_ANON_KEY` entram no bundle (ver `vite.config.ts`).
O `npm run build` reprova se encontrar a service role em `dist/`.
`ANTHROPIC_API_KEY` não vai no `.env`: é secret das Edge Functions (`supabase secrets set`).

## 3. Validar a conexão

```bash
npm run check:supabase
```

Confere as 3 variáveis, a chave anon (Auth + login por e-mail), a service role (acesso admin)
e quais das 8 tabelas do `db/schemas.sql` já existem.

```bash
npm run dev
```

O app abre em `/login`. Em desenvolvimento, `/status` mostra o mesmo diagnóstico
pelo navegador, usando só a chave anon.

Teste de ponta a ponta do login/menus contra um Supabase simulado (requer o pacote `playwright`):

```bash
npm run test:e2e
```

## 4. Testes

```bash
npm run test:functions
```

Lógica das Edge Functions (`handler.ts`) com dependências em memória.

```bash
npm run test:e2e
```

Fluxos no navegador contra um Supabase simulado que roda os handlers reais das
Edge Functions (requer o pacote `playwright`): login, empresas, POPs, cadastros,
indicadores, painéis, estados de carregando/vazio/erro, matriz de acesso por papel
e auditoria de responsividade (360 a 1440 px). Os testes de banco ficam em
`db/tests/` (rodar no SQL Editor).

Validação da análise da IA com a API **real** (cenário da Promed, centavos por execução):

```bash
OPENAI_API_KEY=<sua-chave> npm run test:ai-live
```

## 5. Edge Functions (Supabase CLI)

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <seu-ref>
```

```bash
npx supabase functions deploy create-company-client
```

```bash
npx supabase functions deploy upload-pop
```

A análise da IA usa a OpenAI (ChatGPT) por padrão e precisa da chave como secret
(nunca no `.env` do frontend):

```bash
npx supabase secrets set OPENAI_API_KEY=<sua-chave>
```

Para voltar ao Claude: `AI_PROVIDER=anthropic` e `ANTHROPIC_API_KEY` nos secrets.

```bash
npx supabase functions deploy generate-ai-analysis
```

Opcional: `npx supabase secrets set AI_MODEL=<id do modelo>` (padrão `gpt-5.4-mini`; com Claude, `claude-sonnet-5-5`).

```bash
npx supabase functions deploy deactivate-company
```

Desativar uma empresa (ação do Master em `/master/companies`) grava `active=false`
e bloqueia o login dos usuários dela no Auth; reativar desfaz os dois. Uma empresa
marcada como inativa direto no banco também fica bloqueada (RLS + checagem do app),
mas sem o bloqueio no Auth — prefira a ação da tela.

As variáveis `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são injetadas
automaticamente pelo Supabase nas Edge Functions — não é preciso configurá-las.

## Estrutura

```
SKILL.md, README.md     guia e mapa do pacote (ler primeiro)
docs/                   PROCESSO, ESTRUTURA, PRD, PRS, PLANO, FUNCTIONS, PAGINAS, DEPARA + PDF original
db/schemas.sql          DDL do banco: 8 tabelas, índices, CHECKs, helpers e policies de RLS, bucket pops
db/verify.sql           checklist de tabelas, índices, CHECKs, functions, policies e triggers (tudo ok = true)
db/tests/rls_test.sql   teste de isolamento multi-tenant; roda em transação com rollback (não deixa dados)
db/tests/storage_test.sql teste do bucket privado pops (pastas company_id/sector_id/); também com rollback
db/tests/indicators_test.sql teste das RPCs dos indicadores OTZ (fórmulas, faixas, pré-condições, autorização)
db/tests/e2e_promed_test.sql ponta a ponta no banco: Promed (555 conveniadas) + Clínica Vida, isolamento e indicadores
                         (gerado de tests/scenario/promed.mjs com `npm run gen:e2e-sql`)
docs/OTZ_CALCULO.md     fórmulas e PARÂMETROS a calibrar (horas por tarefa, faixas de status)
src/lib/env.ts          leitura/validação das variáveis públicas
src/lib/supabase.ts     cliente Supabase único (anon key)
src/lib/connection.ts   checagens de conexão usadas pela página /status
src/lib/auth.tsx        sessão, profile (role) e empresa do usuário; login/logout
src/lib/roles.ts        papéis, painel inicial de cada um e área permitida
src/routes/             guards (RequireAuth, RequireRole) e menu por papel
src/components/         layout base (menu lateral + barra superior)
src/lib/companies.ts    listagem de empresas e chamada à create-company-client
src/lib/pops.ts         setores/POPs, upload com progresso (upload-pop), download e exclusão
src/lib/sectors.ts, employees.ts, conveniadas.ts   cadastros do Gestor (via RLS)
src/lib/workingCompany.tsx  empresa em escopo: a do Gestor ou a escolhida pelo Master
src/lib/db.ts           paginação (fetchAll), erros amigáveis, update/delete sem linhas afetadas
src/components/ui.tsx   componentes compartilhados (tabela, diálogo, avisos, estados)
src/lib/indicators.ts   leitura dos snapshots e chamadas às RPCs calculate_*
src/lib/useIndicatorsCalc.tsx  ações de cálculo (empresa/setor) compartilhadas
src/lib/aiAnalyses.ts   histórico e pedido de análise da IA (generate-ai-analysis), mensagens de erro
src/lib/useAiAnalysisRequest.tsx  espera longa da IA: tempo decorrido, progresso, erro com retry
src/lib/fetchWithTimeout.ts  tempo limite das requisições (20 s; Edge Functions 60 s; IA 120 s)
src/lib/useResponsiveTable.ts  tabelas viram cartões abaixo de 640 px (CSS .rtable em index.css)
src/components/indicators.tsx  StatusBadge, OccupancyBar, tabela/legenda/painel de status (reuso)
src/components/AiAnalysisCard.tsx  cartão da última análise (resumo ou completo)
src/pages/              /login, master/ (empresas) e as telas do Gestor
tests/e2e/              teste E2E do login com Supabase simulado
scripts/                check-supabase (conexão) e check-bundle (vazamento de chaves)
supabase/functions/     Edge Functions: <nome>/handler.ts (lógica testável), deps.ts (supabase-js), index.ts (Deno.serve)
supabase/               config.toml da CLI
tests/functions/        testes das Edge Functions (node:test)
```
