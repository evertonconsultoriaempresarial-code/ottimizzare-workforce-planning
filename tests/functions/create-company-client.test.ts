// Testes da lógica de create-company-client (handler.ts) com dependências em memória.
// Rode com: npm run test:functions
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHandler, validateInput, type Deps } from '../../supabase/functions/create-company-client/handler.ts'

const MASTER = 'Bearer master-token'
const GESTOR = 'Bearer gestor-token'

/** "Supabase" em memória: usuários do Auth, companies e profiles. */
function fakeDeps(overrides: Partial<Deps> = {}) {
  const state = {
    users: new Map<string, { id: string; email: string }>([['u-existente', { id: 'u-existente', email: 'ja@existe.com' }]]),
    companies: new Map<string, { id: string; name: string }>(),
    profiles: new Map<string, { id: string; company_id: string }>(),
    calls: [] as string[],
  }
  let seq = 0
  const deps: Deps = {
    async getCaller(auth) {
      if (auth === MASTER) return { userId: 'u-master', isMaster: true }
      if (auth === GESTOR) return { userId: 'u-gestor', isMaster: false }
      return null
    },
    async createAuthUser({ email }) {
      state.calls.push('createAuthUser')
      if ([...state.users.values()].some((u) => u.email === email)) return { error: 'email_exists' }
      const id = `u-${++seq}`
      state.users.set(id, { id, email })
      return { id }
    },
    async deleteAuthUser(id) {
      state.calls.push('deleteAuthUser')
      state.users.delete(id)
    },
    async insertCompany({ name, client_type }) {
      state.calls.push('insertCompany')
      const id = `c-${++seq}`
      state.companies.set(id, { id, name })
      return { id, name, client_type, active: true }
    },
    async deleteCompany(id) {
      state.calls.push('deleteCompany')
      state.companies.delete(id)
    },
    async insertProfile({ id, company_id, email }) {
      state.calls.push('insertProfile')
      state.profiles.set(id, { id, company_id })
      return { id, email, role: 'company_manager' }
    },
    ...overrides,
  }
  return { deps, state }
}

const valid = {
  name: '  Promed  ',
  client_type: 'b2b',
  manager_email: ' Gestor@Promed.com ',
  manager_password: 'senhaInicial123',
  manager_full_name: 'Bruno Gestor',
}

const call = (deps: Deps, body: unknown, auth: string | null = MASTER, method = 'POST') =>
  createHandler(deps)(
    new Request('http://local/create-company-client', {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
      body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    }),
  )

test('Master cria empresa + usuário + profile (201) com dados normalizados', async () => {
  const { deps, state } = fakeDeps()
  const res = await call(deps, valid)
  assert.equal(res.status, 201)
  const body = await res.json()
  assert.deepEqual(body.company, { id: body.company.id, name: 'Promed', client_type: 'b2b', active: true })
  assert.equal(body.manager_profile.email, 'gestor@promed.com')
  assert.equal(body.manager_profile.role, 'company_manager')
  assert.equal(state.profiles.get(body.manager_profile.id)?.company_id, body.company.id)
  assert.deepEqual(state.calls, ['createAuthUser', 'insertCompany', 'insertProfile'])
})

test('sem token → 401 e nada é criado', async () => {
  const { deps, state } = fakeDeps()
  assert.equal((await call(deps, valid, null)).status, 401)
  assert.equal((await call(deps, valid, 'Bearer invalido')).status, 401)
  assert.equal(state.calls.length, 0)
})

test('gestor (company_manager) → 403 e nada é criado (RS-03)', async () => {
  const { deps, state } = fakeDeps()
  const res = await call(deps, valid, GESTOR)
  assert.equal(res.status, 403)
  assert.equal(state.calls.length, 0)
})

test('e-mail já existente → 409 "Este e-mail já está em uso", sem empresa criada', async () => {
  const { deps, state } = fakeDeps()
  const res = await call(deps, { ...valid, manager_email: 'JA@existe.com' })
  assert.equal(res.status, 409)
  assert.equal((await res.json()).message, 'Este e-mail já está em uso')
  assert.equal(state.companies.size, 0)
})

test('validação: client_type fora de b2b/b2c, e-mail, senha curta e campos vazios → 400 por campo', async () => {
  const { deps, state } = fakeDeps()
  const res = await call(deps, { name: ' ', client_type: 'b2g', manager_email: 'x', manager_password: '123', manager_full_name: '' })
  assert.equal(res.status, 400)
  const { fields } = await res.json()
  assert.deepEqual(Object.keys(fields).sort(), ['client_type', 'manager_email', 'manager_full_name', 'manager_password', 'name'])
  assert.equal(state.calls.length, 0)
})

test('JSON inválido → 400; método diferente de POST → 405; OPTIONS → 204 (CORS)', async () => {
  const { deps } = fakeDeps()
  assert.equal((await call(deps, '{nope')).status, 400)
  assert.equal((await call(deps, null, MASTER, 'GET')).status, 405)
  const pre = await call(deps, null, null, 'OPTIONS')
  assert.equal(pre.status, 204)
  assert.ok(pre.headers.get('Access-Control-Allow-Headers')?.includes('authorization'))
})

test('falha ao gravar profile → remove usuário e empresa (sem órfãos, RS-02)', async () => {
  const { deps, state } = fakeDeps({
    async insertProfile() {
      throw new Error('profile insert failed')
    },
  })
  const res = await call(deps, valid)
  assert.equal(res.status, 500)
  assert.equal((await res.json()).message, 'Falha ao criar o acesso do gestor')
  assert.equal(state.companies.size, 0)
  assert.deepEqual([...state.users.keys()], ['u-existente'])
})

test('falha ao gravar empresa → remove o usuário criado', async () => {
  const { deps, state } = fakeDeps({
    async insertCompany() {
      throw new Error('company insert failed')
    },
  })
  const res = await call(deps, valid)
  assert.equal(res.status, 500)
  assert.deepEqual([...state.users.keys()], ['u-existente'])
})

test('compensação continua mesmo se um passo falhar', async () => {
  const logs: string[] = []
  const { deps, state } = fakeDeps({
    async insertProfile() {
      throw new Error('x')
    },
    async deleteAuthUser() {
      throw new Error('auth fora do ar')
    },
    log: (m) => logs.push(m),
  })
  const res = await call(deps, valid)
  assert.equal(res.status, 500)
  assert.equal(state.companies.size, 0, 'empresa removida mesmo com falha ao remover o usuário')
  assert.ok(logs.some((m) => m.includes('compensação falhou')))
})

test('validateInput aceita b2c e normaliza e-mail', () => {
  const r = validateInput({ ...valid, client_type: 'b2c' })
  assert.ok('value' in r && r.value.client_type === 'b2c' && r.value.manager_email === 'gestor@promed.com')
})
