import { Route, Routes } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import Placeholder from './pages/Placeholder'
import ConnectionStatus from './pages/ConnectionStatus'
import { HomeRedirect, RequireAuth, RequireRole } from './routes/guards'

// Rotas literais de docs/ESTRUTURA.md §4 / docs/PAGINAS.md.
// /master/* só para o Master; as rotas de operação são do Gestor e também do
// Master no contexto da empresa que acompanha (PAGINAS.md, "Observações gerais").
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* diagnóstico técnico da conexão: só em desenvolvimento */}
      {import.meta.env.DEV && <Route path="/status" element={<ConnectionStatus />} />}

      <Route element={<RequireAuth />}>
        <Route index element={<HomeRedirect />} />
        <Route element={<AppLayout />}>
          <Route element={<RequireRole role="master" />}>
            <Route path="/master/companies" element={<Placeholder title="Empresas-clientes" description="Todas as empresas-clientes cadastradas pela OTTIMIZZARE." />} />
            <Route path="/master/companies/new" element={<Placeholder title="Cadastrar empresa" description="Cadastro de empresa-cliente e criação do acesso do gestor." />} />
            <Route path="/master/companies/:companyId" element={<Placeholder title="Visão da empresa" description="Setores, indicadores e análises da IA de uma empresa-cliente." />} />
          </Route>
          <Route path="/dashboard" element={<Placeholder title="Painel" description="Status de cada setor: sobrecarga, equilíbrio ou ociosidade." />} />
          <Route path="/company-profile" element={<Placeholder title="Perfil da empresa" description="Tipo de cliente atendido (B2B/B2C) e dados básicos." />} />
          <Route path="/sectors" element={<Placeholder title="Setores" description="Setores e horas produtivas diárias." />} />
          <Route path="/employees" element={<Placeholder title="Colaboradores" description="Colaboradores por setor e tarefas mapeadas." />} />
          <Route path="/conveniadas" element={<Placeholder title="Conveniadas" description="Contratos ativos e permanentes." />} />
          <Route path="/pops" element={<Placeholder title="POPs" description="Procedimentos Operacionais Padrão por setor." />} />
          <Route path="/indicators" element={<Placeholder title="Indicadores OTZ" description="Os cinco indicadores da metodologia OTZ por setor." />} />
          <Route path="/ai-analysis" element={<Placeholder title="Análise da IA" description="Diagnóstico e sugestões de redistribuição geradas pela IA." />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  )
}
