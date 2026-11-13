// claude.ts com o SDK oficial (@anthropic-ai/sdk) contra um servidor local que
// imita a API da Anthropic: confere o corpo enviado e o tratamento de cada erro.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { generateWithClaude, AiServiceError } from '../../supabase/functions/generate-ai-analysis/claude.ts'

type Reply = { status: number; body: unknown; delayMs?: number }
async function fakeAnthropic(reply: Reply) {
  const seen: { path?: string; headers?: http.IncomingHttpHeaders; body?: Record<string, any>; count: number } = { count: 0 }
  const server = http.createServer(async (req, res) => {
    let raw = ''
    for await (const c of req) raw += c
    seen.count++
    seen.path = req.url
    seen.headers = req.headers
    seen.body = JSON.parse(raw)
    setTimeout(() => {
      res.writeHead(reply.status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(reply.body))
    }, reply.delayMs ?? 0)
  })
  await new Promise<void>((r) => server.listen(0, r))
  const port = (server.address() as { port: number }).port
  return { baseURL: `http://127.0.0.1:${port}`, seen, close: () => { server.closeAllConnections(); server.close() } }
}

const message = (text: string, stop_reason = 'end_turn') => ({
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5',
  content: [{ type: 'text', text }], stop_reason, stop_sequence: null,
  usage: { input_tokens: 1200, output_tokens: 350 },
})
const apiError = (type: string) => ({ type: 'error', error: { type, message: type } })
const OK_JSON = JSON.stringify({ summary: 'Diagnóstico.', redistribution_suggestions: [] })
const cfg = (baseURL: string, extra = {}) => ({ apiKey: 'sk-ant-test', model: 'claude-sonnet-5-5', baseURL, maxRetries: 0, ...extra })

test('envia a requisição esperada à Messages API e devolve o JSON parseado', async () => {
  const srv = await fakeAnthropic({ status: 200, body: message(OK_JSON) })
  const r = await generateWithClaude(cfg(srv.baseURL), 'SISTEMA', 'USUARIO')
  srv.close()
  assert.deepEqual(r.output, { summary: 'Diagnóstico.', redistribution_suggestions: [] })
  assert.equal(r.model, 'claude-sonnet-5-5')
  assert.deepEqual(r.usage, { input_tokens: 1200, output_tokens: 350 })
  const b = srv.seen.body!
  assert.ok(srv.seen.path!.startsWith('/v1/messages'))
  // SDK 1.x: chave em Authorization: Bearer (ou x-api-key em versões antigas) e API 2026-10-21
  const h = srv.seen.headers!
  assert.ok(h['authorization'] === 'Bearer sk-ant-test' || h['x-api-key'] === 'sk-ant-test', 'envia a chave')
  assert.ok(h['anthropic-version'], 'envia anthropic-version')
  assert.match(String(srv.seen.headers!['anthropic-beta']), /server-side-fallback-2026-07-01/)
  assert.equal(b.model, 'claude-sonnet-5-5')
  assert.equal(b.fallbacks, 'default')
  assert.equal(b.system, 'SISTEMA')
  assert.deepEqual(b.messages, [{ role: 'user', content: 'USUARIO' }])
  assert.equal(b.output_config.format.type, 'json_schema')
  assert.deepEqual(b.output_config.format.schema.required, ['summary', 'redistribution_suggestions'])
  assert.equal(b.output_config.effort, 'medium')
  assert.ok(b.max_tokens >= 4000)
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking']) assert.ok(!(k in b), `não envia ${k}`)
})

test('erros HTTP da Anthropic viram categorias', async () => {
  const cases: Array<[number, string, string]> = [
    [429, 'rate_limit_error', 'rate_limited'],
    [529, 'overloaded_error', 'overloaded'],
    [401, 'authentication_error', 'not_configured'],
    [500, 'api_error', 'upstream'],
  ]
  for (const [status, type, kind] of cases) {
    const srv = await fakeAnthropic({ status, body: apiError(type) })
    await assert.rejects(generateWithClaude(cfg(srv.baseURL), 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === kind, `${status} → ${kind}`)
    srv.close()
  }
})

test('com 1 retry, um 529 seguido de sucesso não chega ao usuário', async () => {
  let n = 0
  const server = http.createServer(async (req, res) => {
    for await (const _ of req) void _
    n++
    res.writeHead(n === 1 ? 529 : 200, { 'Content-Type': 'application/json', 'retry-after-ms': '10' })
    res.end(JSON.stringify(n === 1 ? apiError('overloaded_error') : message(OK_JSON)))
  })
  await new Promise<void>((r) => server.listen(0, r))
  const baseURL = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  const r = await generateWithClaude(cfg(baseURL, { maxRetries: 1 }), 's', 'u')
  server.closeAllConnections(); server.close()
  assert.equal(n, 2)
  assert.equal((r.output as { summary: string }).summary, 'Diagnóstico.')
})

test('recusa, resposta truncada e JSON inválido são tratados', async () => {
  for (const [body, kind] of [
    [message('', 'refusal'), 'refused'],
    [message('{"summary": "corta', 'max_tokens'), 'bad_output'],
    [message('não é json'), 'bad_output'],
  ] as const) {
    const srv = await fakeAnthropic({ status: 200, body })
    await assert.rejects(generateWithClaude(cfg(srv.baseURL), 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === kind, kind)
    srv.close()
  }
})

test('tempo esgotado → timeout; sem chave → not_configured sem chamar a API', async () => {
  const srv = await fakeAnthropic({ status: 200, body: message(OK_JSON), delayMs: 1000 })
  await assert.rejects(generateWithClaude(cfg(srv.baseURL, { timeoutMs: 100 }), 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === 'timeout')
  srv.close()
  const srv2 = await fakeAnthropic({ status: 200, body: message(OK_JSON) })
  await assert.rejects(generateWithClaude({ ...cfg(srv2.baseURL), apiKey: '' }, 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === 'not_configured')
  assert.equal(srv2.seen.count, 0)
  srv2.close()
})
