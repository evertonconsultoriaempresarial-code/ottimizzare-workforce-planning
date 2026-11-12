#!/usr/bin/env bash
# Sobe o Supabase simulado + Vite e roda o teste E2E. Requer o pacote "playwright".
set -euo pipefail
cd "$(dirname "$0")/../.."
ANON=$(node -e "const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');console.log(b({alg:'HS256',typ:'JWT'})+'.'+b({role:'anon'})+'.sig')")
node tests/e2e/mock-supabase.mjs > /dev/null & MOCK=$!
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=$ANON ./node_modules/.bin/vite --port 5174 --strictPort > /dev/null & VITE=$!
trap 'kill $MOCK $VITE 2>/dev/null' EXIT
for _ in $(seq 1 30); do curl -s -o /dev/null http://localhost:5174 && break; sleep 0.5; done
export E2E_ANON=$ANON
node tests/e2e/login.e2e.cjs "${1:-}"
node tests/e2e/companies.e2e.cjs "${1:-}"
node tests/e2e/pops.e2e.cjs "${1:-}"
node tests/e2e/cadastros.e2e.cjs "${1:-}"
