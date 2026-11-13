// Tempo limite das requisições (src/lib/fetchWithTimeout.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createFetchWithTimeout, timeoutFor, TIMEOUTS, TimeoutError } from '../../src/lib/fetchWithTimeout.ts'

function server(delayMs: number) {
  const s = http.createServer((_req, res) => setTimeout(() => res.end('ok'), delayMs))
  return new Promise<{ url: string; close: () => void }>((resolve) =>
    s.listen(0, () => resolve({ url: `http://127.0.0.1:${(s.address() as { port: number }).port}`, close: () => { s.closeAllConnections(); s.close() } })),
  )
}

test('requisição que não responde a tempo falha com TimeoutError (sem spinner infinito)', async () => {
  const srv = await server(500)
  const f = createFetchWithTimeout({ default: 50, functions: 50, aiAnalysis: 50 })
  await assert.rejects(f(srv.url + '/rest/v1/sectors'), (e: unknown) => e instanceof TimeoutError && /não respondeu em/.test((e as Error).message))
  srv.close()
})

test('requisição rápida passa normalmente', async () => {
  const srv = await server(5)
  const f = createFetchWithTimeout({ default: 1000, functions: 1000, aiAnalysis: 1000 })
  assert.equal(await (await f(srv.url + '/rest/v1/sectors')).text(), 'ok')
  srv.close()
})

test('análise da IA e Edge Functions têm limites maiores que o padrão', () => {
  assert.equal(timeoutFor('https://x.supabase.co/rest/v1/sectors'), TIMEOUTS.default)
  assert.equal(timeoutFor('https://x.supabase.co/functions/v1/upload-pop'), TIMEOUTS.functions)
  assert.equal(timeoutFor('https://x.supabase.co/functions/v1/generate-ai-analysis'), TIMEOUTS.aiAnalysis)
  assert.ok(TIMEOUTS.aiAnalysis > TIMEOUTS.functions && TIMEOUTS.functions > TIMEOUTS.default)
})

test('cancelamento externo (signal do chamador) continua funcionando', async () => {
  const srv = await server(500)
  const f = createFetchWithTimeout({ default: 5000, functions: 5000, aiAnalysis: 5000 })
  const c = new AbortController()
  setTimeout(() => c.abort(), 20)
  await assert.rejects(f(srv.url + '/x', { signal: c.signal }), (e: unknown) => !(e instanceof TimeoutError))
  srv.close()
})
