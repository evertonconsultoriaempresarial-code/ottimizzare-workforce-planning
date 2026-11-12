// Implementação real com supabase-js usando o JWT DO CHAMADOR (anon key +
// Authorization do usuário): RLS e policies do bucket valem em cada operação.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { bearerToken } from '../_shared/http.ts'
import type { Deps, Pop } from './handler.ts'

export function makeDeps(): Deps {
  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const asCaller = (authorization: string): SupabaseClient =>
    createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })

  return {
    async getCaller(authorization) {
      const { data, error } = await asCaller(authorization).auth.getUser(bearerToken(authorization))
      return error || !data.user ? null : { userId: data.user.id }
    },

    async findSector(authorization, sectorId) {
      const { data, error } = await asCaller(authorization).from('sectors').select('id, company_id').eq('id', sectorId).maybeSingle()
      if (error) throw error
      return data
    },

    async uploadObject(authorization, path, data, contentType) {
      const { error } = await asCaller(authorization).storage.from('pops').upload(path, data, { contentType, upsert: false })
      if (error) throw error
    },

    async removeObject(authorization, path) {
      const { error } = await asCaller(authorization).storage.from('pops').remove([path])
      if (error) throw error
    },

    async insertPop(authorization, row) {
      const { data, error } = await asCaller(authorization)
        .from('pops')
        .insert(row)
        .select('id, title, sector_id, storage_path, created_at')
        .single()
      if (error) throw error
      return data as Pop
    },

    log(message, error) {
      console.error(`[upload-pop] ${message}`, error ?? '')
    },
  }
}
