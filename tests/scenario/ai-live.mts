// Validação com a API REAL da IA: mesmo prompt (prompt.ts) e mesmos clientes
// (openai.ts / claude.ts) da Edge Function generate-ai-analysis, cenário da Promed.
// Custa uma chamada (centavos de dólar). Uso:
//   OPENAI_API_KEY=... npm run test:ai-live                         (padrão: OpenAI)
//   AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... npm run test:ai-live
import { PROMED, expected } from './promed.mjs'
import { SYSTEM_PROMPT, buildUserPrompt, sanitizeOutput, type AnalysisContext } from '../../supabase/functions/generate-ai-analysis/prompt.ts'
import { generateWithClaude } from '../../supabase/functions/generate-ai-analysis/claude.ts'
import { generateWithOpenAI } from '../../supabase/functions/generate-ai-analysis/openai.ts'
import { AiServiceError, DEFAULT_MODELS, type AiProvider } from '../../supabase/functions/generate-ai-analysis/ai.ts'

type Expected = {
  name: string; missing: string[]; clients_per_employee?: number; operational_load?: number
  documental_complexity?: number; available_productive_hours?: number; occupancy_index?: number; status?: string
}
type Sector = { name: string; tasks: number[] }
const provider: AiProvider = process.env.AI_PROVIDER === 'anthropic' ? 'anthropic' : 'openai'
const model = process.env.AI_MODEL || DEFAULT_MODELS[provider]
const ctx: AnalysisContext = {
  company: { name: PROMED.name, client_type: PROMED.client_type as 'b2b' },
  activeConveniadas: PROMED.activeConveniadas,
  sectors: (expected(PROMED) as Expected[])
    .filter((e) => !e.missing.length)
    .map((e, i) => ({
      id: `00000000-0000-0000-0000-00000000000${i + 1}`,
      name: e.name,
      employees: (PROMED.sectors as Sector[]).find((s) => s.name === e.name)!.tasks.length,
      clients_per_employee: e.clients_per_employee!,
      operational_load: e.operational_load!,
      documental_complexity: e.documental_complexity!,
      available_productive_hours: e.available_productive_hours!,
      occupancy_index: e.occupancy_index!,
      status: e.status as 'overload' | 'balanced' | 'idle',
      calculated_at: new Date().toISOString(),
    })),
}

let failures = 0
const check = (ok: boolean, msg: string, extra = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}${extra && !ok ? ' — ' + extra : ''}`)
}

const t0 = Date.now()
let result
try {
  result =
    provider === 'anthropic'
      ? await generateWithClaude({ apiKey: process.env.ANTHROPIC_API_KEY ?? '', baseURL: process.env.ANTHROPIC_BASE_URL || undefined, model, maxRetries: 1 }, SYSTEM_PROMPT, buildUserPrompt(ctx))
      : await generateWithOpenAI({ apiKey: process.env.OPENAI_API_KEY ?? '', baseURL: process.env.OPENAI_BASE_URL || undefined, model, maxRetries: 1 }, SYSTEM_PROMPT, buildUserPrompt(ctx))
} catch (e) {
  console.log(`FAIL chamada à API: ${e instanceof AiServiceError ? `${e.kind}: ${e.message}` : e}`)
  process.exit(1)
}
const seconds = (Date.now() - t0) / 1000
const checked = sanitizeOutput(result.output, ctx)
const byId = new Map(ctx.sectors.map((s) => [s.id, s]))

console.log(`\nmodelo: ${result.model} · ${seconds.toFixed(1)} s · ${result.usage.input_tokens} tokens de entrada, ${result.usage.output_tokens} de saída`)
console.log(`provedor: ${provider} · tokens: ${result.usage.input_tokens + result.usage.output_tokens} (custo conforme a tabela de preços do provedor para ${result.model})\n`)
check(checked !== null, 'resposta no formato do schema (summary + redistribution_suggestions)')
if (!checked) process.exit(1)
const { summary, redistribution_suggestions: sugg } = checked.output
console.log('--- diagnóstico ---\n' + summary + '\n')
console.log('--- sugestões ---')
for (const s of sugg) console.log(`${s.employees}× ${byId.get(s.from_sector_id)!.name} → ${byId.get(s.to_sector_id)!.name}: ${s.reason}`)
console.log('')

check(seconds <= 30, `respondeu em até 30 s (PRD) — ${seconds.toFixed(1)} s`)
check(checked.dropped === 0, 'nenhuma sugestão descartada pela checagem (ids válidos, origem ≠ destino, sem esvaziar)', `${checked.dropped} descartada(s)`)
const overloaded = ctx.sectors.filter((s) => s.status === 'overload')
check(overloaded.every((s) => summary.includes(s.name.split(' ')[0])), `diagnóstico cita os setores em sobrecarga (${overloaded.map((s) => s.name).join(', ')})`)
check(/[ãçéêíóõú]/.test(summary) && !/^#|\*\*/m.test(summary), 'diagnóstico em português, texto corrido sem markdown')
check(sugg.length > 0, 'há sugestões de redistribuição (o cenário tem sobrecarga e ociosidade)')
check(sugg.every((s) => byId.get(s.to_sector_id)!.status === 'overload'), 'toda sugestão leva gente PARA um setor em sobrecarga')
check(sugg.every((s) => byId.get(s.from_sector_id)!.status !== 'overload'), 'nenhuma sugestão tira gente de setor em sobrecarga')
const moved = new Map<string, number>()
for (const s of sugg) moved.set(s.from_sector_id, (moved.get(s.from_sector_id) ?? 0) + s.employees)
check([...moved].every(([id, n]) => n <= byId.get(id)!.employees - 1), 'no total, nenhum setor de origem fica vazio')
check(!/contrat/i.test(sugg.map((s) => s.reason).join(' ')), 'sugestões não propõem contratação (redistribuir sem aumentar o quadro)')

console.log(`\n${failures ? `${failures} falha(s)` : process.env.ANTHROPIC_BASE_URL || process.env.OPENAI_BASE_URL ? 'análise validada (API simulada em *_BASE_URL)' : `análise da IA validada com a API real (${provider})`}`)
process.exit(failures ? 1 : 0)
