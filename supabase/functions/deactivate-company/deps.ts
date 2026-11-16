// Implementação real com supabase-js (service role para o UPDATE e o Auth admin).

import { createClient } from 'npm:@supabase/supabase-js@2.119.0'
import { bearerToken } from '../_shared/http.ts'
import type { Company, Deps } from './handler.ts'

/** "Para sempre" no Auth (100 anos); 'none' remove o bloqueio. */
const BAN_FOREVER = '876000h'

export function makeDeps(): Deps {
  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

  return {
    async getCaller(authorization) {
      const asCaller = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { data, error } = await asCaller.auth.getUser(bearerToken(authorization))
      if (error || !data.user) return null
      const { data: isMaster, error: rpcError } = await asCaller.rpc('is_master')
      if (rpcError) throw rpcError
      return { userId: data.user.id, isMaster: isMaster === true }
    },

    async getCompany(id) {
      const { data, error } = await admin.from('companies').select('id, name, is_master, active').eq('id', id).maybeSingle()
      if (error) throw error
      return data as Company | null
    },

    async setActive(id, active) {
      const { error } = await admin.from('companies').update({ active }).eq('id', id)
      if (error) throw error
    },

    async listUserIds(companyId) {
      const { data, error } = await admin.from('profiles').select('id').eq('company_id', companyId)
      if (error) throw error
      return (data ?? []).map((p) => p.id as string)
    },

    async setBanned(userId, banned) {
      const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: banned ? BAN_FOREVER : 'none' })
      if (error) throw error
    },

    log(message, detail) {
      console.error(`[deactivate-company] ${message}`, detail ?? '')
    },
  }
}
