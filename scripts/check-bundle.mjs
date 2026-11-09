#!/usr/bin/env node
// Roda após `vite build`: garante que a service role não vazou para dist/.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnv } from 'vite'

const env = loadEnv('production', process.cwd(), '')
const secrets = [env.SUPABASE_SERVICE_ROLE_KEY, env.ANTHROPIC_API_KEY].filter((s) => s && s.length > 10)

const files = []
const walk = (d) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f))))
walk('dist')

const leaks = files.filter((f) => {
  const txt = readFileSync(f, 'utf8')
  if (secrets.some((s) => txt.includes(s))) return true
  // Qualquer JWT embutido com role=service_role também reprova o build
  return (txt.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) ?? []).some((jwt) => {
    try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).role === 'service_role' } catch { return false }
  })
})
if (leaks.length) {
  console.error(`✖ Chave privada encontrada no bundle: ${leaks.join(', ')}`)
  process.exit(1)
}
console.log(`✔ Bundle verificado (${files.length} arquivos): nenhuma chave privada exposta`)
