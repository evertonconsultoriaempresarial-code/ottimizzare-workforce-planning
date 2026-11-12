// Edge Function upload-pop — upload manual de POP por setor (sem sincronização com o Drive).
// Lógica em handler.ts; operações em deps.ts (com o JWT do chamador).
// Deploy: npx supabase functions deploy upload-pop

import { createHandler } from './handler.ts'
import { makeDeps } from './deps.ts'

Deno.serve(createHandler(makeDeps()))
