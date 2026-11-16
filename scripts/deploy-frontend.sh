#!/usr/bin/env bash
# Build de produção (usa .env.production) e publicação do frontend.
#   HOST=vercel  VERCEL_TOKEN=...                          bash scripts/deploy-frontend.sh
#   HOST=netlify NETLIFY_AUTH_TOKEN=... NETLIFY_SITE_ID=... bash scripts/deploy-frontend.sh
# A regra de SPA (rotas do React Router → index.html) está em vercel.json e public/_redirects.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.production ] || { echo "falta .env.production — rode antes scripts/deploy-supabase.sh"; exit 1; }
grep -q SERVICE_ROLE .env.production && { echo ".env.production não pode ter service role"; exit 1; }
npm run build -- --mode production   # inclui scripts/check-bundle.mjs (reprova se vazar chave privada)
case "${HOST:-}" in
  vercel)  : "${VERCEL_TOKEN:?}"; npx -y vercel@latest deploy --prebuilt=false --prod --yes --token "$VERCEL_TOKEN" ;;
  netlify) : "${NETLIFY_AUTH_TOKEN:?}" "${NETLIFY_SITE_ID:?}"; npx -y netlify-cli@latest deploy --prod --dir dist --site "$NETLIFY_SITE_ID" --auth "$NETLIFY_AUTH_TOKEN" ;;
  *) echo "defina HOST=vercel ou HOST=netlify (dist/ pronto para qualquer host estático)"; exit 1 ;;
esac
