// Edge Function generate-ai-analysis — diagnóstico + sugestões de redistribuição pela IA do Claude.
// Lógica em handler.ts; prompt em prompt.ts; chamada à Anthropic em claude.ts.
// Antes do deploy:  npx supabase secrets set ANTHROPIC_API_KEY=<sua chave>
// Deploy:           npx supabase functions deploy generate-ai-analysis

import { createHandler } from './handler.ts'
import { makeDeps } from './deps.ts'

Deno.serve(createHandler(makeDeps()))
