// Edge Function generate-ai-analysis — diagnóstico + sugestões de redistribuição pela IA.
// Lógica em handler.ts; prompt em prompt.ts; OpenAI em openai.ts (padrão) e Claude em claude.ts.
// Antes do deploy:  npx supabase secrets set OPENAI_API_KEY=<sua chave>   (ou AI_PROVIDER=anthropic + ANTHROPIC_API_KEY)
// Deploy:           npx supabase functions deploy generate-ai-analysis

import { createHandler } from './handler.ts'
import { makeDeps } from './deps.ts'

Deno.serve(createHandler(makeDeps()))
