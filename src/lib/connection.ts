import { envProblems, publicEnv } from './env'
import { supabase } from './supabase'

export type CheckStatus = 'ok' | 'warn' | 'fail'
export type Check = { label: string; status: CheckStatus; detail: string }

/**
 * Valida a conexão do frontend com o Supabase usando apenas a anon key:
 * 1. variáveis de ambiente, 2. API de Auth (e login por e-mail habilitado),
 * 3. API REST (PostgREST) e se o db/schemas.sql já foi aplicado.
 */
export async function runConnectionChecks(): Promise<Check[]> {
  if (envProblems.length > 0 || !supabase) {
    return [{ label: 'Variáveis de ambiente', status: 'fail', detail: envProblems.join(' · ') }]
  }
  const checks: Check[] = [
    { label: 'Variáveis de ambiente', status: 'ok', detail: new URL(publicEnv.supabaseUrl).host },
  ]

  try {
    const res = await fetch(`${publicEnv.supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: publicEnv.supabaseAnonKey },
    })
    if (!res.ok) {
      checks.push({
        label: 'Supabase Auth',
        status: 'fail',
        detail: res.status === 401 ? 'Chave anon recusada (401)' : `HTTP ${res.status}`,
      })
      return checks
    }
    const settings = (await res.json()) as { external?: { email?: boolean } }
    checks.push(
      settings.external?.email
        ? { label: 'Supabase Auth', status: 'ok', detail: 'Login por e-mail/senha habilitado' }
        : { label: 'Supabase Auth', status: 'warn', detail: 'Provedor e-mail/senha desabilitado no projeto' },
    )
  } catch (e) {
    checks.push({ label: 'Supabase Auth', status: 'fail', detail: `Sem resposta: ${(e as Error).message}` })
    return checks
  }

  // Sem login, o RLS devolve 0 linhas — o que importa aqui é a tabela existir.
  const { error } = await supabase.from('companies').select('id', { head: true, count: 'exact' })
  if (!error) {
    checks.push({ label: 'Banco (REST)', status: 'ok', detail: 'Tabela companies acessível — schema aplicado' })
  } else if (error.code === 'PGRST205' || error.code === '42P01') {
    checks.push({
      label: 'Banco (REST)',
      status: 'warn',
      detail: 'API respondeu, mas a tabela companies não existe: rode db/schemas.sql',
    })
  } else {
    checks.push({ label: 'Banco (REST)', status: 'fail', detail: `${error.code ?? ''} ${error.message}`.trim() })
  }
  return checks
}
