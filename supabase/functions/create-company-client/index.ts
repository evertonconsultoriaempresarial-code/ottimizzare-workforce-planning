// Edge Function create-company-client — Master cadastra empresa-cliente + gestor.
// Lógica em handler.ts; operações privilegiadas em deps.ts.
// Deploy: npx supabase functions deploy create-company-client

import { createHandler } from './handler.ts'
import { makeDeps } from './deps.ts'

Deno.serve(createHandler(makeDeps()))
