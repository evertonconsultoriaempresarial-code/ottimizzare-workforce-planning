import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { envProblems, publicEnv } from './env'
import { fetchWithTimeout } from './fetchWithTimeout'

// Cliente único do app (anon key). Todo acesso a dados passa pelo RLS:
// company_id = current_company_id() OU is_master() — ver docs/ESTRUTURA.md §2.
// Quando a configuração é inválida o cliente fica null e o app mostra o erro
// em vez de quebrar em tela branca.
export const supabase: SupabaseClient | null =
  envProblems.length === 0
    ? createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
        global: { fetch: fetchWithTimeout },
      })
    : null

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error(`Supabase não configurado: ${envProblems.join('; ')}`)
  return supabase
}
