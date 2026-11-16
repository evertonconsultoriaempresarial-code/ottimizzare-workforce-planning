import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Role } from './roles'

export type Profile = {
  id: string
  company_id: string
  role: Role
  full_name: string | null
  email: string
}
export type Company = { id: string; name: string; active: boolean }

/**
 * loading      → verificando sessão/perfil
 * signed_out   → sem sessão (mostra /login)
 * ready        → sessão + profile + empresa ativa
 * error        → falha de rede ao carregar o perfil (permite tentar de novo)
 */
type Status = 'loading' | 'signed_out' | 'ready' | 'error'

type AuthState = {
  status: Status
  session: Session | null
  profile: Profile | null
  company: Company | null
  /** Motivo de um logout forçado (sem perfil / empresa desativada), exibido no /login. */
  accessError: string | null
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  reload: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export const MSG_INVALID = 'E-mail ou senha inválidos'
export const MSG_INACTIVE = 'Acesso desativado — contate a OTTIMIZZARE'
export const MSG_NO_PROFILE = 'Seu usuário ainda não está vinculado a uma empresa — contate a OTTIMIZZARE'
export const MSG_NETWORK = 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [company, setCompany] = useState<Company | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [accessError, setAccessError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  // 1. Sessão do Supabase Auth
  useEffect(() => {
    if (!supabase) {
      setSessionChecked(true)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionChecked(true)
    })
    // Não chamar o Supabase dentro deste callback (pode travar o client);
    // o carregamento do perfil acontece no efeito abaixo.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null

  // 2. Perfil (role) e empresa do usuário logado
  useEffect(() => {
    if (!sessionChecked) return
    if (!supabase || !userId) {
      setProfile(null)
      setCompany(null)
      setStatus('signed_out')
      return
    }
    const client = supabase
    let cancelled = false
    setStatus('loading')
    ;(async () => {
      const { data: p, error: pErr } = await client
        .from('profiles')
        .select('id, company_id, role, full_name, email')
        .eq('id', userId)
        .maybeSingle()
      if (cancelled) return
      if (pErr) {
        setStatus('error')
        return
      }
      if (!p) {
        setAccessError(MSG_NO_PROFILE)
        await client.auth.signOut()
        return
      }
      // O RLS esconde a empresa quando ela está desativada (RS-18)
      const { data: c, error: cErr } = await client
        .from('companies')
        .select('id, name, active')
        .eq('id', p.company_id)
        .maybeSingle()
      if (cancelled) return
      if (cErr) {
        setStatus('error')
        return
      }
      if (!c || !c.active) {
        setAccessError(MSG_INACTIVE)
        await client.auth.signOut()
        return
      }
      setProfile(p as Profile)
      setCompany(c as Company)
      setAccessError(null)
      setStatus('ready')
    })()
    return () => {
      cancelled = true
    }
  }, [sessionChecked, userId, reloadKey])

  // Revalidação silenciosa (sem tela de carregamento): ao voltar o foco para a
  // aba e a cada 5 min. Se a empresa foi desativada (RS-18) ou o perfil sumiu
  // com o usuário logado, encerra a sessão; se o papel mudou, os guards reagem.
  useEffect(() => {
    if (status !== 'ready' || !supabase || !userId) return
    const client = supabase
    let running = false
    async function revalidate() {
      if (running || document.visibilityState !== 'visible') return
      running = true
      try {
        const { data: p, error } = await client.from('profiles').select('id, company_id, role, full_name, email').eq('id', userId!).maybeSingle()
        if (error) return // falha de rede: mantém a sessão, tenta de novo depois
        if (!p) {
          setAccessError(MSG_NO_PROFILE)
          await client.auth.signOut()
          return
        }
        const { data: c, error: cErr } = await client.from('companies').select('id, name, active').eq('id', p.company_id).maybeSingle()
        if (cErr) return
        if (!c || !c.active) {
          setAccessError(MSG_INACTIVE)
          await client.auth.signOut()
          return
        }
        setProfile((old) => (old && old.role === p.role && old.company_id === p.company_id && old.full_name === p.full_name ? old : (p as Profile)))
        setCompany((old) => (old && old.name === c.name ? old : (c as Company)))
      } finally {
        running = false
      }
    }
    const onVisible = () => void revalidate()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    const timer = setInterval(onVisible, 5 * 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      clearInterval(timer)
    }
  }, [status, userId])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: MSG_NETWORK }
    setAccessError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (!error) return { error: null }
    // Usuário de empresa desativada: o Auth recusa com user_banned (deactivate-company)
    if (error.code === 'user_banned') return { error: MSG_INACTIVE }
    // Mensagem genérica: não revela se o erro foi no e-mail ou na senha
    if (error.status === 400 || error.code === 'invalid_credentials') return { error: MSG_INVALID }
    return { error: MSG_NETWORK }
  }, [])

  const signOut = useCallback(async () => {
    setAccessError(null)
    await supabase?.auth.signOut()
  }, [])

  const reload = useCallback(() => setReloadKey((k) => k + 1), [])

  const value = useMemo(
    () => ({ status, session, profile, company, accessError, signIn, signOut, reload }),
    [status, session, profile, company, accessError, signIn, signOut, reload],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>')
  return ctx
}
