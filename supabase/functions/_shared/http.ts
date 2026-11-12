// Utilitários HTTP compartilhados pelas Edge Functions (sem dependências de Deno,
// para também rodarem nos testes em Node).

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** Corpo padrão de erro: { error: código estável, message: texto para o usuário } */
export function fail(status: number, error: string, message: string, extra: Record<string, unknown> = {}): Response {
  return json(status, { error, message, ...extra })
}

/** Extrai o token do header Authorization ("Bearer <jwt>"). */
export function bearerToken(authorization: string): string {
  return authorization.replace(/^Bearer\s+/i, '')
}
