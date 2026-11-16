// Lógica de deactivate-company (handler.ts) com dependências em memória.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHandler, type Company, type Deps } from '../../supabase/functions/deactivate-company/handler.ts'

const OTT = 'a0000000-0000-0000-0000-00000000000a'
const PROMED = 'b0000000-0000-0000-0000-00000000000b'
const MASTER = 'Bearer master'
const GESTOR = 'Bearer gestor'

function fake(overrides: Partial<Deps> = {}) {
  const companies = new Map<string, Company>([
    [OTT, { id: OTT, name: 'OTTIMIZZARE', is_master: true, active: true }],
    [PROMED, { id: PROMED, name: 'Promed', is_master: false, active: true }],
  ])
  const users: Record<string, string[]> = { [PROMED]: ['u1', 'u2'], [OTT]: ['m1'] }
  const banned = new Set<string>()
  const calls: string[] = []
  const deps: Deps = {
    getCaller: async (a) => (a === MASTER ? { userId: 'm1', isMaster: true } : a === GESTOR ? { userId: 'u1', isMaster: false } : null),
    getCompany: async (id) => companies.get(id) ?? null,
    setActive: async (id, active) => {
      calls.push(`setActive(${active})`)
      companies.get(id)!.active = active
    },
    listUserIds: async (id) => users[id] ?? [],
    setBanned: async (id, b) => {
      calls.push(`ban(${id},${b})`)
      if (b) banned.add(id)
      else banned.delete(id)
    },
    ...overrides,
  }
  return { deps, companies, banned, calls }
}
const post = (deps: Deps, body: unknown, auth: string | null = MASTER) =>
  createHandler(deps)(new Request('http://l', { method: 'POST', headers: auth ? { Authorization: auth } : {}, body: JSON.stringify(body) }))

test('desativa: active=false primeiro, depois bane todos os usuários da empresa', async () => {
  const { deps, companies, banned, calls } = fake()
  const res = await post(deps, { company_id: PROMED })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { company: { id: PROMED, active: false }, users_updated: 2 })
  assert.equal(companies.get(PROMED)!.active, false)
  assert.deepEqual([...banned].sort(), ['u1', 'u2'])
  assert.deepEqual(calls, ['setActive(false)', 'ban(u1,true)', 'ban(u2,true)'])
})

test('reativa com { active: true }: active=true e libera o login', async () => {
  const { deps, companies, banned } = fake()
  await post(deps, { company_id: PROMED })
  const res = await post(deps, { company_id: PROMED, active: true })
  assert.equal(res.status, 200)
  assert.equal(companies.get(PROMED)!.active, true)
  assert.equal(banned.size, 0)
})

test('idempotente: desativar empresa já inativa não falha e reaplica o bloqueio no Auth', async () => {
  const { deps, calls } = fake()
  await post(deps, { company_id: PROMED })
  calls.length = 0
  const res = await post(deps, { company_id: PROMED })
  assert.equal(res.status, 200)
  assert.deepEqual(calls, ['ban(u1,true)', 'ban(u2,true)'], 'não regrava active, mas garante o ban')
})

test('só o Master: sem login 401, gestor 403 (RS-18)', async () => {
  const { deps, calls } = fake()
  assert.equal((await post(deps, { company_id: PROMED }, null)).status, 401)
  assert.equal((await post(deps, { company_id: PROMED }, 'Bearer x')).status, 401)
  assert.equal((await post(deps, { company_id: PROMED }, GESTOR)).status, 403)
  assert.equal(calls.length, 0)
})

test('a própria OTTIMIZZARE não pode ser desativada (400); empresa inexistente 404; entrada inválida 400', async () => {
  const { deps, calls } = fake()
  const res = await post(deps, { company_id: OTT })
  assert.equal(res.status, 400)
  assert.match((await res.json()).message, /OTTIMIZZARE não pode ser desativada/)
  assert.equal((await post(deps, { company_id: '00000000-0000-0000-0000-000000000000' })).status, 404)
  assert.equal((await post(deps, { company_id: 'x' })).status, 400)
  assert.equal((await post(deps, { company_id: PROMED, active: 'sim' })).status, 400)
  assert.equal(calls.length, 0)
})

test('falha ao banir um usuário: empresa fica inativa (sentido seguro) e o erro avisa para repetir', async () => {
  const { deps, companies, banned } = fake({
    setBanned: async (id) => {
      if (id === 'u2') throw new Error('auth fora do ar')
      banned.add(id)
    },
  })
  const res = await post(deps, { company_id: PROMED })
  assert.equal(res.status, 500)
  const body = await res.json()
  assert.match(body.message, /dados já estão bloqueados/)
  assert.deepEqual(body.company, { id: PROMED, active: false })
  assert.equal(companies.get(PROMED)!.active, false)
  assert.ok(banned.has('u1'), 'continua banindo os demais')
})

test('falha ao gravar active → 500 e ninguém é banido', async () => {
  const { deps, banned } = fake({ setActive: async () => { throw new Error('db') } })
  const res = await post(deps, { company_id: PROMED })
  assert.equal(res.status, 500)
  assert.equal(banned.size, 0)
})
