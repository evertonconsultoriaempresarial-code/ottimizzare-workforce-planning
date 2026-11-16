#!/usr/bin/env bash
# Sobe o Supabase simulado + Vite e roda o teste E2E. Requer o pacote "playwright".
set -euo pipefail
cd "$(dirname "$0")/../.."
ANON=$(node -e "const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');console.log(b({alg:'HS256',typ:'JWT'})+'.'+b({role:'anon'})+'.sig')")
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=$ANON ./node_modules/.bin/vite --port 5174 --strictPort > /dev/null & VITE=$!
MOCK=
trap 'kill $MOCK $VITE 2>/dev/null' EXIT
# cada conjunto começa com o mock nos dados iniciais (sem herdar alterações do anterior)
fresh_mock() {
  if [ -n "$MOCK" ]; then kill $MOCK 2>/dev/null || true; wait $MOCK 2>/dev/null || true; fi
  node tests/e2e/mock-supabase.mjs > /dev/null & MOCK=$!
  for _ in $(seq 1 30); do curl -s -o /dev/null http://127.0.0.1:54321/__state && return; sleep 0.2; done
}
for _ in $(seq 1 30); do curl -s -o /dev/null http://localhost:5174 && break; sleep 0.5; done
export E2E_ANON=$ANON
fresh_mock && node tests/e2e/login.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/companies.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/pops.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/cadastros.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/indicators.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/dashboard.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/estados.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/acesso.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/responsivo.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/desativacao.e2e.cjs "${1:-}"
fresh_mock && node tests/e2e/promed.e2e.cjs "${1:-}"
