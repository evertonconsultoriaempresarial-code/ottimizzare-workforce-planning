// Leitura e validação das variáveis públicas do frontend.
// Regra do SKILL.md: nenhuma chave privilegiada no navegador.

export type PublicEnv = { supabaseUrl: string; supabaseAnonKey: string }

/** Lê o claim `role` de uma chave JWT legada do Supabase (anon / service_role). */
export function jwtRole(key: string): string | null {
  const parts = key.split('.')
  if (parts.length !== 3) return null
  try {
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    return (JSON.parse(json) as { role?: string }).role ?? null
  } catch {
    return null
  }
}

/** Retorna a lista de problemas encontrados (vazia = configuração válida). */
export function validatePublicEnv(url: string, anonKey: string): string[] {
  const problems: string[] = []
  if (!url) problems.push('SUPABASE_URL não definida no .env')
  else if (url.includes('SEU-PROJECT-REF')) problems.push('SUPABASE_URL ainda é o valor de exemplo do .env.example')
  else {
    try {
      const u = new URL(url)
      if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1')
        problems.push('SUPABASE_URL deve usar https://')
    } catch {
      problems.push('SUPABASE_URL não é uma URL válida')
    }
  }
  if (!anonKey) problems.push('SUPABASE_ANON_KEY não definida no .env')
  else if (anonKey.startsWith('sb_secret_') || jwtRole(anonKey) === 'service_role')
    problems.push(
      'SUPABASE_ANON_KEY contém uma chave service role/secret. Use a chave anon/publishable — a service role nunca pode ir para o navegador.',
    )
  return problems
}

// "same-origin": o backend responde no mesmo endereço do app (demonstração com proxy do Vite)
const configuredUrl = (import.meta.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
const rawUrl = configuredUrl === 'same-origin' && typeof window !== 'undefined' ? window.location.origin : configuredUrl
const rawKey = (import.meta.env.SUPABASE_ANON_KEY ?? '').trim()

export const envProblems = validatePublicEnv(rawUrl, rawKey)
export const publicEnv: PublicEnv = { supabaseUrl: rawUrl, supabaseAnonKey: rawKey }
