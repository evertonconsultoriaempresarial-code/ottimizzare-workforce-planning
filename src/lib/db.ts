import type { PostgrestError } from '@supabase/supabase-js'
import { requireSupabase } from './supabase'

/** Converte erros do Postgres/PostgREST em mensagens para o usuário. */
export function friendlyDbError(error: unknown, fallback: string): string {
  const e = error as Partial<PostgrestError> | null
  if (isNetworkError(error)) return networkMessage(error)
  switch (e?.code) {
    case '42501':
      return 'Você não tem permissão para alterar este registro'
    case '23514':
      return 'Valor fora do permitido — verifique os campos'
    case '23503':
      return 'O registro está vinculado a outros dados'
    case 'not_found':
      return 'Registro não encontrado ou você não tem permissão para alterá-lo'
    default:
      return fallback
  }
}

/**
 * Busca todas as linhas, em páginas de 1000 (limite padrão do PostgREST no
 * Supabase). Necessário para tabelas grandes, como as 555 conveniadas da Promed.
 */
export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < pageSize) return out
  }
}

export const db = () => requireSupabase()

/** Erro quando um UPDATE/DELETE não afetou nenhuma linha (RLS escondeu ou já não existe). */
export class NotFoundOrForbidden extends Error {
  code = 'not_found'
  constructor() {
    super('Registro não encontrado ou sem permissão')
  }
}

/** Garante que a operação (com .select()) afetou ao menos uma linha. */
export function ensureAffected(data: unknown[] | null): void {
  if (!data || data.length === 0) throw new NotFoundOrForbidden()
}

/** Falha de rede ou tempo esgotado (o supabase-js embrulha o erro do fetch na mensagem). */
export function isNetworkError(error: unknown): boolean {
  const e = error as { code?: string; message?: string; name?: string } | null
  if (!e) return false
  if (e.code === 'timeout' || e.name === 'TimeoutError') return true
  return /Failed to fetch|NetworkError|Load failed|TimeoutError|não respondeu em/i.test(e.message ?? '')
}

export function networkMessage(error: unknown): string {
  const msg = (error as { message?: string } | null)?.message ?? ''
  return /TimeoutError|não respondeu em|timeout/i.test(msg) || (error as { code?: string })?.code === 'timeout'
    ? 'O servidor demorou demais para responder. Verifique sua conexão e tente novamente.'
    : 'Sem conexão com o servidor. Verifique sua internet e tente novamente.'
}
