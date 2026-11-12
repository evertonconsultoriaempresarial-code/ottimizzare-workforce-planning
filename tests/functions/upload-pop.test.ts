// Testes da lógica de upload-pop (handler.ts) com dependências em memória.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHandler, safeFileName, MAX_FILE_BYTES, type Deps } from '../../supabase/functions/upload-pop/handler.ts'

const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const SETOR_PROMED = '5b000000-0000-0000-0000-00000000000b'
const SETOR_OUTRA = '5c000000-0000-0000-0000-00000000000c'
const GESTOR = 'Bearer gestor-promed'

function fakeDeps(overrides: Partial<Deps> = {}) {
  const state = { objects: new Map<string, Uint8Array>(), pops: [] as Array<Record<string, string>>, calls: [] as string[] }
  const deps: Deps = {
    async getCaller(auth) {
      return auth === GESTOR ? { userId: 'u-gestor' } : null
    },
    // "RLS": o gestor da Promed só enxerga o setor da Promed
    async findSector(_auth, id) {
      state.calls.push('findSector')
      return id === SETOR_PROMED ? { id, company_id: PROMED } : null
    },
    async uploadObject(_auth, path, data) {
      state.calls.push('uploadObject')
      state.objects.set(path, data)
    },
    async removeObject(_auth, path) {
      state.calls.push('removeObject')
      state.objects.delete(path)
    },
    async insertPop(_auth, row) {
      state.calls.push('insertPop')
      const pop = { id: 'pop-1', created_at: '2026-11-12T00:00:00Z', ...row }
      state.pops.push(pop)
      return pop
    },
    randomId: () => 'abcd1234',
    ...overrides,
  }
  return { deps, state }
}

function multipart(fields: Record<string, string>, file?: { name: string; body: BlobPart; type?: string }, auth: string | null = GESTOR) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.set(k, v)
  if (file) form.set('file', new File([file.body], file.name, { type: file.type ?? 'application/pdf' }))
  return new Request('http://local/upload-pop', { method: 'POST', body: form, headers: auth ? { Authorization: auth } : {} })
}

const ok = { sector_id: SETOR_PROMED, title: '  POP - Emissão de ASO ' }
const pdf = { name: 'POP Emissão de ASO (v2).PDF', body: '%PDF-1.4 conteudo' }

test('multipart: salva em company_id/sector_id/ e cria a linha em pops (201)', async () => {
  const { deps, state } = fakeDeps()
  const res = await createHandler(deps)(multipart(ok, pdf))
  assert.equal(res.status, 201)
  const { pop } = await res.json()
  assert.equal(pop.storage_path, `${PROMED}/${SETOR_PROMED}/abcd1234-pop-emissao-de-aso-v2.pdf`)
  assert.equal(pop.title, 'POP - Emissão de ASO')
  assert.equal(pop.sector_id, SETOR_PROMED)
  assert.equal(state.pops[0].company_id, PROMED)
  assert.equal(new TextDecoder().decode(state.objects.get(pop.storage_path)), '%PDF-1.4 conteudo')
  assert.deepEqual(state.calls, ['findSector', 'uploadObject', 'insertPop'])
})

test('JSON com file_base64 (formato do docs/FUNCTIONS.md) também funciona', async () => {
  const { deps, state } = fakeDeps()
  const req = new Request('http://local/upload-pop', {
    method: 'POST',
    headers: { Authorization: GESTOR, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...ok, file_name: 'pop-aso.pdf', content_type: 'application/pdf', file_base64: btoa('ola pdf') }),
  })
  const res = await createHandler(deps)(req)
  assert.equal(res.status, 201)
  assert.equal(new TextDecoder().decode([...state.objects.values()][0]), 'ola pdf')
})

test('sem login → 401, nada é gravado', async () => {
  const { deps, state } = fakeDeps()
  assert.equal((await createHandler(deps)(multipart(ok, pdf, null))).status, 401)
  assert.equal((await createHandler(deps)(multipart(ok, pdf, 'Bearer x'))).status, 401)
  assert.equal(state.calls.length, 0)
})

