// Implementação real das operações, usando supabase-js com a service role.
// SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY são injetadas
// automaticamente pelo Supabase em toda Edge Function.

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import type { Deps } from './handler.ts'

export function makeDeps(): Deps {
  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  return {
    async getCaller(authorization) {
      // Cliente com o JWT do chamador: o is_master() roda com a identidade dele
      const asCaller = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const token = authorization.replace(/^Bearer\s+/i, '')
      const { data, error } = await asCaller.auth.getUser(token)
      if (error || !data.user) return null
      const { data: isMaster, error: rpcError } = await asCaller.rpc('is_master')
      if (rpcError) throw rpcError
      return { userId: data.user.id, isMaster: isMaster === true }
    },

    async createAuthUser({ email, password, fullName }) {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true, // acesso controlado: sem fluxo de confirmação
        user_metadata: { full_name: fullName },
      })
      if (!error && data.user) return { id: data.user.id }
      if (error?.code === 'email_exists' || /already (been )?registered/i.test(error?.message ?? ''))
        return { error: 'email_exists' }
      if (error?.code === 'weak_password') return { error: 'weak_password', message: error.message }
      return { error: 'unknown', message: error?.message }
    },

    async deleteAuthUser(id) {
      const { error } = await admin.auth.admin.deleteUser(id)
      if (error) throw error
    },

    async insertCompany({ name, client_type, created_by }) {
      const { data, error } = await admin
        .from('companies')
        .insert({ name, client_type, is_master: false, active: true, created_by })
        .select('id, name, client_type, active')
        .single()
      if (error) throw error
      return data
    },

    async deleteCompany(id) {
      const { error } = await admin.from('companies').delete().eq('id', id)
      if (error) throw error
    },

    async insertProfile({ id, company_id, email, full_name }) {
      const { data, error } = await admin
        .from('profiles')
        .insert({ id, company_id, role: 'company_manager', email, full_name })
        .select('id, email, role')
        .single()
      if (error) throw error
      return data as { id: string; email: string; role: 'company_manager' }
    },

    log(message, error) {
      console.error(`[create-company-client] ${message}`, error ?? '')
    },
  }
}
