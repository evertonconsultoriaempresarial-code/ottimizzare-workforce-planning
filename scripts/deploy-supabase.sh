#!/usr/bin/env bash
# Deploy do backend no Supabase de produção: schema + verificação, 4 Edge
# Functions, checagem do secret da Anthropic e geração do .env.production.
#   SUPABASE_ACCESS_TOKEN=... SUPABASE_PROJECT_REF=... bash scripts/deploy-supabase.sh
# A chave da IA NÃO passa por aqui: cadastre-a você mesmo em Supabase → Edge
# Functions → Secrets — OPENAI_API_KEY (padrão) ou, com AI_PROVIDER=anthropic, ANTHROPIC_API_KEY.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${SUPABASE_ACCESS_TOKEN:?defina SUPABASE_ACCESS_TOKEN (Supabase → Account → Access Tokens)}"
: "${SUPABASE_PROJECT_REF:?defina SUPABASE_PROJECT_REF (Project Settings → General → Reference ID)}"
SB="npx -y supabase@3.1.0"
REMOTE="--remote=$SUPABASE_PROJECT_REF"

echo "1/5 Aplicando db/schemas.sql (idempotente)…"
$SB db query $REMOTE --yes -f db/schemas.sql >/dev/null

echo "2/5 Conferindo tabelas, índices, CHECKs, functions, policies, triggers e bucket (db/verify.sql)…"
$SB db query $REMOTE --read-only -f db/verify.sql -o json > /tmp/ott-verify.json
node -e '
  const out = JSON.parse(require("fs").readFileSync("/tmp/ott-verify.json", "utf8"))
  const rows = Array.isArray(out) ? out : out.rows ?? out.result ?? []
  const bad = rows.filter((r) => r.ok !== true && r.ok !== "t")
  if (!rows.length) { console.error("   verify.sql não retornou linhas"); process.exit(1) }
  if (bad.length) { console.error("   itens com problema:", bad); process.exit(1) }
  console.log(`   ${rows.length} itens ok`)'

echo "3/5 Publicando as Edge Functions…"
$SB functions deploy $REMOTE --use-api --yes create-company-client upload-pop generate-ai-analysis deactivate-company

echo "4/5 Conferindo o secret da IA (generate-ai-analysis)…"
SECRETS=$($SB secrets list $REMOTE -o json)
KEY=OPENAI_API_KEY
echo "$SECRETS" | grep -q '"AI_PROVIDER"' && echo "   AI_PROVIDER definido nos secrets — confira se a chave abaixo corresponde"
[ "${AI_PROVIDER:-openai}" = anthropic ] && KEY=ANTHROPIC_API_KEY
if echo "$SECRETS" | grep -q "\"$KEY\""; then
  echo "   $KEY configurada"
else
  echo "   ATENÇÃO: $KEY ausente — a análise da IA vai responder 'não configurada'."
  echo "   Cadastre em Supabase → Edge Functions → Secrets e rode este script de novo."
fi

echo "5/5 Gerando .env.production com a URL e a chave PÚBLICA (anon) do projeto…"
$SB projects api-keys $REMOTE -o json > /tmp/ott-keys.json
node -e '
  const keys = JSON.parse(require("fs").readFileSync("/tmp/ott-keys.json", "utf8"))
  const list = Array.isArray(keys) ? keys : keys.keys ?? []
  const anon = list.find((k) => k.name === "anon" || k.type === "publishable")
  if (!anon) { console.error("   chave anon/publishable não encontrada"); process.exit(1) }
  const url = `https://${process.env.SUPABASE_PROJECT_REF}.supabase.co`
  require("fs").writeFileSync(".env.production", `# gerado por scripts/deploy-supabase.sh — só valores públicos\nSUPABASE_URL=${url}\nSUPABASE_ANON_KEY=${anon.api_key}\n`)
  console.log(`   SUPABASE_URL=${url}`)'
rm -f /tmp/ott-keys.json /tmp/ott-verify.json
echo "Backend publicado. Próximo: bash scripts/deploy-frontend.sh"