test('setor de outra empresa → 404 (igual a inexistente) e nada é gravado (RS-09)', async () => {
  const { deps, state } = fakeDeps()
  const res = await createHandler(deps)(multipart({ ...ok, sector_id: SETOR_OUTRA }, pdf))
  assert.equal(res.status, 404)
  assert.equal(state.objects.size, 0)
  assert.equal(state.pops.length, 0)
})

test('validação: título vazio, setor inválido, tipo de arquivo não permitido → 400 por campo', async () => {
  const { deps, state } = fakeDeps()
  const res = await createHandler(deps)(multipart({ sector_id: 'x', title: ' ' }, { name: 'virus.exe', body: 'MZ' }))
  assert.equal(res.status, 400)
  assert.deepEqual(Object.keys((await res.json()).fields).sort(), ['file', 'sector_id', 'title'])
  assert.equal(state.calls.length, 0)
})

test('sem arquivo ou arquivo vazio → 400', async () => {
  const { deps } = fakeDeps()
  assert.equal((await createHandler(deps)(multipart(ok))).status, 400)
  const res = await createHandler(deps)(multipart(ok, { name: 'vazio.pdf', body: '' }))
  assert.equal(res.status, 400)
  assert.match((await res.json()).fields.file, /vazio/)
})

test('arquivo acima de 50 MB → 413 "Arquivo acima do tamanho permitido"', async () => {
  const { deps, state } = fakeDeps()
  const res = await createHandler(deps)(multipart(ok, { name: 'grande.pdf', body: new Uint8Array(MAX_FILE_BYTES + 1) }))
  assert.equal(res.status, 413)
  assert.match((await res.json()).message, /Arquivo acima do tamanho permitido/)
  assert.equal(state.objects.size, 0)
})

test('Content-Length muito grande é recusado antes de ler o corpo', async () => {
  const { deps } = fakeDeps()
  const req = new Request('http://local/upload-pop', {
    method: 'POST',
    headers: { Authorization: GESTOR, 'Content-Type': 'application/json', 'Content-Length': String(200 * 1024 * 1024) },
    body: '{}',
  })
  assert.equal((await createHandler(deps)(req)).status, 413)
})

test('falha no Storage → 502 "Falha no upload do arquivo", sem linha em pops', async () => {
  const { deps, state } = fakeDeps({
    async uploadObject() {
      throw new Error('storage fora do ar')
    },
  })
  const res = await createHandler(deps)(multipart(ok, pdf))
  assert.equal(res.status, 502)
  assert.equal((await res.json()).message, 'Falha no upload do arquivo')
  assert.equal(state.pops.length, 0)
})

test('falha ao gravar pops → remove o arquivo do Storage (sem órfão)', async () => {
  const { deps, state } = fakeDeps({
    async insertPop() {
      throw new Error('rls')
    },
  })
  const res = await createHandler(deps)(multipart(ok, pdf))
  assert.equal(res.status, 500)
  assert.equal(state.objects.size, 0)
  assert.ok(state.calls.includes('removeObject'))
})

test('método/tipo de conteúdo: GET → 405, text/plain → 415, OPTIONS → 204', async () => {
  const { deps } = fakeDeps()
  const h = createHandler(deps)
  assert.equal((await h(new Request('http://l', { method: 'GET' }))).status, 405)
  assert.equal((await h(new Request('http://l', { method: 'POST', headers: { Authorization: GESTOR, 'Content-Type': 'text/plain' }, body: 'x' }))).status, 415)
  assert.equal((await h(new Request('http://l', { method: 'OPTIONS' }))).status, 204)
})

test('safeFileName: sem acentos, espaços ou caminhos; extensão preservada', () => {
  assert.equal(safeFileName('POP Emissão de ASO (v2).PDF'), 'pop-emissao-de-aso-v2.pdf')
  assert.equal(safeFileName('../../etc/passwd.pdf'), 'passwd.pdf')
  assert.equal(safeFileName('C:\\Drive\\Ç.docx'), 'c.docx')
  assert.equal(safeFileName('###.pdf'), 'pop.pdf')
})
