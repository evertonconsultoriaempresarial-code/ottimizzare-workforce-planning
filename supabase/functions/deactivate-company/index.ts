// Edge Function deactivate-company — Master desativa (ou reativa, com active: true) uma empresa-cliente.
// Deploy: npx supabase functions deploy deactivate-company

import { createHandler } from './handler.ts'
import { makeDeps } from './deps.ts'

Deno.serve(createHandler(makeDeps()))
