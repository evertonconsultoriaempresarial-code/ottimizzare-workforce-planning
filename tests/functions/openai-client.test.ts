// openai.ts com o SDK oficial (openai) contra um servidor local que imita a API
// da OpenAI: confere o corpo enviado e o tratamento de cada erro.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { generateWithOpenAI } from '../../supabase/functions/generate-ai-analysis/openai.ts'
import { AiServiceError } from '../../supabase/functions/generate-ai-analysis/ai.ts'

type Reply = { status: number; body: unknown; delayMs?: number }
async function fakeOpenAI(reply: Reply) {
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
  return { baseURL: `http://127.0.0.1:${port}/v1`, seen, close: () => { server.closeAllConnections(); server.close() } }
}

const completion = (content: string | null, finish_reason = 'stop', refusal: string | null = null) => ({
  id: 'chatcmpl-1', object: 'chat.completion', created: 1, model: 'gpt-5.4-mini',
  choices: [{ index: 0, message: { role: 'assistant', content, refusal }, finish_reason, logprobs: null }],
  usage: { prompt_tokens: 1300, completion_tokens: 400, total_tokens: 1700 },
})
const apiError = (message: string, type: string) => ({ error: { message, type, code: null, param: null } })
const OK_JSON = JSON.stringify({ summary: 'Diagnóstico.', redistribution_suggestions: [] })
const cfg = (baseURL: string, extra = {}) => ({ apiKey: 'sk-test', model: 'gpt-5.4-mini', baseURL, maxRetries: 0, ...extra })

test('envia a requisição esperada (Chat Completions + Structured Outputs) e devolve o JSON', async () => {
  const srv = await fakeOpenAI({ status: 200, body: completion(OK_JSON) })
  const r = await generateWithOpenAI(cfg(srv.baseURL), 'SISTEMA', 'USUARIO')
  srv.close()
  assert.deepEqual(r.output, { summary: 'Diagnóstico.', redistribution_suggestions: [] })
  assert.equal(r.model, 'gpt-5.4-mini')
  assert.deepEqual(r.usage, { input_tokens: 1300, output_tokens: 400 })
  const b = srv.seen.body!
  assert.equal(srv.seen.path, '/v1/chat/completions')
  assert.equal(srv.seen.headers!['authorization'], 'Bearer sk-test')
  assert.equal(b.model, 'gpt-5.4-mini')
  assert.deepEqual(b.messages, [{ role: 'developer', content: 'SISTEMA' }, { role: 'user', content: 'USUARIO' }])
  assert.equal(b.response_format.type, 'json_schema')
  assert.equal(b.response_format.json_schema.strict, true)
  assert.deepEqual(b.response_format.json_schema.schema.required, ['summary', 'redistribution_suggestions'])
  assert.equal(b.response_format.json_schema.schema.additionalProperties, false)
  assert.ok(b.max_completion_tokens >= 4000)
  for (const k of ['temperature', 'top_p', 'max_tokens']) assert.ok(!(k in b), `não envia ${k} (modelos de raciocínio recusam)`)
})

test('erros HTTP da OpenAI viram categorias', async () => {
  const cases: Array<[number, string, string]> = [
    [429, 'rate_limit_exceeded', 'rate_limited'],
    [401, 'invalid_api_key', 'not_configured'],
    [503, 'server_error', 'overloaded'],
    [500, 'server_error', 'upstream'],
    [400, 'invalid_request_error', 'upstream'],
  ]
  for (const [status, type, kind] of cases) {
    const srv = await fakeOpenAI({ status, body: apiError(type, type) })
    await assert.rejects(generateWithOpenAI(cfg(srv.baseURL), 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === kind, `${status} → ${kind}`)
    srv.close()
  }
})

test('recusa, filtro de conteúdo, resposta truncada e JSON inválido são tratados', async () => {
  for (const [body, kind] of [
    [completion(null, 'stop', 'Não posso ajudar com isso.'), 'refused'],
    [completion(null, 'content_filter'), 'refused'],
    [completion('{"summary": "corta', 'length'), 'bad_output'],
    [completion('não é json'), 'bad_output'],
  ] as const) {
    const srv = await fakeOpenAI({ status: 200, body })
    await assert.rejects(generateWithOpenAI(cfg(srv.baseURL), 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === kind, kind)
    srv.close()
  }
})

test('tempo esgotado → timeout; sem chave → not_configured sem chamar a API', async () => {
  const srv = await fakeOpenAI({ status: 200, body: completion(OK_JSON), delayMs: 1000 })
  await assert.rejects(generateWithOpenAI(cfg(srv.baseURL, { timeoutMs: 100 }), 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === 'timeout')
  srv.close()
  const srv2 = await fakeOpenAI({ status: 200, body: completion(OK_JSON) })
  await assert.rejects(generateWithOpenAI({ ...cfg(srv2.baseURL), apiKey: '' }, 's', 'u'), (e: unknown) => e instanceof AiServiceError && e.kind === 'not_configured')
  assert.equal(srv2.seen.count, 0)
  srv2.close()
})
