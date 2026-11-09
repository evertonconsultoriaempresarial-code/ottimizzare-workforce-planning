import { Route, Routes } from 'react-router-dom'
import ConnectionStatus from './pages/ConnectionStatus'
import NotFound from './pages/NotFound'

// Rotas de negócio (docs/PAGINAS.md) entram a partir da Fase 1, tarefa 5 (/login).
// Por enquanto só a página técnica de validação da conexão.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<ConnectionStatus />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
