// Papéis fixos (docs/PROCESSO.md §2, CHECK profiles_role_check)
export type Role = 'master' | 'company_manager'

export const roleLabel: Record<Role, string> = {
  master: 'Administrador OTTIMIZZARE',
  company_manager: 'Gestor da empresa',
}

/** Painel inicial de cada papel (docs/PAGINAS.md /login). */
export function homeFor(role: Role): string {
  return role === 'master' ? '/master/companies' : '/dashboard'
}

/**
 * A rota pertence à área do papel? Master → /master/*; Gestor → rotas de
 * operação. Usado no pós-login para só voltar a uma rota pendente que faça
 * sentido para quem entrou (evita levar o Master ao /dashboard deixado por um
 * gestor que saiu antes, e o gestor para /master/*).
 */
export function isRoleArea(role: Role, path: string): boolean {
  return role === 'master' ? path.startsWith('/master') : !path.startsWith('/master')
}
