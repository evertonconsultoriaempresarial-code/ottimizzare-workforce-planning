import type { Role } from '../lib/roles'

export type NavItem = { to: string; label: string }

// Rotas literais de docs/ESTRUTURA.md §4. O menu muda conforme o papel.
export const navByRole: Record<Role, NavItem[]> = {
  master: [
    { to: '/master/companies', label: 'Empresas-clientes' },
    { to: '/master/companies/new', label: 'Cadastrar empresa' },
  ],
  company_manager: [
    { to: '/dashboard', label: 'Painel' },
    { to: '/company-profile', label: 'Perfil da empresa' },
    { to: '/sectors', label: 'Setores' },
    { to: '/employees', label: 'Colaboradores' },
    { to: '/conveniadas', label: 'Conveniadas' },
    { to: '/pops', label: 'POPs' },
    { to: '/indicators', label: 'Indicadores OTZ' },
    { to: '/ai-analysis', label: 'Análise da IA' },
  ],
}
