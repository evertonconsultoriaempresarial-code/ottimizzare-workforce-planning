# Deploy em produção

Custos de referência (docs/ESTRUTURA.md §5): Supabase Pro ~R$ 125/mês (o Free serve
para piloto); API do Claude por uso — cada análise custa ~US$ 0,02.

## Pré-requisitos (uma vez)

1. **Projeto Supabase** criado → anote o *Reference ID* (Project Settings → General).
2. **Access token** do Supabase (Account → Access Tokens) — só para o deploy.
3. **Chave da Anthropic** cadastrada por você em Supabase → Edge Functions → Secrets
   com o nome `ANTHROPIC_API_KEY`. Nunca no `.env` nem no frontend.
4. **Auth**: Authentication → Providers → Email ligado; *Allow new users to sign up* desligado
   (os acessos são criados pelo Master).
5. **Host do frontend** (Vercel ou Netlify) com token de deploy.

`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` **não** precisam ser configuradas nas Edge
Functions: o Supabase injeta essas variáveis automaticamente em toda função.

## Passos

```bash
SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=... bash scripts/deploy-supabase.sh
```

Aplica `db/schemas.sql`, confere com `db/verify.sql`, publica as 4 Edge Functions, avisa se
falta a `ANTHROPIC_API_KEY` e gera `.env.production` (URL + chave anon, públicas).

Primeiro Master: crie o usuário em Authentication → Users (*Auto Confirm*), troque o e-mail
em `db/seed_first_master.sql` e rode-o no SQL Editor.

```bash
HOST=vercel VERCEL_TOKEN=... bash scripts/deploy-frontend.sh
```

(ou `HOST=netlify NETLIFY_AUTH_TOKEN=... NETLIFY_SITE_ID=...`). O build reprova se alguma chave
privada aparecer no bundle; `vercel.json` / `public/_redirects` fazem as rotas da SPA funcionarem.

## Validação em produção

```bash
APP_URL=https://<site> SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<anon> \
MASTER_EMAIL=<master> MASTER_PASSWORD=<senha> npm run smoke:prod
```

Percorre: site e rotas da SPA → login do Master → create-company-client → login do gestor →
cadastros sob RLS → upload-pop → cálculo dos indicadores (valores conferidos) →
generate-ai-analysis com o Claude → isolamento → deactivate-company. Cria
"Teste de implantação <data>" e a deixa **desativada** no fim. Os testes de banco
(`db/tests/*.sql`) também podem ser rodados no SQL Editor — fazem rollback.
